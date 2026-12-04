import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DownloadLinks, ReportView } from '../components/incident/ReportTab.jsx';
import { Card, EmptyState, ErrorNote, PageHeader, Skeleton } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { when } from '../lib/format.js';

export default function Reports() {
  const [chosen, setChosen] = useState(null);
  const query = useQuery({
    queryKey: ['reports', 'all'],
    queryFn: () => api('/reports').then((r) => r.reports),
  });

  return (
    <>
      <PageHeader
        title="Reports"
        description="Incident write-ups with verified and rejected findings, ready to download as Markdown or PDF."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <Card title="Library" className="lg:sticky lg:top-20 lg:self-start">
          <ErrorNote error={query.error} />
          {query.isPending && (
            <div className="grid gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          )}
          {query.data?.length === 0 && (
            <EmptyState title="No reports yet">
              Open an incident and use its Report tab to generate one.
            </EmptyState>
          )}
          <ul className="-mx-2 space-y-1 text-sm">
            {query.data?.map((r) => (
              <li key={r.reportId}>
                <button
                  type="button"
                  aria-current={chosen === r.reportId || undefined}
                  className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                    chosen === r.reportId
                      ? 'bg-cyan-500/10 ring-1 ring-cyan-400/25 ring-inset'
                      : 'hover:bg-slate-800/50'
                  }`}
                  onClick={() => setChosen(r.reportId)}
                >
                  <span
                    className={`block font-medium ${chosen === r.reportId ? 'text-cyan-200' : 'text-slate-200'}`}
                  >
                    {r.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    <span className="font-mono">{when(r.generatedAt)}</span> · {r.generatedBy}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Preview" aside={chosen && <DownloadLinks reportId={chosen} />}>
          {chosen ? (
            <ReportView reportId={chosen} />
          ) : (
            <EmptyState title="Choose a report">
              Pick one from the library to read it here.
            </EmptyState>
          )}
        </Card>
      </div>
    </>
  );
}
