import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when } from '../../lib/format.js';
import { Button, Card, ErrorNote, inputClass } from '../ui.jsx';

export default function UploadCard({ stats }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [mapping, setMapping] = useState({});

  const form = (extra = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(extra)) data.append(key, value);
    data.append('file', file);
    return data;
  };

  const preview = useMutation({
    mutationFn: () => api('/evidence/events/preview', { method: 'POST', form: form() }),
    onSuccess: (data) => setMapping(data.suggestedMapping),
  });
  const ingest = useMutation({
    mutationFn: () =>
      api('/evidence/events', {
        method: 'POST',
        form: form({ mapping: JSON.stringify(mapping) }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connectors'] }),
  });

  const choose = (field) => (e) => {
    setMapping((current) => {
      const next = { ...current };
      if (e.target.value) next[field] = e.target.value;
      else delete next[field];
      return next;
    });
  };
  const result = ingest.data;

  return (
    <Card title="Manual evidence upload">
      <p className="text-sm text-slate-400">
        {stats.eventCount} events · last: {when(stats.lastEventAt)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          aria-label="CSV or JSON file"
          type="file"
          accept=".csv,.json"
          className="text-sm"
          onChange={(e) => {
            setFile(e.target.files[0] ?? null);
            preview.reset();
            ingest.reset();
          }}
        />
        <Button disabled={!file || preview.isPending} onClick={() => preview.mutate()}>
          Preview
        </Button>
      </div>
      <ErrorNote error={preview.error} />

      {preview.data && (
        <div className="mt-3">
          <p className="text-sm">
            {preview.data.rowCount} rows. Match columns to fields (timestamp and action are
            required):
          </p>
          <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
            {preview.data.fields.map((field) => (
              <label key={field} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono">{field}</span>
                <select
                  className={`${inputClass} w-36`}
                  value={mapping[field] ?? ''}
                  onChange={choose(field)}
                >
                  <option value="">—</option>
                  {preview.data.columns.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <Button
            variant="primary"
            className="mt-3"
            disabled={!mapping.timestamp || !mapping.action || ingest.isPending}
            onClick={() => ingest.mutate()}
          >
            Ingest
          </Button>
        </div>
      )}
      <ErrorNote error={ingest.error} />

      {result && (
        <div className="mt-3 text-sm">
          <p>
            Added {result.inserted}, skipped {result.duplicates} duplicates, rejected{' '}
            {result.invalidCount}. Alerts raised or extended: {result.alerts}.
          </p>
          <ul className="mt-1 text-xs text-amber-300">
            {result.invalid.map((i) => (
              <li key={i.row}>
                Row {i.row}: {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
