import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { SyntheticStream } from './connectors/syntheticStream.js';
import { createApp } from './app.js';
import { createServices } from './services.js';
import { withOverrides } from './config/thresholds.js';
import { Setting } from './models/Setting.js';

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  console.error(`Cannot reach MongoDB: ${err.message}\nIs it running? Try: npm run db:up`);
  process.exit(1);
}

const services = createServices();
const { ingestor, knowledge, runner } = services;
const synthetic = new SyntheticStream(ingestor);
const app = createApp({ services, synthetic });

// Unique indexes must exist before the first insert, or deduplication would not hold.
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
const saved = await Setting.findOne({ key: 'detection' }).lean();
if (saved) await ingestor.applyConfig(withOverrides(saved.value));
const restored = await ingestor.rehydrate();
await runner.recover();
if (!services.llm.configured) {
  console.log('No GROQ_API_KEY: detection and incidents work; AI investigations are disabled.');
}

// Loading runbooks may download the embedding model, so it does not delay startup.
knowledge
  .seed()
  .then((added) => added && console.log(`Loaded ${added} runbooks`))
  .catch((err) => console.error('Could not load runbooks:', err.message));

const server = app.listen(env.PORT, env.HOST, (err) => {
  if (err) {
    console.error(`Cannot listen on ${env.HOST}:${env.PORT}: ${err.message}`);
    process.exit(1);
  }
  console.log(
    `CyberSentinel API on http://${env.HOST}:${env.PORT} (restored ${restored} recent events)`,
  );
});

async function shutdown() {
  synthetic.stop();
  runner.stop();
  server.close();
  server.closeAllConnections();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
