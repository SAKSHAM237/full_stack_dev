export const typeDefs = `#graphql
  type IssPoint {
    id: ID!
    timestamp: String!
    satelliteId: Int!
    name: String!
    visibility: String!
    latitude: Float!
    longitude: Float!
    altitudeKm: Float!
    velocityKmh: Float!
    footprintKm: Float!
    solarLat: Float!
    solarLon: Float!
  }

  type NearEarthObject {
    id: ID!
    neoId: String!
    name: String!
    nasaJplUrl: String
    absoluteMagnitudeH: Float
    estimatedDiameterMinM: Float
    estimatedDiameterMaxM: Float
    isPotentiallyHazardous: Boolean!
    isSentryObject: Boolean!
    closeApproachDate: String!
    closeApproachDateFull: String
    closeApproachEpochMs: Float
    relativeVelocityKmh: Float
    relativeVelocityKps: Float
    missDistanceKm: Float
    missDistanceLunar: Float
    missDistanceAu: Float
    orbitingBody: String
  }

  type EventCategory {
    id: String!
    title: String!
  }

  type EventSource {
    id: String!
    url: String!
  }

  type NaturalEvent {
    id: ID!
    eventId: String!
    title: String!
    description: String
    link: String
    closed: String
    categories: [EventCategory!]!
    sources: [EventSource!]!
    latitude: Float
    longitude: Float
    latestDate: String
    magnitudeValue: Float
    magnitudeUnit: String
  }

  type IngestionStatus {
    source: String!
    status: String!
    message: String!
    lastAttemptAt: String
    lastSuccessAt: String
    lastRecordCount: Int!
    rateLimitRemaining: Int
  }

  type CollectionCounts {
    issPoints: Int!
    nearEarthObjects: Int!
    naturalEvents: Int!
  }

  type SystemStatus {
    issTtlSeconds: Int!
    counts: CollectionCounts!
    sources: [IngestionStatus!]!
  }

  type Query {
    issTrack(limit: Int = 200, minutes: Int = 95): [IssPoint!]!
    nearEarthObjects(hazardousOnly: Boolean = false, search: String, limit: Int = 100): [NearEarthObject!]!
    naturalEvents(category: String, search: String, limit: Int = 100): [NaturalEvent!]!
    systemStatus: SystemStatus!
  }
`;
