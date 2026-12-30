import mongoose from 'mongoose';
import { config } from '../config/env.js';

const ISS_COLLECTION = 'iss_positions';

const issPositionSchema = new mongoose.Schema(
  {
    timestamp: { type: Date, required: true },
    meta: {
      satelliteId: { type: Number, required: true },
      name: { type: String, default: 'iss' },
      visibility: { type: String, default: 'unknown' },
    },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    altitudeKm: { type: Number, required: true },
    velocityKmh: { type: Number, required: true },
    footprintKm: { type: Number, default: 0 },
    solarLat: { type: Number, default: 0 },
    solarLon: { type: Number, default: 0 },
  },
  {
    timeseries: {
      timeField: 'timestamp',
      metaField: 'meta',
      granularity: 'seconds',
    },
    expireAfterSeconds: config.issTtlSeconds,
    collection: ISS_COLLECTION,
    versionKey: false,
    autoCreate: false,
  }
);

export const IssPosition = mongoose.model('IssPosition', issPositionSchema);

/**
 * Ensures `iss_positions` exists as a native MongoDB Time-Series collection
 * with `expireAfterSeconds` TTL enabled.
 */
export async function ensureIssTimeSeriesCollection(ttlSeconds = config.issTtlSeconds) {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection not initialized');
  }

  const existing = await db.listCollections({ name: ISS_COLLECTION }).toArray();

  if (existing.length === 0) {
    await db.createCollection(ISS_COLLECTION, {
      timeseries: {
        timeField: 'timestamp',
        metaField: 'meta',
        granularity: 'seconds',
      },
      expireAfterSeconds: ttlSeconds,
    });
    await db.collection(ISS_COLLECTION).createIndex({ 'meta.satelliteId': 1, timestamp: -1 });
    return { created: true, type: 'timeseries', expireAfterSeconds: ttlSeconds };
  }

  const colInfo = existing[0];
  if (colInfo.type !== 'timeseries') {
    throw new Error(
      `Collection "${ISS_COLLECTION}" exists with type "${colInfo.type}" instead of "timeseries". Drop it before restarting.`
    );
  }

  if (colInfo.options?.expireAfterSeconds !== ttlSeconds) {
    await db.command({
      collMod: ISS_COLLECTION,
      expireAfterSeconds: ttlSeconds,
    });
  }

  await db.collection(ISS_COLLECTION).createIndex({ 'meta.satelliteId': 1, timestamp: -1 });
  return {
    created: false,
    type: colInfo.type,
    expireAfterSeconds: ttlSeconds,
  };
}
