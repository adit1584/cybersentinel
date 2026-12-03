import { Router } from 'express';
import { dbStatus } from '../config/db.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const db = await dbStatus();
  const ok = db === 'connected';
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', db });
});
