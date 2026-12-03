import EvidenceChips from './EvidenceChips.jsx';

const SOURCES = {
  logAnalysis: 'Log analysis',
  threatIntel: 'Threat intelligence',
  correlation: 'Correlation',
};

function Finding({ finding, catalogue, onOpen }) {
  const ok = finding.status === 'verified';
  return (
    <li className={`rounded border p-3 ${ok ? 'border-slate-800' : 'border-red-900/60'}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`rounded px-1.5 py-0.5 ${ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}
        >
          {finding.status}
        </span>
        <span className="text-slate-500">
          {finding.id} · {SOURCES[finding.source] ?? finding.source}
        </span>
      </div>
      <p className={`text-sm ${ok ? '' : 'text-slate-400'}`}>{finding.claim}</p>
      <p className="mt-1">
        <EvidenceChips
          labels={finding.cited}
          unknown={finding.unknown}
          catalogue={catalogue}
          onOpen={onOpen}
        />
      </p>
      {!ok && <p className="mt-1 text-xs text-red-300">Rejected: {finding.rejectReason}</p>}
    </li>
  );
}

function List({ title, items, ...rest }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">
        {title} ({items.length})
      </h3>
      {items.length === 0 && <p className="text-sm text-slate-500">None.</p>}
      <ul className="space-y-2">
        {items.map((f) => (
          <Finding key={f.id} finding={f} {...rest} />
        ))}
      </ul>
    </section>
  );
}

export default function FindingsTab({ investigation, actions, catalogue, onOpen }) {
  const { findings, narrative, gaps, assessment } = investigation;
  const props = { catalogue, onOpen };
  return (
    <div className="space-y-5">
      {narrative && (
        <section>
          <h3 className="mb-1 text-sm font-semibold">Reconstruction (AI summary, not verified)</h3>
          <p className="text-sm text-slate-300">{narrative}</p>
        </section>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <List title="Verified" items={findings.filter((f) => f.status === 'verified')} {...props} />
        <List title="Rejected" items={findings.filter((f) => f.status === 'rejected')} {...props} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <section>
          <h3 className="mb-1 text-sm font-semibold">What the evidence does not show</h3>
          <ul className="ml-4 list-disc text-sm text-slate-300">
            {[...(gaps ?? []), ...(assessment?.uncertainty ?? [])].map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold">Proposed actions</h3>
          {actions.length === 0 && <p className="text-sm text-slate-500">None proposed.</p>}
          <ul className="space-y-1 text-sm">
            {actions.map((a) => (
              <li key={a.actionId}>
                <span className="font-mono text-xs text-cyan-300">{a.type}</span> {a.params?.target}{' '}
                <span className="text-slate-500">
                  · from {a.findingRefs.join(', ')} · {a.status}
                </span>
                <p className="text-xs text-slate-400">{a.rationale}</p>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-slate-500">
            Approving and rejecting arrives in a later phase. Nothing is ever executed.
          </p>
        </section>
      </div>
    </div>
  );
}
