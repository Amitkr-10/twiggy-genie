import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import commerceRoutes from './routes/commerce.js';
import agentRoutes from './routes/agent.js';
import { prisma } from './db.js';

if (!process.env.JWT_SECRET) {
  console.warn('WARNING: JWT_SECRET is not set. Auth endpoints will return 500 until configured.');
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, service: 'twiggy-commerce-api' });
  } catch {
    res.status(503).json({ ok: false, database: 'unavailable' });
  }
});

app.use('/api', authRoutes);
app.use('/api', commerceRoutes);
app.use('/api', agentRoutes);

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Twiggy Commerce API listening on http://localhost:${port}`));
process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
