# Zenith

A full-stack interactive 3D sky dome, live ISS orbital tracker, Near-Earth Object (NEO) radar, and NASA Earth observatory event monitor running in desktop and mobile browsers.  
Combines server-side `node-cron` + MongoDB Atlas caching for volatile external space feeds with zero-latency client-side WebGL rendering and ephemeris math across **28,597** celestial objects.

- **Live App:** https://zenith.saksham.software
- **Live API Health:** https://zenith-server-production.up.railway.app/health
- **Repository:** https://github.com/SAKSHAM237/ZENITH

---

## Architecture Overview

### Problem Statement & Hybrid Split
Space telemetry is typically fragmented across NASA feeds, raw scientific tables, and native planetarium installs. Calling NASA endpoints directly from the browser exposes API keys and triggers `HTTP 429` rate limits, while fetching thousands of star positions from a server breaks smooth panning and phone-pointing responsiveness.

Zenith solves this with a deliberate **hybrid split**:
- **Server-side caching (`server/`):** `node-cron` workers poll `wheretheiss.at`, NASA NeoWs, and NASA EONET v3 into MongoDB Atlas. This keeps `NASA_API_KEY` off the client, persists `HTTP 429` cooldown windows in `ingestion_meta`, and retains a rolling 24-hour ISS trajectory without hitting upstream APIs per page load.
- **Client-side ephemeris & WebGL (`client/`):** All star, constellation, DSO, solar system, minor-body, and topocentric ISS (`Az`/`Alt`) coordinates are computed locally in the browser across **28,597** Stellarium-derived objects for 60 fps WebGL rendering, `±48h` time scrubbing, and low-latency mobile sensor tracking.

### System Architecture

```text
  [1] External Public APIs          [2] Backend Ingestion (Railway)       [3] MongoDB Atlas
  ┌─────────────────────────┐       ┌────────────────────────────────┐    ┌──────────────────────────┐
  │ wheretheiss.at (25544)  │──25s─▶│ issPoller.js (overlap lock)    │───▶│ iss_positions            │
  │ NASA NeoWs Feed (3-day) │──6h──▶│ neowsIngestor.js (429 backoff) │───▶│  (Time-Series, 24h TTL)  │
  │ NASA EONET v3 (open)    │──6h──▶│ eonetIngestor.js (upsert/prune)│───▶│ near_earth_objects       │
  └─────────────────────────┘       │ scheduler.js (node-cron)       │───▶│ natural_events           │
                                    └───────────────┬────────────────┘───▶│ ingestion_meta           │
                                                    │                     └──────────────────────────┘
                                                    │
                                    [4] Express + Apollo GraphQL API
                                    ┌───────────────▼────────────────┐
                                    │ • POST /graphql  • GET /health │
                                    │ • AST field projection         │
                                    │ • Clamped row limits & regex   │
                                    │ • CORS allowlist + graceful    │
                                    │   SIGINT/SIGTERM shutdown      │
                                    └───────────────┬────────────────┘
                                                    │ HTTPS / GraphQL
                                    [5] Frontend SPA (Vercel — React + Vite)
                                    ┌───────────────▼────────────────────────────────────────┐
                                    │ • Drawers: Leaflet ISS Map, NEO Radar, EONET Events    │
                                    │ • 3D Sky: Three.js WebGL + custom GLSL shaders         │
                                    │ • Ephemeris: astronomy-engine + Keplerian solver       │
                                    │ • Catalogs: 28,597 objects (dedicated catalogs chunk)  │
                                    │ • Mobile Sensors: Quaternions + SLERP + WMM2025        │
                                    └────────────────────────────────────────────────────────┘
```

---

## Key Features & Modules

### Implemented

| Module | Status | Technical Proof in Repo |
| --- | --- | --- |
| **1. 3D WebGL Sky Dome** | Implemented | `client/src/components/SkyDomeCanvas.jsx`, `client/src/three/skyShaders.js` — custom GLSL atmosphere, Airy-like starfield (B-V color, zoom-driven `uLimitMag`), procedural DSO markers, Moon texture/phase/earthshine, horizon ridge, Alt/Az & RA/Dec grids, red Night Mode, fullscreen |
| **2. Stellarium Catalog Pipeline** | Implemented | `client/scripts/importStellariumCatalogs.mjs`, `client/src/utils/catalogs.js` — **28,597** total objects across `stars.json` (`26,476`), `dsos.json` (`1,561`), `minorBodies.json` (`457`), `constellations.json` (`89`), plus `10` solar system bodies & `4` Galilean moons |
| **3. Hybrid Ephemeris Engine** | Implemented | `client/src/utils/astronomy.js` — `astronomy-engine` (`EQJ → HOR`, planets, Pluto, Jupiter moons, rise/set cache), Newton-Raphson Keplerian solver for asteroids/comets, WGS-84 → ECEF → ENU ISS look angles |
| **4. Search & Plain-English Guidance** | Implemented | `client/src/components/SearchBar.jsx`, `client/src/components/ObjectInfoCard.jsx` — normalized prefix/alias search (`M 31`, `Ceres`, `1P/Halley`, `ISS`, Hipparcos/Bayer stars), click/tap picking, readable direction guidance (e.g., *"Face SW (224°), look 38° above the horizon"*) |
| **5. Time Scrubber & Observer Location** | Implemented | `client/src/components/TimeScrubber.jsx`, `client/src/components/LocationModal.jsx` — `±48h` range slider (`5 min` step), pause/play, `1x / 60x / 600x / 3600x` speeds, browser GPS auto-detect, 8 city presets, manual lat/lon |
| **6. Mobile Gyro/Compass Mode** | Implemented *(code & math verified)* | `client/src/hooks/useGyroCompass.js`, `client/src/utils/gyroOrientation.js`, `client/src/components/SensorHud.jsx`, `client/src/components/TargetFinderOverlay.jsx` — quaternion pipeline, WMM2025 declination, Wake Lock, horizon lock, yaw offset drag, off-screen target arrow, figure-8 calibration modal |
| **7. ISS Live Ground-Track Drawer** | Implemented | `client/src/components/drawers/IssTrackDrawer.jsx` — dark OpenStreetMap Leaflet map, antimeridian-split track polyline, visibility footprint circle, **Center on ISS** one-shot recentering, **Locate in Sky** slew action, `20s` GraphQL polling |
| **8. NEO Radar Drawer** | Implemented | `client/src/components/drawers/NeoRadarDrawer.jsx` — cached NASA NeoWs table (`limit: 150`, `300s` poll), diameter/velocity/Lunar Distance (`LD`), keyword filter, **Potentially Hazardous Only** toggle, JPL links |
| **9. EONET Events Drawer** | Implemented | `client/src/components/drawers/EonetEventsDrawer.jsx` — cached NASA EONET v3 open events (`limit: 120`, `300s` poll), dynamic category chips, keyword search, coordinates, magnitude, external source links |

### Planned Roadmap *(Not Yet Implemented / In Progress)*
- **ISS `±48h` Time-Scrub Continuity:** `client/src/App.jsx` currently passes only the latest live point (`issData.issTrack[length - 1]`) into `computeIssHorizontal()`, rotating only the sidereal angle when scrubbing `simDate`. Full TLE/SGP4 propagation or historical track-scrub synchronization is planned.
- **In-App HUD Health / Ingestion Status Badge:** The backend `systemStatus` query and client `GET_SYSTEM_STATUS` document (`client/src/apollo/queries.js`) exist, but no HUD badge or status drawer currently renders them.
- **Cross-Device iOS/Android Sensor QA:** Automated quaternion, declination, SLERP, and roll tests pass in `client/scripts/verifyMathAndGyro.mjs`; physical field QA across varied iOS Safari and Android Chromium hardware is planned for the next release.
- **Additional Planned Features:** Satellite pass predictions, event/approach alerts, Bortle dark-sky overlay, optional `getUserMedia` AR camera passthrough, and city-name geocoding with observer local timezone display.

---

## Tech Stack

Versions verified directly from `client/package.json`, `server/package.json`, and lockfiles (`declared (locked)` where they differ).

| Layer | Verified Tech & Version | Role |
| --- | --- | --- |
| **Frontend UI** | `react` `18.3.1`, `react-dom` `18.3.1`, `lucide-react` `0.475.0` | Component architecture, HUD shell, iconography |
| **Build & HTTPS Dev** | `vite` `^6.1.0` (`6.4.6`), `@vitejs/plugin-react` `^4.3.4` (`4.7.0`), `@vitejs/plugin-basic-ssl` `1.2.0` | Bundling, `manualChunks` splitting, dev proxy, LAN HTTPS mode |
| **3D Sky & Maps** | `three` `0.173.0`, `leaflet` `1.9.4`, `react-leaflet` `4.2.1` | WebGL sky dome, GLSL shaders, ISS ground-track map |
| **Astronomy & Geomagnetism** | `astronomy-engine` `2.1.19`, `magvar` `2.2.0` | Solar system/moon/frame ephemeris, WMM2025 declination |
| **GraphQL Client** | `@apollo/client` `^3.12.9` (`3.14.1`), `graphql` `^16.10.0` (`16.15.0`) | `cache-and-network` GraphQL queries & polling |
| **Backend API** | `express` `^4.21.2` (`4.22.3`), `@apollo/server` `^4.11.3` (`4.13.0`), `graphql` `^16.10.0` (`16.15.0`) | `/graphql` API, `/health` endpoint, HTTP drain plugin |
| **Middleware & Config** | `cors` `^2.8.5` (`2.8.6`), `dotenv` `^16.4.7` (`16.6.1`) | Origin allowlist, `.env` loading |
| **Scheduling & Database** | `node-cron` `3.0.3`, `mongoose` `^8.10.1` (`8.24.15`) | Background ingestion jobs, MongoDB ODM & Time-Series setup |
| **Hosting** | Vercel (`client/`), Railway (`server/`), MongoDB Atlas | Production deployment & managed database |

---

## Backend & Database Design

### MongoDB Collections (`server/src/models/`)

| Collection | Model File | Type / Indexes | Retention & Sync Behavior |
| --- | --- | --- | --- |
| `iss_positions` | `IssPosition.js` | Native **Time-Series** (`timeField: 'timestamp'`, `metaField: 'meta'`, `granularity: 'seconds'`); index `{ 'meta.satelliteId': 1, timestamp: -1 }` | `expireAfterSeconds` TTL synced via `collMod` (default `86400s` / 24h, min `60s`) |
| `near_earth_objects` | `NearEarthObject.js` | Standard; unique `{ neoId: 1, closeApproachDate: 1 }`, compound `{ closeApproachEpochMs: 1, missDistanceLunar: 1 }`, field indexes on `isPotentiallyHazardous` & `closeApproachDate` | Upserted from 3-day UTC NeoWs feed (`start..start+3d`); records older than 7 days UTC pruned |
| `natural_events` | `NaturalEvent.js` | Standard; unique `eventId`, index `latestDate`, compound `{ 'categories.id': 1, latestDate: -1 }` | Upserted from EONET v3 open events (`limit=100`, Point or Polygon centroid); closed events deleted via `$nin` |
| `ingestion_meta` | `IngestionMeta.js` | Standard; unique `source`, status enum `idle \| ok \| rate_limited \| error` | Persists `lastAttemptAt`, `lastSuccessAt`, `lastRecordCount`, `rateLimitRemaining`, and HTTP `429` `cooldownUntil` |

### Ingestion & Scheduling (`server/src/services/ingestion/`)
- **ISS Poller (`issPoller.js`):** Fires immediately on startup and then on `ISS_POLL_CRON` (default `*/25 * * * * *`). Guards against overlap (`isPolling`), checks `lastRecordedEpochSec` and the newest stored document to skip duplicate epochs from `wheretheiss.at`.
- **NASA NeoWs & EONET (`neowsIngestor.js`, `eonetIngestor.js`):** On startup, `scheduler.js` skips fetching if documents exist and `lastSuccessAt` is `< 6h` old. Scheduled refreshes run on `NASA_REFRESH_CRON` (default `0 */6 * * *`). Both use `isIngesting` overlap locks.
- **Retry & `429` Cooldown (`utils.js`):** `fetchJsonWithRetry()` wraps `fetch` with `AbortSignal.timeout()`, retries transient/HTTP `5xx` errors with linear backoff (`1500ms * (attempt + 1)`), and throws `RateLimitError` on HTTP `429`. `neowsIngestor.js` writes `cooldownUntil` (from `Retry-After` or `3600s` default) to `ingestion_meta` so restarts respect API quotas.

### GraphQL API & Runtime Hardening (`server/src/graphql/`, `server/src/index.js`)

| Query | Arguments & Clamped Bounds | Sort Order | Client Polling |
| --- | --- | --- | --- |
| `issTrack` | `limit = 200` (`1..600`), `minutes = 95` (`1..1440`) | Descending query + reverse to chronological; falls back to newest `min(safeLimit, 60)` if window is empty | `App.jsx` every `20s` (`limit: 220, minutes: 95`) |
| `nearEarthObjects` | `hazardousOnly = false`, `search`, `limit = 100` (`1..500`) | `{ closeApproachDate: 1, missDistanceLunar: 1 }` | `NeoRadarDrawer.jsx` every `300s` (`limit: 150`) |
| `naturalEvents` | `category`, `search`, `limit = 100` (`1..300`) | `{ latestDate: -1 }` | `EonetEventsDrawer.jsx` every `300s` (`limit: 120`) |
| `systemStatus` | *(none)* | `ingestion_meta` sorted by `source: 1` | Defined in `queries.js`; not yet rendered in HUD |

- **AST Field Projection:** `collectRequestedFields(info, fieldMap)` walks GraphQL `Field`, `InlineFragment`, and `FragmentSpread` AST nodes and passes the resulting projection object to `Model.find(filter, projection)` so MongoDB returns only requested fields.
- **Input Safety:** User `search` strings pass through `escapeRegex()` before case-insensitive `$regex` matching. JSON body limit is `1mb`.
- **CORS Allowlist:** `buildAllowedOrigins()` enforces `process.env.CORS_ORIGINS` (comma-separated, trailing slashes stripped) or falls back to `DEFAULT_CORS_ORIGINS` (`https://client-nine-chi-bzjfclbq4e.vercel.app`, `https://client-ultron10.vercel.app`, `http://localhost:5173`, `http://127.0.0.1:5173`). Requests with no `Origin` header (e.g., health checks, `curl`) are allowed.
- **Sanitized Logging & Graceful Shutdown:** Startup logs only `new URL(config.mongoUri).host` (never credentials). `SIGINT` and `SIGTERM` trigger a guarded single-run shutdown (`shuttingDown` flag) that stops cron tasks, stops Apollo Server, disconnects Mongoose, and closes the HTTP server. `GET /health` returns `{ ok, service: 'zenith-server', timestamp }`.

---

## Frontend & Astronomical Engine

### Stellarium Catalogs & Bundle Chunking
`client/vite.config.js` splits output via `manualChunks` into `three`, `astronomy`, `leaflet`, `apollo`, and `catalogs`. The local catalogs built by `client/scripts/importStellariumCatalogs.mjs` total **28,597** objects:

- **`stars.json` (`26,476` stars, `952.8 KB` raw):** Hipparcos/Gaia DR3 binary `Star1` catalogs (`stars_0_0v0_21.cat` + `stars_1_0v0_16.cat`, `mag` `-1.46` to `7.5`), enriched with `702` proper names and `3,697` Bayer/Flamsteed designations.
- **`dsos.json` (`1,561` objects, `104.5 KB` raw):** Stellarium DSO catalog v3.23 — all `110` Messier objects, all `110` Caldwell objects, `723` named DSOs, and bright NGC/IC/Collinder/Melotte/Barnard/Sharpless entries.
- **`minorBodies.json` (`457` bodies, `52.7 KB` raw):** `6` dwarf planets/plutinos (`DP`), `9` TNOs (`TNO`), `344` asteroids (`AST`), and `98` periodic comets (`COM`, incl. `1P/Halley`).
- **`constellations.json` (`89` entries, `23.0 KB` raw):** All 88 IAU constellations (`Serpens` split into `SerCap` and `SerCau`).
- **Ephemeris Bodies (`14`):** `10` solar system bodies (Sun, Moon, 7 planets, Pluto) + `4` Galilean moons of Jupiter (Io, Europa, Ganymede, Callisto).

### Orbital Math & Coordinate Transforms (`client/src/utils/astronomy.js`)
- **`astronomy-engine` Integration:** `eqjToThreeQuaternion()` uses `Rotation_EQJ_HOR()` to map J2000 equatorial vectors to Three.js world space (`+X` East, `+Y` Zenith, `-Z` North). Also powers solar system bodies, Jupiter's moons (`JupiterMoons()`), and cached daily rise/set times (`SearchRiseSet()`, capped at 500 cache entries).
- **Custom Keplerian Solver:** `computeKeplerHelioEquatorial()` solves `M = E - e·sin(E)` via Newton-Raphson (up to 12 iterations, `< 1e-10` tolerance, high-`e` initial guess for comets) and rotates perifocal → ecliptic J2000 → equatorial J2000. Batch propagation (`computeAllMinorBodies()`) runs on a 30-second bucket sharing one Earth vector and rotation matrix.
- **ISS WGS-84 → ECEF → ENU Transform:** `computeIssHorizontal()` converts geodetic `(lat, lon, alt)` for both the ISS and observer onto the WGS-84 ellipsoid (`a = 6378137.0`, `e² = 0.00669437999014`), transforms the delta vector into local East-North-Up, and outputs `(Azimuth, Altitude, slant range, RA, Dec)`.

### GLSL Shaders (`client/src/three/skyShaders.js`)
- **`createAtmosphereMaterial()`:** Back-side sky dome blending night, twilight (`-18°..+10°` sun altitude), and daylight gradients plus solar glow, darkened cleanly below the horizon.
- **`createStarfieldMaterial()`:** Additive `Points` shader with Airy-like core + halo, B-V blackbody RGB (`bvToRgb`), pixel-ratio clamping, and FOV-driven `uLimitMag` to progressively reveal faint stars on zoom.
- **`createDsoMaterial()`:** Single draw-call procedural markers shaped by `aKind` (tilted ellipse for galaxies, ringed core for clusters, tight ring for planetary nebulae, diamond glow for diffuse nebulae).
- **`createMoonMaterial()`:** Procedural 256×256 canvas mare/crater texture lit by `dot(worldNormal, uSunDir)` with subtle dark-side earthshine.

### 3-Tier Mobile Gyro/Compass Pipeline (`useGyroCompass.js`, `gyroOrientation.js`, `magneticDeclination.js`)
1. **Tier 1 — `AbsoluteOrientationSensor` (`QUAT`):** Generic Sensor API (`frequency: 60`, `referenceFrame: 'device'`), converted directly to a Three.js quaternion without Euler gimbal lock.
2. **Tier 2 — `deviceorientationabsolute` (`ABS`):** W3C absolute event fallback (Android Firefox / older Chromium).
3. **Tier 3 — `deviceorientation` (`COMPASS`):** Uses iOS 13+ `requestPermission()` inside the click handler and `IosCompassCalibrator` to fuse smooth relative `alpha` with `webkitCompassHeading` while ignoring compass flips past `beta > 85°` or in landscape.
- **No-Magnetometer Fallback (`GYRO`):** Falls back to `relative-gyro` (skipping declination rotation) so users can drag horizontally to align manually.
- **WMM2025 & Stabilization:** `computeMagneticDeclination()` (`magvar`) rotates Magnetic North → True North for today's date (independent of time-scrub offset). Camera smoothing uses FOV-scaled, frame-rate-independent exponential quaternion SLERP (`computeAdaptiveSlerpAlpha()`), with `0°/90°/180°/270°` screen-angle compensation, gravity-aligned label counter-rotation (fading smoothly between `66°` and `82°` altitude), optional Horizon Level lock, Screen Wake Lock, jump-based interference detection (`> ~35°` within `< 80ms`), and a figure-8 calibration modal.

---

## Local Setup & Environment Variables

### Prerequisites
- Node.js (ESM + `AbortSignal.timeout` support)
- Local MongoDB instance or MongoDB Atlas cluster

### Environment Variables

#### Backend (`server/.env` — keys from `server/.env.example`)
Copy `server/.env.example` to `server/.env` and replace placeholder values locally (never commit `.env`):

| Variable | Example / Default | Required | Notes |
| --- | --- | --- | --- |
| `PORT` | `4000` | No | Express + Apollo HTTP port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/zenith` | Yes *(for persistence)* | Local MongoDB or Atlas URI |
| `NASA_API_KEY` | `DEMO_KEY` | No | Personal key from `https://api.nasa.gov/` recommended to avoid `DEMO_KEY` `429` limits |
| `ISS_TTL_SECONDS` | `86400` | No | `iss_positions` Time-Series TTL in seconds (min `60`) |
| `ISS_POLL_CRON` | `*/25 * * * * *` | No | `node-cron` expression for `wheretheiss.at` polling |
| `NASA_REFRESH_CRON` | `0 */6 * * *` | No | `node-cron` expression for NASA NeoWs & EONET sync |
| `CORS_ORIGINS` | *(optional — not in `.env.example`)* | No | Read in `server/src/index.js`; comma-separated allowlist overriding `DEFAULT_CORS_ORIGINS` |

#### Frontend *(optional Vite env vars — no `client/.env.example` exists)*

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_GRAPHQL_URL` | `/graphql` | Read in `client/src/apollo/client.js`; `/graphql` proxies to `http://127.0.0.1:4000` in Vite dev/preview |
| `VITE_HTTPS` | `false` | Read in `client/vite.config.js`; set `'true'` or run `dev:https` to enable `@vitejs/plugin-basic-ssl` |

### Install, Run & Verify

```bash
# 1. Install dependencies
npm --prefix server install
npm --prefix client install

# 2. Create server/.env from template
cp server/.env.example server/.env

# 3. Run backend (requires MongoDB)
npm --prefix server start          # or: npm run dev:server  (uses node --watch)

# 4. Run frontend
npm --prefix client run dev        # Desktop HTTP: http://localhost:5173
npm --prefix client run dev:https  # Mobile HTTPS (sensors): https://<LAN-IP>:5173

# 5. Build & run verification scripts
npm --prefix server run verify
node client/scripts/verifyMathAndGyro.mjs
npm --prefix client run build
```

> Mobile browsers require a secure HTTPS context for `AbsoluteOrientationSensor` and `DeviceOrientationEvent`. Use `npm --prefix client run dev:https` for LAN testing or visit https://zenith.saksham.software.

---

## Project Structure

```text
ZENITH/
├── package.json                        # Root helper scripts (dev/start/build)
├── server/
│   ├── .env.example                    # Placeholder backend env template
│   ├── package.json
│   ├── scripts/
│   │   └── verifyBackend.js            # Time-Series, ingestion & GraphQL checks
│   └── src/
│       ├── index.js                    # Express, Apollo v4, CORS, /health, shutdown
│       ├── config/env.js               # dotenv loader & defaults
│       ├── graphql/
│       │   ├── typeDefs.js             # GraphQL SDL schema
│       │   └── resolvers.js            # Row clamping, regex escape, AST projection
│       ├── models/
│       │   ├── IssPosition.js          # Time-Series collection + TTL helper
│       │   ├── NearEarthObject.js      # NASA NeoWs schema & indexes
│       │   ├── NaturalEvent.js         # NASA EONET schema & indexes
│       │   └── IngestionMeta.js        # Sync telemetry & 429 cooldowns
│       └── services/ingestion/
│           ├── scheduler.js            # node-cron setup & 6h staleness check
│           ├── issPoller.js            # wheretheiss.at poller
│           ├── neowsIngestor.js        # NASA NeoWs 3-day upserter
│           ├── eonetIngestor.js        # NASA EONET v3 upserter
│           └── utils.js                # fetchJsonWithRetry, RateLimitError, meta helpers
└── client/
    ├── index.html
    ├── package.json
    ├── vite.config.js                  # Proxy, basic-ssl HTTPS mode, manualChunks
    ├── scripts/
    │   ├── importStellariumCatalogs.mjs# Generates catalog JSONs from Stellarium sources
    │   └── verifyMathAndGyro.mjs       # Catalog, ephemeris, Kepler, WMM2025 & gyro checks
    └── src/
        ├── main.jsx                    # ApolloProvider entrypoint
        ├── App.jsx                     # State orchestration, sim clock, HUD layout
        ├── apollo/                     # ApolloClient & GraphQL query documents
        ├── components/                 # SkyDomeCanvas, SearchBar, ObjectInfoCard, HUD, modals
        │   └── drawers/                # ModuleDrawer, IssTrackDrawer, NeoRadarDrawer, EonetEventsDrawer
        ├── data/                       # Compact Stellarium JSON catalogs (stars, dsos, minorBodies, constellations)
        ├── hooks/
        │   └── useGyroCompass.js       # 3-tier sensors, fallback, Wake Lock, calibration state
        ├── styles/index.css            # Glass HUD, night mode & mobile layout
        ├── three/skyShaders.js         # Atmosphere, starfield, DSO & Moon GLSL shaders
        └── utils/                      # astronomy.js, catalogs.js, gyroOrientation.js, magneticDeclination.js
```

---

## Screenshots

| View | Preview |
| --- | --- |
| **Desktop 3D Sky Dome** *(selected object + direction card)* | `<!-- Add screenshot: docs/sky-dome.png -->` |
| **ISS Ground-Track Drawer** *(Leaflet track + footprint)* | `<!-- Add screenshot: docs/iss-track.png -->` |
| **NEO Radar / EONET Events Drawer** *(live cached NASA records)* | `<!-- Add screenshot: docs/neo-eonet.png -->` |
| **Mobile HTTPS Gyro HUD** *(`SensorHud` active: `QUAT`/`COMPASS` + `DECL`)* | `<!-- Add screenshot: docs/mobile-gyro.png -->` |

---

## Author

**Saksham Sharma**  
B.Tech CSE-DS, ABES Engineering College (Roll No: `2500321540159`)  
GitHub: [@SAKSHAM237](https://github.com/SAKSHAM237)
