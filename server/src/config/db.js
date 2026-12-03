import mongoose from 'mongoose';

mongoose.set('strictQuery', true);

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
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
