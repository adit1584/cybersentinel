import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, Card, EmptyState, ErrorNote, inputClass, Skeleton } from '../ui.jsx';

/**
 * Plain-language names for the editable numbers. The allowed ranges mirror
 * server/src/config/thresholds.js, which still validates every save.
 */
const RULES = {
  R001: { name: 'Repeated failed logins' },
  R002: { name: 'Login after repeated failures' },
  R006: { name: 'Sensitive access after a suspicious login' },
  R007: { name: 'Unusual outbound data transfer' },
  R008: { name: 'Access key or token created' },
  R011: { name: 'Activity outside usual hours' },
  R012: { name: 'Impossible travel between logins' },
};
const FIELDS = {
  threshold: ['Failed logins before alerting', 'count', 2, 1000],
  failures: ['Failures before the login counts', 'count', 1, 1000],
  windowMinutes: ['Time window', 'minutes', 1, 240],
  multiplier: ['Times the user’s usual transfer', '×', 2, 1000],
  absoluteBytes: ['Always alert above', 'bytes', 1_000_000, 1e12],
  minBytes: ['Ignore transfers below', 'bytes', 0, 1e12],
  minSamples: ['Past transfers needed first', 'count', 1, 1000],
  elevatedSeverity: ['Severity after a suspicious login', '1–100', 1, 100],
  toleranceHours: ['Hours either side of usual', 'hours', 0, 11],
  maxKmh: ['Fastest believable travel', 'km/h', 100, 100_000],
  minKm: ['Ignore distances under', 'km', 1, 20_000],
};

export default function ThresholdsCard() {
  const queryClient = useQueryClient();
  const [changes, setChanges] = useState({});
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: ['thresholds'],
    queryFn: () => api('/settings/detection').then((r) => r.rules),
  });
  const save = useMutation({
    mutationFn: () => {
      // Every editable value is sent, so earlier changes are kept.
      const body = {};
      for (const [id, values] of Object.entries(query.data)) {
        if (!RULES[id] || !Object.keys(values).length) continue;
        body[id] = Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, Number(changes[`${id}.${k}`] ?? v)]),
        );
      }
      return api('/settings/detection', { method: 'PUT', body });
    },
    onSuccess: () => {
      setChanges({});
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ['thresholds'] });
    },
  });

  const editable = Object.entries(query.data ?? {}).filter(
    ([id, values]) => RULES[id] && Object.keys(values).length,
  );
  const changed = Object.keys(changes).length;
  const invalid = Object.entries(changes).some(([key, value]) => {
    const [, min, max] = FIELDS[key.split('.')[1]]?.slice(1) ?? [];
    const n = Number(value);
    return value === '' || !Number.isInteger(n) || (min !== undefined && (n < min || n > max));
  });

  return (
    <Card
      title="Detection thresholds"
      aside={<span className="text-xs text-slate-500">Applies to new events</span>}
    >
      {query.isPending ? (
        <div className="grid gap-2" role="status" aria-label="Loading thresholds">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : editable.length === 0 ? (
        !query.error && (
          <EmptyState title="Nothing to adjust">
            No detection rule currently exposes an editable threshold.
          </EmptyState>
        )
      ) : (
        <div className="max-h-[26rem] space-y-3 overflow-y-auto pr-1">
          {editable.map(([id, values]) => (
            <fieldset key={id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              <legend className="px-1 text-sm font-medium text-slate-100">
                {RULES[id].name} <span className="font-mono text-xs text-slate-500">{id}</span>
              </legend>
              <div className="grid gap-2">
                {Object.entries(values).map(([k, v]) => {
                  const [label, unit, min, max] = FIELDS[k] ?? [k, '', undefined, undefined];
                  const key = `${id}.${k}`;
                  const value = changes[key] ?? v;
                  const isChanged = key in changes;
                  return (
                    <label key={k} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-slate-300">
                        {label}
                        {isChanged && (
                          <span className="ml-1.5 text-xs text-amber-300">· was {v}</span>
                        )}
                      </span>
                      <span className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={min}
                          max={max}
                          className={`${inputClass} w-32 text-right tabular-nums ${isChanged ? 'border-amber-400/60' : ''}`}
                          value={value}
                          onChange={(e) => {
                            setSaved(false);
                            setChanges((c) => ({ ...c, [key]: e.target.value }));
                          }}
                        />
                        <span className="w-14 text-xs text-slate-500">{unit}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {editable.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            disabled={!changed || invalid || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'Saving…' : 'Save changes'}
          </Button>
          {changed > 0 && (
            <Button variant="ghost" onClick={() => setChanges({})}>
              Undo
            </Button>
          )}
          <p className="text-xs text-slate-500" aria-live="polite">
            {invalid
              ? 'A value is outside its allowed range.'
              : changed
                ? `${changed} unsaved change${changed === 1 ? '' : 's'}`
                : saved
                  ? 'Saved. New events use these values.'
                  : 'Change a number to enable Save. The evaluation always uses the defaults.'}
          </p>
        </div>
      )}
      <ErrorNote error={save.error ?? query.error} />
    </Card>
  );
}
