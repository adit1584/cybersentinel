import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, ErrorNote } from '../ui.jsx';

/** A cited item: either a runbook passage or one step made of one or more events. */
export default function EvidenceDrawer({ item, onClose, onEvent }) {
  const chunk = useQuery({
    queryKey: ['chunk', item.chunkId],
    queryFn: () => api(`/chunks/${item.chunkId}`).then((r) => r.chunk),
    enabled: item.kind === 'chunk',
  });
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside className="drawer fixed inset-y-0 right-0 z-50 w-full max-w-xl overflow-y-auto border-l border-slate-700/60 bg-slate-900/95 p-5 shadow-[-24px_0_48px_-16px_oklch(0.45_0.06_55/0.25)] backdrop-blur-xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-slate-50">
          Evidence {item.alias}
        </h2>
        <Button variant="ghost" onClick={onClose}>
          Close{' '}
          <kbd className="ml-1 rounded border border-slate-700 px-1 font-mono text-[0.625rem] text-slate-500">
            Esc
          </kbd>
        </Button>
      </div>
      {item.kind === 'chunk' ? (
        <>
          <ErrorNote error={chunk.error} />
          <p className="text-xs text-slate-500">
            {chunk.data?.filename} · page {chunk.data?.page}
          </p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{chunk.data?.text}</p>
        </>
      ) : (
        <>
          <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/80 p-3 font-mono text-xs leading-relaxed text-slate-300">
            {item.line}
          </pre>
          <p className="mt-3 text-sm text-slate-400">{item.eventIds.length} event(s):</p>
          <ul className="mt-1 space-y-1">
            {item.eventIds.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className="font-mono text-xs text-cyan-300 hover:underline"
                  onClick={() => onEvent(id)}
                >
                  {id}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
