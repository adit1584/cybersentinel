// Replays one scenario through the real ingest pipeline into a throwaway database.
import mongoose from 'mongoose';
import {
  connectDb,
  disconnectDb,
  MANUAL_SCHEMA,
  resetDatabase,
} from '../../server/src/config/db.js';
import { Alert } from '../../server/src/models/Alert.js';
import { Event } from '../../server/src/models/Event.js';
import { Incident } from '../../server/src/models/Incident.js';
import { Ingestor } from '../../server/src/pipeline/ingest.js';
import { toNormalized } from '../../server/src/scenarios/loader.js';

export const ENGINE = 'rules R001-R012 + correlation via the ingest pipeline';

// The name is fixed on purpose: this database is dropped before every scenario.
const host = process.env.EVAL_MONGODB_HOST ?? 'mongodb://127.0.0.1:27017';

export async function runDetection(scenario, { batchSize = Infinity, db = 'eval' } = {}) {
  const name = `cybersentinel_${db}`;
  if (!/^cybersentinel_(eval|test_)/.test(name)) throw new Error(`Refusing to drop ${name}`);
  if (mongoose.connection.readyState !== 1) {
    await connectDb(`${host}/${name}?directConnection=true`, MANUAL_SCHEMA);
  }
  if (mongoose.connection.name !== name) throw new Error('Connected to an unexpected database');
  await resetDatabase();

  const ingestor = new Ingestor();
  const all = [...scenario.baseline_events, ...scenario.events]
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((e) => toNormalized(e, scenario.id));
  const size = Math.min(batchSize, all.length);
  for (let i = 0; i < all.length; i += size) {
    const result = await ingestor.ingest(all.slice(i, i + size));
    if (result.invalid.length || result.duplicates) {
      throw new Error(`${scenario.id}: events rejected: ${JSON.stringify(result.invalid)}`);
    }
  }

  const events = await Event.find({}, { eventId: 1, sourceEventId: 1 }).lean();
  const idOf = new Map(
    events.map((e) => [e.eventId, e.sourceEventId.slice(scenario.id.length + 1)]),
  );
  const alerts = (await Alert.find().lean())
    .map((a) => ({
      ruleId: a.ruleId,
      severity: a.severity,
      stage: a.stage,
      eventIds: a.eventIds.map((id) => idOf.get(id)).sort(),
    }))
    .sort((a, b) => `${a.ruleId}${a.eventIds}`.localeCompare(`${b.ruleId}${b.eventIds}`));

  const incidents = (await Incident.find().lean())
    .map((i) => ({
      eventIds: i.eventIds.map((id) => idOf.get(id)).sort(),
      stages: [...i.stages].sort(),
      riskScore: i.riskScore,
      riskBand: i.riskBand,
      eligible: i.eligible,
    }))
    .sort((a, b) => String(a.eventIds).localeCompare(String(b.eventIds)));

  return { alerts, incidents, flagged: [...new Set(alerts.flatMap((a) => a.eventIds))].sort() };
}

export async function closeDetection() {
  if (mongoose.connection.readyState === 1) await disconnectDb();
}
