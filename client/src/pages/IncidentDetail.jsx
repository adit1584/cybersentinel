import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import EventDrawer from '../components/EventDrawer.jsx';
import ActionsTab from '../components/incident/ActionsTab.jsx';
import EvidenceDrawer from '../components/incident/EvidenceDrawer.jsx';
import FindingsTab from '../components/incident/FindingsTab.jsx';
import ReportTab from '../components/incident/ReportTab.jsx';
import TimelineTab from '../components/incident/TimelineTab.jsx';
import TraceTab from '../components/incident/TraceTab.jsx';
import { Button, Chip, EmptyState, ErrorNote, SeverityBadge, Skeleton } from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { statusTone, when, words } from '../lib/format.js';

const TABS = ['Timeline & Graph', 'Findings', 'Agent Trace', 'Actions', 'Report'];

/** Circular 0–100 gauge. */
function Dial({ value, stroke, children }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="7" className="stroke-slate-800" />
        {value !== null && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            className={`${stroke} transition-[stroke-dashoffset] duration-700`}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - value / 100)}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

const DIAL_STROKE = {
  Critical: 'stroke-red-400',
  High: 'stroke-orange-400',
  Medium: 'stroke-amber-300',
  Low: 'stroke-slate-400',
};

function Scores({ incident }) {
  const { riskBreakdown: risk, confidenceBreakdown: confidence } = incident;
  const factors = [
    { name: 'worst alert', points: risk?.base, base: true },
    ...(risk?.factors ?? []).map((f) => ({
      name: f.name.replace(/([A-Z])/g, ' $1').toLowerCase(),
      points: f.points,
    })),
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="flex items-center gap-5 rounded-xl border border-slate-800/80 bg-slate-950/40 p-4">
        <Dial value={incident.riskScore} stroke={DIAL_STROKE[incident.riskBand]}>
          <div>
            <p className="font-mono text-2xl font-semibold text-slate-50">{incident.riskScore}</p>
            <p className="text-[0.6875rem] text-slate-400">{incident.riskBand}</p>
          </div>
        </Dial>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-200">Risk</p>
          <p className="text-xs text-slate-500">How bad this is if it is real</p>
          <ul className="mt-3 space-y-1 text-xs">
            {factors.map((f) => (
              <li key={f.name} className="flex justify-between gap-3 text-slate-400">
                <span>{f.name}</span>
                <span className="font-mono text-slate-200">
                  {f.base ? '' : '+'}
                  {f.points}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex items-center gap-5 rounded-xl border border-slate-800/80 bg-slate-950/40 p-4">
        <Dial value={incident.confidence} stroke="stroke-cyan-400">
          {incident.confidence === null ? (
            <p className="px-3 text-[0.6875rem] leading-tight text-slate-500">
              not yet investigated
            </p>
          ) : (
            <p className="font-mono text-2xl font-semibold text-slate-50">
              {incident.confidence}
              <span className="text-sm text-slate-400">%</span>
            </p>
          )}
        </Dial>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-200">Confidence</p>
          <p className="text-xs text-slate-500">How well the evidence supports the findings</p>
          {confidence ? (
            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-800">
                <span
                  className="bg-emerald-400"
                  style={{
                    width: `${(confidence.verified / Math.max(1, confidence.total)) * 100}%`,
                  }}
                />
                <span
                  className="bg-red-400"
                  style={{
                    width: `${(confidence.rejected / Math.max(1, confidence.total)) * 100}%`,
                  }}
                />
              </div>
              <p className="text-slate-400">
                <span className="font-mono text-emerald-300">{confidence.verified}</span> verified ·{' '}
                <span className="font-mono text-red-300">{confidence.rejected}</span> rejected · of{' '}
                <span className="font-mono text-slate-200">{confidence.total}</span> claims
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              Run an investigation to have the agents check each claim against the events.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function IncidentDetail() {
  const { incidentId } = useParams();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState(TABS[0]);
  const [eventId, setEventId] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [live, setLive] = useState({});
  const closeEvent = useCallback(() => setEventId(null), []);

  const detail = useQuery({
    queryKey: ['incident', incidentId],
    queryFn: () => api(`/incidents/${incidentId}`),
    refetchInterval: 10_000,
  });
  const llm = useQuery({
    queryKey: ['llm-status'],
    queryFn: () => api('/investigations/status'),
  });
  const latestId = detail.data?.incident.investigationId;
  const investigation = useQuery({
    queryKey: ['investigation', latestId],
    queryFn: () => api(`/investigations/${latestId}`).then((r) => r.investigation),
    enabled: Boolean(latestId),
    refetchInterval: (query) =>
      ['queued', 'running'].includes(query.state.data?.status) ? 3000 : false,
  });
  const actions = useQuery({
    queryKey: ['actions', incidentId],
    queryFn: () => api(`/actions?incidentId=${incidentId}`).then((r) => r.actions),
  });

  const refresh = useCallback(() => {
    for (const key of ['incident', 'investigation', 'actions']) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [queryClient]);
  useEffect(() => setLive({}), [latestId]);
  useSSE('/api/stream/events', {
    investigation: (progress) => {
      if (progress.incidentId !== incidentId) return;
      if (progress.agent) setLive((l) => ({ ...l, [progress.agent]: progress.status }));
      refresh();
    },
    incidents: (ids) => ids.includes(incidentId) && refresh(),
  });

  const run = useMutation({
    mutationFn: () => api(`/incidents/${incidentId}/investigate`, { method: 'POST' }),
    onSuccess: () => {
      setLive({});
      setTab('Agent Trace');
      refresh();
    },
  });
  const setStatus = useMutation({
    mutationFn: (status) => api(`/incidents/${incidentId}`, { method: 'PATCH', body: { status } }),
    onSuccess: refresh,
  });

  const result = investigation.data;
  const catalogue = useMemo(
    () => new Map((result?.evidence ?? []).map((item) => [item.alias, item])),
    [result],
  );

  if (detail.isPending)
    return (
      <div className="grid gap-4">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  if (!detail.data) {
    return (
      <div>
        <ErrorNote error={detail.error} />
        <Link
          className="mt-3 inline-block text-sm text-cyan-300 hover:text-cyan-200"
          to="/incidents"
        >
          ← Back to incidents
        </Link>
      </div>
    );
  }
  const { incident, alerts, timeline, graph, truncated } = detail.data;
  const busy = ['queued', 'running'].includes(result?.status);
  const closed = ['resolved', 'false_positive'].includes(incident.status);

  const openEvidence = (item) =>
    item.kind === 'event' && item.eventIds.length === 1
      ? setEventId(item.eventIds[0])
      : setEvidence(item);

  return (
    <div className="space-y-5">
      <Link
        className="inline-flex items-center gap-1 text-sm text-slate-400 transition-colors hover:text-slate-100"
        to="/incidents"
      >
        ← Incidents
      </Link>
      <section
        className={`relative overflow-hidden rounded-2xl border bg-slate-900 p-6 shadow-panel ${
          incident.riskBand === 'Critical' && !closed ? 'border-red-400/20' : 'border-slate-800/80'
        }`}
      >
        {incident.riskBand === 'Critical' && !closed && (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-red-500/10 blur-3xl"
          />
        )}
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Chip tone={statusTone(incident.status)}>{words(incident.status)}</Chip>
              {busy && (
                <Chip tone="cyan">
                  <span className="live-dot mr-1.5 size-1.5 rounded-full bg-cyan-300" />
                  agents working
                </Chip>
              )}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
              {incident.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              <span className="font-mono text-slate-200">{incident.eventCount}</span> events ·{' '}
              <span className="font-mono text-slate-200">{alerts.length}</span> alerts ·{' '}
              <span className="font-mono text-xs">{when(incident.window.start)}</span> →{' '}
              <span className="font-mono text-xs">{when(incident.window.end)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy || run.isPending || !llm.data?.llmConfigured}
              onClick={() => run.mutate()}
            >
              {busy ? 'Investigating…' : latestId ? 'Re-run investigation' : 'Investigate'}
            </Button>
            {closed ? (
              <Button onClick={() => setStatus.mutate('new')}>Reopen</Button>
            ) : (
              <>
                <Button onClick={() => setStatus.mutate('resolved')}>Resolve</Button>
                <Button variant="ghost" onClick={() => setStatus.mutate('false_positive')}>
                  False positive
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="relative mt-6">
          <Scores incident={incident} />
        </div>
        {llm.data && !llm.data.llmConfigured && (
          <p className="relative mt-4 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-300/20 ring-inset">
            AI investigation is off: add GROQ_API_KEY to .env and restart the server. Detection,
            grouping and risk scoring work without it.
          </p>
        )}
        {incident.newEvidence && !busy && (
          <p className="relative mt-4 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-300/20 ring-inset">
            New evidence arrived after the last investigation. Re-run it to include it.
          </p>
        )}
        <ErrorNote error={run.error ?? setStatus.error} />

        <div className="relative mt-6">
          <p className="mb-2 text-xs font-medium text-slate-500">Rules that fired</p>
          <ul className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {alerts.map((a) => (
              <li
                key={a.alertId}
                className="flex items-center gap-2.5 rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-2 text-xs"
              >
                <span className="font-mono text-slate-500">{a.ruleId}</span>
                <span className="min-w-0 flex-1 truncate text-slate-200" title={a.ruleName}>
                  {a.ruleName}
                </span>
                {a.mitre?.length > 0 && (
                  <span className="hidden font-mono text-[0.6875rem] text-cyan-300/70 2xl:inline">
                    {a.mitre[0]}
                  </span>
                )}
                <SeverityBadge severity={a.severity} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div
        role="tablist"
        className="sticky top-32 z-30 lg:top-16 -mx-1 flex gap-1 overflow-x-auto border-b border-slate-800 bg-slate-950/80 px-1 backdrop-blur-md"
      >
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            type="button"
            aria-selected={tab === name}
            className={`relative shrink-0 px-3 py-2.5 text-sm transition-colors ${
              tab === name
                ? 'text-slate-50 after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-cyan-400'
                : 'text-slate-400 hover:text-slate-100'
            }`}
            onClick={() => setTab(name)}
          >
            {name}
            {name === 'Actions' && actions.data?.length > 0 && (
              <span className="ml-1.5 rounded bg-slate-800 px-1 font-mono text-[0.6875rem] text-slate-300">
                {actions.data.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === TABS[0] && (
        <TimelineTab
          graph={graph}
          timeline={timeline}
          truncated={truncated}
          onSelect={setEventId}
        />
      )}
      {(tab === TABS[1] || tab === TABS[2]) && !latestId && (
        <EmptyState title="Not investigated yet">
          {llm.data?.llmConfigured
            ? 'Press Investigate: seven agents reconstruct the attack, check each claim against the events and propose responses.'
            : 'AI investigation needs GROQ_API_KEY in .env.'}
        </EmptyState>
      )}
      <ErrorNote error={investigation.error} />
      {tab === TABS[1] &&
        result &&
        (busy && result.findings.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-cyan-400/20 bg-cyan-500/5 px-4 py-3 text-sm text-cyan-200">
            <span className="live-dot size-2 rounded-full bg-cyan-300" />
            The agents are working. Findings appear here as each one is verified.
          </div>
        ) : (
          <FindingsTab investigation={result} catalogue={catalogue} onOpen={openEvidence} />
        ))}
      {tab === TABS[2] && result && <TraceTab investigation={result} live={live} />}

      {tab === TABS[3] && <ActionsTab actions={actions.data ?? []} />}
      {tab === TABS[4] && <ReportTab incidentId={incidentId} />}

      {evidence && (
        <EvidenceDrawer
          item={evidence}
          onClose={() => setEvidence(null)}
          onEvent={(id) => {
            setEvidence(null);
            setEventId(id);
          }}
        />
      )}
      {eventId && <EventDrawer eventId={eventId} onClose={closeEvent} />}
    </div>
  );
}
