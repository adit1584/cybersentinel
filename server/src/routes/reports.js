import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { Incident } from '../models/Incident.js';
import { Report } from '../models/Report.js';
import { buildReport } from '../reports/generator.js';
import { renderPdf } from '../reports/pdf.js';

const listQuery = z.object({ incidentId: z.string().max(64).optional() });

async function find(reportId) {
  const report = await Report.findOne({ reportId }, { _id: 0 }).lean();
  if (!report) throw new AppError(404, 'not_found', 'Report not found');
  return report;
}

export function reportRouter() {
  const router = Router();

  router.get('/', validate(listQuery, 'query'), async (req, res) => {
    const { incidentId } = req.valid.query;
    const reports = await Report.find(incidentId ? { incidentId } : {}, { _id: 0, content: 0 })
      .sort({ generatedAt: -1 })
      .limit(100)
      .lean();
    res.json({ reports });
  });

  router.post('/:incidentId', async (req, res) => {
    const { incidentId } = req.params;
    const content = await buildReport(incidentId);
    const incident = await Incident.findOne({ incidentId }, { title: 1 }).lean();
    const report = await Report.create({
      incidentId,
      title: incident.title,
      generatedBy: req.user.email,
      content,
    });
    const { _id, ...plain } = report.toObject();
    res.status(201).json({ report: plain });
  });

  router.get('/:reportId', async (req, res) =>
    res.json({ report: await find(req.params.reportId) }),
  );

  router.get('/:reportId/download', async (req, res) => {
    const report = await find(req.params.reportId);
    if (req.query.format === 'pdf') {
      res.attachment(`incident-${report.incidentId.slice(0, 8)}.pdf`).type('application/pdf');
      return renderPdf(report.content, res);
    }
    res
      .attachment(`incident-${report.incidentId.slice(0, 8)}.md`)
      .type('text/markdown')
      .send(report.content);
  });

  return router;
}
