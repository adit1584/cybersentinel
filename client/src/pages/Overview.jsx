import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, Card, ErrorNote, SeverityBadge } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { bandClass } from '../lib/format.js';

const hourLabel = (at) => `${String(new Date(at).getHours()).padStart(2, '0')}:00`;

function Tile({ label, value, note }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
      <p className="text-xs uppercase text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value.toLocaleString()}</p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

/** One series, so no legend: the card title names it. Hover or focus a column for its value. */
function HourColumns({ data }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...data.map((d) => d.events));
  const shown = active ?? data.at(-1);
  return (
    <div>
      <p className="mb-2 text-sm text-slate-300" aria-live="polite">
        {hourLabel(shown.at)} — {shown.events.toLocaleString()} events
      </p>
      <div className="flex h-36 items-end gap-0.5 border-b border-slate-700">
        {data.map((d) => (
          <button
            key={d.at}
            type="button"
            aria-label={`${hourLabel(d.at)}: ${d.events} events`}
            className="flex h-full flex-1 items-end"
            onMouseEnter={() => setActive(d)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(d)}
            onBlur={() => setActive(null)}
          >
            <span
              className={`block w-full rounded-t ${active === d ? 'bg-sky-300' : 'bg-sky-500'}`}
              style={{ height: d.events ? `max(2px, ${(d.events / max) * 100}%)` : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500">
        <span>{hourLabel(data[0].at)}</span>
        <span>{hourLabel(data[12].at)}</span>
        <span>now</span>
      </div>
    </div>
  );
}

/** Magnitude bars in one hue, each labelled with its value in ordinary text colour. */
function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-2 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-3">
            <span
              className="block h-3 rounded-r bg-sky-500"
              style={{ width: r.value ? `max(2px, ${(r.value / max) * 100}%)` : 0 }}
            />
          </span>
          <span className="text-right tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Top({ title, rows }) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No alerted events.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-slate-800">
                <td className="py-1 break-all">{r.name}</td>
                <td className="py-1 text-right tabular-nums">{r.events} events</td>
                <td className="py-1 text-right">
                  <SeverityBadge severity={r.worst} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export default function Overview() {
  const [asTable, setAsTable] = useState(false);
  const query = useQuery({
    queryKey: ['overview'],
    queryFn: () => api('/analytics/overview'),
    refetchInterval: 10_000,
  });
  if (query.isPending) return <p className="text-slate-400">Loading…</p>;
  const data = query.data;
  if (!data) return <ErrorNote error={query.error} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Events" value={data.events24h} note="received in 24 hours" />
        <Tile label="Alerted events" value={data.alertedEvents24h} note="in 24 hours" />
        <Tile label="Open incidents" value={data.openIncidents} />
        <Tile label="Critical, open" value={data.criticalIncidents} />
      </div>
      <Card
        title="Events received per hour"
        aside={<Button onClick={() => setAsTable(!asTable)}>{asTable ? 'Chart' : 'Table'}</Button>}
      >
        {asTable ? (
          <div className="max-h-48 overflow-y-auto text-sm">
            {data.perHour.map((h) => (
              <p key={h.at} className="flex justify-between border-t border-slate-800">
                <span>{hourLabel(h.at)}</span>
                <span className="tabular-nums">{h.events}</span>
              </p>
            ))}
          </div>
        ) : (
          <HourColumns data={data.perHour} />
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Events by source">
          <Bars
            rows={data.bySource.map((s) => ({ label: s.source, value: s.events }))}
            empty="No events in the last 24 hours."
          />
        </Card>
        <Card
          title="Open incidents by risk"
          aside={
            <Link className="text-sm text-cyan-300 underline" to="/incidents">
              All incidents
            </Link>
          }
        >
          <ul className="space-y-2 text-sm">
            {data.byBand.map((b) => (
              <li key={b.band} className="flex items-center justify-between">
                <span className={`rounded px-1.5 py-0.5 text-xs ${bandClass(b.band)}`}>
                  {b.band}
                </span>
                <span className="tabular-nums">{b.incidents}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Top title="Users in alerts (24 h)" rows={data.topUsers} />
        <Top title="Addresses in alerts (24 h)" rows={data.topAddresses} />
      </div>
    </div>
  );
}
