import mongoose from 'mongoose';

mongoose.set('strictQuery', true);

export async function connectDb(uri, options = {}) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, ...options });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

/** A real round trip, so health reflects the database and not just the driver's cached state. */
export async function dbStatus() {
  if (mongoose.connection.readyState !== 1) return 'disconnected';
  try {
    await mongoose.connection.db.admin().ping();
    return 'connected';
  } catch {
    return 'unreachable';
  }
}

/**
 * Empty the current database and rebuild collections and indexes. For tests and eval only;
 * connect with autoCreate/autoIndex off so nothing is being created while it is dropped.
 */
export const MANUAL_SCHEMA = { autoCreate: false, autoIndex: false };

export async function resetDatabase() {
  await mongoose.connection.db.dropDatabase();
  for (const model of Object.values(mongoose.models)) {
    await model.createCollection();
    await model.createIndexes();
  }
}
