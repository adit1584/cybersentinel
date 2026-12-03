import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { SyntheticStream } from './connectors/syntheticStream.js';
import { Ingestor } from './pipeline/ingest.js';
import { createApp } from './app.js';

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  console.error(`Cannot reach MongoDB: ${err.message}\nIs it running? Try: npm run db:up`);
  process.exit(1);
}

const ingestor = new Ingestor();
const synthetic = new SyntheticStream(ingestor);
const app = createApp({ ingestor, synthetic });

// Unique indexes must exist before the first insert, or deduplication would not hold.
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
const restored = await ingestor.rehydrate();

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
  server.close();
  server.closeAllConnections();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
