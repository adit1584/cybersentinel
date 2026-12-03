import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

export const ACTION_TYPES = [
  'disable_account',
  'revoke_token',
  'block_ip',
  'rotate_key',
  'isolate_host',
  'review_permissions',
  'notify',
];

// Actions are only ever proposals; "executing" one writes a simulation log entry (spec §0.7).
const actionSchema = new mongoose.Schema(
  {
    actionId: { type: String, required: true, unique: true, default: () => randomUUID() },
    incidentId: { type: String, required: true },
    investigationId: String,
    type: { type: String, enum: ACTION_TYPES, required: true },
    params: mongoose.Schema.Types.Mixed,
    rationale: String,
    findingRefs: [String],
    evidenceRefs: [String],
    runbookRefs: [String],
    expectedImpact: String,
    rollbackNote: String,
    priority: Number,
    status: {
      type: String,
      enum: ['proposed', 'approved', 'rejected', 'simulated_executed'],
      default: 'proposed',
    },
    decidedBy: String,
    decidedAt: Date,
    comment: String,
    simulationLog: String,
  },
  { versionKey: false, timestamps: true },
);

actionSchema.index({ incidentId: 1, priority: 1 });

export const Action = mongoose.model('Action', actionSchema);
