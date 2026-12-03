// Groups alerts into incidents before any model is involved (spec §10).
// Holds no state of its own: everything is read from the database, so restarts are harmless.
import detectionConfig from '../config/detection.json' with { type: 'json' };
import defaultConfig from '../config/correlation.json' with { type: 'json' };
import { Action } from '../models/Action.js';
import { Alert } from '../models/Alert.js';
import { Entity } from '../models/Entity.js';
import { Event } from '../models/Event.js';
import { CLOSED_STATUSES, Incident } from '../models/Incident.js';
import { Investigation } from '../models/Investigation.js';
import { riskScore } from '../scoring/riskScore.js';
import { classify, keysOf, sharesEnough } from './entityKeys.js';

const union = (...lists) => [...new Set(lists.flat().filter(Boolean))];
const span = (...windows) => ({
  start: new Date(Math.min(...windows.map((w) => w.start.getTime()))),
  end: new Date(Math.max(...windows.map((w) => w.end.getTime()))),
});

export class Correlator {
  constructor({ config = defaultConfig, detection = detectionConfig } = {}) {
    this.config = config;
    this.adminRoles = detection.adminRoles;
  }

  get #gapMs() {
    return this.config.windowMinutes * 60_000;
  }

  #fits(...windows) {
    const { start, end } = span(...windows);
    return end - start <= this.config.maxSpanHours * 3_600_000;
  }

  /** Filter for things whose window comes within the join gap of `window`. */
  #near(window) {
    return {
      'window.end': { $gte: new Date(window.start.getTime() - this.#gapMs) },
      'window.start': { $lte: new Date(window.end.getTime() + this.#gapMs) },
    };
  }

  #matching(keys) {
    const values = (type) =>
      [...keys.keys()].filter((k) => k.startsWith(`${type}:`)).map((k) => k.slice(type.length + 1));
    const people = values('user');
    return [
      { 'entities.users': { $in: people } },
      { 'entities.accounts': { $in: people } },
      { 'entities.hosts': { $in: values('host') } },
      { 'entities.ips': { $in: values('ip') } },
    ];
  }

  /** @returns ids of incidents that were created or changed. */
  async process(alertIds) {
    const alerts = await Alert.find({ alertId: { $in: alertIds } })
      .sort({ 'window.start': 1, ruleId: 1 })
      .lean();
    const touched = new Set();
    for (const { alertId } of alerts) {
      // Re-read: handling an earlier alert may already have placed or moved this one.
      const alert = await Alert.findOne({ alertId }).lean();
      const incidentId = await this.#place(alert);
      if (incidentId) touched.add(incidentId);
    }
    const alive = await Incident.find({ incidentId: { $in: [...touched] } }, { incidentId: 1 });
    return alive.map((i) => i.incidentId);
  }

  async #place(alert) {
    const keys = await classify(alert, this.config);
    const current = alert.incidentId
      ? await Incident.findOne({ incidentId: alert.incidentId }).lean()
      : null;

    const nearby = await Incident.find({ ...this.#near(alert.window), $or: this.#matching(keys) })
      .sort({ 'window.start': 1, createdAt: 1 })
      .lean();
    const matches = nearby.filter((i) => sharesEnough(keys, keysOf(i)));
    const open = matches.filter(
      (i) => !CLOSED_STATUSES.includes(i.status) && i.incidentId !== current?.incidentId,
    );
    const related = matches
      .filter((i) => CLOSED_STATUSES.includes(i.status))
      .map((i) => i.incidentId);

    let target = current;
    if (!target) {
      const index = open.findIndex((i) => this.#fits(i.window, alert.window));
      if (index >= 0) [target] = open.splice(index, 1);
    }

    if (!target) {
      // Low-severity alerts give context but never open an incident on their own.
      if (alert.severity < this.config.openSeverity) return null;
      target = (await Incident.create({ window: alert.window })).toObject();
    }

    // This alert connects the target with any other open incident it matches.
    for (const other of open) {
      if (this.#fits(target.window, other.window, alert.window)) {
        await this.#merge(target, other);
      } else {
        related.push(other.incidentId);
      }
    }

    await this.#assign([alert.alertId], target.incidentId);
    if (related.length) await this.#link(target.incidentId, related);
    await this.#refresh(target.incidentId);
    if (await this.#absorbWaiting(target.incidentId)) await this.#refresh(target.incidentId);
    return target.incidentId;
  }

  #assign(alertIds, incidentId) {
    return Alert.updateMany({ alertId: { $in: alertIds } }, { $set: { incidentId } });
  }

  async #link(incidentId, others) {
    await Incident.updateOne(
      { incidentId },
      { $addToSet: { relatedIncidentIds: { $each: others } } },
    );
    await Incident.updateMany(
      { incidentId: { $in: others } },
      { $addToSet: { relatedIncidentIds: incidentId } },
    );
  }

  async #merge(target, other) {
    await Alert.updateMany(
      { incidentId: other.incidentId },
      { $set: { incidentId: target.incidentId } },
    );
    const related = (other.relatedIncidentIds ?? []).filter((id) => id !== target.incidentId);
    if (related.length) await this.#link(target.incidentId, related);
    const moved = { $set: { incidentId: target.incidentId } };
    await Investigation.updateMany({ incidentId: other.incidentId }, moved);
    await Action.updateMany({ incidentId: other.incidentId }, moved);
    if (other.investigationId && !target.investigationId) {
      await Incident.updateOne(
        { incidentId: target.incidentId },
        { investigationId: other.investigationId, newEvidence: true },
      );
    }
    await Incident.deleteOne({ incidentId: other.incidentId });
    await Incident.updateMany(
      { relatedIncidentIds: other.incidentId },
      { $pull: { relatedIncidentIds: other.incidentId } },
    );
    target.window = span(target.window, other.window);
  }

  /** Earlier alerts that could not open an incident join once one exists for their entities. */
  async #absorbWaiting(incidentId) {
    const incident = await Incident.findOne({ incidentId }).lean();
    const keys = new Set(keysOf(incident));
    const waiting = await Alert.find({
      incidentId: null,
      severity: { $lt: this.config.openSeverity },
      ...this.#near(incident.window),
    }).lean();
    const joining = [];
    for (const alert of waiting) {
      if (
        this.#fits(incident.window, alert.window) &&
        sharesEnough(await classify(alert, this.config), keys)
      ) {
        joining.push(alert.alertId);
      }
    }
    if (joining.length) await this.#assign(joining, incidentId);
    return joining.length > 0;
  }

  /** Rebuild everything derived from the incident's alerts, including its risk score. */
  async #refresh(incidentId) {
    const [incident, alerts] = await Promise.all([
      Incident.findOne({ incidentId }).lean(),
      Alert.find({ incidentId }).sort({ severity: -1, 'window.start': 1 }).lean(),
    ]);
    const eventIds = union(...alerts.map((a) => a.eventIds));
    const entities = Object.fromEntries(
      ['users', 'ips', 'hosts', 'accounts'].map((name) => [
        name,
        union(...alerts.map((a) => a.entities?.[name] ?? [])).sort(),
      ]),
    );
    const window = span(...alerts.map((a) => a.window));
    const stages = union(alerts.map((a) => a.stage));
    const maxSeverity = Math.max(...alerts.map((a) => a.severity));
    const { investigate } = this.config;
    const eligible =
      maxSeverity >= investigate.severity ||
      (alerts.length >= investigate.minAlerts && stages.length >= investigate.minStages);

    const inIncident = { eventId: { $in: eventIds } };
    const [critical, indicator, baselines] = await Promise.all([
      Event.exists({
        ...inIncident,
        $or: [{ 'target.sensitive': true }, { 'target.role': { $in: this.adminRoles } }],
      }),
      Event.exists({ ...inIncident, tags: 'known_bad_ip' }),
      Entity.find({ type: 'user', key: { $in: entities.users }, baselineReady: true }).lean(),
    ]);
    const minutes = Math.max(1, (window.end - window.start) / 60_000);
    const baselinePerMinute = Math.max(
      0,
      ...baselines.map((b) => b.eventCount / Math.max(1, (b.lastSeen - b.firstSeen) / 60_000)),
    );
    const risk = riskScore({
      maxSeverity,
      stages,
      assetCritical: Boolean(critical),
      indicatorHit: Boolean(indicator),
      eventsPerMinute: eventIds.length / minutes,
      baselinePerMinute,
    });

    const who = entities.users[0] ?? entities.ips[0] ?? entities.accounts[0] ?? 'unknown';
    const grew = eventIds.length !== (incident.eventIds?.length ?? 0);
    await Incident.updateOne(
      { incidentId },
      {
        $set: {
          title: `${alerts[0].ruleName} · ${who}`,
          eventIds,
          alertIds: alerts.map((a) => a.alertId),
          entities,
          window,
          stages,
          maxSeverity,
          eligible,
          riskScore: risk.score,
          riskBand: risk.band,
          riskBreakdown: risk.breakdown,
          ...(incident.investigationId && grew && { newEvidence: true }),
        },
      },
    );
    await Event.updateMany(
      { ...inIncident, incidentId: { $ne: incidentId } },
      { $set: { incidentId } },
    );
  }
}
