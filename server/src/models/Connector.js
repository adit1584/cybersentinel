import mongoose from 'mongoose';

const connectorSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['github', 'webhook'], required: true },
    name: { type: String, required: true, maxlength: 80 },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
    // select:false keeps the encrypted secret out of ordinary queries.
    webhookSecretEnc: { type: String, required: true, select: false },
    lastEventAt: Date,
    eventCount: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { versionKey: false, timestamps: true },
);

export const Connector = mongoose.model('Connector', connectorSchema);
