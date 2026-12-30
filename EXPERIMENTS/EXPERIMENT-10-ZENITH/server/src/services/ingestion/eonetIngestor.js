import { NaturalEvent } from '../../models/NaturalEvent.js';
import {
  fetchJsonWithRetry,
  recordIngestionMeta,
  toFiniteNumber,
} from './utils.js';

const EONET_API_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=100';
let isIngesting = false;

function extractCoordinates(geometryItem) {
  if (!geometryItem || !geometryItem.coordinates) {
    return { latitude: null, longitude: null };
  }

  let lon = null;
  let lat = null;

  if (geometryItem.type === 'Point' && Array.isArray(geometryItem.coordinates)) {
    lon = toFiniteNumber(geometryItem.coordinates[0]);
    lat = toFiniteNumber(geometryItem.coordinates[1]);
  } else if (
    geometryItem.type === 'Polygon' &&
    Array.isArray(geometryItem.coordinates?.[0]) &&
    geometryItem.coordinates[0].length > 0
  ) {
    const ring = geometryItem.coordinates[0];
    let lonSum = 0;
    let latSum = 0;
    let validCount = 0;
    for (const pt of ring) {
      const pLon = toFiniteNumber(pt?.[0]);
      const pLat = toFiniteNumber(pt?.[1]);
      if (pLon !== null && pLat !== null) {
        lonSum += pLon;
        latSum += pLat;
        validCount += 1;
      }
    }
    if (validCount > 0) {
      lon = lonSum / validCount;
      lat = latSum / validCount;
    }
  }

  if (
    lat === null ||
    lon === null ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return { latitude: null, longitude: null };
  }

  return { latitude: lat, longitude: lon };
}

function parseEonetEvents(events) {
  if (!Array.isArray(events)) return [];
  const fetchedAt = new Date();
  const parsed = [];

  for (const ev of events) {
    const eventId = typeof ev?.id === 'string' && ev.id.trim() ? ev.id.trim() : null;
    const title = typeof ev?.title === 'string' && ev.title.trim() ? ev.title.trim() : null;
    if (!eventId || !title) continue;

    const categories = Array.isArray(ev?.categories)
      ? ev.categories
          .filter((c) => c?.id && c?.title)
          .map((c) => ({ id: String(c.id), title: String(c.title) }))
      : [];

    const sources = Array.isArray(ev?.sources)
      ? ev.sources
          .filter((s) => s?.id && s?.url)
          .map((s) => ({ id: String(s.id), url: String(s.url) }))
      : [];

    const geometries = Array.isArray(ev?.geometry) ? ev.geometry : [];
    const latestGeo = geometries.length > 0 ? geometries[geometries.length - 1] : null;
    const { latitude, longitude } = extractCoordinates(latestGeo);

    const parsedDate = latestGeo?.date ? new Date(latestGeo.date) : null;
    const latestDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

    const closedParsed = ev?.closed ? new Date(ev.closed) : null;
    const closed = closedParsed && !Number.isNaN(closedParsed.getTime()) ? closedParsed : null;

    parsed.push({
      eventId,
      title,
      description: typeof ev?.description === 'string' ? ev.description : '',
      link: typeof ev?.link === 'string' ? ev.link : '',
      closed,
      categories,
      sources,
      latitude,
      longitude,
      latestDate,
      magnitudeValue: toFiniteNumber(latestGeo?.magnitudeValue),
      magnitudeUnit: typeof latestGeo?.magnitudeUnit === 'string' ? latestGeo.magnitudeUnit : null,
      geometryCount: geometries.length,
      fetchedAt,
    });
  }

  return parsed;
}

export async function ingestNaturalEvents() {
  if (isIngesting) {
    return { skipped: true, reason: 'already_running' };
  }
  isIngesting = true;
  const attemptedAt = new Date();

  try {
    const { data } = await fetchJsonWithRetry(EONET_API_URL, {
      timeoutMs: 18000,
      maxRetries: 2,
      sourceLabel: 'NASA EONET',
    });

    const events = parseEonetEvents(data?.events);
    if (events.length > 0) {
      const bulkOps = events.map((ev) => ({
        updateOne: {
          filter: { eventId: ev.eventId },
          update: { $set: ev },
          upsert: true,
        },
      }));
      await NaturalEvent.bulkWrite(bulkOps, { ordered: false });

      const activeIds = events.map((ev) => ev.eventId);
      await NaturalEvent.deleteMany({ eventId: { $nin: activeIds } });
    }

    await recordIngestionMeta('eonet', {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      status: 'ok',
      message: `Synced ${events.length} active natural events`,
      lastRecordCount: events.length,
    });

    return { skipped: false, count: events.length };
  } catch (error) {
    console.warn(`[EONET] Ingestion error: ${error.message}`);
    await recordIngestionMeta('eonet', {
      lastAttemptAt: attemptedAt,
      status: 'error',
      message: error.message,
    }).catch(() => {});
    return { skipped: false, error: error.message, count: 0 };
  } finally {
    isIngesting = false;
  }
}
