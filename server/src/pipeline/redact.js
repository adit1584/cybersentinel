// Mask secrets before anything is stored or sent to a model. Pattern based: it cannot catch
// every possible format.
const MASK = '[REDACTED]';
const MAX_DEPTH = 20;
export const MAX_RAW_BYTES = 32 * 1024;

const patterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
];
// password=hunter2, "api_key: abc123"
const assignment =
  /\b(password|passwd|pwd|secret|client_secret|api[_-]?key|access[_-]?token|token)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi;
const urlCredentials = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi;
const secretKey =
  /^(password|passwd|pwd|secret|client_secret|token|access_token|refresh_token|api[_-]?key|authorization|cookie|private[_-]?key)$/i;

export function redactString(value) {
  let out = value;
  for (const pattern of patterns) out = out.replace(pattern, MASK);
  return out.replace(urlCredentials, `$1${MASK}@`).replace(assignment, `$1$2${MASK}`);
}

export function redactDeep(value, depth = 0) {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  if (depth >= MAX_DEPTH) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1));
  // fromEntries defines own properties, so a "__proto__" key stays plain data.
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k,
      secretKey.test(k) && typeof v === 'string' ? MASK : redactDeep(v, depth + 1),
    ]),
  );
}

export function truncateRaw(raw) {
  if (raw === undefined) return undefined;
  const text = JSON.stringify(raw);
  if (Buffer.byteLength(text) <= MAX_RAW_BYTES) return raw;
  return { truncated: true, preview: text.slice(0, MAX_RAW_BYTES / 2) };
}

export function redactEvent(event) {
  const { timestamp, ...rest } = event;
  const clean = redactDeep(rest);
  return { ...clean, timestamp, raw: truncateRaw(clean.raw) };
}
