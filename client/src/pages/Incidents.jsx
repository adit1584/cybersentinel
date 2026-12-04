import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Chip,
  EmptyState,
  ErrorNote,
  inputClass,
  PageHeader,
  Skeleton,
  SortTh,
  table,
} from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { severityBand, statusTone, when, words } from '../lib/format.js';
import { useSort } from '../lib/sort.js';

const STATUSES = ['new', 'investigating', 'awaiting_approval', 'resolved', 'false_positive'];
const BANDS = ['Critical', 'High', 'Medium', 'Low'];
const COLUMNS = {
  risk: (i) => i.riskScore,
  title: (i) => i.title,
  confidence: (i) => i.confidence,
  status: (i) => words(i.status),
  activity: (i) => new Date(i.window.end).getTime(),
};

/** Risk score as a number plus a short bar, coloured by band. */
function RiskCell({ band, score }) {
  const sev = severityBand(score);
  return (
    <div className="flex items-center gap-3">
      <span
        className={`grid h-9 w-11 place-items-center rounded-md font-mono text-sm font-semibold ${sev?.className ?? 'bg-slate-800'}`}
      >
        {score}
      </span>
      <div className="hidden w-16 sm:block">
        <p className="text-xs text-slate-300">{band}</p>
        <div className="mt-1 h-1 rounded-full bg-slate-800">
          <div className={`h-1 rounded-full ${sev?.dot}`} style={{ width: `${score}%` }} />
        </div>
      </div>
    </div>
  );
}

export default function Incidents() {
  const [status, setStatus] = useState('');
  const [band, setBand] = useState('');
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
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
  const all = query.data?.incidents;
  const incidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = all ?? [];
    return q
      ? list.filter((i) =>
          [i.title, i.incidentId, ...i.stages].some((s) => s?.toLowerCase().includes(q)),
        )
      : list;
  }, [all, search]);
  const { sorted, sort, onSort } = useSort(incidents, COLUMNS, { column: 'risk', dir: 'desc' });
  const filtered = Boolean(status || band || search.trim());

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Related alerts grouped into one attack story, ranked by risk."
        actions={
          <>
            <input
              type="search"
              aria-label="Search incidents"
              placeholder="Search incidents"
              className={`${inputClass} w-52`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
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
          </>
        }
      />
      <ErrorNote error={query.error} />
      {query.isPending && (
        <div className="grid gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      )}
      {!query.isPending && incidents.length === 0 && (
        <EmptyState
          title={filtered ? 'No incidents match these filters' : 'No incidents'}
          action={
            !filtered && (
              <Link
                to="/data"
                className="mt-1 text-sm font-medium text-cyan-300 hover:text-cyan-200"
              >
                Replay an attack scenario →
              </Link>
            )
          }
        >
          {filtered
            ? 'Try another search, status or risk band.'
            : 'An incident opens when an alert of severity 40 or higher fires. Related alerts join it automatically.'}
        </EmptyState>
      )}
      {incidents.length > 0 && (
        <div className={`${table.wrap} bg-slate-900`}>
          <table className={table.table}>
            <thead className={table.head}>
              <tr>
                {[
                  ['Risk', 'risk'],
                  ['Incident', 'title'],
                  ['Confidence', 'confidence'],
                  ['Status', 'status'],
                ].map(([label, column]) => (
                  <SortTh key={column} label={label} column={column} sort={sort} onSort={onSort} />
                ))}
                <th className={table.th}>Stages</th>
                <SortTh label="Last activity" column="activity" sort={sort} onSort={onSort} />
              </tr>
            </thead>
            <tbody>
              {sorted.map((i) => (
                <tr
                  key={i.incidentId}
                  className={`${table.row} cursor-pointer align-middle`}
                  onClick={() => navigate(`/incidents/${i.incidentId}`)}
                >
                  <td className={table.td}>
                    <RiskCell band={i.riskBand} score={i.riskScore} />
                  </td>
                  <td className={`${table.td} min-w-64`}>
                    <Link
                      className="font-medium text-slate-100 hover:text-cyan-200"
                      to={`/incidents/${i.incidentId}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {i.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {i.alertIds.length} alert{i.alertIds.length === 1 ? '' : 's'}
                      {i.newEvidence && <span className="text-amber-300"> · new evidence</span>}
                    </p>
                  </td>
                  <td className={`${table.td} font-mono text-slate-300`}>
                    {i.confidence === null ? (
                      <span className="text-slate-500">—</span>
                    ) : (
                      `${i.confidence}%`
                    )}
                  </td>
                  <td className={table.td}>
                    <Chip tone={statusTone(i.status)}>{words(i.status)}</Chip>
                  </td>
                  <td className={table.td}>
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {i.stages.map((s) => (
                        <span
                          key={s}
                          className="rounded-[4px] bg-slate-800/70 px-1.5 py-0.5 text-[0.6875rem] text-slate-400"
                        >
                          {words(s)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className={`${table.td} font-mono text-xs whitespace-nowrap text-slate-400`}>
                    {when(i.window.end)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
