import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, ErrorNote, inputClass } from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { bandClass, when, words } from '../lib/format.js';

const STATUSES = ['new', 'investigating', 'awaiting_approval', 'resolved', 'false_positive'];
const BANDS = ['Critical', 'High', 'Medium', 'Low'];

export default function Incidents() {
  const [status, setStatus] = useState('');
  const [band, setBand] = useState('');
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['incidents', status, band],
    queryFn: () =>
      api(
        `/incidents?${new URLSearchParams({ ...(status && { status }), ...(band && { band }) })}`,
      ),
    refetchInterval: 15_000,
  });
  useSSE('/api/stream/events', {
    incidents: () => queryClient.invalidateQueries({ queryKey: ['incidents'] }),
  });
  const incidents = query.data?.incidents ?? [];

  return (
    <Card
      title="Incidents"
      aside={
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Status"
            className={inputClass}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {words(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Risk band"
            className={inputClass}
            value={band}
            onChange={(e) => setBand(e.target.value)}
          >
            <option value="">All risk bands</option>
            {BANDS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </div>
      }
    >
      <ErrorNote error={query.error} />
      {!query.isPending && incidents.length === 0 && (
        <p className="py-8 text-center text-sm text-slate-500">
          No incidents. They are created when alerts of severity 40 or higher fire.
        </p>
      )}
      {incidents.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                {['Risk', 'Confidence', 'Incident', 'Status', 'Stages', 'Last activity'].map(
                  (h) => (
                    <th key={h} className="px-2 py-1 font-medium">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {incidents.map((i) => (
                <tr key={i.incidentId} className="border-t border-slate-800 align-top">
                  <td className="px-2 py-2">
                    <span
                      className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${bandClass(i.riskBand)}`}
                    >
                      {i.riskBand} {i.riskScore}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-slate-400">
                    {i.confidence === null ? '—' : `${i.confidence}%`}
                  </td>
                  <td className="px-2 py-2">
                    <Link className="hover:underline" to={`/incidents/${i.incidentId}`}>
                      {i.title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {i.alertIds.length} alert{i.alertIds.length === 1 ? '' : 's'}
                      {i.newEvidence && <span className="text-amber-300"> · new evidence</span>}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">{words(i.status)}</td>
                  <td className="px-2 py-2 text-xs text-slate-400">
                    {i.stages.map(words).join(', ')}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-400">
                    {when(i.window.end)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
