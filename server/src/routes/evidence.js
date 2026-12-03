import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  columnsOf,
  MAPPABLE_FIELDS,
  normalizeRows,
  parseFile,
  suggestMapping,
} from '../connectors/upload.js';
import { AppError } from '../middleware/error.js';
import { redactDeep } from '../pipeline/redact.js';

// Kept in memory only: uploads are parsed and never written to disk or executed.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, fieldSize: 20 * 1024 },
});

const mappingSchema = z.partialRecord(z.enum(MAPPABLE_FIELDS), z.string().min(1).max(200));

function rowsFrom(req) {
  if (!req.file) throw new AppError(400, 'no_file', 'Attach a file in the "file" field');
  return parseFile(req.file.buffer, req.file.originalname);
}

export function evidenceRouter(ingestor, knowledge) {
  const router = Router();

  router.post('/events/preview', upload.single('file'), (req, res) => {
    const rows = rowsFrom(req);
    const columns = columnsOf(rows);
    res.json({
      rowCount: rows.length,
      columns,
      sample: redactDeep(rows.slice(0, 5)),
      fields: MAPPABLE_FIELDS,
      suggestedMapping: suggestMapping(columns),
    });
  });

  router.post('/events', upload.single('file'), async (req, res) => {
    const rows = rowsFrom(req);
    let json;
    try {
      json = JSON.parse(req.body?.mapping ?? '{}');
    } catch {
      throw new AppError(400, 'invalid_json', 'mapping is not valid JSON');
    }
    const mapping = mappingSchema.parse(json);
    const result = await ingestor.ingest(normalizeRows(rows, mapping));
    res.json({
      received: result.received,
      inserted: result.inserted,
      duplicates: result.duplicates,
      invalidCount: result.invalid.length,
      // Row numbers are 1-based and exclude the CSV header.
      invalid: result.invalid.slice(0, 20).map((i) => ({ row: i.index + 1, message: i.message })),
      alerts: result.alerts.length,
    });
  });

  router.post('/documents', upload.single('file'), async (req, res) => {
    if (!req.file) throw new AppError(400, 'no_file', 'Attach a file in the "file" field');
    const { document, duplicate } = await knowledge.add({
      filename: req.file.originalname,
      buffer: req.file.buffer,
      uploadedBy: req.user.email,
    });
    res.status(duplicate ? 200 : 201).json({ document, duplicate });
  });

  return router;
}
