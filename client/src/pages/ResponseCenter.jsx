import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ActionCard } from '../components/incident/ActionsTab.jsx';
import { Card, ErrorNote, inputClass } from '../components/ui.jsx';
import { api } from '../lib/api.js';

export default function ResponseCenter() {
  const [status, setStatus] = useState('proposed');
  const query = useQuery({
    queryKey: ['actions', 'all', status],
    queryFn: () => api(`/actions${status && `?status=${status}`}`).then((r) => r.actions),
    refetchInterval: 10_000,
  });

  return (
    <Card
      title="Response center"
      aside={
        <select
          aria-label="Status"
          className={inputClass}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="proposed">Waiting for a decision</option>
          <option value="simulated_executed">Approved (simulated)</option>
          <option value="rejected">Rejected</option>
          <option value="">All</option>
        </select>
      }
    >
      <p className="mb-3 text-sm text-slate-400">
        Approving writes a simulation log. Nothing is executed.
      </p>
      <ErrorNote error={query.error} />
      {query.data?.length === 0 && <p className="text-sm text-slate-500">Nothing here.</p>}
      <div className="space-y-3">
        {query.data?.map((a) => (
          <div key={a.actionId}>
            <Link className="text-xs text-cyan-300 underline" to={`/incidents/${a.incidentId}`}>
              Incident {a.incidentId.slice(0, 8)}
            </Link>
            <ul>
              <ActionCard action={a} />
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}
