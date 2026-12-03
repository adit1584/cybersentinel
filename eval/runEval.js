// Usage: npm run eval -- --split dev
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadScenarios } from '../server/src/scenarios/loader.js';
import {
  correlationScores,
  detectionCounts,
  detectionScores,
  incidentScores,
  ratio,
  sumCounts,
} from './lib/metrics.js';
import { provenance } from './lib/provenance.js';
import { ENGINE, closeDetection, runDetection } from './lib/runDetection.js';

const { values } = parseArgs({
  options: {
    split: { type: 'string', default: 'dev' },
    condition: { type: 'string', default: 'detection' },
    runs: { type: 'string', default: '1' },
    scenario: { type: 'string' },
    tag: { type: 'string' },
  },
});

if (values.condition !== 'detection') {
  // These call the model and cost quota; see HANDOFF.md.
  const { runAgentEval } = await import('./runAgents.js');
  await runAgentEval({ ...values, runs: Number(values.runs) });
  process.exit(process.exitCode ?? 0);
}

if (values.split === 'test') {
  const { checkFrozen } = await import('./runAgents.js');
  checkFrozen(await loadScenarios('test'));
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
    const { alerts, incidents, flagged } = await runDetection(scenario);
    const counts = detectionCounts(
      scenario.ground_truth,
      scenario.events.map((e) => e.id),
      flagged,
    );
    const eventIds = scenario.events.map((e) => e.id);
    const attackDay = new Set(eventIds);
    rows.push({
      id: scenario.id,
      correlation: correlationScores(
        eventIds,
        scenario.ground_truth.incident_groups,
        incidents.map((i) => i.eventIds.filter((id) => attackDay.has(id))),
      ),
      incidentScores: incidentScores(scenario.ground_truth, incidents),
      incidents,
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
const mean = (values) => {
  const known = values.filter((v) => v !== null);
  return ratio(
    known.reduce((a, b) => a + b, 0),
    known.length,
  );
};
const pairTotals = sumCounts(
  rows.map(({ correlation: c }) => ({
    truePairs: c.truePairs,
    truthPairs: c.truthPairs,
    predictedPairs: c.predictedPairs,
  })),
);
const pairPrecision = ratio(pairTotals.truePairs, pairTotals.predictedPairs);
const pairRecall = ratio(pairTotals.truePairs, pairTotals.truthPairs);
const correlationAggregate = {
  pairwisePrecision: pairPrecision,
  pairwiseRecall: pairRecall,
  pairwiseF1: ratio(2 * pairPrecision * pairRecall, pairPrecision + pairRecall),
  meanAri: mean(rows.map((r) => r.correlation.ari)),
  meanStageCoverage: mean(rows.map((r) => r.incidentScores.stageCoverage)),
  bandAccuracy: mean(
    rows.map((r) =>
      r.incidentScores.bandCorrect === null ? null : Number(r.incidentScores.bandCorrect),
    ),
  ),
  incidentsWithoutAttack: rows.reduce((n, r) => n + r.incidentScores.incidentsWithoutAttack, 0),
};
const report = {
  generatedAt: new Date().toISOString(),
  condition: values.condition,
  split: values.split,
  engine: ENGINE,
  ...provenance(),
  aggregate: { counts: totals, scores: detectionScores(totals), correlation: correlationAggregate },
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
console.log('correlation:');
for (const { id, correlation: c, incidentScores: i } of rows) {
  console.log(
    `${id.padEnd(26)} pairF1 ${pct(c.f1)}  ARI ${c.ari === null ? '  n/a' : c.ari.toFixed(3)}  stages ${pct(i.stageCoverage)}  ` +
      `band ${i.predictedBand ?? '-'} (expected ${i.expectedBand ?? '-'})  incidents ${i.incidents}`,
  );
}
const c = correlationAggregate;
console.log(
  `ALL pairwise P ${pct(c.pairwisePrecision)} R ${pct(c.pairwiseRecall)} F1 ${pct(c.pairwiseF1)}  mean ARI ${c.meanAri?.toFixed(3)}  ` +
    `stages ${pct(c.meanStageCoverage)}  band accuracy ${pct(c.bandAccuracy)}  incidents without an attack: ${c.incidentsWithoutAttack}`,
);
console.log(`written: ${outFile}`);
