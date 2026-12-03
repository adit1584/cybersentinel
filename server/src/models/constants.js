export const SOURCES = ['github', 'synthetic', 'upload', 'webhook', 'logfile', 'aws', 'defender'];
export const CATEGORIES = [
  'auth',
  'iam',
  'repo',
  'network',
  'file',
  'process',
  'api',
  'cloud',
  'other',
];
export const OUTCOMES = ['success', 'failure', 'unknown'];

export const STAGES = [
  'initial_access',
  'credential_access',
  'privilege_escalation',
  'persistence',
  'collection',
  'exfiltration',
  'defense_evasion',
];

export const RISK_BANDS = ['Low', 'Medium', 'High', 'Critical'];
