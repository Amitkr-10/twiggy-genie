// Dish-specific and restaurant-specific image mapping using ONLY verified URLs.
// Rules:
// - Match dishes strictly by normalized dish name (never array index, never random hash).
// - Never fall back from a dish to a restaurant image or unrelated food (e.g. burger/brownie).
// - When no verified dish-specific photo exists, render a neutral dish placeholder SVG.
// - Restaurant images and dish images are completely separate.

export const HERO_IMAGE =
  'https://images.unsplash.com/photo-1631515243349-e0cb75fb8d3a?auto=format&fit=crop&w=1200&q=85'

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// Neutral placeholder SVG for restaurants when an external image fails.
export const FALLBACK_FOOD_IMAGE =
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fff4ea"/>
          <stop offset="100%" stop-color="#f3dfcd"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#bg)"/>
      <circle cx="400" cy="240" r="96" fill="#ffffff" fill-opacity="0.78"/>
      <circle cx="400" cy="240" r="72" fill="none" stroke="#c88d68" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="6 6"/>
      <text x="400" y="248" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#9c4b2c" font-weight="700">twiggy genie</text>
      <text x="400" y="276" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#7d6757" letter-spacing="2">IMAGE UNAVAILABLE</text>
    </svg>`
  )}`

// Neutral dish-specific SVG placeholder (zero misleading photography).
export function createDishPlaceholder(dishName = 'Dish') {
  const cleanLabel = escapeXml(
    String(dishName || 'Dish').replace(/\s*\([^)]*\)\s*/g, '').trim().slice(0, 34)
  )

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
      <defs>
        <linearGradient id="dbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fbf6f0"/>
          <stop offset="100%" stop-color="#f2e6d9"/>
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#dbg)"/>
      <circle cx="400" cy="215" r="78" fill="#ffffff" fill-opacity="0.88" stroke="#e4d4c3" stroke-width="2"/>
      <circle cx="400" cy="215" r="56" fill="none" stroke="#d5baa2" stroke-width="1.8" stroke-dasharray="5 5"/>
      <path d="M376 228h48M384 228c0-18 8-30 16-30s16 12 16 30" fill="none" stroke="#a66845" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="400" cy="193" r="3.5" fill="#a66845"/>
      <text x="400" y="336" text-anchor="middle" font-family="Georgia, serif" font-size="25" fill="#4a3f35" font-weight="700">${cleanLabel}</text>
      <text x="400" y="366" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#8b7a6b" letter-spacing="2">NO PHOTO AVAILABLE</text>
    </svg>`
  )}`
}

// Normalize dish names: strip "(Regular)", "(Combo)", "(Large)", "(Special)", punctuation & case.
export function normalizeDishName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Strictly verified, dish-specific image rules (most specific phrases FIRST).
const DISH_IMAGE_RULES = [
  {
    match: ['chicken kathi roll', 'kathi roll', 'kati roll', 'egg roll'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/f/fc/Kolkata_Rolls.jpg',
    fallback: null,
  },
  {
    match: ['bhel puri', 'bhelpuri'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/f/f3/Bhel_puri-Bangalore-karnataka-001.jpg',
    fallback: null,
  },
  {
    match: ['vada pav', 'vadapav'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/4/4e/Vada_Pav-Indian_street_food.JPG',
    fallback: 'https://upload.wikimedia.org/wikipedia/commons/f/f9/Vada_Pavs.jpg',
  },
  {
    match: ['pav bhaji', 'pavbhaji'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/6/63/Pav_Bhaji.jpg',
    fallback: 'https://upload.wikimedia.org/wikipedia/commons/4/4a/Bambayya_Pav_bhaji.jpg',
  },
  {
    match: ['gulab jamun'],
    src: 'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://upload.wikimedia.org/wikipedia/commons/5/56/Gulab_Jamun.jpg',
  },
  {
    match: ['rasmalai', 'ras malai'],
    src: 'https://images.unsplash.com/photo-1694402594431-23c594be1745?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://upload.wikimedia.org/wikipedia/commons/a/ae/Ras_Malai_2.JPG',
  },
  {
    match: ['fruit custard'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/7/72/Fruit_custard.JPG',
    fallback: 'https://upload.wikimedia.org/wikipedia/commons/1/16/Fruit_Custard_a_Navrati_special_dish_-_Gujarat_-_SHAILI_010.jpg',
  },
  {
    match: ['chocolate brownie', 'brownie'],
    src: 'https://images.unsplash.com/photo-1624353365286-3f8d62daad51?auto=format&fit=crop&w=900&q=80',
    fallback: null,
  },
  {
    match: ['tiramisu'],
    src: 'https://images.unsplash.com/photo-1774002054901-1618ff2a0410?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://images.unsplash.com/photo-1792354877283-24021379c78d?auto=format&fit=crop&w=900&q=80',
  },
  {
    match: ['mysore masala dosa', 'masala dosa', 'dosa'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/4/43/Masala_dosa_01.jpg',
    fallback: null,
  },
  {
    match: ['idli sambar', 'idli'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Idli_Sambar.JPG',
    fallback: null,
  },
  {
    match: ['medu vada'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/d/de/Idli_vada_in_sambar.jpg',
    fallback: null,
  },
  {
    match: ['rava upma', 'upma'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/f/fd/Upma_made_simple%2C_without_extra_vegetables.jpg',
    fallback: null,
  },
  {
    match: ['lemon rice'],
    src: 'https://upload.wikimedia.org/wikipedia/commons/3/36/South_Indian_Lemon_rice.jpg',
    fallback: null,
  },
  {
    match: ['butter chicken'],
    src: 'https://images.unsplash.com/photo-1742599361498-79824d24e355?auto=format&fit=crop&w=900&q=80',
    fallback: null,
  },
  {
    match: ['dal makhani'],
    src: 'https://images.unsplash.com/photo-1788601988466-9f361c34c6cb?auto=format&fit=crop&w=900&q=80',
    fallback: null,
  },
  {
    match: [
      'hyderabadi chicken biryani',
      'chicken biryani',
      'mutton biryani',
      'egg biryani',
      'paneer biryani',
      'veg dum biryani',
      'biryani',
    ],
    src: 'https://images.unsplash.com/photo-1631515243349-e0cb75fb8d3a?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=900&q=80',
  },
  {
    match: ['margherita pizza', 'pizza'],
    src: 'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://images.unsplash.com/photo-1686758751366-883847cfbba0?auto=format&fit=crop&w=900&q=80',
  },
  {
    match: ['burger'],
    src: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
    fallback: 'https://images.unsplash.com/photo-1761315413964-f8f01e105dde?auto=format&fit=crop&w=900&q=80',
  },
  {
    match: ['veg hakka noodles', 'hakka noodles', 'noodles', 'ramen'],
    src: 'https://images.unsplash.com/photo-1562828070-1705f4badea7?auto=format&fit=crop&w=900&q=80',
    fallback: null,
  },
]

// Strictly dish-name-based lookup. Returns { src, fallback, isPlaceholder }.
export function getDishMedia(dish) {
  const normalized = normalizeDishName(dish?.name)
  const placeholder = createDishPlaceholder(dish?.name)

  if (!normalized) {
    return { src: placeholder, fallback: null, isPlaceholder: true }
  }

  for (const rule of DISH_IMAGE_RULES) {
    if (rule.match.some((phrase) => normalized === phrase || normalized.includes(phrase))) {
      return {
        src: rule.src,
        fallback: rule.fallback || placeholder,
        placeholder,
        isPlaceholder: false,
      }
    }
  }

  // No verified dish-specific photo available -> show neutral placeholder, NEVER a misleading dish!
  return { src: placeholder, fallback: null, placeholder, isPlaceholder: true }
}

// Homepage category card images (completely separate from dish menu matching).
export const CATEGORY_IMAGES = {
  Biryani:
    'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=800&q=80',
  Pizza:
    'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?auto=format&fit=crop&w=800&q=80',
  Burgers:
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80',
  'North Indian':
    'https://images.unsplash.com/photo-1742599361498-79824d24e355?auto=format&fit=crop&w=800&q=80',
  Desserts:
    'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=800&q=80',
}

// Restaurant cuisine pools (completely separate from dish images; Street Food uses Indian street food, NOT burgers).
const RESTAURANT_CUISINE_POOLS = {
  biryani: [
    'https://images.unsplash.com/photo-1631515243349-e0cb75fb8d3a?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1559528896-c5310744cce8?auto=format&fit=crop&w=900&q=80',
  ],
  pizza: [
    'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1686758751366-883847cfbba0?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1660950185089-1e1e44179385?auto=format&fit=crop&w=900&q=80',
  ],
  burger: [
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1761315413964-f8f01e105dde?auto=format&fit=crop&w=900&q=80',
  ],
  dessert: [
    'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1694402594431-23c594be1745?auto=format&fit=crop&w=900&q=80',
    'https://upload.wikimedia.org/wikipedia/commons/7/72/Fruit_custard.JPG',
    'https://images.unsplash.com/photo-1624353365286-3f8d62daad51?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1774002054901-1618ff2a0410?auto=format&fit=crop&w=900&q=80',
  ],
  seafood: [
    'https://images.unsplash.com/photo-1505253716362-afaea1d3d1af?auto=format&fit=crop&w=900&q=80',
  ],
  healthy: [
    'https://images.unsplash.com/photo-1505253716362-afaea1d3d1af?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1794468507075-7a1e7801c89e?auto=format&fit=crop&w=900&q=80',
  ],
  north: [
    'https://images.unsplash.com/photo-1742599361498-79824d24e355?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1762922425226-8cfe6987e7b0?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1773419808002-bab9e1f840a0?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1788601988466-9f361c34c6cb?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1791983915679-f51123e292a5?auto=format&fit=crop&w=900&q=80',
  ],
  south: [
    'https://upload.wikimedia.org/wikipedia/commons/4/43/Masala_dosa_01.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/1/11/Idli_Sambar.JPG',
    'https://upload.wikimedia.org/wikipedia/commons/d/de/Idli_vada_in_sambar.jpg',
    'https://images.unsplash.com/photo-1789993494828-735441249a30?auto=format&fit=crop&w=900&q=80',
  ],
  chinese: [
    'https://images.unsplash.com/photo-1562828070-1705f4badea7?auto=format&fit=crop&w=900&q=80',
  ],
  street: [
    'https://upload.wikimedia.org/wikipedia/commons/6/63/Pav_Bhaji.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/4/4e/Vada_Pav-Indian_street_food.JPG',
    'https://upload.wikimedia.org/wikipedia/commons/f/f3/Bhel_puri-Bangalore-karnataka-001.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/f/fc/Kolkata_Rolls.jpg',
  ],
}

function getCuisineKey(cuisine) {
  const c = String(cuisine || '').toLowerCase()
  for (const key of Object.keys(RESTAURANT_CUISINE_POOLS)) {
    if (c.includes(key)) return key
  }
  return null
}

function stableIdHash(str) {
  let hash = 0
  const s = String(str || '')
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0
  }
  return hash
}

export function buildRestaurantImageMap(restaurants) {
  const map = new Map()
  const usageCount = new Map()

  for (const r of restaurants || []) {
    const key = getCuisineKey(r?.cuisine)
    if (!key) {
      map.set(r.id, FALLBACK_FOOD_IMAGE)
      continue
    }

    const pool = RESTAURANT_CUISINE_POOLS[key]
    const startIdx = stableIdHash(r.id || r.name) % pool.length
    const rotated = [...pool.slice(startIdx), ...pool.slice(0, startIdx)]

    let bestUrl = rotated[0]
    let minUses = Infinity
    for (const url of rotated) {
      const count = usageCount.get(url) || 0
      if (count < minUses) {
        minUses = count
        bestUrl = url
        if (count === 0) break
      }
    }

    map.set(r.id, bestUrl)
    usageCount.set(bestUrl, (usageCount.get(bestUrl) || 0) + 1)
  }

  return map
}

export function handleFoodImageError(event) {
  const img = event.currentTarget
  if (img.dataset.fallbackApplied) return
  img.dataset.fallbackApplied = 'true'
  img.src = FALLBACK_FOOD_IMAGE
}

export function handleDishImageError(event, media) {
  const img = event.currentTarget
  const step = img.dataset.fallbackStep || '0'
  if (step === '0' && media?.fallback) {
    img.dataset.fallbackStep = '1'
    img.src = media.fallback
    return
  }
  if (step !== '2' && media?.placeholder) {
    img.dataset.fallbackStep = '2'
    img.src = media.placeholder
    return
  }
  img.dataset.fallbackStep = '2'
  img.src = FALLBACK_FOOD_IMAGE
}
