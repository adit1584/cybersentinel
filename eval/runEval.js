// Usage: npm run eval -- --split dev
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadScenarios } from '../server/src/scenarios/loader.js';
import { detectionCounts, detectionScores, sumCounts } from './lib/metrics.js';
import { provenance } from './lib/provenance.js';
import { ENGINE, closeDetection, runDetection } from './lib/runDetection.js';

const { values } = parseArgs({
  options: {
    split: { type: 'string', default: 'dev' },
    condition: { type: 'string', default: 'detection' },
  },
});

if (values.condition !== 'detection') {
  console.error(
    `Condition "${values.condition}" is not implemented yet (agent conditions: Phase 5).`,
  );
  process.exit(1);
}

const scenarios = await loadScenarios(values.split);
if (scenarios.length === 0) {
  console.error(`No scenarios in data/scenarios/${values.split}`);
  process.exit(1);
}

const rows = [];
try {
  for (const scenario of scenarios) {
    const started = performance.now();
    const { alerts, flagged } = await runDetection(scenario);
    const counts = detectionCounts(
      scenario.ground_truth,
      scenario.events.map((e) => e.id),
      flagged,
    );
    rows.push({
      id: scenario.id,
      counts,
      scores: detectionScores(counts),
      alerts,
      ms: Math.round(performance.now() - started),
    });
  }
} finally {
  await closeDetection();
}

const totals = sumCounts(rows.map((r) => r.counts));
const report = {
  generatedAt: new Date().toISOString(),
  condition: values.condition,
  split: values.split,
  engine: ENGINE,
  ...provenance(),
  aggregate: { counts: totals, scores: detectionScores(totals) },
  scenarios: rows,
};

const outDir = fileURLToPath(new URL('./results', import.meta.url));
await mkdir(outDir, { recursive: true });
const stamp = report.generatedAt.replace(/[:.]/g, '-');
const outFile = `${outDir}/${values.condition}_${values.split}_${stamp}.json`;
await writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`);

const pct = (v) => (v === null ? '  n/a' : `${(v * 100).toFixed(1).padStart(5)}%`);
const line = (id, c, s) =>
  `${id.padEnd(26)} tp ${String(c.truePositives).padStart(3)}/${String(c.malicious).padEnd(3)} ` +
  `fp ${String(c.falsePositives).padStart(3)}  precision ${pct(s.precision)}  recall ${pct(s.recall)}  fpr ${pct(s.falsePositiveRate)}`;

console.log(`engine: ${ENGINE}`);
for (const row of rows) console.log(line(row.id, row.counts, row.scores));
console.log(line('ALL (micro-average)', totals, report.aggregate.scores));
console.log(`baseline events flagged: ${totals.baselineFlagged}`);
console.log(`written: ${outFile}`);
