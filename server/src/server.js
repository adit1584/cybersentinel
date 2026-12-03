import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  console.error(`Cannot reach MongoDB: ${err.message}\nIs it running? Try: npm run db:up`);
  process.exit(1);
}

const server = createApp().listen(env.PORT, env.HOST, (err) => {
  if (err) {
    console.error(`Cannot listen on ${env.HOST}:${env.PORT}: ${err.message}`);
    process.exit(1);
  }
  console.log(`CyberSentinel API on http://${env.HOST}:${env.PORT}`);
});

async function shutdown() {
  server.close();
  server.closeAllConnections();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
