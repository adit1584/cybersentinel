// The single path every event takes (spec §8):
// validate -> redact -> dedupe -> enrich -> save -> detect -> learn baseline -> correlate -> publish
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import defaultConfig from '../config/detection.json' with { type: 'json' };
import { Correlator } from '../correlation/correlator.js';
import { DetectionEngine, retentionMs } from '../detection/engine.js';
import { Alert } from '../models/Alert.js';
import { Action } from '../models/Action.js';
import { Connector } from '../models/Connector.js';
import { Entity } from '../models/Entity.js';
import { Event } from '../models/Event.js';
import { Incident } from '../models/Incident.js';
import { Investigation } from '../models/Investigation.js';
import { Report } from '../models/Report.js';
import { canonicalJSON, sha256 } from '../utils/hash.js';
import { emptyBaseline, learn } from './baseline.js';
import { enrich } from './enrich.js';
import { redactEvent } from './redact.js';
import { normalizedEventSchema } from './schema.js';

const MAX_FUTURE_MS = 10 * 60_000;

function dedupeHash(event) {
  if (event.sourceEventId) return sha256(`${event.source}\n${event.sourceEventId}`);
  const { connectorId: _ignored, ...content } = event;
  return sha256(`${event.source}\n${canonicalJSON(content)}`);
}

function validate(candidates, now) {
  const valid = [];
  const invalid = [];
  candidates.forEach((candidate, index) => {
    const parsed = normalizedEventSchema.safeParse(candidate);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      invalid.push({ index, message: `${issue.path.join('.')}: ${issue.message}` });
    } else if (parsed.data.timestamp - now > MAX_FUTURE_MS) {
      // A far-future event would push real history out of the detection windows.
      invalid.push({ index, message: 'timestamp: is in the future' });
    } else {
      valid.push(parsed.data);
    }
  });
  return { valid, invalid };
}

export class Ingestor {
  #queue = Promise.resolve();

  constructor({ config = defaultConfig } = {}) {
    this.config = config;
    this.engine = new DetectionEngine(config);
    this.correlator = new Correlator({ detection: config });
    this.bus = new EventEmitter().setMaxListeners(0);
  }

  /** Batches run one at a time so window and baseline state stay consistent. */
  ingest(candidates) {
    const run = this.#queue.then(() => this.#ingestBatch(candidates));
    this.#queue = run.catch(() => {});
    return run;
  }

  async #ingestBatch(candidates) {
    const { valid, invalid } = validate(candidates, Date.now());

    const byHash = new Map();
    for (const event of valid) {
      const clean = redactEvent(event);
      const hash = dedupeHash(clean);
      if (!byHash.has(hash)) byHash.set(hash, { ...clean, dedupeHash: hash });
    }
    const existing = await Event.find(
      { dedupeHash: { $in: [...byHash.keys()] } },
      { dedupeHash: 1, _id: 0 },
    ).lean();
    for (const { dedupeHash: hash } of existing) byHash.delete(hash);

    const fresh = [...byHash.values()]
      .map((e) => ({ ...enrich(e, this.config), eventId: randomUUID(), severity: 0, alertIds: [] }))
      .sort((a, b) => a.timestamp - b.timestamp);

    const result = {
      received: candidates.length,
      inserted: fresh.length,
      duplicates: valid.length - fresh.length,
      invalid,
      alerts: [],
      incidents: [],
    };
    if (fresh.length === 0) return result;

    const ingestedAt = new Date();
    for (const event of fresh) event.ingestedAt = ingestedAt;
    // Without throwOnValidationError an unordered insert drops invalid documents silently.
    await Event.insertMany(fresh, { ordered: false, throwOnValidationError: true });

    result.alerts = await this.#detect(fresh);
    result.incidents = await this.correlator.process(result.alerts.map((a) => a.alertId));
    await this.#touchConnectors(fresh, ingestedAt);

    this.bus.emit('events', fresh);
    if (result.alerts.length) this.bus.emit('alerts', result.alerts);
    if (result.incidents.length) this.bus.emit('incidents', result.incidents);
    return result;
  }

  async #detect(events) {
    const users = [...new Set(events.map((e) => e.actor.username).filter(Boolean))];
    const stored = await Entity.find({ type: 'user', key: { $in: users } }, { _id: 0 }).lean();
    const baselines = new Map(stored.map((b) => [b.key, b]));
    const batch = new Map(events.map((e) => [e.eventId, e]));
    const alerts = new Map();
    const marks = new Map(); // eventId -> { alertIds, tags, severity }
    const mark = (eventId) => {
      if (!marks.has(eventId)) marks.set(eventId, { alertIds: new Set(), tags: [], severity: 0 });
      return marks.get(eventId);
    };

    for (const event of events) {
      const user = event.actor.username;
      if (user && !baselines.has(user)) baselines.set(user, emptyBaseline(user));
      const baseline = user ? baselines.get(user) : undefined;

      const hit = this.engine.process(event, baseline);
      if (hit.tags.length) mark(event.eventId).tags.push(...hit.tags);
      for (const { alert, eventIds } of hit.changes) {
        alerts.set(alert.alertId, alert);
        for (const eventId of eventIds) {
          const entry = mark(eventId);
          entry.alertIds.add(alert.alertId);
          entry.severity = Math.max(entry.severity, alert.severity);
        }
      }
      if (baseline) {
        const flagged = hit.changes.some(
          (c) =>
            c.includesEvent && c.alert.severity >= this.config.baseline.blockLearningAtSeverity,
        );
        learn(baseline, event, this.config, { flagged });
      }
    }

    // Reflect results on the in-memory copies (published to the UI) and in the database.
    const updates = [];
    for (const [eventId, { alertIds, tags, severity }] of marks) {
      const event = batch.get(eventId);
      if (event) {
        event.alertIds = [...alertIds];
        event.tags = [...new Set([...event.tags, ...tags])];
        event.severity = severity;
      }
      updates.push({
        updateOne: {
          filter: { eventId },
          update: {
            $addToSet: { alertIds: { $each: [...alertIds] }, tags: { $each: tags } },
            $max: { severity },
          },
        },
      });
    }
    if (updates.length) await Event.bulkWrite(updates);
    if (alerts.size) {
      await Alert.bulkWrite(
        // createdAt is set once by the schema default; alerts restored from disk carry their own.
        // incidentId belongs to the correlator; a restored alert must not overwrite it.
        [...alerts.values()].map(
          ({ createdAt: _createdAt, incidentId: _incidentId, ...fields }) => ({
            updateOne: {
              filter: { alertId: fields.alertId },
              update: { $set: fields },
              upsert: true,
            },
          }),
        ),
      );
    }
    if (baselines.size) {
      await Entity.bulkWrite(
        [...baselines.values()].map((b) => ({
          updateOne: { filter: { type: b.type, key: b.key }, update: { $set: b }, upsert: true },
        })),
      );
    }
    return [...alerts.values()].map((a) => structuredClone(a));
  }

  async #touchConnectors(events, at) {
    const counts = new Map();
    for (const { connectorId } of events) {
      if (connectorId) counts.set(connectorId, (counts.get(connectorId) ?? 0) + 1);
    }
    for (const [id, n] of counts) {
      await Connector.updateOne(
        { _id: id },
        { $inc: { eventCount: n }, $set: { lastEventAt: at } },
      );
    }
  }

  /** Change detection thresholds; windows are rebuilt because their length may have changed. */
  applyConfig(config) {
    const run = this.#queue.then(async () => {
      this.config = config;
      this.engine = new DetectionEngine(config);
      await this.rehydrate();
    });
    this.#queue = run.catch(() => {});
    return run;
  }

  /**
   * Remove everything the synthetic stream produced, including incidents built from it, so a demo
   * can be run again without the earlier run counting towards the same alerts.
   */
  reset(source = 'synthetic') {
    const run = this.#queue.then(() => this.#removeSource(source));
    this.#queue = run.catch(() => {});
    return run;
  }

  async #removeSource(source) {
    const events = await Event.find({ source }, { eventId: 1, 'actor.username': 1 }).lean();
    const eventIds = events.map((e) => e.eventId);
    const alerts = await Alert.find({ eventIds: { $in: eventIds } }, { alertId: 1 }).lean();
    const alertIds = alerts.map((a) => a.alertId);
    const incidents = await Incident.find(
      { eventIds: { $in: eventIds } },
      { incidentId: 1 },
    ).lean();
    const incidentIds = incidents.map((i) => i.incidentId);

    for (const model of [Action, Investigation, Report, Incident]) {
      await model.deleteMany({ incidentId: { $in: incidentIds } });
    }
    await Incident.updateMany({}, { $pull: { relatedIncidentIds: { $in: incidentIds } } });
    await Alert.deleteMany({ alertId: { $in: alertIds } });
    await Alert.updateMany({ incidentId: { $in: incidentIds } }, { incidentId: null });
    await Event.deleteMany({ source });
    await Event.updateMany(
      { alertIds: { $in: alertIds } },
      { $pull: { alertIds: { $in: alertIds } } },
    );
    await Event.updateMany({ alertIds: { $size: 0 } }, { severity: 0 });
    await Event.updateMany({ incidentId: { $in: incidentIds } }, { incidentId: null });

    // Baselines learned from removed events go too, unless the user has other activity.
    const users = [...new Set(events.map((e) => e.actor?.username).filter(Boolean))];
    const still = await Event.distinct('actor.username', { 'actor.username': { $in: users } });
    await Entity.deleteMany({
      type: 'user',
      key: { $in: users.filter((u) => !still.includes(u)) },
    });

    this.engine = new DetectionEngine(this.config);
    await this.rehydrate();
    return { events: eventIds.length, alerts: alertIds.length, incidents: incidentIds.length };
  }

  /** Rebuild window state from the database after a restart. */
  async rehydrate() {
    const latest = await Event.findOne({}, { timestamp: 1 }).sort({ timestamp: -1 }).lean();
    if (!latest) return 0;
    const since = new Date(latest.timestamp - retentionMs(this.config));
    const events = await Event.find({ timestamp: { $gte: since } }, { raw: 0, _id: 0 })
      .sort({ timestamp: 1 })
      .lean();
    for (const event of events) this.engine.remember(event);
    const alerts = await Alert.find({ 'window.end': { $gte: since } }, { _id: 0 })
      .sort({ 'window.end': 1 })
      .lean();
    const byId = new Map(events.map((e) => [e.eventId, e]));
    for (const alert of alerts) {
      this.engine.restoreAlert(alert, alert.eventIds.map((id) => byId.get(id)).filter(Boolean));
    }
    return events.length;
  }
}
