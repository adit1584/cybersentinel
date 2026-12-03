import { when, words } from '../../lib/format.js';
import { SeverityBadge } from '../ui.jsx';
import AttackGraph from './AttackGraph.jsx';

export default function TimelineTab({ graph, timeline, truncated, onSelect }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div>
        <AttackGraph graph={graph} onSelect={onSelect} />
        <p className="mt-2 text-xs text-slate-500">
          Orange animated lines are likely causes (a hint, not proof). Grey lines show time order.
          Dashed lines link users and addresses. Click an event to inspect it.
        </p>
        {truncated && (
          <p className="text-xs text-amber-300">Only part of this incident is drawn.</p>
        )}
      </div>
      <ol className="max-h-[34rem] space-y-2 overflow-y-auto text-sm">
        {timeline.map((g) => (
          <li key={g.id} className="rounded border border-slate-800 p-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="text-left font-mono text-xs hover:underline"
                onClick={() => onSelect(g.eventIds[0])}
              >
                {words(g.action)}
                {g.count > 1 && ` ×${g.count}`}
              </button>
              <SeverityBadge severity={g.severity} />
            </div>
            <p className="text-xs text-slate-500">
              {when(g.first)} ·{' '}
              {[g.user, g.ip, g.target.account, g.target.path ?? g.target.repo]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
