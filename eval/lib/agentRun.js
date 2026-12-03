// Run one scenario under one condition (spec §17.3):
//   B0 raw events -> one prompt          B1 same alerts and incident grouping -> one prompt
//   A1 agent workflow, no verification   A2 the production workflow
import { z } from 'zod';
import {
  takeoverSigns,
  addChunks,
  buildCatalogue,
  documentBlock,
  eventBlock,
  resolve,
} from '../../server/src/agents/evidence.js';
import { investigate } from '../../server/src/agents/investigate.js';
import { alertSummary } from '../../server/src/agents/nodes.js';
import { commonRules, PROMPT_VERSION } from '../../server/src/agents/prompts.js';
import { groupEvents } from '../../server/src/correlation/graphBuilder.js';
import { Alert } from '../../server/src/models/Alert.js';
import { STAGES } from '../../server/src/models/constants.js';
import { Entity } from '../../server/src/models/Entity.js';
import { Event } from '../../server/src/models/Event.js';
import { Incident } from '../../server/src/models/Incident.js';
import { Investigation } from '../../server/src/models/Investigation.js';
import { Ingestor } from '../../server/src/pipeline/ingest.js';
import { toNormalized } from '../../server/src/scenarios/loader.js';

export const CONDITIONS = ['B0', 'B1', 'A1', 'A2'];
const B0_MAX_LINES = 35;

/** The model could not be used (quota, network). Nothing is saved, so the run can be resumed. */
export class ModelUnavailable extends Error {}
const UNAVAILABLE = /Model API (429|401|403|5\d\d)|rate.?limit|Could not reach|timed out/i;

const singleSchema = z.object({
  findings: z
    .array(
      z.object({
        claim: z.string(),
        evidence: z
          .array(z.string().transform((v) => v.replace(/[[\]\s]/g, '').toUpperCase()))
          .default([]),
      }),
    )
    .default([])
    .transform((v) => v.slice(0, 15)),
  narrative: z.string().default(''),
  gaps: z.array(z.string()).default([]),
  stages: z.array(z.string()).default([]),
});

// Same shared rules as the agents get, so the baseline is not handicapped.
const SINGLE_TASK = `Investigate this security data on your own.
- "findings": up to 12 factual claims about what happened and what it means, each citing evidence labels.
- "narrative": the sequence of events, under 120 words.
- "gaps": what the evidence does not show.
- "stages": which of these the activity reached: ${STAGES.join(', ')}. Empty if it is not an attack.

JSON shape: {"findings": [{"claim": "...", "evidence": ["E1"]}], "narrative": "...", "gaps": ["..."], "stages": []}`;

/** Wrap the client so tokens and prompts are counted the same way in every condition. */
export function metered(llm) {
  const meter = { tokensIn: 0, tokensOut: 0, prompts: [] };
  return {
    meter,
    configured: llm.configured,
    model: llm.model,
    async json(request) {
      meter.prompts.push(request.user);
      const reply = await llm.json(request);
      meter.tokensIn += reply.tokensIn ?? 0;
      meter.tokensOut += reply.tokensOut ?? 0;
      return reply;
    },
  };
}

function toClaim(finding, catalogue, scenarioIdOf, extra) {
  const items = finding.cited.map((l) => catalogue.get(l)).filter(Boolean);
  return {
    claim: finding.claim,
    cited: finding.cited,
    unknownRefs: finding.unknown ?? [],
    eventIds: [
      ...new Set(items.flatMap((i) => (i.eventIds ?? []).map((id) => scenarioIdOf.get(id) ?? id))),
    ],
    evidence: items.map((i) => i.line),
    ...extra,
  };
}

const legendOf = (alerts) => [...new Set(alerts.map((a) => `${a.ruleId} = ${a.ruleName}`))].sort();

async function scenarioIds(scenarioId) {
  const events = await Event.find({}, { eventId: 1, sourceEventId: 1 }).lean();
  return new Map(events.map((e) => [e.eventId, e.sourceEventId.slice(scenarioId.length + 1)]));
}

async function single(llm, user) {
  try {
    return (
      await llm.json({ system: `${commonRules}\n${SINGLE_TASK}`, user, schema: singleSchema })
    ).data;
  } catch (err) {
    if (UNAVAILABLE.test(`${err.code} ${err.message}`)) throw new ModelUnavailable(err.message);
    throw err;
  }
}

function addSingle(out, reply, catalogue, ids) {
  for (const f of reply.findings) {
    const resolved = resolve(catalogue, f.evidence);
    out.claims.push(
      toClaim({ claim: f.claim, ...resolved }, catalogue.items, ids, { delivered: true }),
    );
  }
  out.narrative.push(reply.narrative);
  out.gaps.push(...reply.gaps);
  out.stages.push(...reply.stages.filter((s) => STAGES.includes(s)));
}

async function runB0(out, llm, ids) {
  const events = await Event.find({}, { raw: 0 }).sort({ timestamp: -1 }).lean();
  // The most recent events that fit; what was left out is recorded.
  let count = 0;
  while (count < events.length && groupEvents(events.slice(0, count + 1)).length <= B0_MAX_LINES) {
    count += 1;
  }
  const catalogue = buildCatalogue(events.slice(0, count), []);
  out.truncatedEvents = events.length - count;
  addSingle(out, await single(llm, eventBlock(catalogue)), catalogue, ids);
}

async function runB1(out, llm, ids, incidents, knowledge) {
  for (const incident of incidents) {
    const alerts = await Alert.find({ incidentId: incident.incidentId })
      .sort({ 'window.start': 1 })
      .lean();
    const events = await Event.find({ eventId: { $in: incident.eventIds } }, { raw: 0 }).lean();
    const baselines = await Entity.find({
      type: 'user',
      key: { $in: incident.entities.users },
    }).lean();
    const catalogue = buildCatalogue(events, alerts, { baselines });
    if (knowledge && (await knowledge.available())) {
      addChunks(
        catalogue,
        await knowledge.retrieve([...new Set(alerts.map((a) => a.ruleName))].slice(0, 6)),
      );
    }
    const hasDocs = [...catalogue.items.values()].some((i) => i.kind === 'chunk');
    const user = `Alerts:\n${alertSummary({ alerts })}\n${eventBlock(catalogue)}${hasDocs ? `\n${documentBlock(catalogue)}` : ''}`;
    addSingle(out, await single(llm, user), catalogue, ids);
    out.legend.push(...legendOf(alerts));
    out.takeoverSigns ||= takeoverSigns(alerts);
  }
}

async function runAgents(out, llm, ids, incidents, knowledge, verify) {
  for (const incident of incidents) {
    const { investigationId } = await Investigation.create({
      incidentId: incident.incidentId,
      condition: out.condition,
    });
    await investigate(investigationId, { llm, knowledge, verify });
    const result = await Investigation.findOne({ investigationId }).lean();
    const failed = result.agentRuns.find((r) => r.error && UNAVAILABLE.test(r.error));
    if (failed) throw new ModelUnavailable(failed.error);
    out.errors.push(
      ...result.agentRuns.filter((r) => r.error).map((r) => `${r.agent}: ${r.error}`),
    );

    const catalogue = new Map(result.evidence.map((e) => [e.alias, e]));
    for (const f of result.findings) {
      out.claims.push(
        toClaim(f, catalogue, ids, { delivered: f.status === 'verified', status: f.status }),
      );
    }
    out.narrative.push(result.narrative ?? '');
    out.gaps.push(...(result.gaps ?? []));
    out.assessment.push(result.assessment?.justification ?? '');
    out.stages.push(...incident.stages);
    out.legend.push(...legendOf(await Alert.find({ incidentId: incident.incidentId }).lean()));
    const planning = result.agentRuns.find((r) => r.agent === 'responsePlanning');
    out.actions.push(...(planning?.output?.proposed ?? []));
    out.discardedActions.push(...(planning?.output?.discarded ?? []));
  }
}

/**
 * The database must be empty apart from the runbooks. Replays the scenario, then runs the
 * condition. Returns a plain record that the judge and summary scripts read.
 */
export async function runScenario(scenario, condition, { llm, knowledge }) {
  if (!CONDITIONS.includes(condition)) throw new Error(`Unknown condition ${condition}`);
  const ingestor = new Ingestor();
  await ingestor.ingest(
    [...scenario.baseline_events, ...scenario.events]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((e) => toNormalized(e, scenario.id)),
  );
  const ids = await scenarioIds(scenario.id);
  const all = await Incident.find().sort({ 'window.start': 1 }).lean();
  // The same incidents are investigated in B1, A1 and A2.
  const incidents = all.filter((i) => i.eligible);
  const out = {
    scenarioId: scenario.id,
    split: scenario.split,
    condition,
    promptVersion: PROMPT_VERSION,
    incidents: condition === 'B0' ? null : incidents.length,
    riskBand: [...all].sort((a, b) => b.riskScore - a.riskScore)[0]?.riskBand ?? null,
    claims: [],
    narrative: [],
    gaps: [],
    assessment: [],
    stages: [],
    actions: [],
    discardedActions: [],
    legend: [],
    errors: [],
  };

  const client = metered(llm);
  const started = Date.now();
  if (condition === 'B0') await runB0(out, client, ids);
  else if (condition === 'B1') await runB1(out, client, ids, incidents, knowledge);
  else await runAgents(out, client, ids, incidents, knowledge, condition === 'A2');

  out.latencyMs = Date.now() - started;
  out.tokensIn = client.meter.tokensIn;
  out.tokensOut = client.meter.tokensOut;
  out.stages = [...new Set(out.stages)];
  out.legend = [...new Set(out.legend)];
  if (condition === 'B0') out.riskBand = null;
  return { record: out, prompts: client.meter.prompts };
}
