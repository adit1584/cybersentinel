import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when } from '../../lib/format.js';
import { Button, ErrorNote } from '../ui.jsx';

export function ReportView({ reportId }) {
  const report = useQuery({
    queryKey: ['report', reportId],
    queryFn: () => api(`/reports/${reportId}`).then((r) => r.report),
  });
  return (
    <>
      <ErrorNote error={report.error} />
      {report.data && (
        // Shown as plain text: report content partly comes from outside parties.
        <pre className="max-h-[34rem] overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-3 text-xs">
          {report.data.content}
        </pre>
      )}
    </>
  );
}

export function DownloadLinks({ reportId }) {
  const url = `/api/reports/${reportId}/download`;
  return (
    <span className="flex gap-3 text-sm">
      <a className="text-cyan-300 underline" href={url}>
        Download Markdown
      </a>
      <a className="text-cyan-300 underline" href={`${url}?format=pdf`}>
        Download PDF
      </a>
    </span>
  );
}

export default function ReportTab({ incidentId }) {
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState(null);
  const reports = useQuery({
    queryKey: ['reports', incidentId],
    queryFn: () => api(`/reports?incidentId=${incidentId}`).then((r) => r.reports),
  });
  const create = useMutation({
    mutationFn: () => api(`/reports/${incidentId}`, { method: 'POST' }),
    onSuccess: ({ report }) => {
      setChosen(report.reportId);
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
  const current = chosen ?? reports.data?.[0]?.reportId;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={create.isPending} onClick={() => create.mutate()}>
          Generate report
        </Button>
        {reports.data?.length > 0 && (
          <select
            aria-label="Earlier reports"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm"
            value={current}
            onChange={(e) => setChosen(e.target.value)}
          >
            {reports.data.map((r) => (
              <option key={r.reportId} value={r.reportId}>
                {when(r.generatedAt)}
              </option>
            ))}
          </select>
        )}
        {current && <DownloadLinks reportId={current} />}
      </div>
      <ErrorNote error={create.error ?? reports.error} />
      {current ? (
        <ReportView reportId={current} />
      ) : (
        <p className="text-sm text-slate-500">No report yet.</p>
      )}
    </div>
  );
}
