import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from './db.js';
const here=path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '../../dataset/twiggy_genie_v1');
const restaurants=JSON.parse(fs.readFileSync(path.join(dataDir,'restaurants.json'),'utf8'));
const dishes=JSON.parse(fs.readFileSync(path.join(dataDir,'dishes.json'),'utf8'));
for(const r of restaurants){await prisma.restaurant.upsert({where:{id:r.id},create:{id:r.id,name:r.name,city:r.city,cuisine:r.cuisine,description:r.description,lat:r.lat,lng:r.lng,rating:r.rating,openHours:r.open_hours,isOpen:r.is_open,priceBand:r.price_band},update:{name:r.name,city:r.city,cuisine:r.cuisine,description:r.description,lat:r.lat,lng:r.lng,rating:r.rating,openHours:r.open_hours,isOpen:r.is_open,priceBand:r.price_band}});}
for(const d of dishes){await prisma.dish.upsert({where:{id:d.id},create:{id:d.id,restaurantId:d.restaurant_id,name:d.name,vegType:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens,price:d.price,prepMinutes:d.prep_minutes,rating:d.rating},update:{restaurantId:d.restaurant_id,name:d.name,vegType:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens,price:d.price,prepMinutes:d.prep_minutes,rating:d.rating}});}
console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`); await prisma.$disconnect();
