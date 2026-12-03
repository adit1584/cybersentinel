import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../..', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** Which code produced a result. `dirty` ignores earlier result files. */
export function provenance() {
  return {
    gitCommit: git('rev-parse', 'HEAD'),
    gitDirty: git('status', '--porcelain', '--', '.', ':(exclude)eval/results') !== '',
    node: process.version,
  };
}
