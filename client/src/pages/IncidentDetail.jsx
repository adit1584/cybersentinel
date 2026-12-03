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
import { Button, Card, ErrorNote } from '../components/ui.jsx';
import { useSSE } from '../hooks/useSSE.js';
import { api } from '../lib/api.js';
import { bandClass, when, words } from '../lib/format.js';

const TABS = ['Timeline & Graph', 'Findings', 'Agent Trace', 'Actions', 'Report'];

function Scores({ incident }) {
  const { riskBreakdown: risk, confidenceBreakdown: confidence } = incident;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded border border-slate-800 p-3">
        <p className="text-xs uppercase text-slate-500">Risk (how bad if real)</p>
        <p
          className={`mt-1 inline-block rounded px-2 py-0.5 text-lg ${bandClass(incident.riskBand)}`}
        >
          {incident.riskBand} {incident.riskScore}
        </p>
        <ul className="mt-2 text-xs text-slate-400">
          <li>Worst alert: {risk?.base}</li>
          {risk?.factors.map((f) => (
            <li key={f.name}>
              {f.name.replace(/([A-Z])/g, ' $1').toLowerCase()}: +{f.points}
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded border border-slate-800 p-3">
        <p className="text-xs uppercase text-slate-500">Confidence (how well supported)</p>
        <p className="mt-1 text-lg">
          {incident.confidence === null ? 'Not investigated' : `${incident.confidence}%`}
        </p>
        {confidence && (
          <p className="mt-2 text-xs text-slate-400">
            {confidence.verified} of {confidence.total} claims verified, {confidence.rejected}{' '}
            rejected
          </p>
        )}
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

  if (detail.isPending) return <p className="text-slate-400">Loading…</p>;
  if (!detail.data) {
    return (
      <div>
        <ErrorNote error={detail.error} />
        <Link className="text-sm underline" to="/incidents">
          Back to incidents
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
    <div className="space-y-4">
      <Link className="text-sm text-slate-400 hover:underline" to="/incidents">
        ← Incidents
      </Link>
      <Card
        title={incident.title}
        aside={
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
                <Button onClick={() => setStatus.mutate('false_positive')}>False positive</Button>
              </>
            )}
          </div>
        }
      >
        <p className="mb-3 text-sm text-slate-400">
          {words(incident.status)} · {incident.eventCount} events · {alerts.length} alerts ·{' '}
          {when(incident.window.start)} to {when(incident.window.end)}
        </p>
        <Scores incident={incident} />
        {llm.data && !llm.data.llmConfigured && (
          <p className="mt-3 rounded border border-amber-800 bg-amber-950/30 p-2 text-sm text-amber-200">
            AI investigation is off: add GROQ_API_KEY to .env and restart the server. Detection,
            grouping and risk scoring work without it.
          </p>
        )}
        {incident.newEvidence && !busy && (
          <p className="mt-3 text-sm text-amber-300">
            New evidence arrived after the last investigation. Re-run it to include it.
          </p>
        )}
        <ErrorNote error={run.error ?? setStatus.error} />
        <ul className="mt-3 flex flex-wrap gap-2 text-xs">
          {alerts.map((a) => (
            <li key={a.alertId} className="rounded border border-slate-800 px-2 py-1">
              {a.ruleId} {a.ruleName} <span className="text-slate-500">({a.severity})</span>
              {a.mitre?.length > 0 && (
                <span className="ml-1 font-mono text-slate-500">{a.mitre.join(' ')}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <div role="tablist" className="flex gap-1 border-b border-slate-800">
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            type="button"
            aria-selected={tab === name}
            className={`px-3 py-1.5 text-sm ${tab === name ? 'border-b-2 border-cyan-400 text-white' : 'text-slate-400'}`}
            onClick={() => setTab(name)}
          >
            {name}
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
        <p className="text-sm text-slate-500">This incident has not been investigated yet.</p>
      )}
      <ErrorNote error={investigation.error} />
      {tab === TABS[1] &&
        result &&
        (busy && result.findings.length === 0 ? (
          <p className="text-sm text-slate-400">The agents are working…</p>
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
