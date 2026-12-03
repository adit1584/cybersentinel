// Run one queued investigation from start to finish.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildGraph as buildAttackGraph, groupEvents } from '../correlation/graphBuilder.js';
import { Action } from '../models/Action.js';
import { Alert } from '../models/Alert.js';
import { Entity } from '../models/Entity.js';
import { Event } from '../models/Event.js';
import { Incident } from '../models/Incident.js';
import { Investigation } from '../models/Investigation.js';
import { buildCatalogue } from './evidence.js';
import { buildGraph } from './graph.js';
import { PROMPT_VERSION } from './prompts.js';

const MAX_EVENTS = 5000;

function currentCommit() {
  try {
    const cwd = fileURLToPath(new URL('../..', import.meta.url));
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}
const gitCommit = currentCommit();

export async function investigate(investigationId, { llm, knowledge, emit, verify = true }) {
  const investigation = await Investigation.findOne({ investigationId }).lean();
  const incident = await Incident.findOne({ incidentId: investigation.incidentId }).lean();
  if (!incident) throw new Error('The incident no longer exists');
  const { incidentId } = incident;

  await Investigation.updateOne(
    { investigationId },
    {
      status: 'running',
      startedAt: new Date(),
      modelIds: { text: llm.model },
      promptVersion: PROMPT_VERSION,
      gitCommit,
    },
  );
  await Incident.updateOne({ incidentId }, { status: 'investigating', investigationId });

  const [alerts, events] = await Promise.all([
    Alert.find({ incidentId }, { _id: 0 }).sort({ 'window.start': 1 }).lean(),
    Event.find({ eventId: { $in: incident.eventIds } }, { _id: 0, raw: 0 })
      .sort({ timestamp: 1 })
      .limit(MAX_EVENTS)
      .lean(),
  ]);
  const baselines = await Entity.find({
    type: 'user',
    key: { $in: incident.entities.users },
  }).lean();
  const catalogue = buildCatalogue(events, alerts, { baselines });
  let docsAvailable = false;
  try {
    docsAvailable = Boolean(knowledge) && (await knowledge.available());
  } catch (err) {
    console.error('Runbook lookup failed:', err.message);
  }

  const ctx = {
    investigationId,
    incidentId,
    verify,
    incident,
    alerts,
    catalogue,
    docsAvailable,
    indicatorEvents: events.filter((e) => e.tags?.includes('known_bad_ip')).length,
    retrieve: (queries) => knowledge.retrieve(queries),
  };
  const state = await buildGraph({ llm, emit }).invoke({ ctx });

  const timeline = groupEvents(events);
  const after = await Incident.findOne({ incidentId }).lean();
  await Investigation.updateOne(
    { investigationId },
    {
      status: state.errors.length ? 'degraded' : 'completed',
      finishedAt: new Date(),
      evidence: [...catalogue.items.values()].map((i) => ({
        alias: i.alias,
        kind: i.kind,
        line: i.line,
        ...(i.kind === 'event' ? { eventIds: i.eventIds.slice(0, 200) } : { chunkId: i.chunkId }),
      })),
      timeline,
      attackGraph: buildAttackGraph(timeline),
    },
  );
  if (after) {
    const closed = ['resolved', 'false_positive'].includes(after.status);
    // Includes proposals left over from an earlier run that still await a decision.
    const waiting = await Action.exists({ incidentId, status: 'proposed' });
    await Incident.updateOne(
      { incidentId },
      {
        confidence: state.confidence?.value ?? null,
        confidenceBreakdown: state.confidence?.breakdown ?? null,
        // Events that arrived while the agents were working have not been looked at.
        newEvidence: after.eventIds.length !== incident.eventIds.length,
        // An analyst's decision to close it wins over the workflow.
        ...(!closed && { status: waiting ? 'awaiting_approval' : 'new' }),
      },
    );
  }
  return state;
}
