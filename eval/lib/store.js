// Where agent-condition results live: one file per scenario, condition and run, so an
// interrupted evaluation (quota, network) resumes where it stopped.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const resultsDir = fileURLToPath(new URL('../results', import.meta.url));

export const tagFor = (promptVersion, model) =>
  `${promptVersion}_${String(model).replace(/[^a-z0-9.-]+/gi, '-')}`;

export const recordPath = (tag, r) =>
  join(resultsDir, 'agents', tag, r.split, r.condition, `${r.scenarioId}.run${r.run}.json`);

export async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

export async function readRecords(tag) {
  const root = join(resultsDir, 'agents', tag);
  const files = (await readdir(root, { recursive: true }).catch(() => [])).filter((f) =>
    /\.run\d+\.json$/.test(f),
  );
  return Promise.all(
    files.sort().map(async (f) => ({
      file: join(root, f),
      record: JSON.parse(await readFile(join(root, f), 'utf8')),
    })),
  );
}

export async function listTags() {
  return (await readdir(join(resultsDir, 'agents')).catch(() => [])).sort();
}

/** The tag named on the command line, or the only one there is. */
export async function chooseTag(requested) {
  const tags = await listTags();
  if (requested) return requested;
  if (tags.length === 1) return tags[0];
  throw new Error(`Say which results with --tag. Available: ${tags.join(', ') || 'none yet'}`);
}
