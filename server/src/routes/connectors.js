import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { github } from '../connectors/github.js';
import { MAPPABLE_FIELDS } from '../connectors/upload.js';
import { requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { Connector } from '../models/Connector.js';
import { Event } from '../models/Event.js';
import { encrypt } from '../utils/crypto.js';

const name = z.string().trim().min(1).max(80);
const mapping = z
  .partialRecord(z.enum(MAPPABLE_FIELDS), z.string().min(1).max(200))
  .refine((m) => m.timestamp && m.action, 'mapping needs timestamp and action');
const createBody = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('github'), name }),
  z.strictObject({ type: z.literal('webhook'), name, mapping }),
]);
const patchBody = z.strictObject({ status: z.enum(['active', 'disabled']) });
const BUILTINS = ['synthetic', 'upload'];

const view = (c, eventsLastHour = 0) => ({
  id: String(c._id),
  type: c.type,
  name: c.name,
  status: c.status,
  lastEventAt: c.lastEventAt ?? null,
  eventCount: c.eventCount ?? 0,
  eventsLastHour,
  webhookPath: `/api/webhooks/${c.type === 'github' ? 'github' : 'generic'}/${c._id}`,
  mapping: c.config?.mapping ?? null,
});

async function find(id) {
  const connector = mongoose.isValidObjectId(id) && (await Connector.findById(id).lean());
  if (!connector) throw new AppError(404, 'not_found', 'Connector not found');
  return connector;
}

export function connectorRouter(ingestor) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const since = new Date(Date.now() - 60 * 60_000);
    const [connectors, recent, totals] = await Promise.all([
      Connector.find().sort({ createdAt: 1 }).lean(),
      Event.aggregate([
        { $match: { ingestedAt: { $gte: since } } },
        { $group: { _id: { source: '$source', connectorId: '$connectorId' }, n: { $sum: 1 } } },
      ]),
      Event.aggregate([
        { $match: { source: { $in: BUILTINS } } },
        { $group: { _id: '$source', total: { $sum: 1 }, lastEventAt: { $max: '$ingestedAt' } } },
      ]),
    ]);
    const lastHour = (match) => recent.filter(match).reduce((n, r) => n + r.n, 0);
    const builtin = (source) => {
      const total = totals.find((t) => t._id === source);
      return {
        eventCount: total?.total ?? 0,
        lastEventAt: total?.lastEventAt ?? null,
        eventsLastHour: lastHour((r) => r._id.source === source),
      };
    };
    res.json({
      connectors: connectors.map((c) =>
        view(
          c,
          lastHour((r) => String(r._id.connectorId) === String(c._id)),
        ),
      ),
      builtins: Object.fromEntries(BUILTINS.map((source) => [source, builtin(source)])),
    });
  });

  router.post('/', requireRole('admin'), validate(createBody), async (req, res) => {
    const secret = randomBytes(32).toString('hex');
    const { mapping: fields, ...body } = req.valid.body;
    const connector = await Connector.create({
      ...body,
      config: fields ? { mapping: fields } : {},
      webhookSecretEnc: encrypt(secret, env.ENCRYPTION_KEY),
      createdBy: req.user.id,
    });
    // The only time the secret is ever returned.
    res.status(201).json({ connector: view(connector), secret });
  });

  router.patch('/:id', requireRole('admin'), validate(patchBody), async (req, res) => {
    await find(req.params.id);
    const connector = await Connector.findByIdAndUpdate(req.params.id, req.valid.body, {
      returnDocument: 'after',
    }).lean();
    res.json({ connector: view(connector) });
  });

  router.delete('/:id', requireRole('admin'), async (req, res) => {
    const connector = await find(req.params.id);
    await Connector.deleteOne({ _id: connector._id });
    res.status(204).end();
  });

  // Sends a sample event through the same normalize + ingest path as a real delivery.
  router.post('/:id/test', requireRole('admin'), async (req, res) => {
    const connector = await find(req.params.id);
    if (connector.type !== 'github') {
      throw new AppError(400, 'unsupported', 'Sample events are only available for GitHub');
    }
    if (connector.status !== 'active') {
      throw new AppError(409, 'disabled', 'Enable the connector first');
    }
    const events = github.normalize(
      {
        action: 'created',
        sender: { login: 'cybersentinel-test', type: 'User' },
        repository: { full_name: 'cybersentinel/sample' },
        key: { title: 'sample-deploy-key', read_only: true },
      },
      { event: 'deploy_key', delivery: `test-${randomUUID()}`, connectorId: String(connector._id) },
    );
    const { inserted } = await ingestor.ingest(events);
    res.json({ inserted });
  });

  return router;
}
