import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { ensureIssTimeSeriesCollection, IssPosition } from '../src/models/IssPosition.js';
import { NaturalEvent } from '../src/models/NaturalEvent.js';
import { NearEarthObject } from '../src/models/NearEarthObject.js';
import { pollIssPosition } from '../src/services/ingestion/issPoller.js';
import { ingestNearEarthObjects, parseNeoEntries } from '../src/services/ingestion/neowsIngestor.js';
import { ingestNaturalEvents } from '../src/services/ingestion/eonetIngestor.js';
import { createServer } from '../src/index.js';

async function graphqlRequest(url, query, variables = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  assert.equal(res.status, 200, `Expected HTTP 200 from GraphQL, got ${res.status}`);
  const payload = await res.json();
  assert.ok(!payload.errors, `GraphQL errors: ${JSON.stringify(payload.errors)}`);
  return payload.data;
}

async function run() {
  console.log('0. Verifying NeoWs missing-field null-safety...');
  const edgeParsed = parseNeoEntries({
    '2025-01-01': [
      { id: '999001', name: '(Test Missing Approach)', is_potentially_hazardous_asteroid: false },
      {
        id: '999002',
        name: '(Test Partial Approach)',
        close_approach_data: [{ close_approach_date: '2025-01-01', relative_velocity: {} }],
      },
    ],
  });
  assert.equal(edgeParsed.length, 2);
  assert.equal(edgeParsed[0].missDistanceLunar, null);
  assert.equal(edgeParsed[0].relativeVelocityKmh, null);
  assert.equal(edgeParsed[0].estimatedDiameterMinM, null);
  assert.equal(edgeParsed[1].closeApproachDate, '2025-01-01');

  console.log('1. Connecting to MongoDB and verifying Time-Series collection...');
  await mongoose.connect(config.mongoUri);
  const tsInfo = await ensureIssTimeSeriesCollection(config.issTtlSeconds);
  const collections = await mongoose.connection.db
    .listCollections({ name: 'iss_positions' })
    .toArray();
  assert.equal(collections.length, 1, 'iss_positions collection must exist');
  assert.equal(collections[0].type, 'timeseries', 'iss_positions must be a timeseries collection');
  assert.equal(
    collections[0].options?.expireAfterSeconds,
    config.issTtlSeconds,
    'iss_positions must have TTL expireAfterSeconds configured'
  );
  console.log('   Verified:', tsInfo);

  console.log('2. Running ingestion pipelines (ISS, NeoWs, EONET)...');
  const [issDoc, neoRes, eonetRes] = await Promise.all([
    pollIssPosition(),
    ingestNearEarthObjects(),
    ingestNaturalEvents(),
  ]);
  console.log('   ISS latest:', issDoc ? `${issDoc.latitude}, ${issDoc.longitude}` : 'cached/skipped');
  console.log('   NeoWs result:', neoRes);
  console.log('   EONET result:', eonetRes);

  const [issCount, neoCount, eonetCount] = await Promise.all([
    IssPosition.countDocuments(),
    NearEarthObject.countDocuments(),
    NaturalEvent.countDocuments(),
  ]);
  console.log(`   DB counts => ISS: ${issCount}, NEOs: ${neoCount}, EONET: ${eonetCount}`);
  assert.ok(issCount >= 1, 'At least 1 ISS position should be stored in MongoDB');

  await mongoose.disconnect();

  console.log('3. Booting Express + Apollo Server and verifying GraphQL queries...');
  const { shutdown } = await createServer();
  const endpoint = `http://localhost:${config.port}/graphql`;

  try {
    const issData = await graphqlRequest(
      endpoint,
      `query VerifyIss {
        issTrack(limit: 10, minutes: 120) {
          timestamp
          latitude
          longitude
          altitudeKm
          velocityKmh
        }
      }`
    );
    assert.ok(Array.isArray(issData.issTrack) && issData.issTrack.length >= 1, 'issTrack must return records');
    assert.deepEqual(
      Object.keys(issData.issTrack[0]).sort(),
      ['altitudeKm', 'latitude', 'longitude', 'timestamp', 'velocityKmh'],
      'issTrack must return only requested fields'
    );

    const neoData = await graphqlRequest(
      endpoint,
      `query VerifyNeo {
        nearEarthObjects(limit: 5) {
          neoId
          name
          missDistanceLunar
          isPotentiallyHazardous
          closeApproachDate
        }
      }`
    );
    assert.ok(Array.isArray(neoData.nearEarthObjects), 'nearEarthObjects must return an array');
    if (neoData.nearEarthObjects.length > 0) {
      assert.deepEqual(
        Object.keys(neoData.nearEarthObjects[0]).sort(),
        ['closeApproachDate', 'isPotentiallyHazardous', 'missDistanceLunar', 'name', 'neoId']
      );
    }

    const eonetData = await graphqlRequest(
      endpoint,
      `query VerifyEonet {
        naturalEvents(limit: 5) {
          eventId
          title
          latitude
          longitude
          categories { id title }
        }
      }`
    );
    assert.ok(Array.isArray(eonetData.naturalEvents), 'naturalEvents must return an array');

    const statusData = await graphqlRequest(
      endpoint,
      `query VerifyStatus {
        systemStatus {
          issTtlSeconds
          counts { issPoints nearEarthObjects naturalEvents }
          sources { source status lastRecordCount message }
        }
      }`
    );
    console.log('   GraphQL systemStatus:', JSON.stringify(statusData.systemStatus, null, 2));
  } finally {
    await shutdown();
  }

  console.log('Phase 1 verification PASSED!');
}

run().catch((err) => {
  console.error('Phase 1 verification FAILED:', err);
  process.exit(1);
});
