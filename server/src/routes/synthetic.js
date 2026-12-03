import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';

const startBody = z.strictObject({
  scenarioId: z.string().max(100),
  speed: z.number().min(1).max(3600).default(120),
  noise: z.enum(['none', 'low', 'high']).default('none'),
});

export function syntheticRouter(stream) {
  const router = Router();

  router.get('/scenarios', async (_req, res) => res.json({ scenarios: await stream.scenarios() }));
  router.get('/status', (_req, res) => res.json(stream.status()));
  router.post('/stop', (_req, res) => res.json(stream.stop()));
  router.post('/start', validate(startBody), async (req, res) => {
    const status = await stream.start(req.valid.body);
    if (status === null) throw new AppError(409, 'already_running', 'Stop the current run first');
    if (status === undefined) throw new AppError(404, 'not_found', 'No such scenario');
    res.status(202).json(status);
  });

  return router;
}
