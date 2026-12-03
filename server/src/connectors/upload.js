// Manual CSV/JSON evidence upload with a column-mapping step (spec §7.3).
import { parse as parseCsv } from 'csv-parse/sync';
import { AppError } from '../middleware/error.js';
import { dotPath } from '../utils/dotPath.js';
import { canonicalJSON, sha256 } from '../utils/hash.js';

export const MAX_ROWS = 50_000;

export const MAPPABLE_FIELDS = [
  'timestamp',
  'action',
  'category',
  'outcome',
  'actor.username',
  'actor.userId',
  'actor.email',
  'target.resource',
  'target.path',
  'target.repo',
  'target.account',
  'target.role',
  'target.sensitive',
  'network.srcIp',
  'network.dstIp',
  'network.geo.country',
  'network.userAgent',
  'network.bytesOut',
  'device.hostname',
  'device.os',
];

const ALIASES = {
  timestamp: ['timestamp', 'time', 'datetime', 'date', 'ts'],
  action: ['action', 'event', 'eventname', 'eventtype', 'activity'],
  category: ['category'],
  outcome: ['outcome', 'result', 'status'],
  'actor.username': ['username', 'user', 'actor', 'userid', 'account'],
  'network.srcIp': ['srcip', 'sourceip', 'ip', 'clientip', 'ipaddress'],
  'network.dstIp': ['dstip', 'destinationip', 'destip'],
  'network.bytesOut': ['bytesout', 'bytessent', 'bytes'],
  'network.geo.country': ['country'],
  'network.userAgent': ['useragent'],
  'device.hostname': ['hostname', 'host', 'computer'],
  'target.resource': ['resource', 'object'],
  'target.path': ['path', 'file', 'filepath'],
  'target.repo': ['repo', 'repository'],
  'target.account': ['targetaccount', 'targetuser'],
  'target.role': ['role'],
};

const bad = (message) => new AppError(400, 'invalid_file', message);

export function parseFile(buffer, filename) {
  const extension = filename.toLowerCase().split('.').pop();
  if (!['csv', 'json'].includes(extension)) throw bad('Only .csv and .json files are accepted');
  if (buffer.includes(0)) throw bad('File is not plain text');
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw bad('File is not valid UTF-8 text');
  }

  let rows;
  try {
    if (extension === 'csv') {
      rows = parseCsv(text, { columns: true, bom: true, skip_empty_lines: true, trim: true });
    } else {
      const data = JSON.parse(text);
      rows = Array.isArray(data) ? data : data?.events;
    }
  } catch (err) {
    throw bad(`Could not parse ${extension.toUpperCase()}: ${err.message}`);
  }
  if (!Array.isArray(rows) || rows.length === 0) throw bad('No rows found');
  if (rows.length > MAX_ROWS) throw bad(`Too many rows (limit ${MAX_ROWS})`);
  if (!rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) {
    throw bad('Every row must be an object');
  }
  return rows;
}

export function columnsOf(rows) {
  const columns = new Set();
  const walk = (value, prefix, depth) => {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (child && typeof child === 'object' && !Array.isArray(child) && depth < 4) {
        walk(child, path, depth + 1);
      } else {
        columns.add(path);
      }
    }
  };
  rows.slice(0, 100).forEach((row) => walk(row, '', 0));
  return [...columns].slice(0, 200);
}

export function suggestMapping(columns) {
  const simple = (c) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
  const mapping = {};
  const used = new Set();
  for (const field of MAPPABLE_FIELDS) {
    const wanted = [simple(field), ...(ALIASES[field] ?? [])];
    for (const name of wanted) {
      const column = columns.find((c) => !used.has(c) && simple(c) === name);
      if (column) {
        mapping[field] = column;
        used.add(column);
        break;
      }
    }
  }
  return mapping;
}

/** ISO 8601, "YYYY-MM-DD HH:MM:SS", or epoch seconds/milliseconds. No zone means UTC. */
export function parseTimestamp(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number' || /^\d{9,13}(\.\d+)?$/.test(value)) {
    const n = Number(value);
    return new Date(n < 1e11 ? n * 1000 : n);
  }
  const match = String(value)
    .trim()
    .match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!match) return undefined;
  const [, date, time, zone = 'Z'] = match;
  const parsed = new Date(`${date}T${time}${zone.toUpperCase()}`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function convert(field, value) {
  if (field === 'timestamp') return parseTimestamp(value);
  if (field === 'network.bytesOut') {
    const n = Number(value);
    // A non-number is passed through so validation reports the row instead of hiding it.
    return Number.isFinite(n) ? n : String(value);
  }
  if (field === 'target.sensitive') return /^(true|1|yes)$/i.test(String(value));
  const text = String(value).trim();
  if (field === 'action')
    return text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 64);
  if (field === 'outcome' || field === 'category') return text.toLowerCase();
  return text.slice(0, 512);
}

export function normalizeRows(rows, mapping) {
  for (const required of ['timestamp', 'action']) {
    if (!mapping[required]) throw bad(`Map a column to "${required}"`);
  }
  const seen = new Map();
  const mappedColumns = new Set(Object.values(mapping));

  return rows.map((row) => {
    const event = { source: 'upload', raw: row };
    for (const [field, column] of Object.entries(mapping)) {
      const value = dotPath(row, column);
      if (value === undefined || value === null || value === '') continue;
      const parts = field.split('.');
      let node = event;
      for (const part of parts.slice(0, -1)) node = node[part] ??= {};
      node[parts.at(-1)] = convert(field, value);
    }
    event.untrustedText = Object.entries(row)
      .filter(([k, v]) => !mappedColumns.has(k) && typeof v === 'string' && v)
      .slice(0, 50)
      .map(([, v]) => v.slice(0, 4000));

    // Identical rows are real repeats (e.g. failures in the same second), so number them.
    // Re-uploading the same rows still deduplicates.
    const hash = sha256(canonicalJSON(row)).slice(0, 32);
    const occurrence = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, occurrence);
    event.sourceEventId = `row:${hash}:${occurrence}`;
    return event;
  });
}
