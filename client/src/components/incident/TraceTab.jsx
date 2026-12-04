const PIPELINE = [
  ['master'],
  ['logAnalysis', 'threatIntel'],
  ['correlation'],
  ['verification'],
  ['riskAssessment'],
  ['responsePlanning'],
];
const STYLE = {
  running: 'border-cyan-400 text-cyan-300 animate-pulse',
  done: 'border-emerald-600 text-emerald-300',
  failed: 'border-red-600 text-red-300',
  skipped: 'border-slate-700 text-slate-500',
  waiting: 'border-slate-800 text-slate-500',
};

const stateOf = (run) => (run.error ? 'failed' : run.skipped ? 'skipped' : 'done');

export default function TraceTab({ investigation, live }) {
  const runs = investigation.agentRuns ?? [];
  const status = (agent) => {
    if (live[agent] === 'running') return 'running';
    const last = runs.filter((r) => r.agent === agent).at(-1);
    return last ? stateOf(last) : (live[agent] ?? 'waiting');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {PIPELINE.map((stage, i) => (
          <div key={stage[0]} className="flex items-center gap-2">
            {i > 0 && <span className="text-slate-500">→</span>}
            <div className="flex flex-col gap-1">
              {stage.map((agent) => (
                <span key={agent} className={`rounded border px-2 py-1 ${STYLE[status(agent)]}`}>
                  {agent}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Model {investigation.modelIds?.text ?? '—'} · prompts {investigation.promptVersion ?? '—'} ·
        code {investigation.gitCommit?.slice(0, 7) ?? '—'}
      </p>
      {investigation.error && <p className="text-sm text-red-300">{investigation.error}</p>}
      <ul className="space-y-2">
        {runs.map((run, i) => (
          <li key={i} className="rounded border border-slate-800 p-3 text-sm">
            <details>
              <summary className="cursor-pointer">
                <span className="font-medium">{run.agent}</span>{' '}
                <span className={STYLE[stateOf(run)].split(' ')[1]}>{stateOf(run)}</span>
                <span className="text-slate-500">
                  {' '}
                  · {(run.latencyMs / 1000).toFixed(1)} s · {run.tokensIn} in / {run.tokensOut} out
                  tokens
                </span>
              </summary>
              {run.input && <p className="mt-2 text-slate-400">Input: {run.input}</p>}
              {run.error && <p className="mt-1 text-red-300">Error: {run.error}</p>}
              {run.output && (
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-2 text-xs">
                  {JSON.stringify(run.output, null, 2)}
                </pre>
              )}
              {run.evidenceRefs?.length > 0 && (
                <p className="mt-1 break-all font-mono text-xs text-slate-500">
                  {run.evidenceRefs.join(' ')}
                </p>
              )}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
