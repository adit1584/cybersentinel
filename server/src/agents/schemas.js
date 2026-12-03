// Shapes expected from the model. Lists are trimmed rather than rejected, so one extra item does
// not cost a whole retry.
import { z } from 'zod';

const text = (max) => z.string().transform((v) => v.trim().slice(0, max));
const list = (item, max) =>
  z
    .array(item)
    .default([])
    .transform((v) => v.slice(0, max));
// Models sometimes write "[E1]" or "e1".
const label = z.string().transform((v) => v.replace(/[[\]\s]/g, '').toUpperCase());
const confidence = z.coerce.number().min(0).max(1).catch(0.5);

const claim = z.object({
  claim: text(500),
  evidence: list(label, 20),
  sequence: list(label, 10),
  confidence,
});

export const schemas = {
  master: z.object({ questions: list(text(300), 5) }),
  logAnalysis: z.object({ findings: list(claim, 8) }),
  threatIntel: z.object({ findings: list(claim, 4) }),
  correlation: z.object({
    narrative: text(1200),
    hypotheses: list(claim, 5),
    gaps: list(text(300), 8),
  }),
  verification: z.object({
    verdicts: list(
      z.object({
        // Models sometimes write "Claim H6" rather than "H6".
        id: label.transform((v) => v.match(/[FH]\d+$/)?.[0] ?? v),
        // Anything unexpected counts as unsupported.
        verdict: z.enum(['yes', 'partial', 'no']).catch('no'),
        reason: text(300).default(''),
      }),
      20,
    ),
  }),
  riskAssessment: z.object({ justification: text(900), uncertainty: list(text(300), 6) }),
  responsePlanning: z.object({
    actions: list(
      z.object({
        type: z.string(),
        target: text(200).default(''),
        rationale: text(500),
        findings: list(label, 10),
        runbooks: list(label, 5),
        expectedImpact: text(300).default(''),
        rollback: text(300).default(''),
        priority: z.coerce.number().int().min(1).max(5).catch(3),
      }),
      5,
    ),
  }),
};
