import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    reportId: { type: String, required: true, unique: true, default: () => randomUUID() },
    incidentId: { type: String, required: true },
    title: String,
    generatedAt: { type: Date, default: Date.now },
    generatedBy: String,
    content: { type: String, required: true },
  },
  { versionKey: false },
);
reportSchema.index({ incidentId: 1, generatedAt: -1 });

export const Report = mongoose.model('Report', reportSchema);
