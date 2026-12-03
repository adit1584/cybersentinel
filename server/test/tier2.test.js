// Generic webhook, analytics, thresholds and PDF export through the HTTP API.
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Alert } from '../src/models/Alert.js';
import { Event } from '../src/models/Event.js';
import { Ingestor } from '../src/pipeline/ingest.js';
import { toPlain } from '../src/reports/pdf.js';
import { createServices } from '../src/services.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';

const CSRF = { 'X-CS-Request': '1' };
let server;
let admin;
let ingestor;
let connector;
let secret;

const mapping = {
  timestamp: 'when',
  action: 'what',
  'actor.username': 'who.name',
  'network.srcIp': 'ip',
};

beforeAll(async () => {
  await connectTestDb('tier2');
  ingestor = new Ingestor();
  server = createApp({ services: createServices({ ingestor }) }).listen(0);
  admin = request.agent(server);
  await admin
    .post('/api/auth/register')
    .set(CSRF)
    .send({ email: 'a@x.test', password: 'a-long-test-password' });
  const res = await admin
    .post('/api/connectors')
    .set(CSRF)
    .send({ type: 'webhook', name: 'app', mapping })
    .expect(201);
  ({ connector, secret } = res.body);
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await dropAndDisconnect();
});

const deliver = (payload, { key = secret, delivery } = {}) => {
  const body = JSON.stringify(payload);
  const req = request(server)
    .post(connector.webhookPath)
    .set('Content-Type', 'application/json')
    .set('X-CS-Signature', `sha256=${createHmac('sha256', key).update(body).digest('hex')}`);
  if (delivery) req.set('X-CS-Delivery', delivery);
  return req.send(body);
};
const failure = (i) => ({
  when: new Date(Date.now() - 60_000 + i * 1000).toISOString(),
  what: 'login failed',
  who: { name: 'Eve' },
  ip: '203.0.113.9',
});

describe('generic webhook', () => {
  it('needs a mapping with timestamp and action', async () => {
    await admin
      .post('/api/connectors')
      .set(CSRF)
      .send({ type: 'webhook', name: 'x', mapping: { action: 'a' } })
      .expect(400);
  });

  it('verifies the signature, maps nested fields, detects and dedupes', async () => {
    await deliver([failure(0)], { key: 'wrong' }).expect(401);
    const batch = Array.from({ length: 10 }, (_, i) => failure(i));
    const first = await deliver(batch, { delivery: 'd1' }).expect(202);
    expect(first.body).toMatchObject({ inserted: 10, invalid: 0 });
    expect((await deliver(batch, { delivery: 'd1' })).body.duplicates).toBe(10);
    const stored = await Event.findOne({ source: 'webhook' }).lean();
    expect(stored).toMatchObject({ action: 'login_failed', actor: { username: 'eve' } });
    expect(await Alert.countDocuments({ ruleId: 'R001' })).toBe(1);
    await deliver('text').expect(400);
  });
});

describe('overview and thresholds', () => {
  it('summarises the last 24 hours', async () => {
    const { body } = await admin.get('/api/analytics/overview').expect(200);
    expect(body.events24h).toBe(10);
    expect(body.perHour).toHaveLength(24);
    expect(body.bySource).toEqual([{ source: 'webhook', events: 10 }]);
    expect(body.topUsers[0]).toEqual({ name: 'eve', events: 10, worst: 40 });
    expect(body.openIncidents).toBe(1);
  });

  it('applies changed thresholds immediately and refuses silly values', async () => {
    await admin
      .put('/api/settings/detection')
      .set(CSRF)
      .send({ R001: { threshold: 0 } })
      .expect(400);
    await admin.put('/api/settings/detection').set(CSRF).send({ R999: {} }).expect(400);
    const res = await admin
      .put('/api/settings/detection')
      .set(CSRF)
      .send({ R001: { threshold: 3 } })
      .expect(200);
    expect(res.body.rules.R001).toEqual({ threshold: 3, windowMinutes: 5 });
    const out = await ingestor.ingest(
      [1, 2, 3].map((i) => ({
        source: 'synthetic',
        sourceEventId: `t${i}`,
        timestamp: new Date(),
        action: 'login_failed',
        outcome: 'failure',
        actor: { username: 'zed' },
      })),
    );
    expect(out.alerts.map((a) => a.ruleId)).toEqual(['R001']);
  });
});

describe('pdf export', () => {
  it('downloads a PDF of a report', async () => {
    const { body } = await admin.get('/api/incidents').expect(200);
    const created = await admin
      .post(`/api/reports/${body.incidents[0].incidentId}`)
      .set(CSRF)
      .expect(201);
    const pdf = await admin
      .get(`/api/reports/${created.body.report.reportId}/download?format=pdf`)
      .buffer(true)
      .parse((res, done) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(toPlain('a\\_b **c** ×2 ‑ 中')).toBe('a_b c ×2 - ?');
  });
});
