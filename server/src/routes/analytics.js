import { Router } from 'express';
import { Event } from '../models/Event.js';
import { CLOSED_STATUSES, Incident } from '../models/Incident.js';

const HOUR = 3_600_000;

export function analyticsRouter() {
  const router = Router();

  router.get('/overview', async (_req, res) => {
    const now = Date.now();
    // Bucketed by arrival, so replayed or uploaded history still shows when it was received.
    const start = new Date(Math.floor(now / HOUR) * HOUR - 23 * HOUR);
    const recent = { ingestedAt: { $gte: start } };
    const top = (field) =>
      Event.aggregate([
        { $match: { ...recent, severity: { $gt: 0 }, [field]: { $ne: null } } },
        { $group: { _id: `$${field}`, events: { $sum: 1 }, worst: { $max: '$severity' } } },
        { $sort: { events: -1, _id: 1 } },
        { $limit: 5 },
      ]);
    const open = { status: { $nin: CLOSED_STATUSES } };

    const [hours, sources, users, addresses, bands, alerted] = await Promise.all([
      Event.aggregate([
        { $match: recent },
        { $group: { _id: { $dateTrunc: { date: '$ingestedAt', unit: 'hour' } }, n: { $sum: 1 } } },
      ]),
      Event.aggregate([
        { $match: recent },
        { $group: { _id: '$source', n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ]),
      top('actor.username'),
      top('network.srcIp'),
      Incident.aggregate([{ $match: open }, { $group: { _id: '$riskBand', n: { $sum: 1 } } }]),
      Event.countDocuments({ ...recent, severity: { $gt: 0 } }),
    ]);

    const byHour = new Map(hours.map((h) => [h._id.getTime(), h.n]));
    const perHour = Array.from({ length: 24 }, (_, i) => {
      const at = start.getTime() + i * HOUR;
      return { at: new Date(at), events: byHour.get(at) ?? 0 };
    });
    const bandCount = (band) => bands.find((b) => b._id === band)?.n ?? 0;
    const entry = (row) => ({ name: row._id, events: row.events, worst: row.worst });

    res.json({
      events24h: perHour.reduce((n, h) => n + h.events, 0),
      alertedEvents24h: alerted,
      openIncidents: bands.reduce((n, b) => n + b.n, 0),
      criticalIncidents: bandCount('Critical'),
      byBand: ['Critical', 'High', 'Medium', 'Low'].map((band) => ({
        band,
        incidents: bandCount(band),
      })),
      bySource: sources.map((s) => ({ source: s._id, events: s.n })),
      perHour,
      topUsers: users.map(entry),
      topAddresses: addresses.map(entry),
    });
  });

  return router;
}
