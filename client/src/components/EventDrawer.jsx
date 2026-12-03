import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { when } from '../lib/format.js';
import { Button, ErrorNote, SeverityBadge } from './ui.jsx';

export default function EventDrawer({ eventId, onClose }) {
  const detail = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => api(`/events/${eventId}`),
  });

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { event, alerts } = detail.data ?? {};
  return (
    <aside className="fixed inset-y-0 right-0 z-10 w-full max-w-xl overflow-y-auto border-l border-slate-800 bg-slate-900 p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Event</h2>
        <Button onClick={onClose}>Close</Button>
      </div>
      {detail.isPending && <p className="text-slate-400">Loading…</p>}
      <ErrorNote error={detail.error} />
      {event && (
        <>
          <p className="text-sm text-slate-400">
            {event.action} · {event.source} · {when(event.timestamp)}
          </p>
          <p className="mb-3 break-all font-mono text-xs text-slate-500">{event.eventId}</p>
          {alerts.length > 0 && (
            <ul className="mb-3 space-y-1">
              {alerts.map((a) => (
                <li key={a.alertId} className="flex items-center gap-2 text-sm">
                  <SeverityBadge severity={a.severity} />
                  <span>
                    {a.ruleId}: {a.ruleName} ({a.eventIds.length} events)
                  </span>
                </li>
              ))}
            </ul>
          )}
          {/* Rendered as text: event content comes from outside and is never treated as markup. */}
          <pre className="overflow-x-auto rounded bg-slate-950 p-3 text-xs">
            {JSON.stringify(event, null, 2)}
          </pre>
        </>
      )}
    </aside>
  );
}
