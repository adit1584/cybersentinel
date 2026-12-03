// Score a labelled sheet: human support rate per condition, and agreement with the judge.
// Usage: node eval/agreement.js [--tag name]
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { parse } from 'csv-parse/sync';
import { cohensKappa } from './lib/stats.js';
import { chooseTag, resultsDir, writeJson } from './lib/store.js';

const { values } = parseArgs({ options: { tag: { type: 'string' } } });
const tag = await chooseTag(values.tag);
const dir = join(resultsDir, 'labels');
const rows = parse(await readFile(join(dir, `sample_${tag}.csv`), 'utf8'), {
  columns: true,
  bom: true,
});
const key = JSON.parse(await readFile(join(dir, `sample_${tag}.key.json`), 'utf8'));

const labelled = rows
  .map((r) => ({ id: r.id, label: String(r['label (yes/partial/no)']).trim().toLowerCase() }))
  .filter((r) => ['yes', 'partial', 'no'].includes(r.label) && key[r.id])
  .map((r) => ({ ...r, ...key[r.id] }));
if (!labelled.length)
  throw new Error('No labels found. Fill the label column with yes, partial or no.');

const perCondition = {};
for (const c of [...new Set(labelled.map((r) => r.condition))].sort()) {
  const mine = labelled.filter((r) => r.condition === c);
  perCondition[c] = {
    labelled: mine.length,
    supported: mine.filter((r) => r.label === 'yes').length / mine.length,
  };
}
const both = labelled.filter((r) => r.judge);
const kappa = cohensKappa(
  both.map((r) => String(r.label === 'yes')),
  both.map((r) => String(r.judge === 'yes')),
);
const out = {
  tag,
  labelled: labelled.length,
  unlabelled: rows.length - labelled.length,
  perCondition,
  judgeAgreement: { items: both.length, kappa },
};
await writeJson(join(dir, `human_${tag}.json`), out);
console.log(JSON.stringify(out, null, 2));
