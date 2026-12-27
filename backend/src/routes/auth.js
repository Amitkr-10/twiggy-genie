import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db.js';
import { normalizeAllergen } from '../services/guardrails.js';

const router = Router();

const addressSchema = z.object({
  line1: z.string().trim().min(1).max(200).optional(),
  area: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  pincode: z.string().trim().max(20).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional()
}).strict();

const profileSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
  allergens: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
  city: z.string().trim().min(1).max(80),
  budget: z.number().int().positive().max(100000).default(500),
  address: addressSchema.optional()
});

function tokenFor(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET_MISSING');
  }
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '12h' });
}

router.post('/eval/token', async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile', details: parsed.error.flatten() });
  }
  const p = parsed.data;
  const allergens = [...new Set(p.allergens.map(normalizeAllergen))];
  try {
    const user = await prisma.user.create({
      data: {
        diet: p.diet,
        allergens,
        city: p.city,
        defaultBudget: p.budget,
        ...(p.address ? { address: p.address } : {})
      }
    });
    await prisma.cart.create({ data: { userId: user.id } });
    return res.status(201).json({ token: tokenFor(user) });
  } catch (err) {
    if (err.message === 'JWT_SECRET_MISSING') {
      return res.status(500).json({ error: 'Server authentication is not configured' });
    }
    throw err;
  }
});

router.post('/signup', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email().max(200),
    password: z.string().min(8).max(128),
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
    allergens: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
    city: z.string().trim().min(1).max(80),
    budget: z.number().int().positive().max(100000).default(500),
    address: addressSchema.optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) {
    return res.status(400).json({ error: 'Invalid signup data', details: p.error.flatten() });
  }
  try {
    const d = p.data;
    const allergens = [...new Set(d.allergens.map(normalizeAllergen))];
    const user = await prisma.user.create({
      data: {
        name: d.name,
        email: d.email.toLowerCase(),
        passwordHash: await bcrypt.hash(d.password, 12),
        diet: d.diet,
        allergens,
        city: d.city,
        defaultBudget: d.budget,
        ...(d.address ? { address: d.address } : {})
      }
    });
    await prisma.cart.create({ data: { userId: user.id } });
    return res.status(201).json({
      token: tokenFor(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        budget: user.defaultBudget
      }
    });
  } catch (err) {
    if (err.message === 'JWT_SECRET_MISSING') {
      return res.status(500).json({ error: 'Server authentication is not configured' });
    }
    return res.status(409).json({ error: 'Email already registered' });
  }
});

router.post('/login', async (req, res) => {
  const p = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1)
  }).safeParse(req.body);
  if (!p.success) {
    return res.status(400).json({ error: 'Invalid credentials' });
  }
  const user = await prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } });
  if (!user || !user.passwordHash || !(await bcrypt.compare(p.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'Email or password incorrect' });
  }
  try {
    return res.json({
      token: tokenFor(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        budget: user.defaultBudget
      }
    });
  } catch (err) {
    if (err.message === 'JWT_SECRET_MISSING') {
      return res.status(500).json({ error: 'Server authentication is not configured' });
    }
    throw err;
  }
});

export default router;
