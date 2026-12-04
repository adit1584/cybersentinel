import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import EventDrawer from '../components/EventDrawer.jsx';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNote,
  inputClass,
  LivePill,
  PageHeader,
  SeverityBadge,
  Skeleton,
  SortTh,
  table,
} from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { severityBand, when } from '../lib/format.js';
import { useSort } from '../lib/sort.js';

const SOURCES = ['github', 'webhook', 'synthetic', 'upload'];
const KEEP = 300;
// No accessor for 'arrival': the list keeps its newest-arrival-first order until a header is clicked.
const COLUMNS = {
  time: (e) => e.timestamp,
  source: (e) => e.source,
  action: (e) => e.action,
  user: (e) => e.actor?.username,
  ip: (e) => e.network?.srcIp,
  severity: (e) => e.severity ?? 0,
};

const matches = (event, f) =>
  (!f.source || event.source === f.source) &&
  (!f.user || event.actor?.username === f.user.trim().toLowerCase()) &&
  (!f.ip || event.network?.srcIp === f.ip.trim()) &&
  (!f.minSeverity || event.severity >= Number(f.minSeverity));

/** Newest arrivals first; a later copy of an event replaces the earlier one. */
function merge(current, incoming) {
  const byId = new Map(current.map((e) => [e.eventId, e]));
  for (const e of incoming) byId.set(e.eventId, e);
  return [...byId.values()]
    .sort(
      (a, b) => b.ingestedAt.localeCompare(a.ingestedAt) || b.timestamp.localeCompare(a.timestamp),
    )
    .slice(0, KEEP);
}

/** An alert can also cover events already on screen, so raise their severity. */
function applyAlerts(events, alerts) {
  const severity = new Map();
  for (const alert of alerts) {
    for (const id of alert.eventIds) {
      severity.set(id, Math.max(severity.get(id) ?? 0, alert.severity));
    }
  }
  return events.map((e) =>
    severity.get(e.eventId) > (e.severity ?? 0) ? { ...e, severity: severity.get(e.eventId) } : e,
  );
}

export default function LiveEvents() {
  const [filters, setFilters] = useState({ source: '', user: '', ip: '', minSeverity: '' });
  const [events, setEvents] = useState([]);
  const [held, setHeld] = useState(null); // non-null while paused
  const [alerts, setAlerts] = useState([]);
  const [selected, setSelected] = useState(null);
  const close = useCallback(() => setSelected(null), []);

  const history = useQuery({
    queryKey: ['events', 'recent'],
    queryFn: () => api('/events?limit=200'),
    staleTime: 0,
    gcTime: 0,
  });
  const pastAlerts = useQuery({
    queryKey: ['alerts'],
    queryFn: () => api('/alerts'),
    staleTime: 0,
    gcTime: 0,
  });

  useEffect(() => {
    if (history.data) setEvents((current) => merge(history.data.events, current));
  }, [history.data]);
  useEffect(() => {
    if (pastAlerts.data) setAlerts(pastAlerts.data.alerts);
  }, [pastAlerts.data]);

  const connected = useSSE('/api/stream/events', {
    events: (incoming) => setEvents((current) => merge(current, incoming)),
    alerts: (incoming) => {
      setEvents((current) => applyAlerts(current, incoming));
      setAlerts((current) => {
        const ids = new Set(incoming.map((a) => a.alertId));
        return [...[...incoming].reverse(), ...current.filter((a) => !ids.has(a.alertId))].slice(
          0,
          50,
        );
      });
    },
  });

  const visible = useMemo(
    () => (held ?? events).filter((e) => matches(e, filters)),
    [held, events, filters],
  );
  const { sorted, sort, onSort } = useSort(visible, COLUMNS, { column: 'arrival', dir: 'desc' });
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <PageHeader
        title="Live events"
        description="Every event as it is ingested, newest first. Click a row for the full record."
        actions={
          <>
            <LivePill connected={connected} paused={Boolean(held)} />
            <Button onClick={() => setHeld(held ? null : events)}>
              {held ? 'Resume' : 'Pause'}
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <select
              aria-label="Source"
              className={inputClass}
              value={filters.source}
              onChange={set('source')}
            >
              <option value="">All sources</option>
              {SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="Minimum severity"
              className={inputClass}
              value={filters.minSeverity}
              onChange={set('minSeverity')}
            >
              <option value="">Any severity</option>
              <option value="1">Alerted only</option>
              <option value="60">High and above</option>
            </select>
            <input
              aria-label="User"
              className={inputClass}
              placeholder="User"
              value={filters.user}
              onChange={set('user')}
            />
            <input
              aria-label="Source IP"
              className={inputClass}
              placeholder="Source IP"
              value={filters.ip}
              onChange={set('ip')}
            />
            <span className="ml-auto text-xs text-slate-500">
              <span className="font-mono text-slate-300">{visible.length}</span> of the {KEEP} most
              recent
            </span>
          </div>
          <ErrorNote error={history.error} />
          {history.isPending ? (
            <div className="grid gap-2">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              title={events.length ? 'Nothing matches these filters' : 'No events yet'}
              action={
                !events.length && (
                  <Link
                    to="/data"
                    className="mt-1 text-sm font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    Start the synthetic stream →
                  </Link>
                )
              }
            >
              {events.length
                ? 'Clear a filter to see more.'
                : 'Events appear here the moment they arrive from a webhook, an upload or the synthetic stream.'}
            </EmptyState>
          ) : (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead className={table.head}>
                  <tr>
                    {[
                      ['Time', 'time'],
                      ['Source', 'source'],
                      ['Action', 'action'],
                      ['User', 'user'],
                      ['Source IP', 'ip'],
                      ['Severity', 'severity'],
                    ].map(([label, column]) => (
                      <SortTh
                        key={column}
                        label={label}
                        column={column}
                        sort={sort}
                        onSort={onSort}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((e) => (
                    <tr
                      key={e.eventId}
                      className={`${table.row} cursor-pointer ${e.severity >= 60 ? 'bg-red-500/[0.04]' : ''}`}
                      onClick={() => setSelected(e.eventId)}
                    >
                      <td
                        className={`${table.td} font-mono text-xs whitespace-nowrap text-slate-400`}
                      >
                        <button type="button" className="text-left hover:text-slate-100">
                          {when(e.timestamp)}
                        </button>
                      </td>
                      <td className={table.td}>
                        <Chip>{e.source}</Chip>
                      </td>
                      <td className={`${table.td} font-mono text-xs text-slate-200`}>{e.action}</td>
                      <td className={table.td}>{e.actor?.username ?? '—'}</td>
                      <td className={`${table.td} font-mono text-xs text-slate-300`}>
                        {e.network?.srcIp ?? '—'}
                      </td>
                      <td className={table.td}>
                        <SeverityBadge severity={e.severity} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title="Alerts"
          aside={<span className="font-mono text-xs text-slate-500">{alerts.length}</span>}
          className="xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto"
        >
          {alerts.length === 0 && (
            <EmptyState title="Quiet so far">
              Alerts from rules R001–R012 stream in here.
            </EmptyState>
          )}
          <ul className="space-y-2">
            {alerts.map((a) => {
              const band = severityBand(a.severity);
              return (
                <li
                  key={a.alertId}
                  className="rise relative overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/40 py-2.5 pr-3 pl-4 text-sm transition-colors hover:border-slate-700"
                >
                  <span aria-hidden className={`absolute inset-y-0 left-0 w-0.5 ${band?.dot}`} />
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge severity={a.severity} />
                    <span className="font-mono text-xs text-slate-500">{a.ruleId}</span>
                  </div>
                  <button
                    type="button"
                    className="mt-1.5 text-left font-medium text-slate-100 hover:text-cyan-200"
                    onClick={() => setSelected(a.eventIds.at(-1))}
                  >
                    {a.ruleName}
                  </button>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[...(a.entities?.users ?? []), ...(a.entities?.ips ?? [])].join(', ')} ·{' '}
                    {a.eventIds.length} event{a.eventIds.length === 1 ? '' : 's'}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>

        {selected && <EventDrawer eventId={selected} onClose={close} />}
      </div>
    </>
  );
}
