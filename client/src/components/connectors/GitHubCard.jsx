import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when } from '../../lib/format.js';
import { Button, Card, ErrorNote, inputClass } from '../ui.jsx';

export default function GitHubCard({ connectors, isAdmin }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState('github');
  const [mapping, setMapping] = useState(
    '{"timestamp": "time", "action": "event", "actor.username": "user", "network.srcIp": "ip"}',
  );
  const [mappingError, setMappingError] = useState(null);
  const [created, setCreated] = useState(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['connectors'] });

  const create = useMutation({
    mutationFn: (body) => api('/connectors', { method: 'POST', body }),
    onSuccess: (data) => {
      setCreated(data);
      setName('');
      refresh();
    },
  });
  const action = useMutation({
    mutationFn: ({ path, method, body }) => api(path, { method, body }),
    onSuccess: refresh,
  });

  return (
    <Card title="Webhooks">
      {connectors.length === 0 && <p className="text-sm text-slate-500">No connectors yet.</p>}
      <ul className="space-y-3">
        {connectors.map((c) => (
          <li key={c.id} className="rounded border border-slate-800 p-3 text-sm">
            <p className="font-medium">
              {c.name}{' '}
              <span className={c.status === 'active' ? 'text-emerald-400' : 'text-slate-500'}>
                · {c.status}
              </span>
            </p>
            <p className="text-slate-400">
              {c.eventCount} events · {c.eventsLastHour} in the last hour · last:{' '}
              {when(c.lastEventAt)}
            </p>
            <p className="break-all font-mono text-xs text-slate-500">
              {window.location.origin}
              {c.webhookPath}
            </p>
            {isAdmin && (
              <div className="mt-2 flex gap-2">
                <Button
                  disabled={c.status !== 'active' || c.type !== 'github'}
                  onClick={() =>
                    action.mutate({ path: `/connectors/${c.id}/test`, method: 'POST' })
                  }
                >
                  Send sample event
                </Button>
                <Button
                  onClick={() =>
                    action.mutate({
                      path: `/connectors/${c.id}`,
                      method: 'PATCH',
                      body: { status: c.status === 'active' ? 'disabled' : 'active' },
                    })
                  }
                >
                  {c.status === 'active' ? 'Disable' : 'Enable'}
                </Button>
                <Button
                  variant="danger"
                  onClick={() =>
                    window.confirm(`Delete connector "${c.name}"? Its events are kept.`) &&
                    action.mutate({ path: `/connectors/${c.id}`, method: 'DELETE' })
                  }
                >
                  Delete
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ErrorNote error={action.error} />

      {created && (
        <div className="mt-3 rounded border border-amber-700/60 bg-amber-950/30 p-3 text-sm">
          <p className="font-medium text-amber-200">Copy this secret now. It is not shown again.</p>
          <p className="my-1 break-all font-mono text-xs">{created.secret}</p>
          <div className="flex gap-2">
            <Button onClick={() => navigator.clipboard.writeText(created.secret)}>Copy</Button>
            <Button onClick={() => setCreated(null)}>Done</Button>
          </div>
        </div>
      )}

      {isAdmin ? (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMappingError(null);
            if (type === 'github') return create.mutate({ type, name });
            try {
              create.mutate({ type, name, mapping: JSON.parse(mapping) });
            } catch {
              setMappingError(new Error('The mapping is not valid JSON'));
            }
          }}
        >
          <select
            aria-label="Connector type"
            className={inputClass}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="github">GitHub</option>
            <option value="webhook">Generic</option>
          </select>
          <input
            aria-label="Connector name"
            className={`${inputClass} flex-1`}
            placeholder="Name, e.g. main repository"
            maxLength={80}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" variant="primary" disabled={create.isPending}>
            Add connector
          </Button>
          {type === 'webhook' && (
            <textarea
              aria-label="Field mapping"
              className={`${inputClass} w-full font-mono text-xs`}
              rows={3}
              value={mapping}
              onChange={(e) => setMapping(e.target.value)}
            />
          )}
        </form>
      ) : (
        <p className="mt-3 text-sm text-slate-500">Only an admin can add connectors.</p>
      )}
      <ErrorNote error={mappingError ?? create.error} />

      <details className="mt-3 text-sm text-slate-400">
        <summary className="cursor-pointer">Setup instructions</summary>
        <ol className="ml-5 mt-2 list-decimal space-y-1">
          <li>
            GitHub must reach the API over the internet. For local use, run a tunnel to port 5000
            (for example <code>cloudflared tunnel --url http://localhost:5000</code>).
          </li>
          <li>Repository → Settings → Webhooks → Add webhook.</li>
          <li>
            Payload URL: your tunnel address followed by the connector path above. Content type:
            <code> application/json</code>. Secret: the one shown when the connector was created.
          </li>
          <li>
            Select events: pushes, collaborators, deploy keys, repository, visibility, branch
            protection rules.
          </li>
        </ol>
      </details>
    </Card>
  );
}
