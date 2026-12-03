import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, Card, ErrorNote, inputClass } from '../ui.jsx';

export default function ThresholdsCard() {
  const queryClient = useQueryClient();
  const [changes, setChanges] = useState({});
  const query = useQuery({
    queryKey: ['thresholds'],
    queryFn: () => api('/settings/detection').then((r) => r.rules),
  });
  const save = useMutation({
    mutationFn: () => {
      // Every editable value is sent, so earlier changes are kept.
      const body = {};
      for (const [id, values] of Object.entries(query.data)) {
        if (!Object.keys(values).length) continue;
        body[id] = Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, Number(changes[`${id}.${k}`] ?? v)]),
        );
      }
      return api('/settings/detection', { method: 'PUT', body });
    },
    onSuccess: () => {
      setChanges({});
      queryClient.invalidateQueries({ queryKey: ['thresholds'] });
    },
  });

  return (
    <Card title="Detection thresholds">
      <div className="max-h-72 space-y-2 overflow-y-auto">
        {Object.entries(query.data ?? {})
          .filter(([, values]) => Object.keys(values).length)
          .map(([id, values]) => (
            <fieldset key={id} className="text-sm">
              <legend className="font-mono text-xs text-slate-500">{id}</legend>
              {Object.entries(values).map(([k, v]) => (
                <label key={k} className="flex items-center justify-between gap-2">
                  <span>{k}</span>
                  <input
                    type="number"
                    className={`${inputClass} w-32`}
                    value={changes[`${id}.${k}`] ?? v}
                    onChange={(e) => setChanges((c) => ({ ...c, [`${id}.${k}`]: e.target.value }))}
                  />
                </label>
              ))}
            </fieldset>
          ))}
      </div>
      <Button
        variant="primary"
        className="mt-3"
        disabled={!Object.keys(changes).length || save.isPending}
        onClick={() => save.mutate()}
      >
        Save
      </Button>
      <p className="mt-1 text-xs text-slate-500">
        Applies to new events. The evaluation always uses the defaults.
      </p>
      <ErrorNote error={save.error ?? query.error} />
    </Card>
  );
}
