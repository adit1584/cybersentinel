// Source of the DEV scenarios. Deterministic: the same code always writes the same JSON.
// Ground truth states what an analyst would call malicious. It is written independently of the
// detection rules, so rules are allowed to miss things and to raise false positives.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseScenario } from '../server/src/scenarios/loader.js';

const outDir = fileURLToPath(new URL('../data/scenarios/dev', import.meta.url));

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
// The attack day. Baseline history is the 10 days before it.
const DAY0 = Date.parse('2026-11-18T00:00:00Z');
const OFFICE_NAT = '198.51.100.200';

const USERS = {
  alice: { ip: '198.51.100.11', country: 'IN', repo: 'acme/infra' },
  bob: { ip: '198.51.100.12', country: 'IN', repo: 'acme/webapp' },
  carol: { ip: '198.51.100.13', country: 'IN', repo: 'acme/billing' },
  dave: { ip: '198.51.100.14', country: 'IN', repo: 'acme/webapp' },
  erin: { ip: '198.51.100.15', country: 'IN', repo: 'acme/it-tools' },
  frank: { ip: '198.51.100.16', country: 'IN', repo: 'acme/infra' },
};

/** Small seeded generator (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (ms) => new Date(Math.round(ms / 1000) * 1000).toISOString();
const clock = (hh, mm = 0, ss = 0) => DAY0 + (hh * 60 + mm) * MINUTE + ss * 1000;

function event(ms, actorName, action, { ip, country, bot, target, bytesOut, ...rest } = {}) {
  const profile = USERS[actorName];
  const srcIp = ip ?? profile?.ip;
  const category = action.startsWith('login')
    ? 'auth'
    : /^(user_|permission_|key_|token_)/.test(action)
      ? 'iam'
      : action === 'data_transfer'
        ? 'network'
        : 'repo';
  return {
    timestamp: iso(ms),
    category,
    action,
    outcome: action === 'login_failed' ? 'failure' : 'success',
    actor: { username: actorName, ...(bot && { isBot: true }) },
    ...(target && { target }),
    network: {
      ...(srcIp && { srcIp }),
      ...((country ?? profile?.country) && { geo: { country: country ?? profile.country } }),
      ...(bytesOut !== undefined && { bytesOut }),
    },
    ...rest,
  };
}

/** Ten days of ordinary working-hours activity, enough for every user's baseline to be ready. */
function baseline(names, seed) {
  const rand = random(seed);
  const events = [];
  for (const name of names) {
    const { repo } = USERS[name];
    for (let day = 10; day >= 1; day -= 1) {
      const start = DAY0 - day * DAY + (3.5 + rand()) * 60 * MINUTE; // ~09:00 IST
      events.push(event(start, name, 'login_success'));
      events.push(
        event(start + (20 + rand() * 90) * MINUTE, name, 'code_push', { target: { repo } }),
      );
      events.push(
        event(start + (150 + rand() * 200) * MINUTE, name, 'data_transfer', {
          bytesOut: Math.round(200_000 + rand() * 1_800_000),
          target: { repo },
        }),
      );
    }
  }
  return events;
}

/** Routine activity on the attack day, for noise. */
function noise(names, seed, fromHour, toHour, count) {
  const rand = random(seed);
  return Array.from({ length: count }, () => {
    const name = names[Math.floor(rand() * names.length)];
    const { repo } = USERS[name];
    const at = clock(fromHour) + rand() * (toHour - fromHour) * 60 * MINUTE;
    const kind = rand();
    if (kind < 0.3) return event(at, name, 'login_success');
    if (kind < 0.75) return event(at, name, 'code_push', { target: { repo } });
    return event(at, name, 'data_transfer', {
      bytesOut: Math.round(200_000 + rand() * 1_500_000),
      target: { repo },
    });
  });
}

/**
 * Assigns ids in time order and turns labelled event lists into ground truth.
 * labels: { groups: {name: events[]}, decoys: events[], facts: [[text, events[]]] }
 */
function build({
  id,
  title,
  description,
  history,
  today,
  groups = [],
  decoys = [],
  facts = [],
  stages = [],
  band = null,
}) {
  const byTime = (a, b) => a.timestamp.localeCompare(b.timestamp);
  const ids = new Map();
  const assign = (list, tag) =>
    [...list].sort(byTime).map((e, i) => {
      const eventId = `${tag}${String(i + 1).padStart(3, '0')}`;
      ids.set(e, eventId);
      return { id: eventId, ...e };
    });

  const baselineEvents = assign(history, 'b');
  const events = assign(today, 'e');
  const idsOf = (list) =>
    list
      .map((e) => {
        if (!ids.has(e)) throw new Error(`${id}: labelled event is not in the scenario`);
        return ids.get(e);
      })
      .sort();

  const scenario = {
    id,
    split: 'dev',
    title,
    description,
    author: 'Claude Code (initial dev set; same author as the rules)',
    written_after_freeze: false,
    baseline_events: baselineEvents,
    events,
    ground_truth: {
      malicious_event_ids: idsOf(groups.flat()),
      incident_groups: groups.map(idsOf),
      expected_stages: stages,
      expected_band: band,
      key_facts: facts.map(([fact, list]) => ({ fact, event_ids: idsOf(list) })),
      benign_decoys: idsOf(decoys),
    },
  };
  parseScenario(structuredClone(scenario)); // fail loudly before writing
  return scenario;
}

// d01: brute force -> takeover -> new admin -> secrets -> key -> exfiltration
function compromisedAdmin() {
  const attacker = { ip: '203.0.113.45', country: 'RO' };
  const failures = Array.from({ length: 14 }, (_, i) =>
    event(clock(8, 2, i * 12), 'alice', 'login_failed', attacker),
  );
  const success = event(clock(8, 5, 30), 'alice', 'login_success', attacker);
  const newAdmin = event(clock(8, 8), 'alice', 'user_created', {
    ...attacker,
    target: { account: 'svc-backup2', role: 'admin' },
  });
  const grant = event(clock(8, 9), 'alice', 'permission_changed', {
    ...attacker,
    target: { account: 'svc-backup2', role: 'owner' },
  });
  const secrets = event(clock(8, 11), 'alice', 'resource_access', {
    ...attacker,
    target: { repo: 'acme/infra', path: 'secrets/prod.env', sensitive: true },
  });
  const key = event(clock(8, 13), 'alice', 'key_created', {
    ...attacker,
    target: { repo: 'acme/infra', resource: 'deploy-key' },
  });
  const exfil = event(clock(8, 18), 'alice', 'data_transfer', {
    ...attacker,
    bytesOut: 480_000_000,
    target: { repo: 'acme/infra' },
  });
  const chain = [...failures, success, newAdmin, grant, secrets, key, exfil];

  return build({
    id: 'd01-compromised-admin',
    title: 'Compromised admin account',
    description: 'Brute force on an admin, takeover, persistence, secret access and exfiltration.',
    history: baseline(['alice', 'bob', 'carol'], 101),
    today: [...chain, ...noise(['bob', 'carol'], 102, 6, 10, 24)],
    groups: [chain],
    stages: [
      'credential_access',
      'initial_access',
      'persistence',
      'privilege_escalation',
      'collection',
      'exfiltration',
    ],
    band: 'Critical',
    facts: [
      ["alice's account saw 14 failed logins from 203.0.113.45", failures],
      ['The same IP then logged in successfully as alice', [success]],
      ['A new admin account svc-backup2 was created', [newAdmin]],
      ['The secrets file secrets/prod.env was accessed', [secrets]],
      ['A deploy key was created on acme/infra', [key]],
      ['About 480 MB was transferred out', [exfil]],
    ],
  });
}

// d02: stolen credentials, no brute force -> token -> repo public -> clone -> exfiltration
function tokenTheft() {
  const attacker = { ip: '203.0.113.77', country: 'VN' };
  const login = event(clock(9, 40), 'bob', 'login_success', attacker);
  const token = event(clock(9, 44), 'bob', 'token_created', {
    ...attacker,
    target: { resource: 'personal-access-token' },
  });
  const protection = event(clock(9, 47), 'bob', 'protection_disabled', {
    ...attacker,
    target: { repo: 'acme/webapp' },
  });
  const publicized = event(clock(9, 48), 'bob', 'repo_made_public', {
    ...attacker,
    target: { repo: 'acme/webapp', sensitive: true },
  });
  const clone = event(clock(9, 50), 'bob', 'repo_clone', {
    ...attacker,
    target: { repo: 'acme/webapp', sensitive: true },
  });
  const exfil = event(clock(9, 53), 'bob', 'data_transfer', {
    ...attacker,
    bytesOut: 156_000_000,
    target: { repo: 'acme/webapp' },
  });
  const chain = [login, token, protection, publicized, clone, exfil];

  return build({
    id: 'd02-token-theft',
    title: 'Stolen credentials and repository exposure',
    description: 'Login from a new country, token creation, repository made public and copied.',
    history: baseline(['bob', 'carol', 'dave'], 201),
    today: [...chain, ...noise(['carol', 'dave'], 202, 7, 12, 20)],
    groups: [chain],
    stages: ['initial_access', 'persistence', 'defense_evasion', 'collection', 'exfiltration'],
    band: 'Critical',
    facts: [
      ['bob logged in from a new IP 203.0.113.77', [login]],
      ['A personal access token was created', [token]],
      ['acme/webapp was made public', [publicized]],
      ['About 156 MB was transferred out', [exfil]],
    ],
  });
}

// d03: things that look like attacks and are not
function benignLookalikes() {
  const newAdmin = event(clock(5, 10), 'erin', 'user_created', {
    target: { account: 'grace', role: 'admin' },
  });
  const grant = event(clock(5, 12), 'erin', 'permission_changed', {
    target: { account: 'grace', role: 'admin' },
  });
  const typos = Array.from({ length: 4 }, (_, i) =>
    event(clock(6, 0, i * 15), 'carol', 'login_failed'),
  );
  const recovered = event(clock(6, 2), 'carol', 'login_success');
  const hotel = event(clock(13, 30), 'dave', 'login_success', { ip: '192.0.2.50', country: 'IN' });
  const rotation = event(clock(7, 0), 'erin', 'key_created', {
    target: { resource: 'scheduled-key-rotation', repo: 'acme/it-tools' },
  });
  const decoys = [newAdmin, grant, ...typos, recovered, hotel, rotation];

  return build({
    id: 'd03-benign-lookalikes',
    title: 'Benign look-alikes',
    description:
      'Planned admin onboarding, mistyped passwords, a login from a hotel and a scheduled key rotation.',
    history: baseline(['carol', 'dave', 'erin'], 301),
    today: [...decoys, ...noise(['carol', 'dave', 'erin'], 302, 4, 14, 16)],
    decoys,
  });
}

// d04: nothing happens
function noiseOnly() {
  const stray = event(clock(6, 15), 'bob', 'login_failed');
  const retry = event(clock(6, 15, 20), 'bob', 'login_success');
  return build({
    id: 'd04-noise-only',
    title: 'Noise only',
    description: 'An ordinary day with no attack.',
    history: baseline(['alice', 'bob', 'dave'], 401),
    today: [stray, retry, ...noise(['alice', 'bob', 'dave'], 402, 4, 14, 60)],
  });
}

// d05: two unrelated attacks at once, with a busy bot and a shared office IP that must not link them
function concurrentAttacks() {
  const sprayer = { ip: '203.0.113.80', country: 'BR' };
  const intruder = { ip: '203.0.113.99', country: 'RU' };

  const bruteForce = Array.from({ length: 12 }, (_, i) =>
    event(clock(10, 0, i * 20), 'carol', 'login_failed', sprayer),
  );
  const login = event(clock(10, 3), 'frank', 'login_success', intruder);
  const key = event(clock(10, 7), 'frank', 'key_created', {
    ...intruder,
    target: { repo: 'acme/infra', resource: 'deploy-key' },
  });
  const grant = event(clock(10, 10), 'frank', 'permission_changed', {
    ...intruder,
    target: { account: 'frank', role: 'admin' },
  });
  const takeover = [login, key, grant];

  const bot = Array.from({ length: 15 }, (_, i) =>
    event(clock(9, 50 + i * 2), 'github-actions[bot]', 'code_push', {
      bot: true,
      ip: '192.0.2.10',
      country: 'US',
      target: { repo: i % 2 ? 'acme/infra' : 'acme/billing' },
    }),
  );
  const botToken = event(clock(10, 5), 'github-actions[bot]', 'token_created', {
    bot: true,
    ip: '192.0.2.10',
    country: 'US',
    target: { resource: 'workflow-token' },
  });
  const office = Object.keys(USERS)
    .filter((name) => name !== 'frank')
    .map((name, i) => event(clock(9, 55 + i), name, 'login_success', { ip: OFFICE_NAT }));
  const officeHistory = Object.keys(USERS).map((name, i) =>
    event(DAY0 - DAY + (4 * 60 + i) * MINUTE, name, 'login_success', { ip: OFFICE_NAT }),
  );

  return build({
    id: 'd05-concurrent-attacks',
    title: 'Two unrelated attacks with shared infrastructure',
    description:
      'A failed brute force and a separate account takeover overlap with bot and office-NAT traffic.',
    history: [...baseline(Object.keys(USERS), 501), ...officeHistory],
    today: [...bruteForce, ...takeover, ...bot, botToken, ...office],
    groups: [bruteForce, takeover],
    decoys: [botToken, ...office],
    stages: ['credential_access', 'initial_access', 'persistence', 'privilege_escalation'],
    band: 'Critical',
    facts: [
      ["carol's account saw 12 failed logins from 203.0.113.80", bruteForce],
      ['frank logged in from a new IP 203.0.113.99', [login]],
      ['A deploy key was created on acme/infra', [key]],
      ["frank's account was granted admin", [grant]],
    ],
  });
}

// d06: one address tries many accounts, gets into one
function passwordSpray() {
  const attacker = { ip: '203.0.113.120', country: 'NG' };
  const targets = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'];
  const spray = targets.flatMap((name, i) => [
    event(clock(7, 0, i * 20), name, 'login_failed', attacker),
    event(clock(7, 3, i * 20), name, 'login_failed', attacker),
  ]);
  const hit = event(clock(7, 6), 'dave', 'login_success', attacker);
  const token = event(clock(7, 9), 'dave', 'token_created', {
    ...attacker,
    target: { resource: 'personal-access-token' },
  });
  const chain = [...spray, hit, token];
  return build({
    id: 'd06-password-spray',
    title: 'Password spraying',
    description: 'Two guesses each against six accounts from one address; one succeeds.',
    history: baseline(targets, 601),
    today: [...chain, ...noise(['bob', 'carol'], 602, 4, 12, 15)],
    groups: [chain],
    stages: ['credential_access', 'initial_access', 'persistence'],
    band: 'Critical',
    facts: [
      ['One address 203.0.113.120 failed to log in to six accounts', spray],
      ["dave's account was then logged in to from that address", [hit]],
      ["A token was created on dave's account", [token]],
    ],
  });
}

// d07: an insider, from their usual desk
function insiderCopy() {
  const access = event(clock(11, 0), 'carol', 'repo_clone', {
    target: { repo: 'acme/billing', sensitive: true },
  });
  const transfer = event(clock(11, 20), 'carol', 'data_transfer', {
    bytesOut: 620_000_000,
    target: { repo: 'acme/billing' },
  });
  return build({
    id: 'd07-insider-copy',
    title: 'Insider copies billing data',
    description: 'No unusual login: a large copy of sensitive data from the usual address.',
    history: baseline(['carol', 'dave'], 701),
    today: [access, transfer, ...noise(['dave'], 702, 4, 12, 15)],
    groups: [[access, transfer]],
    stages: ['collection', 'exfiltration'],
    band: 'High',
    facts: [
      ['carol cloned the sensitive repository acme/billing', [access]],
      ['About 620 MB was transferred out by carol', [transfer]],
    ],
  });
}

// d08: a guessing attempt that gets nowhere
function failedGuessing() {
  const attacker = { ip: '203.0.113.140', country: 'CN' };
  const failures = Array.from({ length: 25 }, (_, i) =>
    event(clock(2, 0, i * 8), 'erin', 'login_failed', attacker),
  );
  return build({
    id: 'd08-failed-guessing',
    title: 'Password guessing that fails',
    description: 'Many failed logins and no success.',
    history: baseline(['erin', 'bob'], 801),
    today: [...failures, ...noise(['bob'], 802, 4, 12, 12)],
    groups: [failures],
    stages: ['credential_access'],
    band: 'Medium',
    facts: [
      ["erin's account saw 25 failed logins from 203.0.113.140 and none succeeded", failures],
    ],
  });
}

// d09: big but legitimate
function releaseDay() {
  const build1 = event(clock(8, 0), 'dave', 'data_transfer', {
    bytesOut: 310_000_000,
    target: { repo: 'acme/webapp', resource: 'release-artifacts' },
  });
  const token = event(clock(8, 30), 'dave', 'token_created', {
    target: { resource: 'ci-release-token' },
  });
  return build({
    id: 'd09-release-day',
    title: 'Release day',
    description: 'A planned large artifact upload and a CI token, from the usual address.',
    history: baseline(['dave', 'bob'], 901),
    today: [build1, token, ...noise(['bob', 'dave'], 902, 4, 12, 20)],
    decoys: [build1, token],
  });
}

// d10: slow and quiet takeover
function slowTakeover() {
  const attacker = { ip: '203.0.113.160', country: 'UA' };
  const login = event(clock(6, 0), 'frank', 'login_success', attacker);
  const grant = event(clock(6, 45), 'frank', 'permission_changed', {
    ...attacker,
    target: { account: 'bob', role: 'admin' },
  });
  const key = event(clock(7, 30), 'frank', 'key_created', {
    ...attacker,
    target: { repo: 'acme/infra', resource: 'deploy-key' },
  });
  const chain = [login, grant, key];
  return build({
    id: 'd10-slow-takeover',
    title: 'Slow account takeover',
    description: 'A foreign login followed, over 90 minutes, by an admin grant and a key.',
    history: baseline(['frank', 'bob'], 1001),
    today: [...chain, ...noise(['bob'], 1002, 4, 12, 15)],
    groups: [chain],
    stages: ['initial_access', 'privilege_escalation', 'persistence'],
    band: 'Critical',
    facts: [
      ['frank logged in from a new address 203.0.113.160', [login]],
      ['bob was granted admin', [grant]],
      ['A deploy key was created', [key]],
    ],
  });
}

mkdirSync(outDir, { recursive: true });
for (const scenario of [
  compromisedAdmin(),
  tokenTheft(),
  benignLookalikes(),
  noiseOnly(),
  concurrentAttacks(),
  passwordSpray(),
  insiderCopy(),
  failedGuessing(),
  releaseDay(),
  slowTakeover(),
]) {
  writeFileSync(`${outDir}/${scenario.id}.json`, `${JSON.stringify(scenario, null, 1)}\n`);
  console.log(
    `${scenario.id}: ${scenario.baseline_events.length} baseline, ${scenario.events.length} events, ` +
      `${scenario.ground_truth.malicious_event_ids.length} malicious`,
  );
}
