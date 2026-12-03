import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import EventDrawer from '../components/EventDrawer.jsx';
import { Button, Card, ErrorNote, inputClass, SeverityBadge } from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { when } from '../lib/format.js';

const SOURCES = ['github', 'synthetic', 'upload'];
const KEEP = 300;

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
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card
        title="Live events"
        aside={
          <div className="flex items-center gap-3 text-sm">
            <span className={connected ? 'text-emerald-400' : 'text-amber-400'}>
              {connected ? '● live' : '○ reconnecting'}
            </span>
            <Button onClick={() => setHeld(held ? null : events)}>
              {held ? 'Resume' : 'Pause'}
            </Button>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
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
          <span className="self-center text-xs text-slate-500">
            {visible.length} of the {KEEP} most recent
          </span>
        </div>
        <ErrorNote error={history.error} />
        {!history.isPending && visible.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No events to show. Start the synthetic stream or send a webhook from Connectors.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  {['Time', 'Source', 'Action', 'User', 'Source IP', 'Severity'].map((h) => (
                    <th key={h} className="px-2 py-1 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr
                    key={e.eventId}
                    className="cursor-pointer border-t border-slate-800 hover:bg-slate-800/60"
                    onClick={() => setSelected(e.eventId)}
                  >
                    <td className="whitespace-nowrap px-2 py-1 text-slate-400">
                      <button type="button" className="text-left hover:underline">
                        {when(e.timestamp)}
                      </button>
                    </td>
                    <td className="px-2 py-1">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs">{e.source}</span>
                    </td>
                    <td className="px-2 py-1 font-mono text-xs">{e.action}</td>
                    <td className="px-2 py-1">{e.actor?.username ?? '—'}</td>
                    <td className="px-2 py-1 font-mono text-xs">{e.network?.srcIp ?? '—'}</td>
                    <td className="px-2 py-1">
                      <SeverityBadge severity={e.severity} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Alerts">
        {alerts.length === 0 && <p className="text-sm text-slate-500">No alerts yet.</p>}
        <ul className="space-y-3">
          {alerts.map((a) => (
            <li key={a.alertId} className="text-sm">
              <div className="flex items-center gap-2">
                <SeverityBadge severity={a.severity} />
                <span className="text-xs text-slate-500">{a.ruleId}</span>
              </div>
              <button
                type="button"
                className="mt-0.5 text-left hover:underline"
                onClick={() => setSelected(a.eventIds.at(-1))}
              >
                {a.ruleName}
              </button>
              <p className="text-xs text-slate-500">
                {[...(a.entities?.users ?? []), ...(a.entities?.ips ?? [])].join(', ')} ·{' '}
                {a.eventIds.length} event{a.eventIds.length === 1 ? '' : 's'}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      {selected && <EventDrawer eventId={selected} onClose={close} />}
    </div>
  );
}
