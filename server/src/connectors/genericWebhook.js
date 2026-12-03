// Any application can send events; a per-connector dot-path mapping says what is where (spec §7.4).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../middleware/error.js';
import { Connector } from './base.js';
import { normalizeRows } from './upload.js';

const MAX_EVENTS = 500;

export class GenericWebhookConnector extends Connector {
  verifyRequest(req, secret) {
    const given = Buffer.from(req.get('x-cs-signature') ?? '');
    const expected = Buffer.from(
      `sha256=${createHmac('sha256', secret).update(req.body).digest('hex')}`,
    );
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** @param payload one event object or an array of them */
  normalize(payload, { mapping, connectorId, delivery }) {
    const rows = Array.isArray(payload) ? payload : [payload];
    if (rows.length > MAX_EVENTS) {
      throw new AppError(413, 'too_many_events', `At most ${MAX_EVENTS} events per delivery`);
    }
    if (!rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) {
      throw new AppError(400, 'invalid_payload', 'Each event must be a JSON object');
    }
    return normalizeRows(rows, mapping).map((event, i) => ({
      ...event,
      source: 'webhook',
      connectorId,
      sourceEventId: delivery
        ? `${connectorId}:${delivery}:${i}`
        : `${connectorId}:${event.sourceEventId}`,
    }));
  }
}

export const genericWebhook = new GenericWebhookConnector();
