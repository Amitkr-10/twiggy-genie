import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  validateDishForUser,
  normalizeAllergen,
  computeEta,
  haversineKm,
  travelMinutes,
  hasValidCoords
} from '../services/guardrails.js';

const router = Router();
router.use(requireAuth);

const addressSchema = z.object({
  line1: z.string().trim().min(1).max(200).optional(),
  area: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  pincode: z.string().trim().max(20).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional()
}).strict();

const MAX_QUANTITY_PER_DISH = 20;
const HIGH_VALUE_THRESHOLD = 2000;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

// Create a consistent snapshot for both preview and order placement.
function buildCartSnapshot(items) {
  return items
    .map(i => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.dish.price,
      name: i.dish.name
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));
}

function snapshotsMatch(current, saved) {
  if (!Array.isArray(current) || !Array.isArray(saved)) {
    return false;
  }

  if (current.length !== saved.length) {
    return false;
  }

  const savedByDish = new Map(
    saved.map(item => [item.dishId, item])
  );

  return current.every(item => {
    const previous = savedByDish.get(item.dishId);

    return (
      previous !== undefined &&
      previous.dishId === item.dishId &&
      Number(previous.quantity) === Number(item.quantity) &&
      Number(previous.unitPrice) === Number(item.unitPrice) &&
      previous.name === item.name
    );
  });
}

function parseOptionalNumber(raw, { min = -Infinity, max = Infinity } = {}) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return { ok: false };
  return { ok: true, value: n };
}

function getCartInclude() {
  return {
    items: {
      include: {
        dish: {
          include: { restaurant: true }
        }
      },
      orderBy: { dishId: 'asc' }
    }
  };
}

// PROFILE
router.get('/profile', (req, res) => {
  res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    diet: req.user.diet,
    allergens: req.user.allergens,
    city: req.user.city,
    address: req.user.address,
    budget: req.user.defaultBudget
  });
});

router.patch('/profile', async (req, res) => {
  const p = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    address: addressSchema.optional(),
    budget: z.number().int().positive().max(100000).optional()
  }).safeParse(req.body);

  if (!p.success) {
    return res.status(400).json({ error: 'Invalid profile', details: p.error.flatten() });
  }

  const d = p.data;
  const data = {};
  if (d.name !== undefined) data.name = d.name;
  if (d.diet !== undefined) data.diet = d.diet;
  if (d.allergens !== undefined) data.allergens = [...new Set(d.allergens.map(normalizeAllergen))];
  if (d.city !== undefined) data.city = d.city;
  if (d.address !== undefined) data.address = d.address;
  if (d.budget !== undefined) data.defaultBudget = d.budget;

  const user = await prisma.user.update({
    where: { id: req.user.id },
    data
  });

  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    address: user.address,
    budget: user.defaultBudget
  });
});

// RESTAURANTS
router.get('/restaurants', async (req, res) => {
  const {
    city = req.user.city,
    cuisine,
    query,
    minRating,
    minPrice,
    maxPrice,
    veg,
    jain,
    openOnly,
    limit = '30'
  } = req.query;

  const parsedRating = parseOptionalNumber(minRating, { min: 0, max: 5 });
  const parsedMinPrice = parseOptionalNumber(minPrice, { min: 0 });
  const parsedMaxPrice = parseOptionalNumber(maxPrice, { min: 0 });
  const parsedLimit = parseOptionalNumber(limit, { min: 1, max: 100 });

  if (!parsedRating.ok) {
    return res.status(400).json({ error: 'minRating must be a number between 0 and 5' });
  }
  if (!parsedMinPrice.ok) {
    return res.status(400).json({ error: 'minPrice must be a non-negative number' });
  }
  if (!parsedMaxPrice.ok) {
    return res.status(400).json({ error: 'maxPrice must be a non-negative number' });
  }
  if (
    parsedMinPrice.value !== undefined &&
    parsedMaxPrice.value !== undefined &&
    parsedMinPrice.value > parsedMaxPrice.value
  ) {
    return res.status(400).json({ error: 'minPrice cannot exceed maxPrice' });
  }
  if (!parsedLimit.ok) {
    return res.status(400).json({ error: 'limit must be between 1 and 100' });
  }

  const dishFilter = {};
  if (parsedMinPrice.value !== undefined || parsedMaxPrice.value !== undefined) {
    dishFilter.price = {
      ...(parsedMinPrice.value !== undefined ? { gte: parsedMinPrice.value } : {}),
      ...(parsedMaxPrice.value !== undefined ? { lte: parsedMaxPrice.value } : {})
    };
  }
  if (String(veg) === 'true') {
    dishFilter.vegType = 'veg';
  }
  if (String(jain) === 'true') {
    dishFilter.jainFriendly = true;
    dishFilter.vegType = 'veg';
  }

  const trimmedQuery = query ? String(query).trim() : '';

  const where = {
    city: { equals: String(city).trim(), mode: 'insensitive' },
    ...(String(openOnly) === 'true' ? { isOpen: true } : {}),
    ...(cuisine
      ? { cuisine: { contains: String(cuisine).trim(), mode: 'insensitive' } }
      : {}),
    ...(trimmedQuery
      ? {
          OR: [
            { name: { contains: trimmedQuery, mode: 'insensitive' } },
            { cuisine: { contains: trimmedQuery, mode: 'insensitive' } }
          ]
        }
      : {}),
    ...(parsedRating.value !== undefined
      ? { rating: { gte: parsedRating.value } }
      : {}),
    ...(Object.keys(dishFilter).length > 0
      ? { dishes: { some: dishFilter } }
      : {})
  };

  const rows = await prisma.restaurant.findMany({
    where,
    take: Math.floor(parsedLimit.value ?? 30),
    orderBy: [{ isOpen: 'desc' }, { rating: 'desc' }]
  });

  const userHasCoords = hasValidCoords(req.user.address);

  res.json(
    rows.map(r => {
      const distanceKm =
        userHasCoords && hasValidCoords(r)
          ? Number(
              haversineKm(
                Number(req.user.address.lat),
                Number(req.user.address.lng),
                r.lat,
                r.lng
              ).toFixed(2)
            )
          : null;
      const travel = distanceKm !== null ? travelMinutes(distanceKm) : null;
      return {
        ...r,
        distanceKm,
        travelMinutes: travel,
        etaMinutes: travel
      };
    })
  );
});

// MENU
router.get('/restaurants/:id/menu', async (req, res) => {
  const restaurantId = String(req.params.id || '').trim();
  if (!restaurantId) {
    return res.status(400).json({ error: 'Invalid restaurant ID' });
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      dishes: {
        orderBy: [{ price: 'asc' }, { id: 'asc' }]
      }
    }
  });

  if (!restaurant) {
    return res.status(404).json({ error: 'Restaurant not found' });
  }

  const userHasCoords = hasValidCoords(req.user.address);
  const travel =
    userHasCoords && hasValidCoords(restaurant)
      ? travelMinutes(
          haversineKm(
            Number(req.user.address.lat),
            Number(req.user.address.lng),
            restaurant.lat,
            restaurant.lng
          )
        )
      : null;

  const dishes = restaurant.dishes.map(d => {
    const violation = validateDishForUser(d, req.user);
    return {
      ...d,
      safeForUser: violation === null,
      restrictionReason: violation,
      etaMinutes: travel !== null ? d.prepMinutes + travel : d.prepMinutes
    };
  });

  res.json({
    ...restaurant,
    travelMinutes: travel,
    dishes
  });
});

// CART
router.get('/cart', async (req, res) => {
  const cart = await prisma.cart.findUnique({
    where: { userId: req.user.id },
    include: getCartInclude()
  });

  const items = cart?.items || [];
  const total = items.reduce(
    (sum, i) => sum + i.quantity * i.dish.price,
    0
  );
  const restaurant = items[0]?.dish?.restaurant || null;
  const eta = restaurant ? computeEta(items, restaurant, req.user) : null;

  res.json({
    id: cart?.id,
    restaurant: restaurant
      ? { id: restaurant.id, name: restaurant.name, city: restaurant.city, isOpen: restaurant.isOpen }
      : null,
    items,
    total,
    budget: req.user.defaultBudget,
    exceedsBudget: total > req.user.defaultBudget,
    etaMinutes: eta?.etaMinutes ?? null
  });
});

router.post('/cart/items', async (req, res) => {
  const p = z.object({
    dishId: z.string().trim().min(1),
    quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_DISH).default(1)
  }).safeParse(req.body);

  if (!p.success) {
    return res.status(400).json({
      error: `Invalid cart item. dishId is required and quantity must be an integer between 1 and ${MAX_QUANTITY_PER_DISH}.`
    });
  }

  const dish = await prisma.dish.findUnique({
    where: { id: p.data.dishId },
    include: { restaurant: true }
  });

  if (!dish) {
    return res.status(404).json({ error: 'Dish not found' });
  }

  if (!dish.restaurant.isOpen) {
    return res.status(409).json({ error: 'Restaurant is closed' });
  }

  if (dish.restaurant.city.toLowerCase() !== req.user.city.toLowerCase()) {
    return res.status(409).json({
      error: 'Restaurant is outside your profile city'
    });
  }

  const violation = validateDishForUser(dish, req.user);

  if (violation) {
    return res.status(422).json({ error: violation });
  }

  try {
    const item = await prisma.$transaction(async tx => {
      let cart = await tx.cart.findUnique({
        where: { userId: req.user.id },
        include: {
          items: { include: { dish: true } }
        }
      });

      if (!cart) {
        cart = await tx.cart.create({
          data: { userId: req.user.id },
          include: { items: { include: { dish: true } } }
        });
      }

      const otherRestaurantItem = cart.items.find(
        i => i.dish.restaurantId !== dish.restaurantId
      );
      if (otherRestaurantItem) {
        throw new Error('MIXED_RESTAURANTS');
      }

      const existing = cart.items.find(i => i.dishId === dish.id);
      const nextQuantity = (existing?.quantity || 0) + p.data.quantity;
      if (nextQuantity > MAX_QUANTITY_PER_DISH) {
        throw new Error('MAX_QUANTITY_EXCEEDED');
      }

      if (existing) {
        return tx.cartItem.update({
          where: { id: existing.id },
          data: { quantity: nextQuantity }
        });
      }

      return tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity: p.data.quantity
        }
      });
    });

    return res.status(201).json(item);
  } catch (err) {
    if (err.message === 'MIXED_RESTAURANTS') {
      return res.status(409).json({
        error: 'Your cart already contains dishes from another restaurant. Clear your cart first.'
      });
    }
    if (err.message === 'MAX_QUANTITY_EXCEEDED') {
      return res.status(400).json({
        error: `Quantity cannot exceed ${MAX_QUANTITY_PER_DISH} per dish`
      });
    }
    throw err;
  }
});

router.patch('/cart/items/:id', async (req, res) => {
  const p = z.object({
    quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_DISH)
  }).safeParse(req.body);

  if (!p.success) {
    return res.status(400).json({ error: `Quantity must be 1-${MAX_QUANTITY_PER_DISH}` });
  }

  const item = await prisma.cartItem.findFirst({
    where: {
      id: req.params.id,
      cart: { userId: req.user.id }
    },
    include: {
      dish: { include: { restaurant: true } }
    }
  });

  if (!item) {
    return res.status(404).json({ error: 'Cart item not found' });
  }

  if (!item.dish.restaurant.isOpen) {
    return res.status(409).json({ error: 'Restaurant is closed' });
  }

  if (item.dish.restaurant.city.toLowerCase() !== req.user.city.toLowerCase()) {
    return res.status(409).json({ error: 'Restaurant is outside your profile city' });
  }

  const violation = validateDishForUser(item.dish, req.user);
  if (violation) {
    return res.status(422).json({ error: violation });
  }

  const updated = await prisma.cartItem.update({
    where: { id: item.id },
    data: { quantity: p.data.quantity }
  });

  res.json(updated);
});

router.delete('/cart/items/:id', async (req, res) => {
  const item = await prisma.cartItem.findFirst({
    where: {
      id: req.params.id,
      cart: { userId: req.user.id }
    }
  });

  if (!item) {
    return res.status(404).json({ error: 'Cart item not found' });
  }

  await prisma.cartItem.delete({
    where: { id: item.id }
  });

  res.json({ ok: true });
});

router.delete('/cart', async (req, res) => {
  const cart = await prisma.cart.findUnique({
    where: { userId: req.user.id }
  });

  if (cart) {
    await prisma.cartItem.deleteMany({
      where: { cartId: cart.id }
    });
  }

  res.json({ ok: true });
});

// ORDER PREVIEW
router.post('/orders/preview', async (req, res) => {
  const bodyParsed = z.object({
    confirmHighValue: z.boolean().optional()
  }).safeParse(req.body || {});

  if (!bodyParsed.success) {
    return res.status(400).json({ error: 'Invalid preview request' });
  }

  const cart = await prisma.cart.findUnique({
    where: { userId: req.user.id },
    include: getCartInclude()
  });

  if (!cart?.items.length) {
    return res.status(400).json({ error: 'Cart is empty' });
  }

  const restaurantIds = new Set(
    cart.items.map(i => i.dish.restaurantId)
  );

  if (restaurantIds.size !== 1) {
    return res.status(409).json({
      error: 'A cart must contain dishes from one restaurant'
    });
  }

  const restaurant = cart.items[0].dish.restaurant;

  if (!restaurant.isOpen) {
    return res.status(409).json({ error: 'Restaurant is closed' });
  }

  if (restaurant.city.toLowerCase() !== req.user.city.toLowerCase()) {
    return res.status(409).json({ error: 'Restaurant is outside your profile city' });
  }

  for (const item of cart.items) {
    if (item.quantity < 1 || item.quantity > MAX_QUANTITY_PER_DISH) {
      return res.status(400).json({
        error: `Quantity for ${item.dish.name} must be 1-${MAX_QUANTITY_PER_DISH}`
      });
    }

    const bad = validateDishForUser(item.dish, req.user);

    if (bad) {
      return res.status(422).json({
        error: bad,
        dishId: item.dishId
      });
    }
  }

  const total = cart.items.reduce(
    (sum, i) => sum + i.quantity * i.dish.price,
    0
  );

  const eta = computeEta(cart.items, restaurant, req.user);
  const snapshot = buildCartSnapshot(cart.items);
  const exceedsBudget = total > req.user.defaultBudget;

  if (total > HIGH_VALUE_THRESHOLD && !bodyParsed.data.confirmHighValue) {
    return res.status(409).json({
      error: `Orders above ₹${HIGH_VALUE_THRESHOLD.toLocaleString('en-IN')} require additional user approval`,
      requiresAdditionalApproval: true,
      total,
      budget: req.user.defaultBudget,
      exceedsBudget,
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city
      },
      items: snapshot,
      etaMinutes: eta.etaMinutes
    });
  }

  const confirmation = await prisma.confirmation.create({
    data: {
      userId: req.user.id,
      cartSnapshot: snapshot,
      total,
      expiresAt: new Date(Date.now() + CONFIRMATION_TTL_MS)
    }
  });

  res.json({
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city
    },
    total,
    budget: req.user.defaultBudget,
    exceedsBudget,
    deliveryAddress: req.user.address,
    etaMinutes: eta.etaMinutes,
    prepMinutes: eta.prepMinutes,
    travelMinutes: eta.travelMinutes,
    distanceKm: eta.distanceKm,
    items: snapshot,
    requiresUserConfirmation: true,
    highValueApproved: total > HIGH_VALUE_THRESHOLD
  });
});

// PLACE ORDER
router.post('/orders', async (req, res) => {
  const p = z.object({
    confirmationId: z.string().trim().min(1)
  }).safeParse(req.body);

  if (!p.success) {
    return res.status(400).json({
      error: 'confirmationId is required'
    });
  }

  try {
    const result = await prisma.$transaction(async tx => {
      const confirmation = await tx.confirmation.findFirst({
        where: {
          id: p.data.confirmationId,
          userId: req.user.id,
          usedAt: null,
          expiresAt: { gt: new Date() }
        }
      });

      if (!confirmation) {
        throw new Error('CONFIRMATION_INVALID');
      }

      const cart = await tx.cart.findUnique({
        where: { userId: req.user.id },
        include: getCartInclude()
      });

      if (!cart?.items.length) {
        throw new Error('CART_CHANGED');
      }

      const snapshot = buildCartSnapshot(cart.items);

      const savedSnapshot = Array.isArray(confirmation.cartSnapshot)
        ? confirmation.cartSnapshot
        : [];

      if (!snapshotsMatch(snapshot, savedSnapshot)) {
        throw new Error('CART_CHANGED');
      }

      const currentTotal = cart.items.reduce(
        (sum, i) => sum + i.quantity * i.dish.price,
        0
      );

      if (currentTotal !== confirmation.total) {
        throw new Error('CART_CHANGED');
      }

      const restaurantIds = new Set(
        cart.items.map(i => i.dish.restaurantId)
      );

      if (restaurantIds.size !== 1) {
        throw new Error('MIXED_RESTAURANTS');
      }

      const restaurant = cart.items[0].dish.restaurant;

      if (!restaurant.isOpen) {
        throw new Error('RESTAURANT_CLOSED');
      }

      if (restaurant.city.toLowerCase() !== req.user.city.toLowerCase()) {
        throw new Error('RESTAURANT_OUTSIDE_PROFILE_CITY');
      }

      for (const item of cart.items) {
        if (item.quantity < 1 || item.quantity > MAX_QUANTITY_PER_DISH) {
          throw new Error('INVALID_QUANTITY');
        }

        const bad = validateDishForUser(item.dish, req.user);

        if (bad) {
          throw new Error('GUARDRAIL:' + bad);
        }
      }

      // Atomically consume confirmation before creating the order.
      const consumed = await tx.confirmation.updateMany({
        where: {
          id: confirmation.id,
          userId: req.user.id,
          usedAt: null,
          expiresAt: { gt: new Date() }
        },
        data: { usedAt: new Date() }
      });

      if (consumed.count !== 1) {
        throw new Error('CONFIRMATION_INVALID');
      }

      const order = await tx.order.create({
        data: {
          userId: req.user.id,
          restaurantId: restaurant.id,
          total: currentTotal,
          // Always use the user's server-side address, never untrusted input or catalog text.
          deliveryAddress: req.user.address,
          items: {
            create: cart.items.map(i => ({
              dishId: i.dishId,
              quantity: i.quantity,
              unitPrice: i.dish.price
            }))
          }
        },
        include: {
          items: {
            include: { dish: true }
          },
          restaurant: true
        }
      });

      await tx.cartItem.deleteMany({
        where: { cartId: cart.id }
      });

      const eta = computeEta(order.items, order.restaurant, req.user);

      return {
        ...order,
        etaMinutes: eta.etaMinutes,
        prepMinutes: eta.prepMinutes,
        travelMinutes: eta.travelMinutes
      };
    });

    res.status(201).json(result);
  } catch (error) {
    const knownErrors = {
      CONFIRMATION_INVALID: [409, 'Confirmation is invalid, expired or already used'],
      CART_CHANGED: [409, 'Cart changed after order preview. Please preview again.'],
      MIXED_RESTAURANTS: [409, 'A cart must contain dishes from one restaurant'],
      RESTAURANT_CLOSED: [409, 'Restaurant is closed'],
      RESTAURANT_OUTSIDE_PROFILE_CITY: [409, 'Restaurant is outside your profile city'],
      INVALID_QUANTITY: [400, `Quantity must be 1-${MAX_QUANTITY_PER_DISH}`]
    };

    if (error.message?.startsWith('GUARDRAIL:')) {
      return res.status(422).json({
        error: error.message.slice('GUARDRAIL:'.length)
      });
    }

    if (knownErrors[error.message]) {
      const [status, message] = knownErrors[error.message];
      return res.status(status).json({ error: message });
    }

    console.error('Order placement failed:', error);
    return res.status(500).json({
      error: 'Order placement failed. Check backend logs.'
    });
  }
});

// ORDER HISTORY
router.get('/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.user.id },
    include: {
      items: { include: { dish: true } },
      restaurant: true
    },
    orderBy: { createdAt: 'desc' }
  });

  res.json(
    orders.map(order => {
      const eta = computeEta(order.items, order.restaurant, req.user);
      return {
        ...order,
        etaMinutes: eta.etaMinutes
      };
    })
  );
});

// TRACK ORDER
router.get('/orders/:id', async (req, res) => {
  const orderId = String(req.params.id || '').trim();
  if (!orderId) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId: req.user.id
    },
    include: {
      items: { include: { dish: true } },
      restaurant: true
    }
  });

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const eta = computeEta(order.items, order.restaurant, req.user);

  res.json({
    ...order,
    etaMinutes: eta.etaMinutes,
    prepMinutes: eta.prepMinutes,
    travelMinutes: eta.travelMinutes
  });
});

// CANCEL ORDER
router.post('/orders/:id/cancel', async (req, res) => {
  const orderId = String(req.params.id || '').trim();
  if (!orderId) {
    return res.status(400).json({ error: 'Invalid order ID' });
  }

  const updated = await prisma.$transaction(async tx => {
    const order = await tx.order.findFirst({
      where: {
        id: orderId,
        userId: req.user.id
      }
    });

    if (!order) {
      return { kind: 'NOT_FOUND' };
    }

    const resUpdate = await tx.order.updateMany({
      where: {
        id: order.id,
        userId: req.user.id,
        status: { in: ['PLACED', 'ACCEPTED'] }
      },
      data: { status: 'CANCELLED' }
    });

    if (resUpdate.count !== 1) {
      return { kind: 'NOT_CANCELLABLE', status: order.status };
    }

    const cancelled = await tx.order.findUnique({
      where: { id: order.id },
      include: {
        items: { include: { dish: true } },
        restaurant: true
      }
    });

    return { kind: 'OK', order: cancelled };
  });

  if (updated.kind === 'NOT_FOUND') {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (updated.kind === 'NOT_CANCELLABLE') {
    return res.status(409).json({
      error: `Order in status ${updated.status} can no longer be cancelled`
    });
  }

  res.json(updated.order);
});

export default router;
