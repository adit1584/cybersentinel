// Make a blind labelling sheet: claims from every condition, shuffled, condition hidden.
// Usage: node eval/sample.js [--tag name] [--per 40]
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { toCsv } from './lib/csv.js';
import { chooseTag, readRecords, resultsDir, writeJson } from './lib/store.js';

const { values } = parseArgs({
  options: { tag: { type: 'string' }, per: { type: 'string', default: '40' } },
});
const tag = await chooseTag(values.tag);

let seed = 20261203;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const shuffle = (list) => {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

const byCondition = {};
for (const { record } of await readRecords(tag)) {
  record.claims.forEach((c, index) => {
    if (!c.delivered) return;
    (byCondition[record.condition] ??= []).push({
      claim: c.claim,
      evidence: [
        ...c.evidence,
        ...(record.legend.length ? [`Alert codes: ${record.legend.join('; ')}`] : []),
      ].join('\n'),
      key: {
        condition: record.condition,
        scenarioId: record.scenarioId,
        split: record.split,
        run: record.run,
        index,
        judge: record.judge?.verdicts?.[index] ?? null,
      },
    });
  });
}
const picked = shuffle(
  Object.values(byCondition).flatMap((list) => shuffle(list).slice(0, Number(values.per))),
);
if (!picked.length) throw new Error('No claims to sample. Run the agent conditions first.');

const dir = join(resultsDir, 'labels');
await mkdir(dir, { recursive: true });
// "wx": never overwrite a sheet someone may already have labelled.
await writeFile(
  join(dir, `sample_${tag}.csv`),
  toCsv([
    ['id', 'claim', 'evidence', 'label (yes/partial/no)', 'notes'],
    ...picked.map((p, i) => [`s${i + 1}`, p.claim, p.evidence, '', '']),
  ]),
  { flag: 'wx' },
);
await writeJson(
  join(dir, `sample_${tag}.key.json`),
  Object.fromEntries(picked.map((p, i) => [`s${i + 1}`, p.key])),
);
console.log(
  `${picked.length} claims in eval/results/labels/sample_${tag}.csv. The labeller must NOT open the .key.json file.`,
);
for (const [c, list] of Object.entries(byCondition)) {
  if (list.length < Number(values.per))
    console.log(`note: only ${list.length} claims exist for ${c}`);
}
