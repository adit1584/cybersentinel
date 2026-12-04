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
    <aside className="drawer fixed inset-y-0 right-0 z-50 w-full max-w-xl overflow-y-auto border-l border-slate-700/60 bg-slate-900/95 p-5 shadow-[-24px_0_48px_-16px_oklch(0.45_0.06_55/0.25)] backdrop-blur-xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-slate-50">Event</h2>
        <Button variant="ghost" onClick={onClose}>
          Close{' '}
          <kbd className="ml-1 rounded border border-slate-700 px-1 font-mono text-[0.625rem] text-slate-500">
            Esc
          </kbd>
        </Button>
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
          <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80 p-3 font-mono text-xs leading-relaxed text-slate-300">
            {JSON.stringify(event, null, 2)}
          </pre>
        </>
      )}
    </aside>
  );
}
