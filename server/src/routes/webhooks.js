import express, { Router } from 'express';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { genericWebhook } from '../connectors/genericWebhook.js';
import { github } from '../connectors/github.js';
import { AppError } from '../middleware/error.js';
import { Connector } from '../models/Connector.js';
import { decrypt } from '../utils/crypto.js';

/** Mounted BEFORE express.json(): the signature covers the exact bytes GitHub sent. */
export function webhookRouter(ingestor) {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: { code: 'rate_limited', message: 'Too many webhook deliveries' } },
    }),
  );

  router.post(
    '/github/:connectorId',
    express.raw({ type: () => true, limit: '5mb' }),
    async (req, res) => {
      const { connectorId } = req.params;
      const connector =
        mongoose.isValidObjectId(connectorId) &&
        (await Connector.findById(connectorId).select('+webhookSecretEnc').lean());
      if (!connector || connector.type !== 'github' || connector.status !== 'active') {
        throw new AppError(404, 'unknown_connector', 'No active GitHub connector at this URL');
      }
      const secret = decrypt(connector.webhookSecretEnc, env.ENCRYPTION_KEY);
      if (!Buffer.isBuffer(req.body) || !github.verifyRequest(req, secret)) {
        throw new AppError(401, 'bad_signature', 'Signature verification failed');
      }

      const event = req.get('x-github-event');
      const delivery = req.get('x-github-delivery');
      if (!event || !delivery || delivery.length > 100) {
        throw new AppError(400, 'missing_headers', 'Missing GitHub event or delivery header');
      }
      if (event === 'ping') return res.json({ ok: true });
      if (!req.is('application/json')) {
        throw new AppError(415, 'unsupported_type', 'Set the webhook content type to JSON');
      }
      let payload;
      try {
        payload = JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new AppError(400, 'invalid_json', 'Request body is not valid JSON');
      }

      const events = github.normalize(payload ?? {}, { event, delivery, connectorId });
      if (events.length === 0) return res.status(202).json({ ignored: true });
      const { inserted, duplicates, invalid } = await ingestor.ingest(events);
      res.status(202).json({ inserted, duplicates, invalid: invalid.length });
    },
  );

  router.post(
    '/generic/:connectorId',
    express.raw({ type: () => true, limit: '1mb' }),
    async (req, res) => {
      const { connectorId } = req.params;
      const connector =
        mongoose.isValidObjectId(connectorId) &&
        (await Connector.findById(connectorId).select('+webhookSecretEnc').lean());
      if (!connector || connector.type !== 'webhook' || connector.status !== 'active') {
        throw new AppError(404, 'unknown_connector', 'No active webhook connector at this URL');
      }
      const secret = decrypt(connector.webhookSecretEnc, env.ENCRYPTION_KEY);
      if (!Buffer.isBuffer(req.body) || !genericWebhook.verifyRequest(req, secret)) {
        throw new AppError(401, 'bad_signature', 'Signature verification failed');
      }
      let payload;
      try {
        payload = JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new AppError(400, 'invalid_json', 'Request body is not valid JSON');
      }
      const delivery = req.get('x-cs-delivery');
      if (delivery && delivery.length > 100) {
        throw new AppError(400, 'bad_delivery_id', 'Delivery id is too long');
      }
      const events = genericWebhook.normalize(payload, {
        mapping: connector.config?.mapping ?? {},
        connectorId,
        delivery,
      });
      const { inserted, duplicates, invalid } = await ingestor.ingest(events);
      res.status(202).json({ inserted, duplicates, invalid: invalid.length });
    },
  );

  return router;
}
