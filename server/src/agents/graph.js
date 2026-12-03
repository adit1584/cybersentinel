// The LangGraph workflow (spec §13.2):
//   master -> (logAnalysis || threatIntel) -> correlation -> verification
//   verification -> correlation (once, if hypotheses were rejected) -> ...
//   verification -> riskAssessment -> responsePlanning -> END
// Approval is not a graph step: it is ordinary database state afterwards.
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { Investigation } from '../models/Investigation.js';
import { labelledFindings, nodes } from './nodes.js';

const value = (initial) =>
  Annotation({ reducer: (_old, next) => next, default: () => structuredClone(initial) });

const State = Annotation.Root({
  ctx: Annotation(),
  questions: value([]),
  logFindings: value([]),
  intelFindings: value([]),
  findings: value([]),
  hypotheses: value([]),
  narrative: value(''),
  gaps: value([]),
  verification: value({ failed: false, retry: false, retries: 0, rejectedHypotheses: [] }),
  assessment: value(null),
  risk: value(null),
  confidence: value(null),
  actions: value([]),
  // Parallel branches may both fail, so errors accumulate.
  errors: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
});

/** Fields of the state that are written to the Investigation as soon as they change. */
const PERSIST = ['questions', 'narrative', 'gaps', 'assessment', 'risk', 'confidence'];

export function buildGraph({ llm, emit = () => {} }) {
  /** Timing, token counts, error capture and persistence around every agent (spec §13.4). */
  const wrap = (name) => async (state) => {
    const { investigationId, incidentId } = state.ctx;
    const run = { agent: name, startedAt: new Date(), tokensIn: 0, tokensOut: 0 };
    emit({ investigationId, incidentId, agent: name, status: 'running' });

    const call = async (request) => {
      const reply = await llm.json(request);
      run.tokensIn += reply.tokensIn ?? 0;
      run.tokensOut += reply.tokensOut ?? 0;
      return reply.data;
    };

    let update = {};
    try {
      const result = await nodes[name](state, call);
      update = result.update ?? {};
      Object.assign(run, {
        input: result.input,
        output: result.output,
        evidenceRefs: result.evidenceRefs,
        skipped: result.skipped,
        error: result.error,
      });
    } catch (err) {
      // One failed agent degrades the investigation; it does not abort it.
      run.error = err.message;
      if (name === 'verification') {
        const unchecked = (f) =>
          f.status === 'pending'
            ? { ...f, status: 'rejected', rejectReason: 'could not be checked' }
            : f;
        update = {
          verification: { ...state.verification, failed: true, retry: false },
          findings: labelledFindings(state).map(unchecked),
          hypotheses: state.hypotheses.map(unchecked),
        };
      }
    }
    run.endedAt = new Date();
    run.latencyMs = run.endedAt - run.startedAt;

    const set = Object.fromEntries(PERSIST.filter((k) => k in update).map((k) => [k, update[k]]));
    if (update.findings || update.hypotheses) {
      set.findings = [
        ...(update.findings ?? state.findings),
        ...(update.hypotheses ?? state.hypotheses),
      ];
    }
    await Investigation.updateOne(
      { investigationId },
      { $push: { agentRuns: run }, ...(Object.keys(set).length && { $set: set }) },
    );
    emit({
      investigationId,
      incidentId,
      agent: name,
      status: run.error ? 'failed' : run.skipped ? 'skipped' : 'done',
    });
    return run.error ? { ...update, errors: [{ agent: name, message: run.error }] } : update;
  };

  const graph = new StateGraph(State);
  for (const name of Object.keys(nodes)) {
    // Node names must not collide with state keys, hence the suffix.
    graph.addNode(`${name}Agent`, wrap(name));
  }
  return graph
    .addEdge(START, 'masterAgent')
    .addEdge('masterAgent', 'logAnalysisAgent')
    .addEdge('masterAgent', 'threatIntelAgent')
    .addEdge(['logAnalysisAgent', 'threatIntelAgent'], 'correlationAgent')
    .addEdge('correlationAgent', 'verificationAgent')
    .addConditionalEdges(
      'verificationAgent',
      (state) => (state.verification.retry ? 'correlationAgent' : 'riskAssessmentAgent'),
      ['correlationAgent', 'riskAssessmentAgent'],
    )
    .addEdge('riskAssessmentAgent', 'responsePlanningAgent')
    .addEdge('responsePlanningAgent', END)
    .compile();
}
