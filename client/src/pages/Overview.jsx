import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useOutletContext } from 'react-router-dom';
import { Button, Card, ErrorNote, PageLoading, SeverityBadge } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { bandClass } from '../lib/format.js';

const hourLabel = (at) => `${String(new Date(at).getHours()).padStart(2, '0')}:00`;

function Tile({ label, value, note, alarm = false }) {
  const hot = alarm && value > 0;
  return (
    <div
      className={`relative overflow-hidden rounded-xl border p-5 shadow-panel ${
        hot ? 'border-red-400/25 bg-red-500/[0.07]' : 'border-slate-800/80 bg-slate-900'
      }`}
    >
      {hot && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-red-500/15 blur-2xl"
        />
      )}
      <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
        {hot && <span aria-hidden className="live-dot size-1.5 rounded-full bg-red-400" />}
        {label}
      </p>
      <p
        className={`mt-3 font-mono text-[2rem] leading-none font-medium tracking-tight tabular-nums ${
          hot ? 'text-red-200' : 'text-slate-50'
        }`}
      >
        {value.toLocaleString()}
      </p>
      <p className="mt-2 text-xs text-slate-500">{note ?? ' '}</p>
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
      <p className="mb-3 text-sm text-slate-400" aria-live="polite">
        <span className="font-mono text-slate-200 tabular-nums">{hourLabel(shown.at)}</span>
        <span className="mx-2 text-slate-500">·</span>
        <span className="font-mono text-slate-50 tabular-nums">
          {shown.events.toLocaleString()}
        </span>{' '}
        {shown.events === 1 ? 'event' : 'events'}
      </p>
      <div className="flex h-40 items-end gap-1 border-b border-slate-800 bg-[linear-gradient(to_top,var(--color-slate-800)_1px,transparent_1px)] bg-[length:100%_25%]">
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
              className={`block w-full rounded-t-[3px] bg-gradient-to-t transition-colors duration-150 ${
                active === d ? 'from-cyan-400 to-cyan-200' : 'from-cyan-700 to-cyan-500'
              }`}
              style={{ height: d.events ? `max(2px, ${(d.events / max) * 100}%)` : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-xs text-slate-500">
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
          <span className="h-2 rounded-full bg-slate-800/60">
            <span
              className="block h-2 rounded-full bg-gradient-to-r from-cyan-700 to-cyan-400"
              style={{ width: r.value ? `max(2px, ${(r.value / max) * 100}%)` : 0 }}
            />
          </span>
          <span className="text-right font-mono text-slate-300 tabular-nums">{r.value}</span>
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
              <tr key={r.name} className="border-t border-slate-800/70 first:border-t-0">
                <td className="py-2 font-mono text-[0.8125rem] break-all text-slate-200">
                  {r.name}
                </td>
                <td className="py-2 text-right text-slate-400 tabular-nums">
                  <span className="font-mono text-slate-200">{r.events}</span>{' '}
                  {r.events === 1 ? 'event' : 'events'}
                </td>
                <td className="py-2 pl-3 text-right">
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

/** The few things people come here to do, one click each. */
function QuickActions({ isAdmin, open }) {
  const items = [
    [
      '/data',
      'Upload a log file',
      'CSV or JSON, checked for attacks in seconds',
      'M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
    ],
    [
      '/incidents',
      open ? `Review ${open} open incident${open === 1 ? '' : 's'}` : 'Review incidents',
      'Related alerts grouped into one story',
      'M12 3 3 7v5c0 5 4 8 9 9 5-1 9-4 9-9V7l-9-4Z',
    ],
    ['/data', 'Replay a demo attack', 'Watch detection work, no setup needed', 'M5 4v16l14-8L5 4Z'],
    ...(isAdmin
      ? [
          [
            '/admin',
            'Add a person',
            'Create an account for a teammate',
            'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm10-2v6m3-3h-6',
          ],
        ]
      : []),
  ];
  return (
    <nav
      aria-label="Quick actions"
      className={`grid gap-3 sm:grid-cols-2 ${isAdmin ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}
    >
      {items.map(([to, title, hint, icon]) => (
        <Link
          key={title}
          to={to}
          className="group flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-panel transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-cyan-700"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-cyan-900 text-cyan-300 transition-colors group-hover:bg-cyan-500 group-hover:text-white">
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden
            >
              <path d={icon} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-50">{title}</span>
            <span className="block text-xs text-slate-500">{hint}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}

export default function Overview() {
  const { user } = useOutletContext() ?? {};
  const [asTable, setAsTable] = useState(false);
  const query = useQuery({
    queryKey: ['overview'],
    queryFn: () => api('/analytics/overview'),
    refetchInterval: 10_000,
  });
  if (query.isPending) return <PageLoading />;
  const data = query.data;
  if (!data) return <ErrorNote error={query.error} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <header className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Hello{user?.email ? `, ${user.email.split('@')[0]}` : ''}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Here is the last 24 hours, refreshed every 10 seconds.
          </p>
        </div>
      </header>
      <QuickActions isAdmin={user?.role === 'admin'} open={data.openIncidents} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Events" value={data.events24h} note="received in 24 hours" />
        <Tile label="Alerted events" value={data.alertedEvents24h} note="in 24 hours" />
        <Tile
          label="Open incidents"
          value={data.openIncidents}
          note="awaiting triage or response"
        />
        <Tile label="Critical, open" value={data.criticalIncidents} note="risk 80 or above" alarm />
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
            <Link
              className="text-sm text-cyan-300 transition-colors hover:text-cyan-200"
              to="/incidents"
            >
              All incidents →
            </Link>
          }
        >
          <ul className="space-y-2 text-sm">
            {data.byBand.map((b) => (
              <li key={b.band} className="flex items-center justify-between">
                <span className={`rounded-[4px] px-1.5 py-0.5 text-xs ${bandClass(b.band)}`}>
                  {b.band}
                </span>
                <span
                  className={`font-mono tabular-nums ${b.incidents ? 'text-slate-50' : 'text-slate-500'}`}
                >
                  {b.incidents}
                </span>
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
