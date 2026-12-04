import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { when, words } from '../../lib/format.js';
import { Button, Chip, EmptyState, ErrorNote, inputClass } from '../ui.jsx';

const ACTION_TONE = { proposed: 'amber', simulated_executed: 'emerald', rejected: 'red' };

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
    <li
      className={`rounded-xl border p-4 text-sm transition-colors ${
        open ? 'border-amber-300/20 bg-amber-400/[0.03]' : 'border-slate-800/80 bg-slate-950/40'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-slate-800 font-mono text-xs text-slate-300">
          {action.priority}
        </span>
        <span className="font-mono text-cyan-300">{action.type}</span>
        {action.params?.target && (
          <span className="font-mono text-xs text-slate-300">→ {action.params.target}</span>
        )}
        <Chip tone={ACTION_TONE[action.status] ?? 'slate'} className="ml-auto">
          {words(action.status)}
        </Chip>
      </div>
      <p className="mt-2 text-slate-300">{action.rationale}</p>
      <p className="mt-1.5 text-xs text-slate-500">
        Based on {action.findingRefs.join(', ')}
        {action.runbookRefs?.length > 0 && ` · ${action.runbookRefs.length} runbook passage(s)`}
        {action.expectedImpact && ` · impact: ${action.expectedImpact}`}
        {action.rollbackNote && ` · undo: ${action.rollbackNote}`}
      </p>
      {open ? (
        <div className="mt-3 flex flex-wrap gap-2">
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
        <pre className="mt-3 rounded-lg border border-emerald-400/15 bg-slate-950 p-3 font-mono text-xs whitespace-pre-wrap text-emerald-300">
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
      <p className="mb-4 max-w-3xl text-sm text-slate-400">
        Approving only writes a simulation log. Nothing is executed. The list may be incomplete:
        check the findings for anything it leaves out.
      </p>
      {actions.length === 0 && (
        <EmptyState title="No actions proposed">
          The response-planning agent proposes actions after an investigation.
        </EmptyState>
      )}
      <ul className="space-y-3">
        {actions.map((a) => (
          <ActionCard key={a.actionId} action={a} />
        ))}
      </ul>
    </div>
  );
}
