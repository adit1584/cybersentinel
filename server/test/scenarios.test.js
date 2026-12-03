import { describe, expect, it } from 'vitest';
import { loadScenarios, parseScenario, toNormalized } from '../src/scenarios/loader.js';
import { normalizedEventSchema } from '../src/pipeline/schema.js';

const raw = {
  id: 'x1',
  split: 'dev',
  title: 't',
  description: '',
  author: 'a',
  written_after_freeze: false,
  baseline_events: [],
  events: [{ id: 'e1', timestamp: '2026-01-01T00:00:00Z', action: 'login_failed' }],
  ground_truth: {
    malicious_event_ids: ['e1'],
    incident_groups: [['e1']],
    expected_stages: [],
    expected_band: null,
    key_facts: [],
    benign_decoys: [],
  },
};

describe('scenarios', () => {
  it('loads at least five valid dev scenarios, including noise-only and benign cases', async () => {
    const all = await loadScenarios('dev');
    expect(all.length).toBeGreaterThanOrEqual(5);
    expect(all.some((s) => s.ground_truth.malicious_event_ids.length === 0)).toBe(true);
    expect(all.some((s) => s.ground_truth.benign_decoys.length > 0)).toBe(true);
  });

  it('every scenario event converts to a valid normalized event', async () => {
    for (const scenario of await loadScenarios('dev')) {
      for (const event of [...scenario.baseline_events, ...scenario.events]) {
        const result = normalizedEventSchema.safeParse(toNormalized(event, scenario.id));
        expect(result.error?.issues).toBeUndefined();
      }
    }
  });

  it('rejects ground truth that points at events that do not exist', () => {
    const bad = structuredClone(raw);
    bad.ground_truth.malicious_event_ids = ['e1', 'ghost'];
    expect(() => parseScenario(bad)).toThrow(/ghost/);
  });

  it('rejects duplicate ids and malicious events without a group', () => {
    const duplicate = structuredClone(raw);
    duplicate.events.push(structuredClone(raw.events[0]));
    expect(() => parseScenario(duplicate)).toThrow(/duplicate/);

    const ungrouped = structuredClone(raw);
    ungrouped.ground_truth.incident_groups = [];
    expect(() => parseScenario(ungrouped)).toThrow(/no group/);
  });

  it('lower-cases account names and refuses invalid timestamps and IPs', () => {
    const base = { source: 'synthetic', action: 'login_failed' };
    const ok = normalizedEventSchema.parse({
      ...base,
      timestamp: '2026-01-01T10:00:00+05:30',
      actor: { username: ' Alice ' },
    });
    expect(ok.actor.username).toBe('alice');
    expect(ok.timestamp.toISOString()).toBe('2026-01-01T04:30:00.000Z');

    for (const bad of [
      { ...base, timestamp: null },
      { ...base, timestamp: 'yesterday' },
      { ...base, timestamp: '2026-01-01T00:00:00Z', network: { srcIp: 'evil' } },
    ]) {
      expect(normalizedEventSchema.safeParse(bad).success).toBe(false);
    }
  });
});
