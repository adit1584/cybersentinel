// Loads and validates attack scenarios (spec §17.1). Used by the eval harness and synthetic stream.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { RISK_BANDS, STAGES } from '../models/constants.js';
import { eventFields } from '../pipeline/schema.js';

const root = fileURLToPath(new URL('../../../data/scenarios', import.meta.url));
export const SPLITS = ['dev', 'test'];

const scenarioEvent = z.strictObject({ id: z.string().min(1), ...eventFields });
const ids = z.array(z.string());

const scenarioSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    split: z.enum(SPLITS),
    title: z.string().min(1),
    description: z.string(),
    author: z.string().min(1),
    written_after_freeze: z.boolean(),
    baseline_events: z.array(scenarioEvent),
    events: z.array(scenarioEvent).min(1),
    ground_truth: z.strictObject({
      malicious_event_ids: ids,
      incident_groups: z.array(ids.min(1)),
      expected_stages: z.array(z.enum(STAGES)),
      expected_band: z.enum(RISK_BANDS).nullable(),
      key_facts: z.array(z.strictObject({ fact: z.string(), event_ids: ids.min(1) })),
      benign_decoys: ids,
    }),
  })
  .superRefine((s, ctx) => {
    const issue = (message) => ctx.addIssue({ code: 'custom', message });
    const all = [...s.baseline_events, ...s.events].map((e) => e.id);
    const seen = new Set();
    for (const id of all) {
      if (seen.has(id)) issue(`duplicate event id ${id}`);
      seen.add(id);
    }

    const attack = new Set(s.events.map((e) => e.id));
    const truth = s.ground_truth;
    const malicious = new Set(truth.malicious_event_ids);
    const grouped = new Set();

    for (const id of malicious) if (!attack.has(id)) issue(`malicious id ${id} not in events`);
    for (const group of truth.incident_groups) {
      for (const id of group) {
        if (!malicious.has(id)) issue(`grouped id ${id} is not marked malicious`);
        if (grouped.has(id)) issue(`id ${id} is in two incident groups`);
        grouped.add(id);
      }
    }
    for (const id of malicious) if (!grouped.has(id)) issue(`malicious id ${id} has no group`);
    for (const id of truth.benign_decoys) {
      if (!attack.has(id)) issue(`decoy ${id} not in events`);
      if (malicious.has(id)) issue(`decoy ${id} is also marked malicious`);
    }
    for (const { event_ids } of truth.key_facts) {
      for (const id of event_ids) if (!attack.has(id)) issue(`key fact cites unknown id ${id}`);
    }
  });

export function parseScenario(json) {
  const parsed = scenarioSchema.safeParse(json);
  if (!parsed.success) {
    const lines = parsed.error.issues.slice(0, 10).map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid scenario ${json?.id ?? '(no id)'}:\n  ${lines.join('\n  ')}`);
  }
  return parsed.data;
}

export async function loadScenarios(split, dir = root) {
  if (!SPLITS.includes(split)) throw new Error(`Unknown split "${split}"`);
  const folder = join(dir, split);
  const files = (await readdir(folder)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (file) => {
      const scenario = parseScenario(JSON.parse(await readFile(join(folder, file), 'utf8')));
      if (scenario.split !== split) throw new Error(`${file} says split "${scenario.split}"`);
      return scenario;
    }),
  );
}

/** Scenario event -> normalized event, as the synthetic connector emits it. */
export function toNormalized({ id, ...event }, scenarioId, idPrefix = '') {
  return {
    ...structuredClone(event),
    source: 'synthetic',
    sourceEventId: `${idPrefix}${scenarioId}:${id}`,
    scenarioId,
  };
}
