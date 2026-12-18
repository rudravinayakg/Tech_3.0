import mongoose from 'mongoose';

let usingMemoryDb = false;

export function isUsingMemoryDb() {
  return usingMemoryDb;
}

function redactMongoUri(uri) {
  return String(uri || '').replace(/\/\/([^:@/]+):([^@/]+)@/, '//***:***@');
}

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/coercion_shield';
  const allowFallback =
    process.env.ALLOW_IN_MEMORY_DB === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.ALLOW_IN_MEMORY_DB !== 'false');

  if (process.env.FORCE_MEMORY_DB === 'true') {
    usingMemoryDb = true;
    console.log('[DB] Running in forced in-memory fallback mode.');
    return { mode: 'memory' };
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
    usingMemoryDb = false;
    console.log(`[DB] Connected to MongoDB: ${redactMongoUri(uri)}`);
    return { mode: 'mongodb' };
  } catch (err) {
    if (!allowFallback) {
      throw err;
    }
    usingMemoryDb = true;
    console.warn(`[DB] MongoDB unavailable (${err.message}). Using in-memory store for hackathon demo.`);
    return { mode: 'memory' };
  }
}
