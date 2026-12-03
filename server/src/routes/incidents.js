import { Router } from 'express';
import { z } from 'zod';
import { buildGraph, groupEvents } from '../correlation/graphBuilder.js';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { Alert } from '../models/Alert.js';
import { Event } from '../models/Event.js';
import { Incident, INCIDENT_STATUSES } from '../models/Incident.js';
import { Investigation } from '../models/Investigation.js';

const listQuery = z.object({
  status: z.enum(INCIDENT_STATUSES).optional(),
  band: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
});
// Analysts close or reopen; the other statuses are set by the investigation itself.
const patchBody = z.strictObject({ status: z.enum(['new', 'resolved', 'false_positive']) });

export const MAX_GRAPH_EVENTS = 2000;

async function findIncident(incidentId) {
  const incident = await Incident.findOne({ incidentId }, { _id: 0 }).lean();
  if (!incident) throw new AppError(404, 'not_found', 'Incident not found');
  return incident;
}

export function incidentRouter() {
  const router = Router();

  router.get('/', validate(listQuery, 'query'), async (req, res) => {
    const { status, band } = req.valid.query;
    const incidents = await Incident.find(
      { ...(status && { status }), ...(band && { riskBand: band }) },
      { _id: 0, eventIds: 0, riskBreakdown: 0, confidenceBreakdown: 0 },
    )
      .sort({ 'window.end': -1 })
      .limit(100)
      .lean();
    res.json({ incidents });
  });

  router.get('/:incidentId', async (req, res) => {
    const incident = await findIncident(req.params.incidentId);
    const [alerts, events] = await Promise.all([
      Alert.find({ incidentId: incident.incidentId }, { _id: 0 })
        .sort({ 'window.start': 1 })
        .lean(),
      Event.find({ eventId: { $in: incident.eventIds } }, { _id: 0, raw: 0, dedupeHash: 0 })
        .sort({ timestamp: 1 })
        .limit(MAX_GRAPH_EVENTS)
        .lean(),
    ]);
    const timeline = groupEvents(events);
    const investigations = await Investigation.find(
      { incidentId: incident.incidentId },
      { _id: 0, investigationId: 1, status: 1, createdAt: 1 },
    )
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();
    res.json({
      incident: { ...incident, eventCount: incident.eventIds.length, eventIds: undefined },
      alerts,
      timeline,
      investigations,
      graph: buildGraph(timeline),
      truncated: incident.eventIds.length > events.length,
    });
  });

  router.patch('/:incidentId', validate(patchBody), async (req, res) => {
    await findIncident(req.params.incidentId);
    await Incident.updateOne({ incidentId: req.params.incidentId }, req.valid.body);
    res.json({ ok: true });
  });

  return router;
}
