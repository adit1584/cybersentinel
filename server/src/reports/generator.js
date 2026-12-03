// Markdown incident report (spec §15 Phase 6). Everything from events or the model is escaped:
// a report is rendered elsewhere, and its content partly comes from outside parties.
import riskConfig from '../config/risk.json' with { type: 'json' };
import { groupEvents } from '../correlation/graphBuilder.js';
import { AppError } from '../middleware/error.js';
import { Action } from '../models/Action.js';
import { Alert } from '../models/Alert.js';
import { Event } from '../models/Event.js';
import { Incident } from '../models/Incident.js';
import { Investigation } from '../models/Investigation.js';

const MAX_EVENTS = 2000;
const MAX_TIMELINE = 100;

export function md(value, max = 600) {
  return (
    String(value ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
      .slice(0, max)
      .replace(/[\\`*_{}[\]<>#|]/g, '\\$&')
  );
}

const utc = (date) =>
  date ? `${new Date(date).toISOString().slice(0, 19).replace('T', ' ')} UTC` : '—';

const table = (head, rows) =>
  rows.length
    ? [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`]
        .concat(rows.map((r) => `| ${r.join(' | ')} |`))
        .join('\n')
    : '_None._';

const list = (items) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '_None._');

export async function buildReport(incidentId, now = new Date()) {
  const incident = await Incident.findOne({ incidentId }).lean();
  if (!incident) throw new AppError(404, 'not_found', 'Incident not found');
  const [alerts, events, investigation, actions] = await Promise.all([
    Alert.find({ incidentId }).sort({ 'window.start': 1 }).lean(),
    Event.find({ eventId: { $in: incident.eventIds } }, { raw: 0 })
      .sort({ timestamp: 1 })
      .limit(MAX_EVENTS)
      .lean(),
    Investigation.findOne({ incidentId, status: { $in: ['completed', 'degraded'] } })
      .sort({ createdAt: -1 })
      .lean(),
    Action.find({ incidentId }).sort({ priority: 1, createdAt: 1 }).lean(),
  ]);

  const findings = investigation?.findings ?? [];
  const verified = findings.filter((f) => f.status === 'verified');
  const rejected = findings.filter((f) => f.status === 'rejected');
  const timeline = groupEvents(events);
  const evidence = new Map((investigation?.evidence ?? []).map((e) => [e.alias, e]));
  const citedLabels = [...new Set(verified.flatMap((f) => f.cited ?? []))];
  const factors = incident.riskBreakdown?.factors ?? [];

  const sections = [
    `# Incident report: ${md(incident.title)}`,
    `Generated ${utc(now)}. Incident \`${incident.incidentId}\`.`,
    '> Response actions are proposals. Approved actions are only written to a simulation log; nothing was executed.',
    '## Summary',
    table(
      ['Item', 'Value'],
      [
        ['Status', md(incident.status)],
        ['Risk', `${incident.riskBand} ${incident.riskScore}`],
        [
          'Confidence',
          incident.confidence === null ? 'not investigated' : `${incident.confidence}%`,
        ],
        ['Window', `${utc(incident.window.start)} to ${utc(incident.window.end)}`],
        ['Events', String(incident.eventIds.length)],
        ['Users', md(incident.entities.users.join(', ') || '—')],
        ['Addresses', md(incident.entities.ips.join(', ') || '—')],
        ['Stages', md(incident.stages.join(', '))],
      ],
    ),
    investigation?.narrative &&
      `## Reconstruction (AI summary, not verified)\n\n${md(investigation.narrative, 1500)}`,
    '## Alerts',
    table(
      ['Rule', 'Name', 'Severity', 'MITRE', 'Events'],
      alerts.map((a) => [
        a.ruleId,
        md(a.ruleName),
        a.severity,
        md((a.mitre ?? []).join(', ') || '—'),
        a.eventIds.length,
      ]),
    ),
    '## Timeline',
    table(
      ['Time', 'Action', 'Count', 'User', 'Source IP', 'Target'],
      timeline
        .slice(0, MAX_TIMELINE)
        .map((g) => [
          utc(g.first),
          md(g.action),
          g.count,
          md(g.user ?? '—'),
          md(g.ip ?? '—'),
          md(g.target.path ?? g.target.account ?? g.target.repo ?? g.target.resource ?? '—', 120),
        ]),
    ),
    timeline.length > MAX_TIMELINE && `_${timeline.length - MAX_TIMELINE} later steps omitted._`,
    '## Verified findings',
    investigation
      ? list(
          verified.map(
            (f) => `**${f.id}** ${md(f.claim)} _(evidence: ${(f.cited ?? []).join(', ')})_`,
          ),
        )
      : '_This incident has not been investigated._',
    '## Evidence cited by verified findings',
    table(
      ['Label', 'Detail', 'Stored ids'],
      citedLabels
        .map((label) => evidence.get(label))
        .filter(Boolean)
        .map((e) => [
          e.alias,
          md(e.line, 300),
          md(
            e.kind === 'chunk'
              ? `chunk:${e.chunkId}`
              : `${e.eventIds
                  .slice(0, 3)
                  .map((id) => `event:${id}`)
                  .join(' ')}${e.eventIds.length > 3 ? ` (+${e.eventIds.length - 3} more)` : ''}`,
            400,
          ),
        ]),
    ),
    '## Rejected findings',
    list(rejected.map((f) => `**${f.id}** ${md(f.claim)} — rejected: ${md(f.rejectReason, 300)}`)),
    '## What the evidence does not show',
    list(
      [...(investigation?.gaps ?? []), ...(investigation?.assessment?.uncertainty ?? [])].map((g) =>
        md(g),
      ),
    ),
    '## Risk score',
    investigation?.assessment?.justification && md(investigation.assessment.justification, 1200),
    `Formula: \`score = base + (100 - base) × context\`, where base is the worst alert severity and context is the weighted sum ${Object.entries(
      riskConfig.weights,
    )
      .map(([k, w]) => `${w} × ${k}`)
      .join(' + ')}.`,
    table(
      ['Factor', 'Value (0–1)', 'Weight', 'Points'],
      [
        ['base (worst alert)', '—', '—', incident.riskBreakdown?.base ?? '—'],
        ...factors.map((f) => [f.name, f.value, f.weight, f.points]),
      ],
    ),
    '## Confidence',
    incident.confidenceBreakdown
      ? `${incident.confidenceBreakdown.verified} of ${incident.confidenceBreakdown.total} claims passed verification. The checker is itself a model and can be wrong.`
      : '_Not investigated._',
    '## Response actions',
    table(
      ['Priority', 'Action', 'Target', 'Status', 'Decided by', 'Comment', 'Rationale'],
      actions.map((a) => [
        a.priority,
        a.type,
        md(a.params?.target),
        a.status,
        md(a.decidedBy ?? '—'),
        md(a.comment || '—', 200),
        md(a.rationale, 250),
      ]),
    ),
    '## Simulation log',
    list(actions.filter((a) => a.simulationLog).map((a) => md(a.simulationLog, 400))),
    '## How this was produced',
    investigation
      ? `Model ${md(investigation.modelIds?.text)}, prompts ${md(investigation.promptVersion)}, code ${md(investigation.gitCommit?.slice(0, 12))}, investigation status ${investigation.status}.`
      : 'Detection and correlation only; no model was used.',
  ];
  return `${sections.filter(Boolean).join('\n\n')}\n`;
}
