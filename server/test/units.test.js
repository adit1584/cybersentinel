import { describe, expect, it } from 'vitest';
import { github, signBody } from '../src/connectors/github.js';
import { planReplay } from '../src/connectors/syntheticStream.js';
import {
  columnsOf,
  normalizeRows,
  parseFile,
  parseTimestamp,
  suggestMapping,
} from '../src/connectors/upload.js';
import { redactDeep, redactString, truncateRaw } from '../src/pipeline/redact.js';
import { normalizedEventSchema } from '../src/pipeline/schema.js';
import { loadScenarios } from '../src/scenarios/loader.js';
import { decrypt, encrypt } from '../src/utils/crypto.js';
import { dotPath } from '../src/utils/dotPath.js';

// Assembled at run time so that no secret-shaped literal sits in the repository.
const fake = (prefix, length = 36) => prefix + 'A1b2C3d4'.repeat(8).slice(0, length);

describe('redaction', () => {
  it('masks tokens, keys, passwords and URL credentials', () => {
    const secrets = [
      fake('ghp_'),
      fake('github_pat_', 40),
      'AKIA' + 'ABCDEFGHIJKLMNOP',
      fake('gsk_', 40),
    ];
    for (const secret of secrets) {
      expect(redactString(`rotate ${secret} now`)).toBe('rotate [REDACTED] now');
    }
    expect(redactString('password=hunter2 ok')).toBe('password=[REDACTED] ok');
    expect(redactString('postgres://admin:s3cr3t@db:5432/x')).toBe(
      'postgres://[REDACTED]@db:5432/x',
    );
  });

  it('walks nested data, masks secret-named keys and keeps ordinary text', () => {
    const out = redactDeep({ a: [{ token: 'abc', note: 'token rotation planned' }] });
    expect(out).toEqual({ a: [{ token: '[REDACTED]', note: 'token rotation planned' }] });
  });

  it('survives hostile structure', () => {
    const parsed = JSON.parse('{"__proto__": {"polluted": true}}');
    expect(redactDeep(parsed).polluted).toBeUndefined();
    let deep = 'x';
    for (let i = 0; i < 5000; i += 1) deep = [deep];
    expect(() => JSON.stringify(redactDeep(deep))).not.toThrow();
  });

  it('truncates oversized raw payloads', () => {
    expect(truncateRaw({ blob: 'x'.repeat(100_000) }).truncated).toBe(true);
    expect(truncateRaw({ ok: 1 })).toEqual({ ok: 1 });
  });
});

describe('secrets at rest and path lookup', () => {
  const key = process.env.ENCRYPTION_KEY;

  it('round-trips with a fresh IV and rejects tampering', () => {
    const a = encrypt('s3cret', key);
    expect(a).not.toBe(encrypt('s3cret', key));
    expect(decrypt(a, key)).toBe('s3cret');
    const [iv, tag, data] = a.split('.');
    const flipped = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
    expect(() => decrypt([iv, tag, flipped].join('.'), key)).toThrow();
  });

  it('dot paths read own properties only', () => {
    expect(dotPath({ a: { b: [{ c: 1 }] } }, 'a.b.0.c')).toBe(1);
    expect(dotPath({}, '__proto__.constructor')).toBeUndefined();
    expect(dotPath({ a: 'x' }, 'a.length')).toBeUndefined();
  });
});

describe('github connector', () => {
  const sender = { login: 'Octo-Admin', id: 7 };
  const repository = { full_name: 'acme/infra', default_branch: 'main' };
  const normalize = (event, payload) =>
    github.normalize({ sender, repository, ...payload }, { event, delivery: 'd-1' });

  it('maps the events the rules care about into valid normalized events', () => {
    const cases = [
      [
        'member',
        { action: 'added', member: { login: 'x' }, changes: { permission: { to: 'admin' } } },
        'permission_changed',
      ],
      ['deploy_key', { action: 'created', key: { title: 'ci' } }, 'key_created'],
      ['repository', { action: 'publicized' }, 'repo_made_public'],
      ['public', {}, 'repo_made_public'],
      ['branch_protection_rule', { action: 'deleted' }, 'protection_disabled'],
      ['push', { ref: 'refs/heads/main', commits: [{ message: 'hi' }] }, 'code_push'],
    ];
    for (const [event, payload, action] of cases) {
      const [out] = normalize(event, payload);
      const parsed = normalizedEventSchema.parse(out);
      expect(parsed.action).toBe(action);
      expect(parsed.actor.username).toBe('octo-admin');
      expect(parsed.sourceEventId).toBe('d-1:0');
    }
  });

  it('uses receipt time, never the client-controlled commit time', () => {
    const received = new Date('2026-02-02T00:00:00Z');
    const [out] = github.normalize(
      { sender, repository, head_commit: { timestamp: '1999-01-01T00:00:00Z' } },
      { event: 'push', delivery: 'd', receivedAt: received },
    );
    expect(out.timestamp).toBe(received);
  });

  it('keeps only the type of a leaked secret and ignores unknown events', () => {
    const [out] = normalize('secret_scanning_alert', {
      action: 'created',
      alert: { secret_type: 'aws_key', secret: 'do-not-keep' },
    });
    expect(JSON.stringify(out)).not.toContain('do-not-keep');
    expect(normalize('star', {})).toEqual([]);
    expect(normalize('constructor', {})).toEqual([]);
  });

  it('signs bodies the way GitHub documents it', () => {
    // Test vector from GitHub's "Validating webhook deliveries" documentation.
    expect(signBody('Hello, World!', "It's a Secret to Everybody")).toBe(
      'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17',
    );
  });
});

describe('upload parsing', () => {
  const csv =
    'Time,User,Event,Source IP,note\n2026-01-01 10:00:00,Alice,Login Failed,203.0.113.5,x';

  it('suggests a mapping and normalizes rows', () => {
    const rows = parseFile(Buffer.from(csv), 'a.csv');
    const mapping = suggestMapping(columnsOf(rows));
    expect(mapping).toMatchObject({
      timestamp: 'Time',
      action: 'Event',
      'actor.username': 'User',
      'network.srcIp': 'Source IP',
    });
    const [event] = normalizeRows(rows, mapping);
    const parsed = normalizedEventSchema.parse(event);
    expect(parsed.action).toBe('login_failed');
    expect(parsed.timestamp.toISOString()).toBe('2026-01-01T10:00:00.000Z');
    expect(parsed.untrustedText).toEqual(['x']);
  });

  it('numbers identical rows so real repeats survive and re-uploads dedupe', () => {
    const rows = [{ t: '2026-01-01T00:00:00Z', a: 'login_failed' }];
    const mapping = { timestamp: 't', action: 'a' };
    const twice = normalizeRows([...rows, ...rows], mapping).map((e) => e.sourceEventId);
    expect(new Set(twice).size).toBe(2);
    expect(normalizeRows(rows, mapping)[0].sourceEventId).toBe(twice[0]);
  });

  it('rejects wrong types, binary content and bad timestamps', () => {
    expect(() => parseFile(Buffer.from('a'), 'a.exe')).toThrow(/Only/);
    expect(() => parseFile(Buffer.from([0x4d, 0x5a, 0, 1]), 'a.csv')).toThrow(/plain text/);
    expect(() => parseFile(Buffer.from('{'), 'a.json')).toThrow(/parse/);
    expect(parseTimestamp('next tuesday')).toBeUndefined();
    expect(parseTimestamp('1767225600').toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('synthetic replay plan', () => {
  it('delivers identical events at any speed; only the pacing changes', async () => {
    const [scenario] = await loadScenarios('dev');
    const options = { now: Date.parse('2026-06-01T00:00:00Z'), runId: 'r1', noise: 'low' };
    const slow = planReplay(scenario, { ...options, speed: 1 });
    const fast = planReplay(scenario, { ...options, speed: 60 });
    const events = (plan) => [...plan.history, ...plan.steps.flatMap((s) => s.events)];
    expect(events(fast)).toEqual(events(slow));
    expect(fast.steps.at(-1).atMs).toBeLessThan(slow.steps.at(-1).atMs / 50);
    // Nothing is dated in the future.
    expect(Math.max(...events(fast).map((e) => e.timestamp))).toBeLessThanOrEqual(options.now);
  });
});
