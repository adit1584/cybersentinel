import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when, words } from '../../lib/format.js';
import { Button, ErrorNote, inputClass } from '../ui.jsx';

export function ActionCard({ action }) {
  const queryClient = useQueryClient();
  const [comment, setComment] = useState('');
  const decide = useMutation({
    mutationFn: (decision) =>
      api(`/actions/${action.actionId}/decision`, {
        method: 'POST',
        body: { decision, comment },
      }),
    onSettled: () => {
      for (const key of ['actions', 'incident', 'incidents']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
  const open = action.status === 'proposed';

  return (
    <li className="rounded border border-slate-800 p-3 text-sm">
      <p>
        <span className="text-xs text-slate-500">priority {action.priority} · </span>
        <span className="font-mono text-cyan-300">{action.type}</span> {action.params?.target}
        <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs">
          {words(action.status)}
        </span>
      </p>
      <p className="mt-1 text-slate-300">{action.rationale}</p>
      <p className="mt-1 text-xs text-slate-500">
        Based on {action.findingRefs.join(', ')}
        {action.runbookRefs?.length > 0 && ` · ${action.runbookRefs.length} runbook passage(s)`}
        {action.expectedImpact && ` · impact: ${action.expectedImpact}`}
        {action.rollbackNote && ` · undo: ${action.rollbackNote}`}
      </p>
      {open ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            aria-label="Comment"
            className={`${inputClass} min-w-48 flex-1`}
            placeholder="Comment (optional)"
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            variant="primary"
            disabled={decide.isPending}
            onClick={() => decide.mutate('approve')}
          >
            Approve
          </Button>
          <Button
            variant="danger"
            disabled={decide.isPending}
            onClick={() => decide.mutate('reject')}
          >
            Reject
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-400">
          {action.decidedBy} · {when(action.decidedAt)}
          {action.comment && ` · “${action.comment}”`}
        </p>
      )}
      {action.simulationLog && (
        <pre className="mt-2 whitespace-pre-wrap rounded bg-slate-950 p-2 text-xs text-emerald-300">
          {action.simulationLog}
        </pre>
      )}
      <ErrorNote error={decide.error} />
    </li>
  );
}

export default function ActionsTab({ actions }) {
  return (
    <div>
      <p className="mb-2 text-sm text-slate-400">
        Approving only writes a simulation log. Nothing is executed. The list may be incomplete:
        check the findings for anything it leaves out.
      </p>
      {actions.length === 0 && <p className="text-sm text-slate-500">No actions proposed.</p>}
      <ul className="space-y-2">
        {actions.map((a) => (
          <ActionCard key={a.actionId} action={a} />
        ))}
      </ul>
    </div>
  );
}
