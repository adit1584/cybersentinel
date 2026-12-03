// Behaviour baseline for a user, IP or host.
import mongoose from 'mongoose';

const entitySchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['user', 'ip', 'host'], required: true },
    key: { type: String, required: true },
    knownIps: [String],
    knownCountries: [String],
    hourHistogram: { type: [Number], default: () => Array(24).fill(0) },
    firstSeen: Date,
    lastSeen: Date,
    eventCount: { type: Number, default: 0 },
    bytesOutSum: { type: Number, default: 0 },
    bytesOutCount: { type: Number, default: 0 },
    baselineReady: { type: Boolean, default: false },
    lastGeo: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { versionKey: false },
);

entitySchema.index({ type: 1, key: 1 }, { unique: true });

export const Entity = mongoose.model('Entity', entitySchema);
