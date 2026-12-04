import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ActionCard } from '../components/incident/ActionsTab.jsx';
import { EmptyState, ErrorNote, PageHeader, Skeleton } from '../components/ui.jsx';
import { api } from '../lib/api.js';

const FILTERS = [
  ['proposed', 'Waiting'],
  ['simulated_executed', 'Approved'],
  ['rejected', 'Rejected'],
  ['', 'All'],
];

export default function ResponseCenter() {
  const [status, setStatus] = useState('proposed');
  const query = useQuery({
    queryKey: ['actions', 'all', status],
    queryFn: () => api(`/actions${status && `?status=${status}`}`).then((r) => r.actions),
    refetchInterval: 10_000,
  });

  return (
    <>
      <PageHeader
        title="Response"
        description="Actions suggested for your incidents, waiting for you to approve or reject. Approving only records a simulation; nothing is changed for real."
        actions={
          <div
            role="radiogroup"
            aria-label="Status"
            className="flex rounded-lg bg-slate-900/80 p-1 ring-1 ring-slate-800"
          >
            {FILTERS.map(([value, label]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={status === value}
                onClick={() => setStatus(value)}
                className={`rounded-md px-3 py-1 text-sm transition-colors ${
                  status === value
                    ? 'bg-slate-700/80 text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />
      <ErrorNote error={query.error} />
      {query.isPending && (
        <div className="grid gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      )}
      {query.data?.length === 0 && (
        <EmptyState title={status === 'proposed' ? 'Nothing waiting for you' : 'Nothing here'}>
          {status === 'proposed'
            ? 'New proposals appear when an investigation finishes.'
            : 'Try another filter.'}
        </EmptyState>
      )}
      <div className="grid gap-4">
        {query.data?.map((a) => (
          <div key={a.actionId}>
            <Link
              className="mb-1.5 inline-block font-mono text-xs text-slate-500 transition-colors hover:text-cyan-300"
              to={`/incidents/${a.incidentId}`}
            >
              incident {a.incidentId.slice(0, 8)} →
            </Link>
            <ul>
              <ActionCard action={a} />
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
