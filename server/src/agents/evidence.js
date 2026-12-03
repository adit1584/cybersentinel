// The evidence catalogue the model sees, and the checks applied to what it says about it.
// The model cites short labels (E1, C1); only this module maps them to stored ids.
import { groupEvents } from '../correlation/graphBuilder.js';

// Keeps the largest single request inside a free-plan tokens-per-minute budget.
export const MAX_EVIDENCE_LINES = 35;
// Event fields are attacker-controlled; without this, long names could blow the budget.
export const MAX_LINE_CHARS = 320;
const MAX_REFS = 200;

/**
 * Outside text goes into prompts on one line, short, and unable to close a data block or fake a
 * column separator.
 */
export function sanitize(value, max = 100) {
  return (
    String(value)
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
      .replaceAll('<', '‹')
      .replaceAll('>', '›')
      .replaceAll('|', '/')
      .slice(0, max)
  );
}

const stamp = (date) => date.toISOString().slice(0, 19).replace('T', ' ');

function line(alias, group, rules, texts, familiarity) {
  const t = group.target;
  const parts = [
    alias,
    `${stamp(group.first)}${group.count > 1 ? `..${stamp(group.last).slice(11)}` : ''}Z`,
    `${sanitize(group.action)}${group.count > 1 ? ` x${group.count}` : ''}`,
    group.outcome,
    group.user && `actor=${sanitize(group.user)}`,
    group.ip &&
      `ip=${group.ip}${group.country ? ` (${sanitize(group.country, 20)})` : ''}${
        familiarity ? ` [${familiarity}]` : ''
      }`,
    group.host && `host=${sanitize(group.host)}`,
    t.account && `account=${sanitize(t.account)}`,
    t.role && `role=${sanitize(t.role)}`,
    t.repo && `repo=${sanitize(t.repo)}`,
    t.path && `path=${sanitize(t.path)}`,
    t.resource && `resource=${sanitize(t.resource)}`,
    t.sensitive && 'sensitive',
    group.bytesOut > 0 && `bytesOut=${group.bytesOut}`,
    rules.length > 0 && `alerts=${rules.join(',')}`,
    texts.length > 0 && `text="${texts.map((x) => sanitize(x, 80)).join('; ')}"`,
  ];
  return parts.filter(Boolean).join(' | ').slice(0, MAX_LINE_CHARS);
}

// Alerts that say the way into an account looked wrong.
const LOGIN_RULES = new Set(['R001', 'R002', 'R003', 'R012']);

export const takeoverSigns = (alerts) => alerts.some((a) => LOGIN_RULES.has(a.ruleId));

/**
 * What the stored baselines say about an address, as a short note on its evidence line. An address
 * involved in a login alert is never called usual, even if the baseline has since learned it.
 */
function familiarityOf(alerts, baselines) {
  const flagged = new Set(
    alerts.filter((a) => LOGIN_RULES.has(a.ruleId)).flatMap((a) => a.entities?.ips ?? []),
  );
  const byUser = new Map(baselines.filter((b) => b.baselineReady).map((b) => [b.key, b]));
  return (user, ip) => {
    const baseline = byUser.get(user);
    if (!baseline || !ip || flagged.has(ip)) return null;
    return baseline.knownIps.includes(ip)
      ? `usual for ${sanitize(user)}`
      : `new for ${sanitize(user)}`;
  };
}

export function buildCatalogue(
  events,
  alerts,
  { maxLines = MAX_EVIDENCE_LINES, baselines = [] } = {},
) {
  const familiarity = familiarityOf(alerts, baselines);
  const usualIps = new Set();
  const byId = new Map(events.map((e) => [e.eventId, e]));
  const rulesFor = new Map();
  for (const alert of alerts) {
    for (const id of alert.eventIds) {
      if (!rulesFor.has(id)) rulesFor.set(id, new Set());
      rulesFor.get(id).add(alert.ruleId);
    }
  }

  let groups = groupEvents(events).map((group) => ({
    group,
    rules: [...new Set(group.eventIds.flatMap((id) => [...(rulesFor.get(id) ?? [])]))].sort(),
  }));
  const omitted = Math.max(0, groups.length - maxLines);
  if (omitted) {
    // Alerted first, then most severe, then earliest; shown in time order.
    const keep = new Set(
      [...groups]
        .sort(
          (a, b) =>
            Number(b.rules.length > 0) - Number(a.rules.length > 0) ||
            b.group.severity - a.group.severity ||
            a.group.first - b.group.first,
        )
        .slice(0, maxLines),
    );
    groups = groups.filter((g) => keep.has(g));
  }

  const items = new Map();
  groups.forEach(({ group, rules }, index) => {
    const alias = `E${index + 1}`;
    const members = group.eventIds.map((id) => byId.get(id));
    const texts = [...new Set(members.flatMap((e) => e.untrustedText ?? []))].slice(0, 2);
    const note = familiarity(group.user, group.ip);
    if (note?.startsWith('usual')) usualIps.add(group.ip);
    items.set(alias, {
      alias,
      kind: 'event',
      eventIds: group.eventIds,
      first: group.first,
      ips: new Set(members.flatMap((e) => [e.network?.srcIp, e.network?.dstIp]).filter(Boolean)),
      names: new Set(
        members.flatMap((e) => [e.actor?.username, e.target?.account]).filter(Boolean),
      ),
      line: line(alias, group, rules, texts, note),
    });
  });
  return { items, omitted, usualIps };
}

export function addChunks(catalogue, chunks) {
  chunks.forEach((chunk, index) => {
    const alias = `C${index + 1}`;
    catalogue.items.set(alias, {
      alias,
      kind: 'chunk',
      chunkId: chunk.chunkId,
      text: chunk.text,
      line: `${alias} | ${sanitize(chunk.filename, 60)}${chunk.page ? ` p.${chunk.page}` : ''} | ${sanitize(chunk.text, 700)}`,
    });
  });
}

const ofKind = (catalogue, kind) => [...catalogue.items.values()].filter((i) => i.kind === kind);

export const eventBlock = (catalogue) =>
  `<event_data>\n${ofKind(catalogue, 'event')
    .map((i) => i.line)
    .join('\n')}\n</event_data>${
    catalogue.omitted ? `\n(${catalogue.omitted} lower-priority event lines were left out.)` : ''
  }`;

export const documentBlock = (catalogue) =>
  `<document_data>\n${ofKind(catalogue, 'chunk')
    .map((i) => i.line)
    .join('\n')}\n</document_data>`;

/** Turn cited labels into stored ids. Unknown labels are reported, never dropped silently. */
export function resolve(catalogue, labels, findings = []) {
  const known = [];
  const unknown = [];
  const byId = new Map(findings.map((f) => [f.id, f]));
  for (const label of labels) {
    if (catalogue.items.has(label)) known.push(label);
    else if (byId.has(label)) {
      // Citing a finding means citing what that finding cited.
      known.push(...byId.get(label).cited);
      unknown.push(...byId.get(label).unknown);
    } else unknown.push(label);
  }
  const items = [...new Set(known)].map((l) => catalogue.items.get(l));
  return {
    cited: items.map((i) => i.alias),
    unknown: [...new Set(unknown)],
    evidenceRefs: items
      .flatMap((i) =>
        i.kind === 'event' ? i.eventIds.map((id) => `event:${id}`) : [`chunk:${i.chunkId}`],
      )
      .slice(0, MAX_REFS),
  };
}

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
// Account names that are also ordinary words would cause false rejections.
const GENERIC = new Set(['admin', 'administrator', 'root', 'user', 'system', 'test', 'owner']);
const escape = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text, name) =>
  new RegExp(`(^|[^a-z0-9_-])${escape(name)}($|[^a-z0-9_-])`, 'i').test(text);

/**
 * Checks that need no model (spec §13.3.5).
 * @returns {string|null} why the claim is rejected, or null if it passes
 */
export function deterministicCheck(finding, catalogue) {
  if (finding.unknown.length) return `cites unknown evidence: ${finding.unknown.join(', ')}`;
  if (finding.cited.length === 0) return 'cites no evidence';

  const items = finding.cited.map((label) => catalogue.items.get(label));
  const chunkText = items
    .filter((i) => i.kind === 'chunk')
    .map((i) => i.text)
    .join(' ');
  const events = items.filter((i) => i.kind === 'event');

  for (const ip of finding.claim.match(IPV4) ?? []) {
    if (!events.some((i) => i.ips.has(ip)) && !chunkText.includes(ip)) {
      return `mentions ${ip}, which the cited evidence does not contain`;
    }
  }
  const principals = new Set(ofKind(catalogue, 'event').flatMap((i) => [...i.names]));
  for (const name of principals) {
    if (name.length < 3 || GENERIC.has(name) || !mentions(finding.claim, name)) continue;
    if (!events.some((i) => i.names.has(name)) && !mentions(chunkText, name)) {
      return `mentions ${name}, who does not appear in the cited evidence`;
    }
  }

  let previous = null;
  for (const label of finding.sequence ?? []) {
    const item = catalogue.items.get(label);
    if (item?.kind !== 'event') return `orders unknown evidence: ${label}`;
    if (previous && item.first < previous) return 'claimed order does not match the timestamps';
    previous = item.first;
  }
  return null;
}
