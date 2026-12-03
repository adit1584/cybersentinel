// Approvals, reports and demo reset, through the HTTP API.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { InvestigationRunner } from '../src/jobs/runner.js';
import { Action } from '../src/models/Action.js';
import { Alert } from '../src/models/Alert.js';
import { Entity } from '../src/models/Entity.js';
import { Event } from '../src/models/Event.js';
import { Incident } from '../src/models/Incident.js';
import { Investigation } from '../src/models/Investigation.js';
import { Report } from '../src/models/Report.js';
import { Ingestor } from '../src/pipeline/ingest.js';
import { md } from '../src/reports/generator.js';
import { loadScenarios, toNormalized } from '../src/scenarios/loader.js';
import { createServices } from '../src/services.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';
import { scriptedLlm } from './helpers/scriptedLlm.js';

const CSRF = { 'X-CS-Request': '1' };
let ingestor;
let server;
let admin;
let analyst;
let incidentId;

async function replay() {
  const [scenario] = await loadScenarios('dev');
  await ingestor.ingest(
    [...scenario.baseline_events, ...scenario.events].map((e) => toNormalized(e, scenario.id)),
  );
  return Incident.findOne({ 'entities.users': 'alice' }).lean();
}

beforeAll(async () => {
  await connectTestDb('response');
  ingestor = new Ingestor();
  const llm = scriptedLlm();
  const knowledge = { available: async () => false };
  const runner = new InvestigationRunner({ llm, knowledge, auto: false });
  const services = createServices({ ingestor, llm, knowledge, runner });
  server = createApp({ services }).listen(0);
  admin = request.agent(server);
  analyst = request.agent(server);
  const password = 'a-long-test-password';
  await admin.post('/api/auth/register').set(CSRF).send({ email: 'a@x.test', password });
  await admin.post('/api/auth/register').set(CSRF).send({ email: 'b@x.test', password });
  await analyst.post('/api/auth/login').set(CSRF).send({ email: 'b@x.test', password });

  ({ incidentId } = await replay());
  await runner.enqueue(incidentId);
  await runner.whenIdle();
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await dropAndDisconnect();
});

const decide = (agent, actionId, body) =>
  agent.post(`/api/actions/${actionId}/decision`).set(CSRF).send(body);

describe('approvals', () => {
  it('records a decision once, logs a simulation, and moves the incident on', async () => {
    const { body } = await analyst.get(`/api/actions?incidentId=${incidentId}`).expect(200);
    const [first, second] = body.actions;
    expect((await Incident.findOne({ incidentId }).lean()).status).toBe('awaiting_approval');

    await decide(request(server), first.actionId, { decision: 'approve' }).expect(401);
    await decide(analyst, first.actionId, { decision: 'maybe' }).expect(400);

    const approved = await decide(analyst, first.actionId, { decision: 'approve' }).expect(200);
    expect(approved.body.action).toMatchObject({
      status: 'simulated_executed',
      decidedBy: 'b@x.test',
    });
    expect(approved.body.action.simulationLog).toMatch(/^SIMULATION .* No change was made\.$/);
    await decide(analyst, first.actionId, { decision: 'reject' }).expect(409);
    expect((await Incident.findOne({ incidentId }).lean()).status).toBe('awaiting_approval');

    const rejected = await decide(admin, second.actionId, {
      decision: 'reject',
      comment: 'not needed',
    }).expect(200);
    expect(rejected.body.action).toMatchObject({ status: 'rejected', comment: 'not needed' });
    expect(rejected.body.action.simulationLog).toBeUndefined();
    expect((await Incident.findOne({ incidentId }).lean()).status).toBe('resolved');
    await decide(analyst, 'missing', { decision: 'approve' }).expect(404);
  });
});

describe('reports', () => {
  it('contains findings, decisions, the formula and provenance, and downloads', async () => {
    const created = await analyst.post(`/api/reports/${incidentId}`).set(CSRF).expect(201);
    const { content, reportId } = created.body.report;
    for (const part of [
      '## Verified findings',
      '## Rejected findings',
      'score = base + (100 - base)',
      'simulated_executed',
      'not needed',
      'SIMULATION',
      'scripted-test-model',
    ]) {
      expect(content).toContain(part);
    }
    const download = await analyst.get(`/api/reports/${reportId}/download`).expect(200);
    expect(download.headers['content-disposition']).toMatch(
      /^attachment; filename="?incident-[0-9a-f]{8}.md/,
    );
    expect((await analyst.get('/api/reports').expect(200)).body.reports).toHaveLength(1);
    await analyst.post('/api/reports/nope').set(CSRF).expect(404);
    await request(server).get('/api/reports').expect(401);
  });

  it('escapes markup and table separators from outside text', () => {
    expect(md('<img src=x> | [a](b)\n# h')).toBe('\\<img src=x\\> \\| \\[a\\](b) \\# h');
  });
});

describe('users and demo reset', () => {
  it('lets only an admin list users', async () => {
    await analyst.get('/api/auth/users').expect(403);
    const res = await admin.get('/api/auth/users').expect(200);
    expect(res.body.users.map((u) => u.role)).toEqual(['admin', 'analyst']);
    expect(JSON.stringify(res.body)).not.toMatch(/hash/);
  });

  it('removes synthetic data and its by-products, keeps other data, and replays cleanly', async () => {
    await ingestor.ingest([
      {
        source: 'upload',
        sourceEventId: 'keep',
        timestamp: new Date(),
        action: 'code_push',
        actor: { username: 'keeper' },
      },
    ]);
    await analyst.post('/api/synthetic/reset').set(CSRF).expect(403);
    const res = await admin.post('/api/synthetic/reset').set(CSRF).expect(200);
    expect(res.body.events).toBeGreaterThan(100);
    for (const model of [Alert, Incident, Investigation, Action, Report]) {
      expect(await model.countDocuments()).toBe(0);
    }
    expect(await Event.countDocuments()).toBe(1);
    expect(await Entity.countDocuments()).toBe(1);

    // Same counts as a first run: nothing from before is left in the detection windows.
    await replay();
    const brute = await Alert.findOne({ ruleId: 'R001' }).lean();
    expect(brute.eventIds).toHaveLength(14);
  });
});
