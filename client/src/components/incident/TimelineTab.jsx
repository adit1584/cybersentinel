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
      <ol className="relative max-h-[34rem] space-y-2 overflow-y-auto pr-1 pl-5 text-sm before:absolute before:top-2 before:bottom-2 before:left-[0.4375rem] before:w-px before:bg-slate-800">
        {timeline.map((g) => (
          <li
            key={g.id}
            className="relative rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 transition-colors hover:border-slate-700"
          >
            <span
              aria-hidden
              className={`absolute top-3.5 -left-[1.0625rem] size-2.5 rounded-full ring-4 ring-slate-950 ${
                g.severity >= 80
                  ? 'bg-red-400'
                  : g.severity >= 60
                    ? 'bg-orange-400'
                    : g.severity >= 30
                      ? 'bg-amber-300'
                      : 'bg-slate-600'
              }`}
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="text-left font-mono text-xs text-slate-100 hover:text-cyan-200"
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
