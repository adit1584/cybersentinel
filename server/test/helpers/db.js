import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../../src/config/db.js';

/** Each test file gets its own database so files can run in parallel. */
export async function connectTestDb(name) {
  const base = process.env.TEST_MONGODB_HOST ?? 'mongodb://127.0.0.1:27017';
  await connectDb(`${base}/cybersentinel_test_${name}?directConnection=true`);
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function dropAndDisconnect() {
  await mongoose.connection.db.dropDatabase();
  await disconnectDb();
}
