// Correlation tests drive the real pipeline, so they need the database.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '../src/config/db.js';
import { buildGraph, groupEvents } from '../src/correlation/graphBuilder.js';
import { Alert } from '../src/models/Alert.js';
import { Event } from '../src/models/Event.js';
import { Incident } from '../src/models/Incident.js';
import { Ingestor } from '../src/pipeline/ingest.js';
import { confidenceFrom } from '../src/scoring/confidence.js';
import { riskScore } from '../src/scoring/riskScore.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';

const T0 = Date.now() - 3 * 86_400_000;
let n = 0;

function ev(minutes, action, user, extra = {}) {
  n += 1;
  return {
    source: 'synthetic',
    sourceEventId: `c${n}`,
    timestamp: new Date(T0 + minutes * 60_000),
    action,
    outcome: action === 'login_failed' ? 'failure' : 'success',
    actor: { username: user, ...(user.endsWith('[bot]') && { isBot: true }) },
    ...extra,
  };
}
const from = (ip) => ({ network: { srcIp: ip } });
const key = (minutes, user, extra) => ev(minutes, 'key_created', user, extra);
const admin = (minutes, user, account, extra = {}) =>
  ev(minutes, 'permission_changed', user, { target: { account, role: 'admin' }, ...extra });
const incidents = () => Incident.find().sort({ 'window.start': 1 }).lean();

describe('risk and confidence', () => {
  const score = (input) =>
    riskScore({
      stages: ['a'],
      assetCritical: false,
      indicatorHit: false,
      eventsPerMinute: 0,
      ...input,
    });

  it('matches the three worked examples in spec §11.1', () => {
    expect(score({ maxSeverity: 40 })).toMatchObject({ score: 44, band: 'Medium' });
    expect(score({ maxSeverity: 85, indicatorHit: true })).toMatchObject({
      score: 90,
      band: 'Critical',
    });
    expect(
      score({
        maxSeverity: 70,
        stages: ['a', 'b', 'c', 'd', 'e'],
        assetCritical: true,
        eventsPerMinute: 5,
      }),
    ).toMatchObject({ score: 89, band: 'Critical' });
  });

  it('never scores below the worst alert and never above 100', () => {
    for (let severity = 0; severity <= 100; severity += 1) {
      const quiet = score({ maxSeverity: severity }).score;
      const loud = score({
        maxSeverity: severity,
        stages: 'abcdefg'.split(''),
        assetCritical: true,
        indicatorHit: true,
        eventsPerMinute: 1000,
      }).score;
      expect(quiet).toBeGreaterThanOrEqual(severity);
      expect(loud).toBeLessThanOrEqual(100);
      expect(loud).toBeGreaterThanOrEqual(quiet);
    }
  });

  it('computes confidence as the verified share, 0 with no findings', () => {
    expect(confidenceFrom([]).value).toBe(0);
    const out = confidenceFrom([
      { id: 'F1', status: 'verified' },
      { id: 'F2', status: 'verified' },
      { id: 'F3', status: 'rejected', rejectReason: 'unknown reference' },
    ]);
    expect(out.value).toBe(67);
    expect(out.breakdown.reasons).toEqual([{ id: 'F3', reason: 'unknown reference' }]);
  });
});

describe('correlator', () => {
  let ingestor;
  beforeAll(() => connectTestDb('correlation'));
  beforeEach(async () => {
    await resetDatabase();
    ingestor = new Ingestor();
  });
  afterAll(dropAndDisconnect);

  it('opens an incident from a severe alert and scores it', async () => {
    await ingestor.ingest([admin(0, 'ann', 'svc')]);
    const [incident] = await incidents();
    expect(incident).toMatchObject({ status: 'new', maxSeverity: 65, eligible: false });
    expect(incident.riskScore).toBeGreaterThanOrEqual(65);
    expect(incident.entities.accounts).toEqual(['svc']);
    expect(await Event.countDocuments({ incidentId: incident.incidentId })).toBe(1);
  });

  it('links a newly created account to its later activity and becomes eligible', async () => {
    await ingestor.ingest([
      ev(0, 'user_created', 'ann', { target: { account: 'svc', role: 'admin' } }),
      key(10, 'svc'),
      admin(20, 'svc', 'svc'),
    ]);
    const all = await incidents();
    expect(all).toHaveLength(1);
    expect(all[0].eligible).toBe(true);
    expect(all[0].stages.sort()).toEqual(['persistence', 'privilege_escalation']);
  });

  it('keeps events further apart than the window in separate incidents', async () => {
    await ingestor.ingest([key(0, 'ann'), key(61 + 0.5, 'ann')]);
    expect(await incidents()).toHaveLength(2);
  });

  it('merges two incidents when a later alert bridges them', async () => {
    await ingestor.ingest([key(0, 'ann'), key(5, 'ben')]);
    expect(await incidents()).toHaveLength(2);
    await ingestor.ingest([admin(10, 'ann', 'ben')]);
    const all = await incidents();
    expect(all).toHaveLength(1);
    expect(all[0].alertIds).toHaveLength(3);
    expect(await Alert.countDocuments({ incidentId: all[0].incidentId })).toBe(3);
  });

  it('caps an incident at 24 hours and links the follow-on', async () => {
    const chain = Array.from({ length: 30 }, (_, i) => key(i * 55, 'ann'));
    for (const event of chain) await ingestor.ingest([event]);
    const all = await incidents();
    expect(all.length).toBeGreaterThan(1);
    for (const i of all) expect(i.window.end - i.window.start).toBeLessThanOrEqual(86_400_000);
    expect(all[1].relatedIncidentIds).toContain(all[0].incidentId);
  });

  it('does not let a bot account glue unrelated attacks together', async () => {
    const bot = 'github-actions[bot]';
    await ingestor.ingest([
      admin(0, 'ann', 'x1'),
      admin(1, bot, 'x1b'),
      admin(2, bot, 'y1b'),
      admin(3, 'ben', 'y1'),
    ]);
    const all = await incidents();
    // The bot's two actions share only one weak key, so they stay apart too.
    expect(all).toHaveLength(4);
  });

  it('does not let a shared office address glue unrelated attacks together', async () => {
    const nat = from('198.51.100.200');
    const office = Array.from({ length: 8 }, (_, i) => ev(i, 'login_success', `staff${i}`, nat));
    await ingestor.ingest([...office, admin(10, 'ann', 'x1', nat), admin(11, 'ben', 'y1', nat)]);
    expect(await incidents()).toHaveLength(2);
  });

  it('does link by address when only a few people use it', async () => {
    const ip = from('203.0.113.7');
    await ingestor.ingest([admin(10, 'ann', 'x1', ip), admin(11, 'ben', 'y1', ip)]);
    expect(await incidents()).toHaveLength(1);
  });

  it('never opens an incident for low severity alone, but lets it join one later', async () => {
    // Build a ready baseline for ann, then a login from somewhere new (R003, severity 35).
    const history = Array.from({ length: 30 }, (_, i) =>
      ev(-14_400 + i * 450, 'login_success', 'ann', from('198.51.100.1')),
    );
    await ingestor.ingest(history);
    await ingestor.ingest([ev(0, 'login_success', 'ann', from('203.0.113.50'))]);
    expect(await Alert.countDocuments({ ruleId: 'R003' })).toBe(1);
    expect(await incidents()).toHaveLength(0);

    await ingestor.ingest([admin(20, 'ann', 'svc')]);
    const [incident] = await incidents();
    expect(incident.stages.sort()).toEqual(['initial_access', 'privilege_escalation']);
    expect(incident.eventIds).toHaveLength(2);
  });

  it('does not reopen a closed incident, but links the new one to it', async () => {
    await ingestor.ingest([key(0, 'ann')]);
    const [first] = await incidents();
    await Incident.updateOne({ incidentId: first.incidentId }, { status: 'false_positive' });
    await ingestor.ingest([admin(20, 'ann', 'svc')]);
    const all = await incidents();
    expect(all).toHaveLength(2);
    expect(all[1].relatedIncidentIds).toEqual([first.incidentId]);
  });

  it('flags new evidence on an already investigated incident', async () => {
    await ingestor.ingest([key(0, 'ann')]);
    await Incident.updateOne({}, { investigationId: 'inv-1' });
    await ingestor.ingest([admin(5, 'ann', 'svc')]);
    expect((await incidents())[0].newEvidence).toBe(true);
  });
});

describe('attack graph', () => {
  const at = (s) => new Date(T0 + s * 1000);
  const event = (i, action, extra = {}) => ({
    eventId: `e${i}`,
    timestamp: at(i),
    action,
    actor: { username: 'ann' },
    network: { srcIp: '203.0.113.1' },
    target: {},
    ...extra,
  });
  const events = [
    event(1, 'login_failed'),
    event(2, 'login_failed'),
    event(3, 'login_failed'),
    event(4, 'login_success'),
    event(5, 'permission_changed', { target: { account: 'svc', role: 'admin' } }),
  ];

  it('collapses repeats without losing ids', () => {
    const groups = groupEvents([...events].reverse());
    expect(groups.map((g) => [g.action, g.count])).toEqual([
      ['login_failed', 3],
      ['login_success', 1],
      ['permission_changed', 1],
    ]);
    expect(groups.flatMap((g) => g.eventIds)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
  });

  it('links actors, order and likely causes, with every edge pointing at a real node', () => {
    const { nodes, edges } = buildGraph(groupEvents(events));
    const ids = new Set(nodes.map((x) => x.id));
    for (const e of edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    expect(edges.filter((e) => e.type === 'causal_hint').map((e) => e.id)).toEqual([
      'causal_hint:g1>g2',
      'causal_hint:g2>g3',
    ]);
    expect(ids.has('user:svc')).toBe(true);
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
  });
});
