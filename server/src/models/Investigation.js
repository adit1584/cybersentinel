import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

const { Mixed } = mongoose.Schema.Types;
export const ACTIVE_STATUSES = ['queued', 'running'];

const investigationSchema = new mongoose.Schema(
  {
    investigationId: { type: String, required: true, unique: true, default: () => randomUUID() },
    incidentId: { type: String, required: true },
    condition: { type: String, enum: ['A2', 'A1', 'B0', 'B1'], default: 'A2' },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'degraded', 'failed'],
      default: 'queued',
    },
    // Recorded so every result can be traced to what produced it.
    modelIds: Mixed,
    promptVersion: String,
    gitCommit: String,
    agentRuns: [Mixed],
    findings: [Mixed],
    evidence: [Mixed],
    questions: [String],
    narrative: String,
    gaps: [String],
    assessment: Mixed,
    risk: Mixed,
    confidence: Mixed,
    timeline: [Mixed],
    attackGraph: Mixed,
    error: String,
    startedAt: Date,
    finishedAt: Date,
  },
  { versionKey: false, timestamps: true, minimize: false },
);

investigationSchema.index({ incidentId: 1, createdAt: -1 });
investigationSchema.index({ status: 1 });

export const Investigation = mongoose.model('Investigation', investigationSchema);
