// Approval is ordinary database state (spec §3). "Executing" writes a log line and nothing else:
// no code here, or anywhere, talks to a system that could act.
import { AppError } from '../middleware/error.js';
import { Action } from '../models/Action.js';
import { Incident } from '../models/Incident.js';

const WOULD = {
  disable_account: (t) => `disable the account ${t}`,
  revoke_token: (t) => `revoke the token or key ${t}`,
  block_ip: (t) => `block traffic from ${t}`,
  rotate_key: (t) => `rotate the key ${t}`,
  isolate_host: (t) => `isolate the host ${t} from the network`,
  review_permissions: (t) => `open a permission review for ${t}`,
  notify: (t) => `send a notification to ${t}`,
};

export const simulationLine = (action, at) =>
  `SIMULATION ${at.toISOString()}: would ${WOULD[action.type](action.params?.target ?? 'unknown')}. No change was made.`;

export async function decide(actionId, { decision, comment, user }) {
  const now = new Date();
  const existing = await Action.findOne({ actionId }).lean();
  if (!existing) throw new AppError(404, 'not_found', 'Action not found');

  const approved = decision === 'approve';
  // The status filter makes this atomic: two people cannot both decide one action.
  const action = await Action.findOneAndUpdate(
    { actionId, status: 'proposed' },
    {
      status: approved ? 'simulated_executed' : 'rejected',
      decidedBy: user,
      decidedAt: now,
      comment,
      ...(approved && { simulationLog: simulationLine(existing, now) }),
    },
    { returnDocument: 'after', projection: { _id: 0 } },
  ).lean();
  if (!action) throw new AppError(409, 'already_decided', 'This action was already decided');

  const { incidentId } = action;
  if (!(await Action.exists({ incidentId, status: 'proposed' }))) {
    const anyApproved = await Action.exists({ incidentId, status: 'simulated_executed' });
    // Only an incident still waiting moves on; an analyst's own status is left alone.
    await Incident.updateOne(
      { incidentId, status: 'awaiting_approval' },
      { status: anyApproved ? 'resolved' : 'new' },
    );
  }
  return action;
}
