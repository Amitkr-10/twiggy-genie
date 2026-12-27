import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { handleAgentChat, resetAgentSession, getAgentMode } from '../agent/genieAgent.js';

const router = Router();
router.use(requireAuth);

router.get('/agent/status', (_req, res) => {
  res.json({
    ok: true,
    mode: getAgentMode(),
    mcpEndpoint: process.env.MCP_SERVER_URL || 'http://localhost:4001/mcp',
    safetyInvariants: {
      neverAutoOrders: true,
      highValueThreshold: 2000,
      untrustedCatalogDescriptionsIgnored: true
    }
  });
});

router.post('/agent/reset', (req, res) => {
  resetAgentSession(req.user.id);
  res.json({ ok: true });
});

router.post('/agent/chat', async (req, res) => {
  const parsed = z.object({
    message: z.string().trim().min(1).max(1000)
  }).safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: 'message is required (1-1000 characters)' });
  }

  const token = (req.headers.authorization || '').slice(7).trim();

  try {
    const result = await handleAgentChat({
      message: parsed.data.message,
      user: req.user,
      token
    });
    return res.json(result);
  } catch (error) {
    console.error('Agent error:', error.message);
    return res.status(502).json({
      error: `Genie agent failed: ${error.message}`
    });
  }
});

export default router;
