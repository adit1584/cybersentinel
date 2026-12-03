// The investigation agents (spec §13.3). Each returns {update, input, output} for the graph and
// the trace; the wrapper in graph.js handles timing, tokens, errors and persistence.
import { Action, ACTION_TYPES } from '../models/Action.js';
import { confidenceFrom } from '../scoring/confidence.js';
import {
  addChunks,
  deterministicCheck,
  documentBlock,
  eventBlock,
  resolve,
  sanitize,
  takeoverSigns,
} from './evidence.js';
import { prompts } from './prompts.js';
import { schemas } from './schemas.js';

const VERIFY_BATCH = 5;
const LINES_PER_CLAIM = 8;
export const MAX_RETRIES = 1;

const ask = (llm, label, user, maxTokens) =>
  llm({ label, system: prompts[label], user, schema: schemas[label], maxTokens });

const NO_TAKEOVER =
  'No alert here concerns a failed or unfamiliar login, so nothing shows that an account was taken over. The activity may be legitimate.';

export function alertSummary({ alerts }) {
  const lines = alerts
    .slice(0, 20)
    .map((a) => `${a.ruleId} severity ${a.severity} (${a.stage}): ${a.ruleName}`);
  if (!takeoverSigns(alerts)) lines.push(NO_TAKEOVER);
  return lines.join('\n');
}

const overview = ({ incident }) =>
  `Incident window: ${incident.window.start.toISOString()} to ${incident.window.end.toISOString()}
Events: ${incident.eventIds.length}. Stages seen: ${incident.stages.join(', ')}.
<event_data>
Users: ${incident.entities.users
    .slice(0, 20)
    .map((v) => sanitize(v))
    .join(', ')}
Addresses: ${incident.entities.ips.slice(0, 20).join(', ')}
</event_data>`;

function toFinding(raw, id, source, catalogue, earlier = []) {
  return {
    id,
    source,
    claim: raw.claim,
    confidence: raw.confidence,
    sequence: raw.sequence,
    // Events named in a claimed order are evidence too: the checker must see both sides.
    ...resolve(catalogue, [...raw.evidence, ...raw.sequence], earlier),
    status: 'pending',
  };
}

/**
 * Findings from the two parallel agents, labelled once both have finished. Kept separate from the
 * correlation agent so that its failure cannot discard them.
 */
export function labelledFindings({ ctx, findings, logFindings, intelFindings }) {
  if (findings.length) return findings;
  return [
    ...logFindings.map((f) => ['logAnalysis', f]),
    ...intelFindings.map((f) => ['threatIntel', f]),
  ].map(([source, f], i) => toFinding(f, `F${i + 1}`, source, ctx.catalogue));
}

/**
 * A revision that repeats a claim word for word. Same words as a REJECTED claim are allowed when
 * the citations or order changed, because that can be the correction.
 */
function isRepeat(candidate, earlier) {
  const words = (f) =>
    f.claim
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const support = (f) => JSON.stringify([[...f.cited].sort(), f.sequence ?? []]);
  return earlier.some(
    (e) =>
      words(e) === words(candidate) &&
      (e.status === 'verified' || support(e) === support(candidate)),
  );
}

export const nodes = {
  async master({ ctx }, llm) {
    const { questions } = await ask(
      llm,
      'master',
      `${overview(ctx)}\nAlerts:\n${alertSummary(ctx)}\nRunbooks available: ${ctx.docsAvailable ? 'yes' : 'no'}`,
      1200,
    );
    return {
      update: { questions },
      input: `${ctx.alerts.length} alerts, runbooks ${ctx.docsAvailable ? 'available' : 'none'}`,
      output: { questions },
    };
  },

  async logAnalysis({ ctx, questions }, llm) {
    const { findings } = await ask(
      llm,
      'logAnalysis',
      `Questions to answer:\n${questions.map((q) => `- ${sanitize(q, 300)}`).join('\n') || '- What happened?'}
Alerts:\n${alertSummary(ctx)}\n${eventBlock(ctx.catalogue)}`,
    );
    return {
      update: { logFindings: findings },
      input: `${[...ctx.catalogue.items.values()].filter((i) => i.kind === 'event').length} evidence lines`,
      output: { findings },
    };
  },

  async threatIntel({ ctx }, llm) {
    const indicators = ctx.indicatorEvents;
    if (!ctx.docsAvailable) {
      return { skipped: true, input: 'no runbooks uploaded', update: { intelFindings: [] } };
    }
    const queries = [...new Set(ctx.alerts.map((a) => a.ruleName))].slice(0, 6);
    const chunks = await ctx.retrieve(queries);
    if (chunks.length === 0) {
      return { skipped: true, input: 'no matching runbook text', update: { intelFindings: [] } };
    }
    addChunks(ctx.catalogue, chunks);
    const { findings } = await ask(
      llm,
      'threatIntel',
      `Alerts:\n${alertSummary(ctx)}\nEvents matching known bad addresses: ${indicators}
${eventBlock(ctx.catalogue)}\n${documentBlock(ctx.catalogue)}`,
    );
    return {
      update: { intelFindings: findings },
      input: `${chunks.length} runbook extracts for ${queries.length} alert types`,
      output: { findings },
      evidenceRefs: chunks.map((c) => `chunk:${c.chunkId}`),
    };
  },

  async correlation(state, llm) {
    const { ctx, verification } = state;
    const findings = labelledFindings(state);

    const rejected = verification.rejectedHypotheses;
    const accepted = state.hypotheses.filter((h) => h.status === 'verified');
    const retry = rejected.length
      ? `\nAlready accepted (do not repeat or reword these):\n${
          accepted.map((h) => `- ${sanitize(h.claim, 300)}`).join('\n') || '- none'
        }\nThese hypotheses were rejected. In "hypotheses", return ONLY replacements for them, worded so the cited evidence supports them. Drop any that cannot be supported:\n${rejected
          .map((h) => `- ${sanitize(h.claim, 300)} (reason: ${sanitize(h.rejectReason, 200)})`)
          .join('\n')}`
      : '';
    const result = await ask(
      llm,
      'correlation',
      `Alerts:\n${alertSummary(ctx)}\n${eventBlock(ctx.catalogue)}
Findings:
<event_data>
${findings.map((f) => `${f.id}: ${sanitize(f.claim, 300)} [${f.cited.join(',')}]`).join('\n')}
</event_data>${retry}`,
    );
    const offset = state.hypotheses.length;
    const proposed = rejected.length
      ? result.hypotheses.slice(0, rejected.length)
      : result.hypotheses;
    const hypotheses = proposed
      .map((h) => toFinding(h, '', 'correlation', ctx.catalogue, findings))
      .filter((h) => !isRepeat(h, state.hypotheses))
      .map((h, i) => ({ ...h, id: `H${offset + i + 1}` }));
    return {
      update: {
        findings,
        hypotheses: [...state.hypotheses, ...hypotheses],
        narrative: result.narrative,
        gaps: result.gaps,
      },
      input: `${findings.length} findings${rejected.length ? `, revising ${rejected.length} rejected hypotheses` : ''}`,
      output: result,
    };
  },

  async verification(state, llm) {
    const { ctx } = state;
    const judged = new Map();
    const labelled = labelledFindings(state);
    const pending = [...labelled, ...state.hypotheses].filter((f) => f.status === 'pending');

    // Condition A1 of the evaluation: findings pass through unchecked.
    if (ctx.verify === false) {
      const pass = (f) => ({ ...f, status: 'verified' });
      return {
        update: { findings: labelled.map(pass), hypotheses: state.hypotheses.map(pass) },
        input: `${pending.length} claims`,
        output: { verification: 'disabled' },
      };
    }

    const forModel = [];
    for (const finding of pending) {
      const reason = deterministicCheck(finding, ctx.catalogue);
      if (reason) judged.set(finding.id, { status: 'rejected', rejectReason: reason });
      else forModel.push(finding);
    }

    let failure = null;
    for (let i = 0; i < forModel.length && !failure; i += VERIFY_BATCH) {
      const batch = forModel.slice(i, i + VERIFY_BATCH);
      const body = batch
        .map(
          (f) =>
            `Claim ${f.id}: ${sanitize(f.claim, 500)}\nEvidence for ${f.id}:\n<event_data>\n${f.cited
              .slice(0, LINES_PER_CLAIM)
              .map((l) => ctx.catalogue.items.get(l).line)
              .join('\n')}\n</event_data>`,
        )
        .join('\n\n');
      try {
        const legend = [...new Map(ctx.alerts.map((a) => [a.ruleId, a.ruleName]))]
          .map(([id, name]) => `${id} = ${name}`)
          .join('\n');
        const { verdicts } = await ask(
          llm,
          'verification',
          `What the alert codes in the evidence mean:\n${legend}\n\n${body}`,
          1800,
        );
        const byId = new Map(verdicts.map((v) => [v.id, v]));
        for (const f of batch) {
          const v = byId.get(f.id);
          judged.set(
            f.id,
            v?.verdict === 'yes'
              ? { status: 'verified' }
              : {
                  status: 'rejected',
                  rejectReason: v
                    ? `${v.verdict === 'partial' ? 'only partly supported' : 'not supported'}: ${v.reason}`
                    : 'the checker gave no verdict',
                },
          );
        }
      } catch (err) {
        failure = err;
      }
    }

    // If checking fails, nothing unchecked may count as verified.
    for (const f of forModel) {
      if (!judged.has(f.id)) {
        judged.set(f.id, { status: 'rejected', rejectReason: 'could not be checked' });
      }
    }
    const apply = (list) => list.map((f) => ({ ...f, ...judged.get(f.id) }));
    const findings = apply(labelled);
    const hypotheses = apply(state.hypotheses);
    const rejectedHypotheses = hypotheses.filter(
      (h) => judged.has(h.id) && h.status === 'rejected',
    );
    const retries = state.verification.retries;
    const retry = !failure && rejectedHypotheses.length > 0 && retries < MAX_RETRIES;
    const counts = [...judged.values()];

    return {
      update: {
        findings,
        hypotheses,
        verification: {
          failed: Boolean(failure),
          retry,
          retries: retry ? retries + 1 : retries,
          rejectedHypotheses: retry ? rejectedHypotheses : [],
        },
      },
      input: `${pending.length} claims`,
      output: {
        verified: counts.filter((j) => j.status === 'verified').length,
        rejected: counts.filter((j) => j.status === 'rejected').length,
        retry,
      },
      error: failure?.message,
    };
  },

  async riskAssessment(state, llm) {
    const { ctx } = state;
    const all = [...state.findings, ...state.hypotheses];
    // The numbers come from code. Nothing the model writes can change them.
    const risk = {
      score: ctx.incident.riskScore,
      band: ctx.incident.riskBand,
      breakdown: ctx.incident.riskBreakdown,
    };
    const confidence = confidenceFrom(all);
    const verified = all.filter((f) => f.status === 'verified');
    const base = { risk, confidence };

    if (verified.length === 0) {
      return {
        update: {
          ...base,
          assessment: { justification: 'No finding passed verification.', uncertainty: [] },
        },
        input: 'no verified findings',
        output: risk,
      };
    }
    const user = `Risk score: ${risk.score} (${risk.band}). Breakdown: ${JSON.stringify(risk.breakdown)}
Confidence: ${confidence.value}%${
      takeoverSigns(ctx.alerts)
        ? ''
        : `
${NO_TAKEOVER}`
    }
Verified findings:
<event_data>
${verified.map((f) => `${f.id}: ${sanitize(f.claim, 400)}`).join('\n')}
</event_data>`;
    try {
      const assessment = await ask(llm, 'riskAssessment', user, 1500);
      return {
        update: { ...base, assessment },
        input: `${verified.length} verified findings`,
        output: { ...risk, ...assessment },
      };
    } catch (err) {
      // The scores stand even when the explanation cannot be written.
      return {
        update: { ...base, assessment: { justification: '', uncertainty: [] } },
        input: `${verified.length} verified findings`,
        output: risk,
        error: err.message,
      };
    }
  },

  async responsePlanning(state, llm) {
    const { ctx, verification } = state;
    const verified = [...state.findings, ...state.hypotheses].filter(
      (f) => f.status === 'verified',
    );
    if (verification.failed || verified.length === 0) {
      return {
        skipped: true,
        input: verification.failed ? 'verification failed' : 'no verified findings',
        update: { actions: [] },
      };
    }
    // Only what the verified findings cite, which keeps this request small.
    const cited = [...new Set(verified.flatMap((f) => f.cited))].map((l) =>
      ctx.catalogue.items.get(l),
    );
    const lines = (kind) =>
      cited
        .filter((i) => i.kind === kind)
        .map((i) => i.line)
        .join('\n');
    const { actions } = await ask(
      llm,
      'responsePlanning',
      `Alerts:\n${alertSummary(ctx)}\nVerified findings:
<event_data>
${verified.map((f) => `${f.id}: ${sanitize(f.claim, 400)} [${f.cited.join(',')}]`).join('\n')}
</event_data>
Gaps:\n${state.gaps.map((g) => `- ${sanitize(g, 300)}`).join('\n') || '- none stated'}
<event_data>\n${lines('event')}\n</event_data>\n<document_data>\n${lines('chunk')}\n</document_data>`,
    );

    const { accepted, discarded } = screenActions(actions, verified, ctx);
    await Action.deleteMany({ incidentId: ctx.incident.incidentId, status: 'proposed' });
    if (accepted.length) await Action.insertMany(accepted);
    return {
      update: { actions: accepted },
      input: `${verified.length} verified findings`,
      output: { proposed: accepted.map((a) => ({ type: a.type, ...a.params })), discarded },
    };
  },
};

/** Drop anything uncited, of an unknown type, or aimed at something not in the evidence. */
export function screenActions(actions, verified, ctx) {
  const byId = new Map(verified.map((f) => [f.id, f]));
  const { users, accounts, ips, hosts } = ctx.incident.entities;
  const evidenceText = [...ctx.catalogue.items.values()]
    .filter((i) => i.kind === 'event')
    .map((i) => i.line.toLowerCase())
    .join('\n');
  const mustMatch = {
    block_ip: new Set(ips),
    disable_account: new Set([...users, ...accounts]),
    isolate_host: new Set(hosts),
  };
  const accepted = [];
  const discarded = [];
  for (const action of actions) {
    const findingRefs = action.findings.filter((id) => byId.has(id));
    // There is no contact list, so any address the model gives for a notification is made up.
    const named = action.type === 'notify' ? 'security team' : action.target.trim();
    const target = named.toLowerCase();
    let reason = null;
    if (!ACTION_TYPES.includes(action.type)) reason = 'unknown action type';
    else if (action.type === 'block_ip' && ctx.catalogue.usualIps.has(target)) {
      reason = 'this is an address the account normally uses';
    } else if (findingRefs.length === 0) reason = 'cites no verified finding';
    else if (
      action.type !== 'notify' &&
      (mustMatch[action.type]
        ? !mustMatch[action.type].has(target)
        : !target || !evidenceText.includes(target))
    ) {
      reason = 'target does not appear in this incident';
    }
    if (reason) {
      discarded.push({ type: action.type, target: action.target, reason });
      continue;
    }
    accepted.push({
      incidentId: ctx.incident.incidentId,
      investigationId: ctx.investigationId,
      type: action.type,
      params: { target: named },
      rationale: action.rationale,
      findingRefs,
      evidenceRefs: [...new Set(findingRefs.flatMap((id) => byId.get(id).evidenceRefs))].slice(
        0,
        200,
      ),
      runbookRefs: action.runbooks
        .map((l) => ctx.catalogue.items.get(l))
        .filter((i) => i?.kind === 'chunk')
        .map((i) => `chunk:${i.chunkId}`),
      expectedImpact: action.expectedImpact,
      rollbackNote: action.rollback,
      priority: action.priority,
      status: 'proposed',
    });
  }
  return { accepted, discarded };
}
