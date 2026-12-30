import mongoose from 'mongoose';
import { IssPosition } from '../../models/IssPosition.js';
import { fetchJsonWithRetry, recordIngestionMeta, toFiniteNumber } from './utils.js';

const ISS_API_URL = 'https://api.wheretheiss.at/v1/satellites/25544';
let isPolling = false;
let lastRecordedEpochSec = 0;

export async function pollIssPosition() {
  if (isPolling) {
    return null;
  }
  isPolling = true;
  const attemptedAt = new Date();

  try {
    const { data } = await fetchJsonWithRetry(ISS_API_URL, {
      timeoutMs: 10000,
      maxRetries: 1,
      sourceLabel: 'wheretheiss.at',
    });

    const latitude = toFiniteNumber(data?.latitude);
    const longitude = toFiniteNumber(data?.longitude);
    const altitudeKm = toFiniteNumber(data?.altitude);
    const velocityKmh = toFiniteNumber(data?.velocity);
    const epochSec = toFiniteNumber(data?.timestamp);

    if (
      latitude === null ||
      longitude === null ||
      altitudeKm === null ||
      velocityKmh === null ||
      epochSec === null
    ) {
      throw new Error('wheretheiss.at returned incomplete coordinate payload');
    }

    const timestamp = new Date(epochSec * 1000);
    if (mongoose.connection.readyState !== 1) {
      return null;
    }

    if (epochSec <= lastRecordedEpochSec) {
      const latestDoc = await IssPosition.findOne({ 'meta.satelliteId': 25544 })
        .sort({ timestamp: -1 })
        .lean();
      if (latestDoc && Math.floor(latestDoc.timestamp.getTime() / 1000) >= Math.floor(epochSec)) {
        await recordIngestionMeta('iss', {
          lastAttemptAt: attemptedAt,
          lastSuccessAt: attemptedAt,
          status: 'ok',
          message: 'Latest ISS timestamp already stored',
        });
        return latestDoc;
      }
    }

    const doc = await IssPosition.create({
      timestamp,
      meta: {
        satelliteId: toFiniteNumber(data?.id) ?? 25544,
        name: typeof data?.name === 'string' && data.name ? data.name : 'iss',
        visibility: typeof data?.visibility === 'string' && data.visibility ? data.visibility : 'unknown',
      },
      latitude,
      longitude,
      altitudeKm,
      velocityKmh,
      footprintKm: toFiniteNumber(data?.footprint) ?? 0,
      solarLat: toFiniteNumber(data?.solar_lat) ?? 0,
      solarLon: toFiniteNumber(data?.solar_lon) ?? 0,
    });

    lastRecordedEpochSec = epochSec;
    await recordIngestionMeta('iss', {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      status: 'ok',
      message: `ISS @ (${latitude.toFixed(2)}, ${longitude.toFixed(2)}), alt ${altitudeKm.toFixed(1)} km`,
      lastRecordCount: 1,
    });

    return doc.toObject();
  } catch (error) {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }
    console.warn(`[ISS Poller] ${error.message}`);
    await recordIngestionMeta('iss', {
      lastAttemptAt: attemptedAt,
      status: 'error',
      message: error.message,
    }).catch(() => {});
    return null;
  } finally {
    isPolling = false;
  }
}
