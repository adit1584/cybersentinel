import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    docId: { type: String, required: true, unique: true, default: () => randomUUID() },
    filename: String,
    type: { type: String, enum: ['pdf', 'md', 'txt'] },
    contentHash: { type: String, required: true, unique: true },
    uploadedBy: String,
    pageCount: Number,
    chunkCount: Number,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

const chunkSchema = new mongoose.Schema(
  {
    chunkId: { type: String, required: true, unique: true, default: () => randomUUID() },
    docId: { type: String, required: true },
    filename: String,
    page: Number,
    order: Number,
    text: String,
    embedding: [Number],
  },
  { versionKey: false },
);

chunkSchema.index({ docId: 1, order: 1 });

// "Document" is also a Mongoose and DOM name, so the model is KnowledgeDocument.
export const KnowledgeDocument = mongoose.model('KnowledgeDocument', documentSchema, 'documents');
export const Chunk = mongoose.model('Chunk', chunkSchema);
