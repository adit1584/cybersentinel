import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { CATEGORIES, OUTCOMES, SOURCES } from './constants.js';

const { Schema } = mongoose;

const eventSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true, default: () => randomUUID() },
    source: { type: String, enum: SOURCES, required: true },
    sourceEventId: String,
    connectorId: { type: Schema.Types.ObjectId, ref: 'Connector' },
    dedupeHash: { type: String, required: true, unique: true },
    timestamp: { type: Date, required: true },
    ingestedAt: { type: Date, default: Date.now },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    action: { type: String, required: true },
    outcome: { type: String, enum: OUTCOMES, default: 'unknown' },
    actor: { username: String, userId: String, email: String, isBot: Boolean },
    target: {
      resource: String,
      path: String,
      repo: String,
      account: String,
      role: String,
      sensitive: Boolean,
    },
    network: {
      srcIp: String,
      dstIp: String,
      geo: { country: String, city: String, lat: Number, lon: Number },
      userAgent: String,
      bytesOut: Number,
    },
    device: { hostname: String, os: String },
    raw: Schema.Types.Mixed,
    untrustedText: [String],
    tags: [String],
    // Highest severity of any alert this event is evidence for; 0 if none.
    severity: { type: Number, default: 0 },
    alertIds: [String],
    incidentId: { type: String, default: null },
    scenarioId: String,
  },
  { versionKey: false },
);

eventSchema.index({ timestamp: -1 });
eventSchema.index({ ingestedAt: -1, _id: -1 });
eventSchema.index({ 'actor.username': 1, timestamp: -1 });
eventSchema.index({ 'network.srcIp': 1, timestamp: -1 });
eventSchema.index({ source: 1, timestamp: -1 });
eventSchema.index({ incidentId: 1 });

export const Event = mongoose.model('Event', eventSchema);
