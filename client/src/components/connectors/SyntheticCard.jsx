import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when } from '../../lib/format.js';
import { Button, Card, ErrorNote, inputClass } from '../ui.jsx';

export default function SyntheticCard({ stats, isAdmin }) {
  const queryClient = useQueryClient();
  const [scenarioId, setScenarioId] = useState('');
  const [speed, setSpeed] = useState(120);
  const [noise, setNoise] = useState('none');

  const scenarios = useQuery({
    queryKey: ['scenarios'],
    queryFn: () => api('/synthetic/scenarios').then((r) => r.scenarios),
  });
  const status = useQuery({
    queryKey: ['synthetic-status'],
    queryFn: () => api('/synthetic/status'),
    refetchInterval: (query) => (query.state.data?.running ? 1000 : false),
  });
  const control = useMutation({
    mutationFn: ({ path, body }) => api(path, { method: 'POST', body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['synthetic-status'] }),
  });

  const reset = useMutation({
    mutationFn: () => api('/synthetic/reset', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const selected = scenarioId || scenarios.data?.[0]?.id || '';
  const description = scenarios.data?.find((s) => s.id === selected)?.description;
  const run = status.data;

  return (
    <Card title="Synthetic stream">
      <p className="text-sm text-slate-400">
        {stats.eventCount} events · last: {when(stats.lastEventAt)}
      </p>
      <div className="mt-3 flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Scenario
          <select
            className={inputClass}
            value={selected}
            onChange={(e) => setScenarioId(e.target.value)}
          >
            {scenarios.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-slate-500">{description}</p>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm">
            Speed (×)
            <input
              className={inputClass}
              type="number"
              min={1}
              max={3600}
              value={speed}
              onChange={(e) => setSpeed(e.target.value)}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm">
            Noise
            <select className={inputClass} value={noise} onChange={(e) => setNoise(e.target.value)}>
              <option value="none">None</option>
              <option value="low">Low</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <div className="flex items-center gap-3">
          {run?.running ? (
            <Button variant="danger" onClick={() => control.mutate({ path: '/synthetic/stop' })}>
              Stop
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={!selected || control.isPending}
              onClick={() =>
                control.mutate({
                  path: '/synthetic/start',
                  body: { scenarioId: selected, speed: Number(speed), noise },
                })
              }
            >
              Start
            </Button>
          )}
          {run?.scenarioId && (
            <span className="text-sm text-slate-400">
              {run.running ? 'Running' : 'Stopped'}: {run.emitted}/{run.total} events
            </span>
          )}
        </div>
      </div>
      <ErrorNote error={control.error ?? scenarios.error ?? reset.error} />
      {isAdmin && (
        <div className="mt-3 border-t border-slate-800 pt-3">
          <Button
            variant="danger"
            disabled={reset.isPending}
            onClick={() =>
              window.confirm(
                'Delete all synthetic events and the alerts, incidents and reports built from them?',
              ) && reset.mutate()
            }
          >
            Reset demo data
          </Button>
          {reset.data && (
            <p className="mt-1 text-xs text-slate-400">
              Removed {reset.data.events} events and {reset.data.incidents} incidents.
            </p>
          )}
        </div>
      )}
      {run?.error && <p className="mt-2 text-sm text-red-300">{run.error}</p>}
    </Card>
  );
}
