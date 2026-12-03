import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: mongoose.Schema.Types.Mixed,
    updatedBy: String,
  },
  { versionKey: false, timestamps: true },
);

export const Setting = mongoose.model('Setting', settingSchema);
