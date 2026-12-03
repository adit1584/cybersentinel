import { describe, expect, it } from 'vitest';
import config from '../src/config/detection.json' with { type: 'json' };
import { DetectionEngine } from '../src/detection/engine.js';
import { emptyBaseline, learn } from '../src/pipeline/baseline.js';

const T0 = Date.parse('2026-01-20T10:00:00Z');
const at = (seconds) => new Date(T0 + seconds * 1000);
let counter = 0;

function ev(seconds, action, extra = {}) {
  counter += 1;
  return {
    eventId: `ev${counter}`,
    timestamp: at(seconds),
    action,
    outcome: action === 'login_failed' ? 'failure' : 'success',
    actor: { username: 'alice' },
    network: { srcIp: '198.51.100.1', geo: { country: 'IN' } },
    target: {},
    ...extra,
  };
}

/** Feed events in order and return the alerts of the last one, as {ruleId: alert}. */
function run(events, { baseline, engine = new DetectionEngine(config) } = {}) {
  let hit = { alerts: [], tags: [] };
  for (const event of events) hit = engine.process(event, baseline);
  return { ...Object.fromEntries(hit.alerts.map((a) => [a.ruleId, a])), tags: hit.tags };
}

/** A user with 30 successful events over 10 days from the home address. */
function readyBaseline() {
  const baseline = emptyBaseline('alice');
  for (let i = 0; i < 30; i += 1) {
    const event = ev(-(10 - Math.floor(i / 3)) * 86400 + i, 'data_transfer', {
      network: { srcIp: '198.51.100.1', geo: { country: 'IN' }, bytesOut: 1_000_000 },
    });
    learn(baseline, event, config, { flagged: false });
  }
  return baseline;
}

const failures = (n, step = 10, extra) =>
  Array.from({ length: n }, (_, i) => ev(i * step, 'login_failed', extra));

describe('R001 brute force', () => {
  it('fires on the 10th failure in 5 minutes, not the 9th', () => {
    expect(run(failures(9)).R001).toBeUndefined();
    const alert = run(failures(10)).R001;
    expect(alert).toMatchObject({ severity: 40, stage: 'credential_access' });
    expect(alert.eventIds).toHaveLength(10);
  });

  it('ignores failures spread wider than the window', () => {
    expect(run(failures(10, 40)).R001).toBeUndefined();
  });

  it('catches password spraying from one address across many users', () => {
    const spray = Array.from({ length: 10 }, (_, i) =>
      ev(i, 'login_failed', { actor: { username: `user${i}` } }),
    );
    expect(run(spray).R001.entities.users).toHaveLength(10);
  });

  it('extends one alert instead of raising one per failure', () => {
    const engine = new DetectionEngine(config);
    const ids = new Set();
    for (const event of failures(15)) {
      for (const alert of engine.process(event).alerts) ids.add(alert.alertId);
    }
    expect(ids.size).toBe(1);
  });
});

describe('R002 success after failures', () => {
  it('needs 5 failures', () => {
    expect(run([...failures(4), ev(60, 'login_success')]).R002).toBeUndefined();
    const alert = run([...failures(5), ev(60, 'login_success')]).R002;
    expect(alert.severity).toBe(70);
    expect(alert.eventIds).toHaveLength(6);
  });

  it('forgets failures older than 10 minutes', () => {
    expect(run([...failures(5), ev(700, 'login_success')]).R002).toBeUndefined();
  });

  it('uses event time, so late-arriving older events are placed correctly', () => {
    // Five failures arrive in reverse order, all before the success in event time.
    const late = failures(5).reverse();
    expect(run([...late, ev(60, 'login_success')]).R002).toBeDefined();
    // Failures that happened AFTER the success must not count towards it.
    const after = failures(5).map((e) => ({ ...e, timestamp: at(120) }));
    expect(run([...after, ev(60, 'login_success')]).R002).toBeUndefined();
  });
});

describe('R003 new address and baseline gating', () => {
  const abroad = { network: { srcIp: '203.0.113.9', geo: { country: 'RO' } } };

  it('does not fire on a cold baseline, but tags the event', () => {
    const result = run([ev(0, 'login_success', abroad)], { baseline: emptyBaseline('alice') });
    expect(result.R003).toBeUndefined();
    expect(result.tags).toContain('baseline_cold');
  });

  it('fires for a new address once the baseline is ready, and stays quiet at home', () => {
    const baseline = readyBaseline();
    expect(baseline.baselineReady).toBe(true);
    expect(run([ev(0, 'login_success', abroad)], { baseline }).R003.severity).toBe(35);
    expect(run([ev(0, 'login_success')], { baseline }).R003).toBeUndefined();
  });

  it('never learns an address from failed logins or flagged events', () => {
    const baseline = readyBaseline();
    learn(baseline, ev(0, 'login_failed', abroad), config, { flagged: false });
    learn(baseline, ev(1, 'login_success', abroad), config, { flagged: true });
    expect(baseline.knownIps).toEqual(['198.51.100.1']);
  });
});

describe('R004 and R005 privileged accounts', () => {
  const admin = { target: { account: 'svc', role: 'admin' } };

  it('fire only for admin roles', () => {
    expect(run([ev(0, 'user_created', admin)]).R004.stage).toBe('persistence');
    expect(run([ev(0, 'permission_changed', admin)]).R005.stage).toBe('privilege_escalation');
    const reader = { target: { account: 'svc', role: 'read' } };
    expect(run([ev(0, 'user_created', reader)]).R004).toBeUndefined();
    expect(run([ev(0, 'permission_changed', reader)]).R005).toBeUndefined();
  });
});

describe('R006 sensitive access after a suspicious login', () => {
  const secret = { target: { path: 'secrets/prod.env', sensitive: true } };
  const takeover = [...failures(5), ev(60, 'login_success')];

  it('fires within 15 minutes and cites the login as evidence', () => {
    const access = ev(300, 'resource_access', secret);
    const alert = run([...takeover, access]).R006;
    expect(alert.eventIds).toContain(takeover.at(-1).eventId);
    expect(alert.eventIds).toContain(access.eventId);
  });

  it('is quiet without a suspicious login or after the window', () => {
    expect(run([ev(0, 'resource_access', secret)]).R006).toBeUndefined();
    expect(run([...takeover, ev(1200, 'resource_access', secret)]).R006).toBeUndefined();
  });
});

describe('R007 unusual transfer', () => {
  const send = (bytesOut) => ev(0, 'data_transfer', { network: { bytesOut } });

  it('fires above 100 MB with no baseline at all', () => {
    expect(run([send(100_000_000)]).R007).toBeUndefined();
    expect(run([send(100_000_001)]).R007).toBeDefined();
  });

  it('fires above 5x a ready baseline, but not for tiny transfers', () => {
    const baseline = readyBaseline(); // average 1 MB
    expect(run([send(6_000_000)], { baseline }).R007).toBeDefined();
    expect(run([send(4_900_000)], { baseline }).R007).toBeUndefined();
  });
});

describe('R008 key or token created', () => {
  it('is severity 50 alone and 75 after a suspicious login', () => {
    expect(run([ev(0, 'key_created')]).R008.severity).toBe(50);
    const after = run([...failures(5), ev(60, 'login_success'), ev(600, 'token_created')]);
    expect(after.R008.severity).toBe(75);
  });
});

describe('floods', () => {
  it('stays fast and keeps every failed login in one alert', () => {
    const engine = new DetectionEngine(config);
    const alerts = new Set();
    let writtenBack = 0;
    const started = performance.now();
    for (let i = 0; i < 20_000; i += 1) {
      for (const change of engine.process(ev(i * 0.01, 'login_failed')).changes) {
        alerts.add(change.alert);
        writtenBack += change.eventIds.length;
      }
    }
    expect(performance.now() - started).toBeLessThan(15_000);
    expect(alerts.size).toBe(1);
    expect([...alerts][0].eventIds).toHaveLength(20_000);
    // Each event is written back once, not once per later event.
    expect(writtenBack).toBe(20_000);
  });
});

describe('R009 to R012', () => {
  it('R009 flags public repositories and disabled protection with the right stage', () => {
    expect(run([ev(0, 'repo_made_public')]).R009).toMatchObject({
      severity: 60,
      stage: 'exfiltration',
    });
    expect(run([ev(0, 'protection_disabled')]).R009.stage).toBe('defense_evasion');
  });

  it('R010 flags a known bad address, staged by what it did', () => {
    const alert = run([ev(0, 'data_transfer', { tags: ['known_bad_ip'] })]).R010;
    expect(alert).toMatchObject({ severity: 85, stage: 'exfiltration' });
    expect(run([ev(0, 'code_push')]).R010).toBeUndefined();
  });

  it('R011 flags hours the user has never been active near, only with a ready baseline', () => {
    const baseline = readyBaseline(); // all history at 10:00 UTC
    expect(run([ev(12 * 3600, 'code_push')], { baseline }).R011.severity).toBe(25);
    expect(run([ev(3600, 'code_push')], { baseline }).R011).toBeUndefined();
    expect(
      run([ev(12 * 3600, 'code_push')], { baseline: emptyBaseline('alice') }).R011,
    ).toBeUndefined();
  });

  it('R012 flags travel faster than a flight, not a nearby or slow change', () => {
    const baseline = { ...emptyBaseline('alice'), lastGeo: { lat: 19, lon: 72.8, at: at(0) } };
    const login = (seconds, lat, lon) =>
      ev(seconds, 'login_success', { network: { srcIp: '1.1.1.1', geo: { lat, lon } } });
    expect(run([login(3600, 51.5, 0)], { baseline }).R012.severity).toBe(75);
    expect(run([login(48 * 3600, 51.5, 0)], { baseline }).R012).toBeUndefined();
    expect(run([login(60, 18.5, 73.8)], { baseline }).R012).toBeUndefined();
  });
});
