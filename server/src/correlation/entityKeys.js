// Which things can tie two alerts together, and how strongly (spec §10.1-2).
import { Event } from '../models/Event.js';

const DAY = 24 * 60 * 60 * 1000;

/** A user and a target account share one namespace: a newly created account may log in later. */
export function keysOf({ entities = {} }) {
  return [
    ...new Set([
      ...[...(entities.users ?? []), ...(entities.accounts ?? [])].map((v) => `user:${v}`),
      ...(entities.hosts ?? []).map((v) => `host:${v}`),
      ...(entities.ips ?? []).map((v) => `ip:${v}`),
    ]),
  ];
}

async function isWeak(key, at, config) {
  const separator = key.indexOf(':');
  const type = key.slice(0, separator);
  const value = key.slice(separator + 1);
  const { botAccounts, sharedIpUsers, allowListIps } = config.weak;

  if (type === 'user') {
    if (value.endsWith('[bot]') || botAccounts.includes(value)) return true;
    return Boolean(await Event.exists({ 'actor.username': value, 'actor.isBot': true }));
  }
  if (type === 'ip') {
    if (allowListIps.includes(value)) return true;
    // Many people behind one address (office NAT, VPN) says little about any one of them.
    const users = await Event.distinct('actor.username', {
      'network.srcIp': value,
      timestamp: { $gte: new Date(at - DAY), $lte: at },
    });
    return users.filter(Boolean).length > sharedIpUsers;
  }
  return false;
}

export async function classify(alert, config) {
  const keys = keysOf(alert);
  const weak = await Promise.all(keys.map((k) => isWeak(k, alert.window.end.getTime(), config)));
  return new Map(keys.map((k, i) => [k, weak[i] ? 'weak' : 'strong']));
}

/** One shared strong key, or two shared weak ones. */
export function sharesEnough(classified, otherKeys) {
  const other = new Set(otherKeys);
  let weak = 0;
  for (const [key, strength] of classified) {
    if (!other.has(key)) continue;
    if (strength === 'strong') return true;
    weak += 1;
  }
  return weak >= 2;
}
