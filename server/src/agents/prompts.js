import { readFileSync } from 'node:fs';

// Bump when any prompt changes; it is recorded with every investigation.
export const PROMPT_VERSION = 'p4';

const read = (name) => readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8');
const NAMES = [
  'master',
  'logAnalysis',
  'threatIntel',
  'correlation',
  'verification',
  'riskAssessment',
  'responsePlanning',
];
export const commonRules = read('system');

/** System prompt per agent: the shared rules, then the agent's own task. */
export const prompts = Object.fromEntries(NAMES.map((n) => [n, `${commonRules}\n${read(n)}`]));
