import { gql } from '@apollo/client';

export const GET_ISS_TRACK = gql`
  query GetIssTrack($limit: Int = 200, $minutes: Int = 95) {
    issTrack(limit: $limit, minutes: $minutes) {
      id
      timestamp
      visibility
      latitude
      longitude
      altitudeKm
      velocityKmh
      footprintKm
    }
  }
`;

export const GET_NEAR_EARTH_OBJECTS = gql`
  query GetNearEarthObjects($hazardousOnly: Boolean, $search: String, $limit: Int) {
    nearEarthObjects(hazardousOnly: $hazardousOnly, search: $search, limit: $limit) {
      id
      neoId
      name
      nasaJplUrl
      absoluteMagnitudeH
      estimatedDiameterMinM
      estimatedDiameterMaxM
      isPotentiallyHazardous
      isSentryObject
      closeApproachDate
      closeApproachDateFull
      relativeVelocityKmh
      relativeVelocityKps
      missDistanceKm
      missDistanceLunar
      missDistanceAu
      orbitingBody
    }
  }
`;

export const GET_NATURAL_EVENTS = gql`
  query GetNaturalEvents($category: String, $search: String, $limit: Int) {
    naturalEvents(category: $category, search: $search, limit: $limit) {
      id
      eventId
      title
      description
      link
      latitude
      longitude
      latestDate
      magnitudeValue
      magnitudeUnit
      categories {
        id
        title
      }
      sources {
        id
        url
      }
    }
  }
`;

export const GET_SYSTEM_STATUS = gql`
  query GetSystemStatus {
    systemStatus {
      issTtlSeconds
      counts {
        issPoints
        nearEarthObjects
        naturalEvents
      }
      sources {
        source
        status
        message
        lastSuccessAt
        lastRecordCount
      }
    }
  }
`;
