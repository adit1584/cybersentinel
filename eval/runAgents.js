// Conditions B0, B1, A1, A2. Resumable: finished files are skipped.
// Usage: npm run eval -- --condition A2 --split dev --runs 3 [--scenario d01] [--tag name]
import { execFileSync } from 'node:child_process';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PROMPT_VERSION } from '../server/src/agents/prompts.js';
import { disconnectDb } from '../server/src/config/db.js';
import { loadScenarios } from '../server/src/scenarios/loader.js';
import { CONDITIONS, ModelUnavailable, runScenario } from './lib/agentRun.js';
import { clearEventData, modelClient, openEvalDb } from './lib/model.js';
import { provenance } from './lib/provenance.js';
import { recordPath, tagFor, writeJson } from './lib/store.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const FROZEN = [
  'server/src',
  'data/runbooks',
  'data/threat-indicators.json',
  'eval/lib/agentRun.js',
];

/** Test scenarios may only be run against code that has not changed since the freeze (spec §0.11). */
export function checkFrozen(scenarios) {
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  try {
    git('rev-parse', '--verify', 'eval-freeze');
  } catch {
    throw new Error('Tag the code first: git tag eval-freeze');
  }
  try {
    git('diff', '--quiet', 'eval-freeze', '--', ...FROZEN);
  } catch {
    throw new Error(
      `Code changed since eval-freeze (${FROZEN.join(', ')}). Test results would not count.`,
    );
  }
  const early = scenarios.filter((s) => !s.written_after_freeze).map((s) => s.id);
  if (early.length) throw new Error(`Not marked written_after_freeze: ${early.join(', ')}`);
}

export async function runAgentEval({ condition, split = 'dev', runs = 1, scenario, tag }) {
  const conditions = condition === 'all' ? CONDITIONS : [condition];
  const scenarios = (await loadScenarios(split)).filter(
    (s) => !scenario || s.id.startsWith(scenario),
  );
  if (!scenarios.length) throw new Error(`No scenarios in data/scenarios/${split}`);
  if (split === 'test') checkFrozen(scenarios);

  const llm = modelClient();
  const label = tag ?? tagFor(PROMPT_VERSION, llm.model);
  const knowledge = await openEvalDb();
  let done = 0;
  let skipped = 0;
  try {
    for (let run = 1; run <= runs; run += 1) {
      for (const s of scenarios) {
        for (const c of conditions) {
          const file = recordPath(label, { split, condition: c, scenarioId: s.id, run });
          if (
            await access(file).then(
              () => true,
              () => false,
            )
          ) {
            skipped += 1;
            continue;
          }
          await clearEventData();
          const { record } = await runScenario(s, c, { llm, knowledge });
          await writeJson(file, { ...record, run, modelIds: { text: llm.model }, ...provenance() });
          done += 1;
          console.log(
            `run ${run} ${c} ${s.id}: ${record.claims.length} claims, ${record.tokensIn + record.tokensOut} tokens, ${Math.round(record.latencyMs / 1000)} s`,
          );
        }
      }
    }
  } catch (err) {
    if (!(err instanceof ModelUnavailable)) throw err;
    console.error(
      `\nStopped: the model is unavailable (${err.message}).\nRun the same command later; finished results are kept.`,
    );
    process.exitCode = 2;
  } finally {
    await disconnectDb();
  }
  console.log(
    `finished ${done}, skipped ${skipped} existing. Results: eval/results/agents/${label}`,
  );
}
