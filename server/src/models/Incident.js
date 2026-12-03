import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

export const INCIDENT_STATUSES = [
  'new',
  'investigating',
  'awaiting_approval',
  'resolved',
  'false_positive',
];
export const CLOSED_STATUSES = ['resolved', 'false_positive'];

const { Mixed } = mongoose.Schema.Types;

const incidentSchema = new mongoose.Schema(
  {
    incidentId: { type: String, required: true, unique: true, default: () => randomUUID() },
    title: String,
    status: { type: String, enum: INCIDENT_STATUSES, default: 'new' },
    eventIds: [String],
    alertIds: [String],
    entities: { users: [String], ips: [String], hosts: [String], accounts: [String] },
    window: { start: Date, end: Date },
    stages: [String],
    relatedIncidentIds: [String],
    maxSeverity: Number,
    // Meets the bar for an AI investigation (spec §10.7).
    eligible: { type: Boolean, default: false },
    riskScore: Number,
    riskBand: String,
    riskBreakdown: Mixed,
    // Null until an investigation has verified something.
    confidence: { type: Number, default: null },
    confidenceBreakdown: Mixed,
    investigationId: { type: String, default: null },
    newEvidence: { type: Boolean, default: false },
  },
  { versionKey: false, timestamps: true },
);

incidentSchema.index({ status: 1, 'window.end': -1 });

export const Incident = mongoose.model('Incident', incidentSchema);
