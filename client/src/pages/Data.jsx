import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import GitHubCard from '../components/connectors/GitHubCard.jsx';
import SyntheticCard from '../components/connectors/SyntheticCard.jsx';
import DropZone from '../components/upload/DropZone.jsx';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNote,
  inputClass,
  PageHeader,
  Skeleton,
} from '../components/ui.jsx';
import { api } from '../lib/api.js';

const MAX_BYTES = 10 * 1024 * 1024;
const LOG_TYPES = ['csv', 'json'];
const DOC_TYPES = ['pdf', 'md', 'txt'];

// Plain names for the fields an uploaded row can fill.
const LABELS = {
  timestamp: 'Time',
  action: 'Action',
  category: 'Category',
  outcome: 'Outcome',
  'actor.username': 'User name',
  'actor.userId': 'User ID',
  'actor.email': 'User email',
  'target.resource': 'Resource',
  'target.path': 'File path',
  'target.repo': 'Repository',
  'target.account': 'Target account',
  'target.role': 'Role',
  'target.sensitive': 'Sensitive (true/false)',
  'network.srcIp': 'Source IP',
  'network.dstIp': 'Destination IP',
  'network.geo.country': 'Country',
  'network.userAgent': 'User agent',
  'network.bytesOut': 'Bytes sent',
  'device.hostname': 'Host name',
  'device.os': 'Operating system',
};
const REQUIRED = ['timestamp', 'action'];

const extension = (name) => name.toLowerCase().split('.').pop();
const size = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;

/** A small CSV with recent timestamps, in column names the importer recognises by itself. */
function downloadSample() {
  const at = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const rows = [
    ['time', 'action', 'user', 'ip', 'outcome', 'country'],
    ...Array.from({ length: 6 }, (_, i) => [
      at(30 - i),
      'login_failed',
      'sam',
      '203.0.113.5',
      'failure',
      'RO',
    ]),
    [at(23), 'login_success', 'sam', '203.0.113.5', 'success', 'RO'],
    [at(20), 'file_download', 'sam', '203.0.113.5', 'success', 'RO'],
  ];
  const blob = new Blob([rows.map((r) => r.join(',')).join('\n') + '\n'], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'cybersentinel-sample.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function Step({ n, title, done, children }) {
  return (
    <li className="flex gap-3">
      <span
        className={`grid size-6 shrink-0 place-items-center rounded-full font-mono text-xs ${
          done ? 'bg-emerald-400 text-white' : 'bg-slate-800 text-slate-300'
        }`}
      >
        {done ? '✓' : n}
      </span>
      <div className="min-w-0 flex-1 pb-1">
        <p className="text-sm font-medium text-slate-100">{title}</p>
        {children}
      </div>
    </li>
  );
}

function LogImport({ file, onReset }) {
  const queryClient = useQueryClient();
  const [mapping, setMapping] = useState({});
  const [adjust, setAdjust] = useState(false);

  const form = (extra = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(extra)) data.append(key, value);
    data.append('file', file);
    return data;
  };
  const preview = useQuery({
    queryKey: ['upload-preview', file.name, file.size, file.lastModified],
    queryFn: async () => {
      const data = await api('/evidence/events/preview', { method: 'POST', form: form() });
      setMapping(data.suggestedMapping);
      if (REQUIRED.some((f) => !data.suggestedMapping[f])) setAdjust(true);
      return data;
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const ingest = useMutation({
    mutationFn: () =>
      api('/evidence/events', { method: 'POST', form: form({ mapping: JSON.stringify(mapping) }) }),
    onSuccess: () => {
      for (const key of ['connectors', 'overview', 'incidents', 'events', 'alerts']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const data = preview.data;
  const missing = REQUIRED.filter((f) => !mapping[f]);
  const matched = Object.entries(mapping);
  const result = ingest.data;

  return (
    <ol className="space-y-5">
      <Step n={1} title="File received" done>
        <p className="mt-0.5 text-xs text-slate-500">
          <span className="font-mono text-slate-300">{file.name}</span> · {size(file.size)}
        </p>
      </Step>

      <Step n={2} title="Match columns" done={Boolean(data) && missing.length === 0}>
        {preview.isPending && <p className="mt-1 text-xs text-slate-500">Reading the file…</p>}
        <ErrorNote error={preview.error} />
        {data && (
          <div className="mt-2">
            <p className="text-sm text-slate-400">
              Found <span className="font-mono text-slate-100">{data.rowCount}</span> rows.{' '}
              {missing.length === 0
                ? `We matched ${matched.length} column${matched.length === 1 ? '' : 's'} automatically.`
                : `Please choose the column for ${missing.map((f) => LABELS[f]).join(' and ')}.`}
            </p>
            {!adjust && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {matched.map(([field, column]) => (
                  <Chip key={field} tone={REQUIRED.includes(field) ? 'cyan' : 'slate'}>
                    {LABELS[field] ?? field} ← <span className="ml-1 font-mono">{column}</span>
                  </Chip>
                ))}
              </div>
            )}
            {adjust && (
              <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 sm:grid-cols-2">
                {data.fields.map((field) => (
                  <label key={field} className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={
                        REQUIRED.includes(field) ? 'font-medium text-slate-100' : 'text-slate-400'
                      }
                    >
                      {LABELS[field] ?? field}
                      {REQUIRED.includes(field) && <span className="text-red-300"> *</span>}
                    </span>
                    <select
                      className={`${inputClass} w-40`}
                      value={mapping[field] ?? ''}
                      onChange={(e) =>
                        setMapping((m) => {
                          const next = { ...m };
                          if (e.target.value) next[field] = e.target.value;
                          else delete next[field];
                          return next;
                        })
                      }
                    >
                      <option value="">— not in file —</option>
                      {data.columns.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setAdjust(!adjust)}
              className="mt-2 text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              {adjust ? 'Hide column matching' : 'Adjust matching'}
            </button>
          </div>
        )}
      </Step>

      <Step n={3} title="Import" done={Boolean(result)}>
        {!result ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={!data || missing.length > 0 || ingest.isPending}
              onClick={() => ingest.mutate()}
            >
              {ingest.isPending
                ? 'Importing…'
                : data
                  ? `Import ${data.rowCount} event${data.rowCount === 1 ? '' : 's'}`
                  : 'Import'}
            </Button>
            <Button variant="ghost" onClick={onReset}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="mt-2 space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Added', result.inserted, 'text-emerald-300'],
                ['Duplicates skipped', result.duplicates, 'text-slate-300'],
                [
                  'Rows rejected',
                  result.invalidCount,
                  result.invalidCount ? 'text-red-300' : 'text-slate-300',
                ],
                [
                  'Alerts raised',
                  result.alerts,
                  result.alerts ? 'text-orange-300' : 'text-slate-300',
                ],
              ].map(([label, value, tone]) => (
                <div
                  key={label}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"
                >
                  <p className={`font-mono text-xl font-medium ${tone}`}>{value}</p>
                  <p className="text-xs text-slate-500">{label}</p>
                </div>
              ))}
            </div>
            {result.invalid.length > 0 && (
              <ul className="max-h-32 overflow-y-auto rounded-lg bg-red-950 px-3 py-2 text-xs text-red-200">
                {result.invalid.map((i) => (
                  <li key={i.row}>
                    Row {i.row}: {i.message}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Link
                to="/live"
                className="inline-flex items-center rounded-md bg-cyan-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-400"
              >
                See the events →
              </Link>
              {result.alerts > 0 && (
                <Link
                  to="/incidents"
                  className="inline-flex items-center rounded-md bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700"
                >
                  Check incidents
                </Link>
              )}
              <Button variant="ghost" onClick={onReset}>
                Upload another file
              </Button>
            </div>
          </div>
        )}
        <ErrorNote error={ingest.error} />
      </Step>
    </ol>
  );
}

function Runbooks({ justAdded }) {
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: () => api('/documents').then((r) => r.documents),
  });
  return (
    <Card
      title="Runbooks"
      aside={
        <span className="font-mono text-xs text-slate-500">{documents.data?.length ?? ''}</span>
      }
    >
      <p className="mb-3 text-sm text-slate-400">
        Guidance documents the AI investigation searches and cites.
      </p>
      <ErrorNote error={documents.error} />
      {documents.data?.length === 0 && (
        <EmptyState title="No runbooks yet">Drop a PDF, Markdown or text file above.</EmptyState>
      )}
      <ul className="space-y-1.5">
        {documents.data?.map((d) => (
          <li
            key={d.docId}
            className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
              justAdded === d.docId
                ? 'border-emerald-400/40 bg-emerald-400/10'
                : 'border-slate-800 bg-slate-950'
            }`}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-slate-800 font-mono text-[0.625rem] text-slate-400 uppercase">
              {extension(d.filename)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-slate-100">{d.filename}</span>
              <span className="text-xs text-slate-500">
                {d.chunkCount} passages · {d.uploadedBy}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Data() {
  const { user } = useOutletContext();
  const isAdmin = user.role === 'admin';
  const sources = useQuery({
    queryKey: ['connectors'],
    queryFn: () => api('/connectors'),
    refetchInterval: 5000,
  });
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);

  const runbook = useMutation({
    mutationFn: (f) => {
      const form = new FormData();
      form.append('file', f);
      return api('/evidence/documents', { method: 'POST', form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['documents'] }),
  });

  const accept = (f) => {
    setProblem(null);
    runbook.reset();
    const ext = extension(f.name);
    if (![...LOG_TYPES, ...DOC_TYPES].includes(ext)) {
      setProblem(
        `“${f.name}” is not a supported file. Use CSV or JSON for logs, PDF, Markdown or text for runbooks.`,
      );
      return;
    }
    if (f.size > MAX_BYTES) {
      setProblem(`“${f.name}” is ${size(f.size)}. The limit is 10 MB.`);
      return;
    }
    if (DOC_TYPES.includes(ext)) {
      setFile(null);
      runbook.mutate(f);
    } else {
      setFile(f);
    }
  };

  return (
    <>
      <PageHeader
        title="Data"
        description="Everything that feeds CyberSentinel: upload log files and runbooks, replay a demo attack, or connect GitHub."
        actions={<Button onClick={downloadSample}>Download a sample CSV</Button>}
      />

      <h2 className="mb-3 text-xs font-medium tracking-wide text-slate-500">Upload a file</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-3">
          {!file && (
            <DropZone
              accept=".csv,.json,.pdf,.md,.txt"
              onFile={accept}
              disabled={runbook.isPending}
            >
              <div>
                <p className="text-base font-medium text-slate-50">
                  {runbook.isPending
                    ? 'Reading the runbook…'
                    : 'Drop a file here, or click to choose'}
                </p>
                <p className="mt-1 text-sm text-slate-500">Up to 10 MB, one file at a time</p>
              </div>
              <div className="mt-1 flex flex-wrap justify-center gap-2 text-xs">
                <Chip tone="cyan">Logs · CSV, JSON</Chip>
                <Chip>Runbooks · PDF, MD, TXT</Chip>
              </div>
            </DropZone>
          )}
          {problem && <ErrorNote error={{ message: problem }} />}
          <ErrorNote error={runbook.error} />
          {runbook.data && (
            <p className="rounded-lg bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300 ring-1 ring-emerald-400/20 ring-inset">
              {runbook.data.duplicate
                ? 'That runbook is already loaded.'
                : `Added ${runbook.data.document.filename}. The AI investigation can now cite it.`}
            </p>
          )}
          {file && (
            <Card title="Import log file">
              <LogImport
                key={`${file.name}:${file.lastModified}`}
                file={file}
                onReset={() => setFile(null)}
              />
            </Card>
          )}
          <p className="text-xs text-slate-500">
            Log files need one row per event with a <b className="text-slate-300">time</b> and an{' '}
            <b className="text-slate-300">action</b> column; <code className="font-mono">user</code>
            , <code className="font-mono">ip</code>, <code className="font-mono">outcome</code> and{' '}
            <code className="font-mono">country</code> are matched automatically. The file is read
            in memory and never saved to disk or run, and uploading it twice adds nothing new.
          </p>
        </div>
        <Runbooks justAdded={runbook.data?.document?.docId} />
      </div>

      <h2 className="mt-10 mb-3 text-xs font-medium tracking-wide text-slate-500">Live sources</h2>
      <ErrorNote error={sources.error} />
      {sources.isPending ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        sources.data && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
            <SyntheticCard stats={sources.data.builtins.synthetic} isAdmin={isAdmin} />
            <GitHubCard connectors={sources.data.connectors} isAdmin={isAdmin} />
          </div>
        )
      )}
    </>
  );
}
