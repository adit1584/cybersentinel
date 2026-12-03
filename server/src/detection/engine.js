// Deterministic detection (spec §9). Holds window state in memory; no model calls.
import { randomUUID } from 'node:crypto';
import { rules, SUSPICIOUS_LOGIN_RULES } from './rules/index.js';
import { WindowStore } from './windows.js';

const MAX_OPEN_ALERTS = 20_000;
const ENTITY_FIELDS = [
  ['users', (e) => e.actor?.username],
  ['ips', (e) => e.network?.srcIp],
  ['hosts', (e) => e.device?.hostname],
  ['accounts', (e) => e.target?.account],
];

export function retentionMs(config) {
  const longest = Math.max(...Object.values(config.rules).map((r) => r.windowMinutes ?? 0));
  return longest * 60_000 + config.latenessMs;
}

export class DetectionEngine {
  #windows;
  #open = new Map(); // dedupeKey -> latest alert
  #members = new WeakMap(); // alert -> Sets mirroring its id and entity lists

  constructor(config) {
    this.config = config;
    this.#windows = new WindowStore(retentionMs(config));
  }

  /** Add an event to the windows without evaluating it (used to rebuild state on startup). */
  remember(event) {
    const { actor, network } = event;
    if (actor?.username) this.#windows.add(`user:${actor.username}`, event);
    if (network?.srcIp) this.#windows.add(`ip:${network.srcIp}`, event);
  }

  restoreAlert(alert, events) {
    // Documents read back from the database may lack empty arrays.
    alert.eventIds ??= [];
    alert.entities ??= {};
    for (const [name] of ENTITY_FIELDS) alert.entities[name] ??= [];
    this.#open.set(alert.dedupeKey, alert);
    if (SUSPICIOUS_LOGIN_RULES.has(alert.ruleId)) {
      for (const e of events) {
        if (e.action === 'login_success' && e.actor?.username) {
          this.#windows.add(`suspicious:${e.actor.username}`, e);
        }
      }
    }
  }

  /**
   * @param event    normalized event with eventId and a Date timestamp
   * @param baseline the actor's baseline as it was BEFORE this event
   * @returns {{ alerts: object[], changes: object[], tags: string[] }} alerts created or
   *   extended by this event, and for each what has to be written back to events
   */
  process(event, baseline) {
    this.remember(event);
    const user = event.actor?.username;
    const ctx = {
      config: this.config,
      baseline,
      recent: (key, span) => this.#windows.between(key, event.timestamp, span),
      suspiciousLogins: (span) =>
        user ? this.#windows.between(`suspicious:${user}`, event.timestamp, span) : [],
    };

    const alerts = [];
    const changes = [];
    const tags = [];
    for (const rule of rules) {
      const hit = rule.evaluate(event, ctx);
      if (!hit) continue;
      if ('stage' in hit && !hit.stage) delete hit.stage;
      if (hit.tag) {
        tags.push(hit.tag);
        continue;
      }
      const change = this.#raise(rule, event, hit);
      alerts.push(change.alert);
      changes.push(change);
      if (SUSPICIOUS_LOGIN_RULES.has(rule.id) && user) {
        const marker = `suspicious:${user}`;
        const known = this.#windows.between(marker, event.timestamp, 0);
        if (!known.some((e) => e.eventId === event.eventId)) this.#windows.add(marker, event);
      }
    }
    return { alerts, changes, tags };
  }

  #raise(rule, event, { key, evidence, severity = rule.severity, stage = rule.stage }) {
    const dedupeKey = `${rule.id}:${key}`;
    const mergeMs = rule.mergeMinutes * 60_000;
    const times = evidence.map((e) => e.timestamp.getTime());
    const start = new Date(Math.min(...times));
    const end = new Date(Math.max(...times));

    let alert = this.#open.get(dedupeKey);
    const near =
      alert &&
      event.timestamp - alert.window.end <= mergeMs &&
      alert.window.start - event.timestamp <= mergeMs;
    if (!near) {
      alert = {
        alertId: randomUUID(),
        ruleId: rule.id,
        ruleName: rule.name,
        severity,
        stage,
        mitre: rule.mitre,
        dedupeKey,
        eventIds: [],
        entities: { users: [], ips: [], hosts: [], accounts: [] },
        window: { start, end },
      };
    }

    const raised = severity > alert.severity;
    alert.severity = Math.max(alert.severity, severity);

    const members = this.#membersOf(alert);
    const added = [];
    for (const item of evidence) {
      if (members.ids.has(item.eventId)) continue;
      members.ids.add(item.eventId);
      alert.eventIds.push(item.eventId);
      added.push(item.eventId);
      for (const [name, pick] of ENTITY_FIELDS) {
        const value = pick(item);
        if (value && !members[name].has(value)) {
          members[name].add(value);
          alert.entities[name].push(value);
        }
      }
    }
    alert.window = {
      start: new Date(Math.min(alert.window.start, start)),
      end: new Date(Math.max(alert.window.end, end)),
    };

    this.#open.delete(dedupeKey);
    this.#open.set(dedupeKey, alert);
    if (this.#open.size > MAX_OPEN_ALERTS) this.#open.delete(this.#open.keys().next().value);
    return {
      alert,
      // If the severity went up, events already in the alert need the new value too.
      eventIds: raised ? [...alert.eventIds] : added,
      includesEvent: members.ids.has(event.eventId),
    };
  }

  #membersOf(alert) {
    let members = this.#members.get(alert);
    if (!members) {
      members = { ids: new Set(alert.eventIds) };
      for (const [name] of ENTITY_FIELDS) members[name] = new Set(alert.entities[name]);
      this.#members.set(alert, members);
    }
    return members;
  }
}
