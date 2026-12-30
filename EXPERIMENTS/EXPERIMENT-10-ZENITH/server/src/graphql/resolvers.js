import { config } from '../config/env.js';
import { IngestionMeta } from '../models/IngestionMeta.js';
import { IssPosition } from '../models/IssPosition.js';
import { NaturalEvent } from '../models/NaturalEvent.js';
import { NearEarthObject } from '../models/NearEarthObject.js';

function collectRequestedFields(info, fieldMap) {
  const projection = { _id: 1 };
  const rootNode = info?.fieldNodes?.[0];
  const selections = rootNode?.selectionSet?.selections;
  if (!Array.isArray(selections)) {
    return null;
  }

  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.kind === 'Field') {
        const mapped = fieldMap[node.name.value];
        if (Array.isArray(mapped)) {
          for (const key of mapped) projection[key] = 1;
        } else if (typeof mapped === 'string') {
          projection[mapped] = 1;
        }
      } else if (node.kind === 'InlineFragment' && node.selectionSet?.selections) {
        walk(node.selectionSet.selections);
      } else if (node.kind === 'FragmentSpread') {
        const frag = info.fragments?.[node.name.value];
        if (frag?.selectionSet?.selections) {
          walk(frag.selectionSet.selections);
        }
      }
    }
  };

  walk(selections);
  return projection;
}

const ISS_FIELD_MAP = {
  timestamp: 'timestamp',
  satelliteId: 'meta.satelliteId',
  name: 'meta.name',
  visibility: 'meta.visibility',
  latitude: 'latitude',
  longitude: 'longitude',
  altitudeKm: 'altitudeKm',
  velocityKmh: 'velocityKmh',
  footprintKm: 'footprintKm',
  solarLat: 'solarLat',
  solarLon: 'solarLon',
};

const NEO_FIELD_MAP = {
  neoId: 'neoId',
  name: 'name',
  nasaJplUrl: 'nasaJplUrl',
  absoluteMagnitudeH: 'absoluteMagnitudeH',
  estimatedDiameterMinM: 'estimatedDiameterMinM',
  estimatedDiameterMaxM: 'estimatedDiameterMaxM',
  isPotentiallyHazardous: 'isPotentiallyHazardous',
  isSentryObject: 'isSentryObject',
  closeApproachDate: 'closeApproachDate',
  closeApproachDateFull: 'closeApproachDateFull',
  closeApproachEpochMs: 'closeApproachEpochMs',
  relativeVelocityKmh: 'relativeVelocityKmh',
  relativeVelocityKps: 'relativeVelocityKps',
  missDistanceKm: 'missDistanceKm',
  missDistanceLunar: 'missDistanceLunar',
  missDistanceAu: 'missDistanceAu',
  orbitingBody: 'orbitingBody',
};

const EONET_FIELD_MAP = {
  eventId: 'eventId',
  title: 'title',
  description: 'description',
  link: 'link',
  closed: 'closed',
  categories: 'categories',
  sources: 'sources',
  latitude: 'latitude',
  longitude: 'longitude',
  latestDate: 'latestDate',
  magnitudeValue: 'magnitudeValue',
  magnitudeUnit: 'magnitudeUnit',
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const resolvers = {
  Query: {
    async issTrack(_, { limit = 200, minutes = 95 }, __, info) {
      const safeLimit = Math.min(Math.max(1, Number(limit) || 200), 600);
      const safeMinutes = Math.min(Math.max(1, Number(minutes) || 95), 1440);
      const since = new Date(Date.now() - safeMinutes * 60 * 1000);
      const projection = collectRequestedFields(info, ISS_FIELD_MAP) || {};
      projection.timestamp = 1;

      let docs = await IssPosition.find({ timestamp: { $gte: since } }, projection)
        .sort({ timestamp: -1 })
        .limit(safeLimit)
        .lean();

      if (docs.length === 0) {
        docs = await IssPosition.find({}, projection)
          .sort({ timestamp: -1 })
          .limit(Math.min(safeLimit, 60))
          .lean();
      }

      docs.reverse();

      return docs.map((doc) => ({
        id: String(doc._id),
        timestamp: doc.timestamp ? new Date(doc.timestamp).toISOString() : new Date().toISOString(),
        satelliteId: doc.meta?.satelliteId ?? 25544,
        name: doc.meta?.name ?? 'iss',
        visibility: doc.meta?.visibility ?? 'unknown',
        latitude: doc.latitude,
        longitude: doc.longitude,
        altitudeKm: doc.altitudeKm,
        velocityKmh: doc.velocityKmh,
        footprintKm: doc.footprintKm ?? 0,
        solarLat: doc.solarLat ?? 0,
        solarLon: doc.solarLon ?? 0,
      }));
    },

    async nearEarthObjects(_, { hazardousOnly = false, search, limit = 100 }, __, info) {
      const safeLimit = Math.min(Math.max(1, Number(limit) || 100), 500);
      const filter = {};
      if (hazardousOnly) {
        filter.isPotentiallyHazardous = true;
      }
      if (typeof search === 'string' && search.trim()) {
        filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
      }

      const projection = collectRequestedFields(info, NEO_FIELD_MAP);

      const docs = await NearEarthObject.find(filter, projection)
        .sort({ closeApproachDate: 1, missDistanceLunar: 1 })
        .limit(safeLimit)
        .lean();

      return docs.map((doc) => ({
        ...doc,
        id: String(doc._id),
      }));
    },

    async naturalEvents(_, { category, search, limit = 100 }, __, info) {
      const safeLimit = Math.min(Math.max(1, Number(limit) || 100), 300);
      const filter = {};
      if (typeof category === 'string' && category.trim() && category !== 'all') {
        filter['categories.id'] = category.trim();
      }
      if (typeof search === 'string' && search.trim()) {
        filter.title = { $regex: escapeRegex(search.trim()), $options: 'i' };
      }

      const projection = collectRequestedFields(info, EONET_FIELD_MAP);

      const docs = await NaturalEvent.find(filter, projection)
        .sort({ latestDate: -1 })
        .limit(safeLimit)
        .lean();

      return docs.map((doc) => ({
        ...doc,
        id: String(doc._id),
        closed: doc.closed ? new Date(doc.closed).toISOString() : null,
        latestDate: doc.latestDate ? new Date(doc.latestDate).toISOString() : null,
      }));
    },

    async systemStatus() {
      const [issPoints, nearEarthObjects, naturalEvents, sources] = await Promise.all([
        IssPosition.countDocuments(),
        NearEarthObject.countDocuments(),
        NaturalEvent.countDocuments(),
        IngestionMeta.find({}).sort({ source: 1 }).lean(),
      ]);

      return {
        issTtlSeconds: config.issTtlSeconds,
        counts: {
          issPoints,
          nearEarthObjects,
          naturalEvents,
        },
        sources: sources.map((item) => ({
          source: item.source,
          status: item.status || 'idle',
          message: item.message || '',
          lastAttemptAt: item.lastAttemptAt ? new Date(item.lastAttemptAt).toISOString() : null,
          lastSuccessAt: item.lastSuccessAt ? new Date(item.lastSuccessAt).toISOString() : null,
          lastRecordCount: item.lastRecordCount ?? 0,
          rateLimitRemaining: item.rateLimitRemaining ?? null,
        })),
      };
    },
  },
};
