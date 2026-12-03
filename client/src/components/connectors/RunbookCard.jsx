import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, Card, ErrorNote } from '../ui.jsx';

export default function RunbookCard() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: () => api('/documents').then((r) => r.documents),
  });
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', file);
      return api('/evidence/documents', { method: 'POST', form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['documents'] }),
  });

  return (
    <Card title="Runbooks">
      <p className="text-sm text-slate-400">
        Guidance the threat intelligence agent can search and cite.
      </p>
      <ul className="mt-2 max-h-40 overflow-y-auto text-sm">
        {documents.data?.map((d) => (
          <li key={d.docId}>
            {d.filename}{' '}
            <span className="text-xs text-slate-500">
              {d.chunkCount} passages · {d.uploadedBy}
            </span>
          </li>
        ))}
      </ul>
      {documents.data?.length === 0 && (
        <p className="text-sm text-amber-300">None loaded yet. See the server log if this stays.</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          aria-label="Runbook file"
          type="file"
          accept=".pdf,.md,.txt"
          className="text-sm"
          onChange={(e) => {
            setFile(e.target.files[0] ?? null);
            upload.reset();
          }}
        />
        <Button disabled={!file || upload.isPending} onClick={() => upload.mutate()}>
          {upload.isPending ? 'Reading…' : 'Add runbook'}
        </Button>
      </div>
      <ErrorNote error={upload.error ?? documents.error} />
      {upload.data && (
        <p className="mt-2 text-sm">
          {upload.data.duplicate ? 'Already loaded.' : `Added ${upload.data.document.filename}.`}
        </p>
      )}
    </Card>
  );
}
