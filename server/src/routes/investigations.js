import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { Action } from '../models/Action.js';
import { Chunk, KnowledgeDocument } from '../models/Document.js';
import { Investigation } from '../models/Investigation.js';

const actionQuery = z.object({ incidentId: z.string().max(64) });

/** Read-only views of investigations, proposed actions and the runbook corpus. */
export function investigationRouter(runner) {
  const router = Router();

  router.get('/investigations/status', (_req, res) => {
    res.json({ llmConfigured: runner.llm.configured, model: runner.llm.model ?? null });
  });

  router.get('/investigations/:id', async (req, res) => {
    const investigation = await Investigation.findOne(
      { investigationId: req.params.id },
      { _id: 0 },
    ).lean();
    if (!investigation) throw new AppError(404, 'not_found', 'Investigation not found');
    res.json({ investigation });
  });

  router.post('/incidents/:incidentId/investigate', async (req, res) => {
    const investigationId = await runner.enqueue(req.params.incidentId);
    res.status(202).json({ investigationId });
  });

  router.get('/actions', validate(actionQuery, 'query'), async (req, res) => {
    const actions = await Action.find({ incidentId: req.valid.query.incidentId }, { _id: 0 })
      .sort({ priority: 1 })
      .lean();
    res.json({ actions });
  });

  router.get('/documents', async (_req, res) => {
    const documents = await KnowledgeDocument.find({}, { _id: 0, contentHash: 0 })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ documents });
  });

  router.get('/documents/:docId/chunks', async (req, res) => {
    const chunks = await Chunk.find({ docId: req.params.docId }, { _id: 0, embedding: 0 })
      .sort({ order: 1 })
      .lean();
    res.json({ chunks });
  });

  router.get('/chunks/:chunkId', async (req, res) => {
    const chunk = await Chunk.findOne(
      { chunkId: req.params.chunkId },
      { _id: 0, embedding: 0 },
    ).lean();
    if (!chunk) throw new AppError(404, 'not_found', 'Passage not found');
    res.json({ chunk });
  });

  return router;
}
