import { createHash } from 'node:crypto';

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** JSON with sorted object keys, so equal content always hashes equally. */
export function canonicalJSON(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJSON(v ?? null)).join(',')}]`;
  if (value && typeof value === 'object') {
    const body = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJSON(value[k])}`);
    return `{${body.join(',')}}`;
  }
  return JSON.stringify(value);
}
