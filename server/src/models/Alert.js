import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { STAGES } from './constants.js';

const alertSchema = new mongoose.Schema(
  {
    alertId: { type: String, required: true, unique: true, default: () => randomUUID() },
    ruleId: { type: String, required: true },
    ruleName: { type: String, required: true },
    severity: { type: Number, required: true, min: 0, max: 100 },
    stage: { type: String, enum: STAGES, required: true },
    // Rule + entity; repeat hits close in time extend one alert instead of creating many.
    dedupeKey: { type: String, required: true },
    // Set by the correlator, never by detection.
    incidentId: { type: String, default: null },
    eventIds: [String],
    entities: { users: [String], ips: [String], hosts: [String], accounts: [String] },
    window: { start: Date, end: Date },
    mitre: [String],
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

alertSchema.index({ 'window.end': -1 });
alertSchema.index({ incidentId: 1 });
alertSchema.index({ dedupeKey: 1, 'window.end': -1 });

export const Alert = mongoose.model('Alert', alertSchema);
