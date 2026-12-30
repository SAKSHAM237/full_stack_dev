import { config } from '../../config/env.js';
import { NearEarthObject } from '../../models/NearEarthObject.js';
import {
  RateLimitError,
  fetchJsonWithRetry,
  formatDateUTC,
  getIngestionMeta,
  recordIngestionMeta,
  toFiniteNumber,
} from './utils.js';

let isIngesting = false;

export function parseNeoEntries(neoFeedMap) {
  if (!neoFeedMap || typeof neoFeedMap !== 'object') {
    return [];
  }

  const parsed = [];
  const fetchedAt = new Date();

  for (const [feedDate, objects] of Object.entries(neoFeedMap)) {
    if (!Array.isArray(objects)) continue;

    for (const neo of objects) {
      const neoId = neo?.id ? String(neo.id) : null;
      const name = typeof neo?.name === 'string' && neo.name.trim() ? neo.name.trim() : null;
      if (!neoId || !name) continue;

      const approaches = Array.isArray(neo.close_approach_data) ? neo.close_approach_data : [];
      const primaryApproach =
        approaches.find((item) => item?.close_approach_date === feedDate) || approaches[0] || null;

      const closeApproachDate =
        (typeof primaryApproach?.close_approach_date === 'string' && primaryApproach.close_approach_date) ||
        feedDate;

      const meters = neo?.estimated_diameter?.meters ?? {};
      const vel = primaryApproach?.relative_velocity ?? {};
      const dist = primaryApproach?.miss_distance ?? {};

      parsed.push({
        neoId,
        name,
        nasaJplUrl: typeof neo?.nasa_jpl_url === 'string' ? neo.nasa_jpl_url : '',
        absoluteMagnitudeH: toFiniteNumber(neo?.absolute_magnitude_h),
        estimatedDiameterMinM: toFiniteNumber(meters.estimated_diameter_min),
        estimatedDiameterMaxM: toFiniteNumber(meters.estimated_diameter_max),
        isPotentiallyHazardous: Boolean(neo?.is_potentially_hazardous_asteroid),
        isSentryObject: Boolean(neo?.is_sentry_object),
        closeApproachDate,
        closeApproachDateFull:
          typeof primaryApproach?.close_approach_date_full === 'string'
            ? primaryApproach.close_approach_date_full
            : null,
        closeApproachEpochMs: toFiniteNumber(primaryApproach?.epoch_date_close_approach),
        relativeVelocityKmh: toFiniteNumber(vel.kilometers_per_hour),
        relativeVelocityKps: toFiniteNumber(vel.kilometers_per_second),
        missDistanceKm: toFiniteNumber(dist.kilometers),
        missDistanceLunar: toFiniteNumber(dist.lunar),
        missDistanceAu: toFiniteNumber(dist.astronomical),
        orbitingBody:
          typeof primaryApproach?.orbiting_body === 'string' && primaryApproach.orbiting_body
            ? primaryApproach.orbiting_body
            : 'Earth',
        fetchedAt,
      });
    }
  }

  return parsed;
}

export async function ingestNearEarthObjects({ force = false } = {}) {
  if (isIngesting) {
    return { skipped: true, reason: 'already_running' };
  }
  isIngesting = true;
  const attemptedAt = new Date();

  try {
    const meta = await getIngestionMeta('neows');
    if (!force && meta?.cooldownUntil && new Date(meta.cooldownUntil) > attemptedAt) {
      return { skipped: true, reason: 'rate_limit_cooldown' };
    }

    const start = new Date();
    const end = new Date(start.getTime() + 3 * 24 * 60 * 60 * 1000);
    const startDate = formatDateUTC(start);
    const endDate = formatDateUTC(end);

    const apiUrl = new URL('https://api.nasa.gov/neo/rest/v1/feed');
    apiUrl.searchParams.set('start_date', startDate);
    apiUrl.searchParams.set('end_date', endDate);
    apiUrl.searchParams.set('api_key', config.nasaApiKey);

    const { data, rateLimitRemaining } = await fetchJsonWithRetry(apiUrl.toString(), {
      timeoutMs: 18000,
      maxRetries: 2,
      sourceLabel: 'NASA NeoWs',
    });

    if (rateLimitRemaining !== null && rateLimitRemaining <= 3) {
      console.warn(`[NeoWs] Low API rate limit remaining: ${rateLimitRemaining}`);
    }

    const entries = parseNeoEntries(data?.near_earth_objects);

    if (entries.length > 0) {
      const bulkOps = entries.map((item) => ({
        updateOne: {
          filter: { neoId: item.neoId, closeApproachDate: item.closeApproachDate },
          update: { $set: item },
          upsert: true,
        },
      }));
      await NearEarthObject.bulkWrite(bulkOps, { ordered: false });

      // Remove NEOs older than 7 days prior to current UTC date so list remains timely
      const pruneCutoff = formatDateUTC(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
      await NearEarthObject.deleteMany({ closeApproachDate: { $lt: pruneCutoff } });
    }

    await recordIngestionMeta('neows', {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      status: 'ok',
      message: `Synced ${entries.length} NEOs (${startDate} to ${endDate})`,
      lastRecordCount: entries.length,
      rateLimitRemaining,
      cooldownUntil: null,
    });

    return { skipped: false, count: entries.length, rateLimitRemaining };
  } catch (error) {
    if (error instanceof RateLimitError) {
      const cooldownUntil = new Date(Date.now() + error.retryAfterSec * 1000);
      console.warn(
        `[NeoWs] Rate limited (DEMO_KEY/quota). Keeping cached MongoDB NEOs; cooling down until ${cooldownUntil.toISOString()}`
      );
      await recordIngestionMeta('neows', {
        lastAttemptAt: attemptedAt,
        status: 'rate_limited',
        message: error.message,
        rateLimitRemaining: error.rateLimitRemaining,
        cooldownUntil,
      }).catch(() => {});
      return { skipped: false, rateLimited: true, count: 0 };
    }

    console.warn(`[NeoWs] Ingestion error: ${error.message}`);
    await recordIngestionMeta('neows', {
      lastAttemptAt: attemptedAt,
      status: 'error',
      message: error.message,
    }).catch(() => {});
    return { skipped: false, error: error.message, count: 0 };
  } finally {
    isIngesting = false;
  }
}
