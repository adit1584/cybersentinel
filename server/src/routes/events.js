import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { Alert } from '../models/Alert.js';
import { SOURCES } from '../models/constants.js';
import { Event } from '../models/Event.js';

const query = z.object({
  source: z.enum(SOURCES).optional(),
  user: z.string().trim().toLowerCase().max(200).optional(),
  ip: z.string().trim().max(64).optional(),
  minSeverity: z.coerce.number().int().min(0).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

/** What the live table needs; raw payloads are only sent for one event at a time. */
const LIST_FIELDS = { _id: 0, raw: 0, untrustedText: 0, dedupeHash: 0 };

export function eventRouter() {
  const router = Router();

  router.get('/events', validate(query, 'query'), async (req, res) => {
    const { source, user, ip, minSeverity, limit } = req.valid.query;
    const filter = {
      ...(source && { source }),
      ...(user && { 'actor.username': user }),
      ...(ip && { 'network.srcIp': ip }),
      ...(minSeverity && { severity: { $gte: minSeverity } }),
    };
    const events = await Event.find(filter, LIST_FIELDS)
      .sort({ ingestedAt: -1, timestamp: -1 })
      .limit(limit)
      .lean();
    res.json({ events });
  });

  router.get('/events/:eventId', async (req, res) => {
    const event = await Event.findOne(
      { eventId: req.params.eventId },
      { _id: 0, dedupeHash: 0 },
    ).lean();
    if (!event) throw new AppError(404, 'not_found', 'Event not found');
    const alerts = await Alert.find({ alertId: { $in: event.alertIds } }, { _id: 0 }).lean();
    res.json({ event, alerts });
  });

  router.get('/alerts', async (_req, res) => {
    const alerts = await Alert.find({}, { _id: 0 })
      .sort({ createdAt: -1, 'window.end': -1 })
      .limit(50)
      .lean();
    res.json({ alerts });
  });

  return router;
}
