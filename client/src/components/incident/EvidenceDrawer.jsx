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
  return (
    <aside className="fixed inset-y-0 right-0 z-10 w-full max-w-xl overflow-y-auto border-l border-slate-800 bg-slate-900 p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Evidence {item.alias}</h2>
        <Button onClick={onClose}>Close</Button>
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
          <pre className="whitespace-pre-wrap rounded bg-slate-950 p-3 text-xs">{item.line}</pre>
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
