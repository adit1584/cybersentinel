// Integration tests: real app, real database (needs `npm run db:up`).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createServices } from '../src/services.js';
import { signBody } from '../src/connectors/github.js';
import { Alert } from '../src/models/Alert.js';
import { Connector } from '../src/models/Connector.js';
import { Event } from '../src/models/Event.js';
import { Ingestor } from '../src/pipeline/ingest.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';

const CSRF = { 'X-CS-Request': '1' };
const admin = { email: 'admin@example.test', password: 'correct-horse-battery' };

let app;
let ingestor;
let server;
let adminAgent;
let analystAgent;

const post = (agent, url) => agent.post(url).set(CSRF);

beforeAll(async () => {
  await connectTestDb('api');
  ingestor = new Ingestor();
  app = createApp({ services: createServices({ ingestor }) });
  server = app.listen(0);
  adminAgent = request.agent(server);
  analystAgent = request.agent(server);
  await post(adminAgent, '/api/auth/register').send(admin).expect(201);
  const analyst = { email: 'analyst@example.test', password: 'another-long-password' };
  await post(adminAgent, '/api/auth/register').send(analyst).expect(201);
  await post(analystAgent, '/api/auth/login').send(analyst).expect(200);
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await dropAndDisconnect();
});

describe('auth', () => {
  it('makes only the first account an admin and closes open registration', async () => {
    const me = await adminAgent.get('/api/auth/me').expect(200);
    expect(me.body.user.role).toBe('admin');
    expect((await analystAgent.get('/api/auth/me')).body.user.role).toBe('analyst');

    const outsider = { email: 'x@example.test', password: 'long-enough-password' };
    await post(request(server), '/api/auth/register').send(outsider).expect(403);
    await post(analystAgent, '/api/auth/register').send(outsider).expect(403);
  });

  it('sets an httpOnly, SameSite=Strict cookie and never returns the password hash', async () => {
    const res = await post(request(server), '/api/auth/login').send(admin).expect(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|password/i);
  });

  it('rejects a wrong password, a forged token and a missing CSRF header', async () => {
    await post(request(server), '/api/auth/login')
      .send({ ...admin, password: 'wrong-password-here' })
      .expect(401);
    await request(server).get('/api/events').set('Cookie', 'cs_token=a.b.c').expect(401);
    const res = await adminAgent.post('/api/synthetic/stop').expect(403);
    expect(res.body.error.code).toBe('csrf_header_missing');
  });

  it('requires a session for data routes and the live stream', async () => {
    for (const url of ['/api/events', '/api/alerts', '/api/connectors', '/api/stream/events']) {
      await request(server).get(url).expect(401);
    }
  });
});

describe('github webhook', () => {
  let connector;
  let secret;

  beforeAll(async () => {
    const res = await post(adminAgent, '/api/connectors')
      .send({ type: 'github', name: 'main org' })
      .expect(201);
    ({ connector, secret } = res.body);
  });

  const deliver = (payload, { event = 'member', delivery = randomUUID(), key = secret } = {}) => {
    // Deliberately unusual spacing: only a check over the raw bytes can accept it.
    const body = JSON.stringify(payload, null, 3);
    return request(server)
      .post(connector.webhookPath)
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', event)
      .set('X-GitHub-Delivery', delivery)
      .set('X-Hub-Signature-256', signBody(body, key))
      .send(body);
  };
  const memberAdded = {
    action: 'added',
    sender: { login: 'octo' },
    repository: { full_name: 'acme/infra' },
    member: { login: 'newbie' },
    changes: { permission: { to: 'admin' } },
  };

  it('stores the secret encrypted and shows it only once', async () => {
    const stored = await Connector.findById(connector.id).select('+webhookSecretEnc').lean();
    expect(stored.webhookSecretEnc).not.toContain(secret);
    const list = await adminAgent.get('/api/connectors').expect(200);
    expect(JSON.stringify(list.body)).not.toContain(secret);
    expect(JSON.stringify(list.body)).not.toContain(stored.webhookSecretEnc);
  });

  it('lets only an admin manage connectors', async () => {
    await post(analystAgent, '/api/connectors').send({ type: 'github', name: 'n' }).expect(403);
  });

  it('rejects a bad signature and stores nothing', async () => {
    await deliver(memberAdded, { key: 'wrong-secret' }).expect(401);
    expect(await Event.countDocuments({ source: 'github' })).toBe(0);
  });

  it('accepts a signed delivery, raises R005 and ignores a redelivery', async () => {
    const delivery = randomUUID();
    const first = await deliver(memberAdded, { delivery }).expect(202);
    expect(first.body.inserted).toBe(1);
    const again = await deliver(memberAdded, { delivery }).expect(202);
    expect(again.body).toMatchObject({ inserted: 0, duplicates: 1 });

    expect(await Event.countDocuments({ source: 'github' })).toBe(1);
    expect(await Alert.countDocuments({ ruleId: 'R005' })).toBe(1);
    const updated = await Connector.findById(connector.id).lean();
    expect(updated.eventCount).toBe(1);
  });

  it('never stores or returns a token pasted into a commit message', async () => {
    const token = 'ghp_' + 'Z9y8X7w6'.repeat(5).slice(0, 36);
    await deliver(
      {
        ref: 'refs/heads/main',
        sender: { login: 'octo' },
        repository: { full_name: 'acme/infra', default_branch: 'main' },
        commits: [{ message: `oops ${token}` }],
      },
      { event: 'push' },
    ).expect(202);
    const stored = await Event.findOne({ action: 'code_push' }).lean();
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored.untrustedText).toEqual(['oops [REDACTED]']);
  });

  it('answers ping and refuses disabled or unknown connectors', async () => {
    await deliver({ zen: 'hi' }, { event: 'ping' }).expect(200);
    await post(request(server), '/api/webhooks/github/000000000000000000000000').expect(404);
    await adminAgent
      .patch(`/api/connectors/${connector.id}`)
      .set(CSRF)
      .send({ status: 'disabled' })
      .expect(200);
    await deliver(memberAdded).expect(404);
  });
});

describe('manual upload', () => {
  const rows = Array.from(
    { length: 12 },
    (_, i) => `2026-01-05 10:00:${String(i).padStart(2, '0')},mallory,login_failed,203.0.113.60`,
  );
  const csv = ['time,user,event,ip', ...rows, 'garbage,mallory,login_failed,203.0.113.60'].join(
    '\n',
  );
  const mapping = JSON.stringify({
    timestamp: 'time',
    action: 'event',
    'actor.username': 'user',
    'network.srcIp': 'ip',
  });
  const upload = (url, content = csv, name = 'log.csv') =>
    post(analystAgent, url).attach('file', Buffer.from(content), name);

  it('previews, ingests through the pipeline, reports bad rows and dedupes', async () => {
    const preview = await upload('/api/evidence/events/preview').expect(200);
    expect(preview.body.suggestedMapping).toMatchObject({ timestamp: 'time', action: 'event' });

    const first = await upload('/api/evidence/events').field('mapping', mapping).expect(200);
    expect(first.body).toMatchObject({ received: 13, inserted: 12, invalidCount: 1 });
    expect(first.body.invalid[0].row).toBe(13);
    expect(await Alert.countDocuments({ ruleId: 'R001' })).toBe(1);

    const again = await upload('/api/evidence/events').field('mapping', mapping).expect(200);
    expect(again.body).toMatchObject({ inserted: 0, duplicates: 12 });
  });

  it('rejects wrong types, oversize files and unknown mapping fields', async () => {
    await upload('/api/evidence/events/preview', 'x', 'run.exe').expect(400);
    await upload('/api/evidence/events/preview', 'a'.repeat(10 * 1024 * 1024 + 1)).expect(413);
    await upload('/api/evidence/events')
      .field('mapping', JSON.stringify({ 'raw.x': 'time' }))
      .expect(400);
  });
});

describe('queries and live stream', () => {
  it('filters events and refuses operator injection', async () => {
    const res = await analystAgent.get('/api/events?user=Mallory&minSeverity=40').expect(200);
    expect(res.body.events).toHaveLength(12);
    expect(res.body.events[0].raw).toBeUndefined();
    const detail = await analystAgent.get(`/api/events/${res.body.events[0].eventId}`).expect(200);
    expect(detail.body.alerts[0].ruleId).toBe('R001');
    // Express 5 keeps "user[$ne]" as a literal key, so it cannot become a Mongo operator.
    const injected = await analystAgent.get('/api/events?user[$ne]=x&limit=200').expect(200);
    expect(injected.body.events.length).toBeGreaterThan(0);
  });

  it('pushes new events over SSE', async () => {
    const login = await post(request(server), '/api/auth/login').send(admin);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/stream/events`, {
      headers: { cookie },
      signal: controller.signal,
    });
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const reader = res.body.getReader();
    let text = new TextDecoder().decode((await reader.read()).value);

    await ingestor.ingest([
      { source: 'synthetic', sourceEventId: 'sse-1', timestamp: new Date(), action: 'code_push' },
    ]);
    while (!text.includes('sse-1')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
    }
    controller.abort();
    expect(text).toContain('event: events');
    expect(text).toContain('sse-1');
  });
});

describe('investigation routes', () => {
  it('require a session', async () => {
    for (const url of ['/api/documents', '/api/chunks/x', '/api/actions?incidentId=x']) {
      await request(server).get(url).expect(401);
    }
    await post(request(server), '/api/incidents/x/investigate').expect(401);
    await post(request(server), '/api/evidence/documents').expect(401);
    await request(server).get('/api/stream/investigations/x').expect(401);
  });

  it('say plainly that no model is configured', async () => {
    const status = await analystAgent.get('/api/investigations/status').expect(200);
    expect(status.body.llmConfigured).toBe(false);
    const res = await post(analystAgent, '/api/incidents/x/investigate').expect(503);
    expect(res.body.error.code).toBe('llm_not_configured');
  });

  it('serve incidents with a timeline and graph, and accept analyst decisions', async () => {
    const list = await analystAgent.get('/api/incidents').expect(200);
    const [first] = list.body.incidents;
    const detail = await analystAgent.get(`/api/incidents/${first.incidentId}`).expect(200);
    expect(detail.body.timeline.length).toBeGreaterThan(0);
    expect(detail.body.graph.nodes.length).toBeGreaterThan(0);
    const patch = (status) =>
      analystAgent.patch(`/api/incidents/${first.incidentId}`).set(CSRF).send({ status });
    await patch('false_positive').expect(200);
    await patch('awaiting_approval').expect(400);
    await analystAgent.get('/api/incidents/nope').expect(404);
  });
});

describe('ingest safeguards', () => {
  it('refuses far-future timestamps', async () => {
    const result = await ingestor.ingest([
      {
        source: 'synthetic',
        sourceEventId: 'future',
        timestamp: new Date(Date.now() + 3_600_000),
        action: 'code_push',
      },
    ]);
    expect(result).toMatchObject({ inserted: 0 });
    expect(result.invalid[0].message).toMatch(/future/);
  });

  it('keeps detecting across a restart, extending the same alert', async () => {
    const failure = (i) => ({
      source: 'synthetic',
      sourceEventId: `restart-${i}`,
      timestamp: new Date(Date.now() - 60_000 + i * 1000),
      action: 'login_failed',
      outcome: 'failure',
      actor: { username: 'trent' },
    });
    const range = (from, to) => Array.from({ length: to - from }, (_, i) => failure(from + i));
    await new Ingestor().ingest(range(0, 7));

    const second = new Ingestor();
    await second.rehydrate();
    const crossed = await second.ingest(range(7, 11));
    expect(crossed.alerts.map((a) => a.ruleId)).toEqual(['R001']);

    const third = new Ingestor();
    await third.rehydrate();
    const extended = await third.ingest(range(11, 12));
    expect(extended.alerts[0].alertId).toBe(crossed.alerts[0].alertId);
    expect(extended.alerts[0].eventIds).toHaveLength(12);
  });
});
