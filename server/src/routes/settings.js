import { Router } from 'express';
import { overridesSchema, withOverrides } from '../config/thresholds.js';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { Setting } from '../models/Setting.js';

export function settingsRouter(ingestor) {
  const router = Router();

  router.get('/detection', (_req, res) => res.json({ rules: ingestor.config.rules }));

  router.put('/detection', requireRole('admin'), validate(overridesSchema), async (req, res) => {
    await Setting.updateOne(
      { key: 'detection' },
      { value: req.valid.body, updatedBy: req.user.email },
      { upsert: true },
    );
    await ingestor.applyConfig(withOverrides(req.valid.body));
    res.json({ rules: ingestor.config.rules });
  });

  return router;
}
