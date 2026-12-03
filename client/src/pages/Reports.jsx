import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DownloadLinks, ReportView } from '../components/incident/ReportTab.jsx';
import { Card, ErrorNote } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { when } from '../lib/format.js';

export default function Reports() {
  const [chosen, setChosen] = useState(null);
  const query = useQuery({
    queryKey: ['reports', 'all'],
    queryFn: () => api('/reports').then((r) => r.reports),
  });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Card title="Reports">
        <ErrorNote error={query.error} />
        {query.data?.length === 0 && (
          <p className="text-sm text-slate-500">None yet. Generate one from an incident.</p>
        )}
        <ul className="space-y-2 text-sm">
          {query.data?.map((r) => (
            <li key={r.reportId}>
              <button
                type="button"
                className={`text-left hover:underline ${chosen === r.reportId ? 'text-cyan-300' : ''}`}
                onClick={() => setChosen(r.reportId)}
              >
                {r.title}
              </button>
              <p className="text-xs text-slate-500">
                {when(r.generatedAt)} · {r.generatedBy}
              </p>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Preview" aside={chosen && <DownloadLinks reportId={chosen} />}>
        {chosen ? (
          <ReportView reportId={chosen} />
        ) : (
          <p className="text-sm text-slate-500">Choose a report.</p>
        )}
      </Card>
    </div>
  );
}
