import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';

export const SKY_RADIUS = 500;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const J2000_OBLIQUITY_RAD = 23.4392911 * DEG2RAD;
const COS_OBL = Math.cos(J2000_OBLIQUITY_RAD);
const SIN_OBL = Math.sin(J2000_OBLIQUITY_RAD);

export const SOLAR_BODIES = [
  { id: 'Sun', body: Astronomy.Body.Sun, name: 'Sun', type: 'Star (G2V)', color: '#fff4d4', baseSize: 18 },
  { id: 'Moon', body: Astronomy.Body.Moon, name: 'Moon', type: 'Natural Satellite', color: '#e6e8ec', baseSize: 15 },
  { id: 'Mercury', body: Astronomy.Body.Mercury, name: 'Mercury', type: 'Planet', color: '#c4bfb8', baseSize: 5 },
  { id: 'Venus', body: Astronomy.Body.Venus, name: 'Venus', type: 'Planet', color: '#f9e8c6', baseSize: 7 },
  { id: 'Mars', body: Astronomy.Body.Mars, name: 'Mars', type: 'Planet', color: '#e87e5a', baseSize: 6 },
  { id: 'Jupiter', body: Astronomy.Body.Jupiter, name: 'Jupiter', type: 'Gas Giant', color: '#e3c399', baseSize: 7.5 },
  { id: 'Saturn', body: Astronomy.Body.Saturn, name: 'Saturn', type: 'Gas Giant', color: '#e8d7ab', baseSize: 7 },
  { id: 'Uranus', body: Astronomy.Body.Uranus, name: 'Uranus', type: 'Ice Giant', color: '#9de0ea', baseSize: 5 },
  { id: 'Neptune', body: Astronomy.Body.Neptune, name: 'Neptune', type: 'Ice Giant', color: '#6b9cff', baseSize: 5 },
  { id: 'Pluto', body: Astronomy.Body.Pluto, name: 'Pluto', type: 'Dwarf Planet', color: '#d7c5b2', baseSize: 3.4 },
];

const GALILEAN_MOON_DEFS = [
  { key: 'io', name: 'Io', mag: 5.02, color: '#f4d36e' },
  { key: 'europa', name: 'Europa', mag: 5.29, color: '#dce4ef' },
  { key: 'ganymede', name: 'Ganymede', mag: 4.61, color: '#c9c2b2' },
  { key: 'callisto', name: 'Callisto', mag: 5.65, color: '#9b968d' },
];

export const CARDINALS = [
  { label: 'N', az: 0, major: true },
  { label: 'NE', az: 45, major: false },
  { label: 'E', az: 90, major: true },
  { label: 'SE', az: 135, major: false },
  { label: 'S', az: 180, major: true },
  { label: 'SW', az: 225, major: false },
  { label: 'W', az: 270, major: true },
  { label: 'NW', az: 315, major: false },
];

const riseSetCache = new Map();

/**
 * Converts local Horizontal (Azimuth deg CW from North, Altitude deg) into Three.js world Vector3
 * using (+X = East, +Y = Zenith, -Z = North).
 */
export function azAltToVector3(azDeg, altDeg, radius = SKY_RADIUS, target = new THREE.Vector3()) {
  const az = azDeg * DEG2RAD;
  const alt = altDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  return target.set(
    radius * cosAlt * Math.sin(az),
    radius * Math.sin(alt),
    -radius * cosAlt * Math.cos(az)
  );
}

/**
 * Converts Three.js world Vector3 (+X=East, +Y=Zenith, -Z=North) into { azimuth, altitude } in degrees.
 */
export function vector3ToAzAlt(vec) {
  const len = vec.length();
  if (len === 0) return { azimuth: 0, altitude: 0 };
  const clampedY = Math.max(-1, Math.min(1, vec.y / len));
  const altitude = Math.asin(clampedY) * RAD2DEG;
  const azimuth = ((Math.atan2(vec.x, -vec.z) * RAD2DEG) % 360 + 360) % 360;
  return { azimuth, altitude };
}

/**
 * Converts J2000 Equatorial (RA in hours, Dec in degrees) to EQJ unit vector matching astronomy-engine.
 */
export function eqjToUnitVector3(raHours, decDeg, target = new THREE.Vector3()) {
  const raRad = raHours * 15 * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const cosDec = Math.cos(decRad);
  return target.set(
    cosDec * Math.cos(raRad),
    cosDec * Math.sin(raRad),
    Math.sin(decRad)
  );
}

/**
 * Builds the exact Three.js Quaternion rotating J2000 Equatorial vectors (EQJ) into
 * local Horizontal Three.js coordinates (+X=East, +Y=Zenith, -Z=North).
 */
export function eqjToThreeQuaternion(date, observer, targetQuat = new THREE.Quaternion()) {
  const rotMatrix = Astronomy.Rotation_EQJ_HOR(date, observer);
  const r = rotMatrix.rot;
  const m = new THREE.Matrix4().set(
    -r[0][1], -r[1][1], -r[2][1], 0,
     r[0][2],  r[1][2],  r[2][2], 0,
    -r[0][0], -r[1][0], -r[2][0], 0,
     0,        0,        0,       1
  );
  return targetQuat.setFromRotationMatrix(m);
}

export function dateToJulianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

export function getCompassCardinal(azDeg) {
  const idx = Math.round((((azDeg % 360) + 360) % 360) / 45) % 8;
  return CARDINALS[idx].label;
}

export function formatDirectionGuidance(azDeg, altDeg) {
  const az = ((azDeg % 360) + 360) % 360;
  const cardinal = getCompassCardinal(az);
  const altRounded = Math.round(altDeg);
  const azRounded = Math.round(az);

  if (altDeg >= 82) {
    return `Look nearly straight overhead near Zenith (${altRounded}° alt, ${cardinal} ${azRounded}°)`;
  }
  if (altDeg >= 0) {
    return `Face ${cardinal} (${azRounded}°), look ${altRounded}° above the horizon`;
  }
  return `Currently below the ${cardinal} (${azRounded}°) horizon (${altRounded}° alt)`;
}

export function formatRa(raHours) {
  const norm = ((raHours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const mFloat = (norm - h) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function formatDec(decDeg) {
  const sign = decDeg >= 0 ? '+' : '-';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.floor((mFloat - m) * 60);
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

export function formatTimeShort(date) {
  if (!date) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getLunarPhaseName(phaseDeg) {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (p < 22.5 || p >= 337.5) return 'New Moon';
  if (p < 67.5) return 'Waxing Crescent';
  if (p < 112.5) return 'First Quarter';
  if (p < 157.5) return 'Waxing Gibbous';
  if (p < 202.5) return 'Full Moon';
  if (p < 247.5) return 'Waning Gibbous';
  if (p < 292.5) return 'Last Quarter';
  return 'Waning Crescent';
}

export function computeRiseSetTimes(body, observer, date, starCoords = null) {
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);

  const dayKey = `${dayStart.getFullYear()}-${dayStart.getMonth() + 1}-${dayStart.getDate()}_${observer.latitude.toFixed(2)}_${observer.longitude.toFixed(2)}_${
    starCoords ? `${starCoords.ra.toFixed(3)}_${starCoords.dec.toFixed(3)}` : body
  }`;
  if (riseSetCache.has(dayKey)) {
    return riseSetCache.get(dayKey);
  }

  let targetBody = body;
  if (starCoords) {
    Astronomy.DefineStar(Astronomy.Body.Star1, starCoords.ra, starCoords.dec, 1000);
    targetBody = Astronomy.Body.Star1;
  }

  let riseTime = null;
  let setTime = null;
  try {
    const r = Astronomy.SearchRiseSet(targetBody, observer, +1, dayStart, 1);
    const s = Astronomy.SearchRiseSet(targetBody, observer, -1, dayStart, 1);
    riseTime = r ? r.date : null;
    setTime = s ? s.date : null;
  } catch {
    riseTime = null;
    setTime = null;
  }

  const result = { riseTime, setTime };
  if (riseSetCache.size > 500) {
    riseSetCache.clear();
  }
  riseSetCache.set(dayKey, result);
  return result;
}

export function computeSolarSystemBodies(date, observer) {
  const moonPhaseDeg = Astronomy.MoonPhase(date);

  return SOLAR_BODIES.map((def) => {
    const eq = Astronomy.Equator(def.body, date, observer, true, true);
    const hor = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
    const illum = Astronomy.Illumination(def.body, date);
    const { riseTime, setTime } = computeRiseSetTimes(def.body, observer, date);

    const distanceLabel =
      def.id === 'Moon'
        ? `${Math.round(eq.dist * Astronomy.KM_PER_AU).toLocaleString()} km`
        : `${eq.dist.toFixed(3)} AU`;

    return {
      id: `solar:${def.id}`,
      key: def.id,
      name: def.name,
      category: 'solar',
      type: def.id === 'Moon' ? `${def.type} (${getLunarPhaseName(moonPhaseDeg)})` : def.type,
      color: def.color,
      baseSize: def.baseSize,
      ra: eq.ra,
      dec: eq.dec,
      azimuth: hor.azimuth,
      altitude: hor.altitude,
      magnitude: illum.mag,
      phaseFraction: illum.phase_fraction,
      phaseAngle: illum.phase_angle,
      moonPhaseDeg: def.id === 'Moon' ? moonPhaseDeg : null,
      ringTilt: illum.ring_tilt ?? null,
      distanceLabel,
      riseTime,
      setTime,
    };
  });
}

/**
 * Computes topocentric positions of Jupiter's 4 Galilean moons (Io, Europa, Ganymede, Callisto)
 * using astronomy-engine's exact Jovicentric ephemeris.
 */
export function computeJupiterMoons(date, observer) {
  const jm = Astronomy.JupiterMoons(date);
  const jupHelio = Astronomy.HelioVector(Astronomy.Body.Jupiter, date);
  const earthHelio = Astronomy.HelioVector(Astronomy.Body.Earth, date);
  const rot = Astronomy.Rotation_EQJ_HOR(date, observer);
  const time = new Astronomy.AstroTime(date);

  return GALILEAN_MOON_DEFS.map((def) => {
    const m = jm[def.key];
    const gx = jupHelio.x + m.x - earthHelio.x;
    const gy = jupHelio.y + m.y - earthHelio.y;
    const gz = jupHelio.z + m.z - earthHelio.z;
    const dist = Math.hypot(gx, gy, gz);
    const ra = ((Math.atan2(gy, gx) * 12) / Math.PI + 24) % 24;
    const dec = Math.asin(Math.max(-1, Math.min(1, gz / dist))) * RAD2DEG;
    const horVec = Astronomy.RotateVector(rot, new Astronomy.Vector(gx, gy, gz, time));
    const sph = Astronomy.HorizonFromVector(horVec, 'normal');

    return {
      id: `moon:${def.key}`,
      key: def.key,
      name: def.name,
      category: 'jupitermoon',
      type: 'Galilean Moon (Jupiter)',
      color: def.color,
      ra,
      dec,
      azimuth: sph.lon,
      altitude: sph.lat,
      magnitude: def.mag,
      distanceLabel: `${dist.toFixed(3)} AU`,
      riseTime: null,
      setTime: null,
    };
  });
}

/**
 * Solves Kepler's equation M = E - e*sin(E) in radians for elliptical orbits (0 <= e < 0.999)
 * and returns heliocentric J2000 equatorial vector (AU) + heliocentric distance r (AU).
 */
export function computeKeplerHelioEquatorial(elem, jd) {
  const { epochJD, iDeg, nodeDeg, argDeg, e, aAU, M0Deg, nDegDay } = elem;
  const dt = jd - epochJD;
  let M = (M0Deg + nDegDay * dt) * DEG2RAD;
  M = ((M + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

  // Initial guess tuned for both low-e asteroids and high-e periodic comets (e.g. Halley e=0.967)
  let E = e > 0.8 ? Math.sign(M || 1) * Math.PI * 0.85 : M + e * Math.sin(M);
  for (let k = 0; k < 12; k += 1) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const step = f / fp;
    E -= step;
    if (Math.abs(step) < 1e-10) break;
  }

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const xOrb = aAU * (cosE - e);
  const yOrb = aAU * Math.sqrt(Math.max(0, 1 - e * e)) * sinE;
  const r = Math.hypot(xOrb, yOrb);

  const cosO = Math.cos(nodeDeg * DEG2RAD);
  const sinO = Math.sin(nodeDeg * DEG2RAD);
  const cosW = Math.cos(argDeg * DEG2RAD);
  const sinW = Math.sin(argDeg * DEG2RAD);
  const cosI = Math.cos(iDeg * DEG2RAD);
  const sinI = Math.sin(iDeg * DEG2RAD);

  // Perifocal -> Heliocentric Ecliptic J2000
  const xEcl =
    (cosO * cosW - sinO * sinW * cosI) * xOrb +
    (-cosO * sinW - sinO * cosW * cosI) * yOrb;
  const yEcl =
    (sinO * cosW + cosO * sinW * cosI) * xOrb +
    (-sinO * sinW + cosO * cosW * cosI) * yOrb;
  const zEcl = sinW * sinI * xOrb + cosW * sinI * yOrb;

  // Heliocentric Ecliptic J2000 -> Equatorial J2000
  return {
    x: xEcl,
    y: yEcl * COS_OBL - zEcl * SIN_OBL,
    z: yEcl * SIN_OBL + zEcl * COS_OBL,
    r,
  };
}

function estimateMinorBodyMag(elem, rAU, deltaAU) {
  if (!Number.isFinite(elem.absMag) || rAU <= 0 || deltaAU <= 0) return null;
  if (elem.typeCode === 'COM') {
    const k = Math.max(2, Math.min(8, elem.slope || 4));
    return elem.absMag + 5 * Math.log10(deltaAU) + 2.5 * k * Math.log10(rAU);
  }
  return elem.absMag + 5 * Math.log10(rAU * deltaAU);
}

/**
 * Computes topocentric horizontal positions for a single Stellarium minor body.
 */
export function computeMinorBodyHorizontal(elem, date, observer, earthHelio = null, rot = null) {
  const jd = dateToJulianDate(date);
  const helio = computeKeplerHelioEquatorial(elem, jd);
  const eVec = earthHelio || Astronomy.HelioVector(Astronomy.Body.Earth, date);
  const rMat = rot || Astronomy.Rotation_EQJ_HOR(date, observer);
  const time = new Astronomy.AstroTime(date);

  const gx = helio.x - eVec.x;
  const gy = helio.y - eVec.y;
  const gz = helio.z - eVec.z;
  const delta = Math.hypot(gx, gy, gz);
  const ra = ((Math.atan2(gy, gx) * 12) / Math.PI + 24) % 24;
  const dec = Math.asin(Math.max(-1, Math.min(1, gz / delta))) * RAD2DEG;
  const horVec = Astronomy.RotateVector(rMat, new Astronomy.Vector(gx, gy, gz, time));
  const sph = Astronomy.HorizonFromVector(horVec, 'normal');
  const mag = estimateMinorBodyMag(elem, helio.r, delta);

  return {
    id: `minor:${elem.id}`,
    key: elem.id,
    name: elem.name,
    category: 'minor',
    typeCode: elem.typeCode,
    type: elem.typeLabel,
    ra,
    dec,
    azimuth: sph.lon,
    altitude: sph.lat,
    magnitude: Number.isFinite(mag) ? mag : null,
    distanceLabel: `${delta.toFixed(3)} AU`,
    helioDistAU: helio.r,
    aAU: elem.aAU,
    e: elem.e,
    iDeg: elem.iDeg,
    riseTime: null,
    setTime: null,
    elem,
  };
}

/**
 * Fast batch propagation for all 450+ Stellarium minor bodies sharing one Earth vector & rotation matrix.
 */
export function computeAllMinorBodies(minorList, date, observer) {
  const jd = dateToJulianDate(date);
  const earthHelio = Astronomy.HelioVector(Astronomy.Body.Earth, date);
  const rot = Astronomy.Rotation_EQJ_HOR(date, observer);
  const time = new Astronomy.AstroTime(date);

  return minorList.map((elem) => {
    const helio = computeKeplerHelioEquatorial(elem, jd);
    const gx = helio.x - earthHelio.x;
    const gy = helio.y - earthHelio.y;
    const gz = helio.z - earthHelio.z;
    const delta = Math.hypot(gx, gy, gz);
    const ra = ((Math.atan2(gy, gx) * 12) / Math.PI + 24) % 24;
    const dec = Math.asin(Math.max(-1, Math.min(1, gz / delta))) * RAD2DEG;
    const horVec = Astronomy.RotateVector(rot, new Astronomy.Vector(gx, gy, gz, time));
    const sph = Astronomy.HorizonFromVector(horVec, 'normal');
    const mag = estimateMinorBodyMag(elem, helio.r, delta);

    return {
      id: `minor:${elem.id}`,
      key: elem.id,
      name: elem.name,
      category: 'minor',
      typeCode: elem.typeCode,
      type: elem.typeLabel,
      ra,
      dec,
      azimuth: sph.lon,
      altitude: sph.lat,
      magnitude: Number.isFinite(mag) ? mag : null,
      distanceLabel: `${delta.toFixed(3)} AU`,
      helioDistAU: helio.r,
      aAU: elem.aAU,
      e: elem.e,
      iDeg: elem.iDeg,
      riseTime: null,
      setTime: null,
      elem,
    };
  });
}

function eqjCoordsToHorizontal(raHours, decDeg, date, observer) {
  const eqjVec = eqjToUnitVector3(raHours, decDeg);
  const rot = Astronomy.Rotation_EQJ_HOR(date, observer);
  const time = new Astronomy.AstroTime(date);
  const horVec = Astronomy.RotateVector(rot, new Astronomy.Vector(eqjVec.x, eqjVec.y, eqjVec.z, time));
  const sph = Astronomy.HorizonFromVector(horVec, 'normal');
  return { azimuth: sph.lon, altitude: sph.lat };
}

export function computeStarHorizontal(star, date, observer) {
  const hor = eqjCoordsToHorizontal(star.ra, star.dec, date, observer);
  const { riseTime, setTime } = computeRiseSetTimes(null, observer, date, {
    ra: star.ra,
    dec: star.dec,
  });

  return {
    id: `star:${star.id}`,
    key: String(star.id),
    name: star.name || `${star.bayer || 'HIP'} ${star.con || star.id}`.trim(),
    category: 'star',
    type: star.con ? `Star (${star.con} • HIP ${star.id})` : `Star (HIP ${star.id})`,
    con: star.con || null,
    bayer: star.bayer || null,
    ra: star.ra,
    dec: star.dec,
    azimuth: hor.azimuth,
    altitude: hor.altitude,
    magnitude: star.mag,
    bv: star.bv,
    distanceLabel: 'Extrasolar',
    riseTime,
    setTime,
  };
}

export function computeDsoHorizontal(dso, date, observer) {
  const hor = eqjCoordsToHorizontal(dso.ra, dso.dec, date, observer);
  const { riseTime, setTime } = computeRiseSetTimes(null, observer, date, {
    ra: dso.ra,
    dec: dso.dec,
  });

  const distLabel =
    dso.distKpc && dso.distKpc > 0
      ? dso.distKpc >= 1000
        ? `${(dso.distKpc / 1000).toFixed(2)} Mpc`
        : `${dso.distKpc.toFixed(dso.distKpc < 10 ? 2 : 1)} kpc`
      : 'Deep Sky';

  return {
    id: `dso:${dso.id}`,
    key: String(dso.id),
    name: dso.displayName || dso.desig,
    desig: dso.desig,
    category: 'dso',
    type: dso.typeLabel,
    typeCode: dso.typeCode,
    ra: dso.ra,
    dec: dso.dec,
    azimuth: hor.azimuth,
    altitude: hor.altitude,
    magnitude: dso.mag,
    majAx: dso.majAx,
    aliases: dso.aliases,
    distanceLabel: distLabel,
    riseTime,
    setTime,
    dso,
  };
}

export function computeConstellationHorizontal(constellation, date, observer) {
  const hor = eqjCoordsToHorizontal(constellation.ra, constellation.dec, date, observer);
  const { riseTime, setTime } = computeRiseSetTimes(null, observer, date, {
    ra: constellation.ra,
    dec: constellation.dec,
  });

  return {
    id: `constellation:${constellation.id}`,
    key: constellation.id,
    name: constellation.name,
    category: 'constellation',
    type: `IAU Constellation (${constellation.id})`,
    ra: constellation.ra,
    dec: constellation.dec,
    azimuth: hor.azimuth,
    altitude: hor.altitude,
    magnitude: null,
    distanceLabel: 'Asterism',
    riseTime,
    setTime,
  };
}

/**
 * Converts ISS geodetic (lat, lon, altitudeKm) + observer geodetic (lat, lon, elevM)
 * via WGS-84 ECEF -> local ENU into observer-centric Horizontal (Azimuth, Altitude, Range).
 */
export function computeIssHorizontal(issPoint, obsLatDeg, obsLonDeg, obsElevM = 0, date = new Date()) {
  if (!issPoint || typeof issPoint.latitude !== 'number' || typeof issPoint.longitude !== 'number') {
    return null;
  }

  const a = 6378137.0;
  const e2 = 0.00669437999014;

  const toEcef = (latDeg, lonDeg, hMeters) => {
    const lat = latDeg * DEG2RAD;
    const lon = lonDeg * DEG2RAD;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
    return {
      x: (N + hMeters) * cosLat * Math.cos(lon),
      y: (N + hMeters) * cosLat * Math.sin(lon),
      z: (N * (1 - e2) + hMeters) * sinLat,
    };
  };

  const issAltM = (issPoint.altitudeKm ?? 420) * 1000;
  const issEcef = toEcef(issPoint.latitude, issPoint.longitude, issAltM);
  const obsEcef = toEcef(obsLatDeg, obsLonDeg, obsElevM);

  const dx = issEcef.x - obsEcef.x;
  const dy = issEcef.y - obsEcef.y;
  const dz = issEcef.z - obsEcef.z;

  const lat0 = obsLatDeg * DEG2RAD;
  const lon0 = obsLonDeg * DEG2RAD;
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  const sinLon0 = Math.sin(lon0);
  const cosLon0 = Math.cos(lon0);

  const east = -sinLon0 * dx + cosLon0 * dy;
  const north = -sinLat0 * cosLon0 * dx - sinLat0 * sinLon0 * dy + cosLat0 * dz;
  const up = cosLat0 * cosLon0 * dx + cosLat0 * sinLon0 * dy + sinLat0 * dz;

  const horizDist = Math.hypot(east, north);
  const rangeKm = Math.hypot(horizDist, up) / 1000;
  const azimuth = ((Math.atan2(east, north) * RAD2DEG) % 360 + 360) % 360;
  const altitude = Math.atan2(up, horizDist) * RAD2DEG;

  const altRad = altitude * DEG2RAD;
  const azRad = azimuth * DEG2RAD;
  const sinDec = Math.max(-1, Math.min(1, sinLat0 * Math.sin(altRad) + cosLat0 * Math.cos(altRad) * Math.cos(azRad)));
  const decRad = Math.asin(sinDec);
  const cosDec = Math.cos(decRad) || 1e-6;
  const sinHa = (-Math.sin(azRad) * Math.cos(altRad)) / cosDec;
  const cosHa = (Math.sin(altRad) - sinLat0 * sinDec) / (cosLat0 * cosDec);
  const haHours = (Math.atan2(sinHa, cosHa) * 12) / Math.PI;
  const gmstHours = Astronomy.SiderealTime(date);
  const lstHours = gmstHours + obsLonDeg / 15;
  const ra = ((lstHours - haHours) % 24 + 24) % 24;
  const dec = decRad * RAD2DEG;

  return {
    id: 'iss:25544',
    key: 'ISS',
    name: 'ISS (Zarya)',
    category: 'iss',
    type: `Orbital Station (${issPoint.visibility || 'live'})`,
    ra,
    dec,
    azimuth,
    altitude,
    magnitude: -3.2,
    distanceLabel: `${Math.round(rangeKm).toLocaleString()} km slant`,
    altitudeKm: issPoint.altitudeKm,
    velocityKmh: issPoint.velocityKmh,
    latitude: issPoint.latitude,
    longitude: issPoint.longitude,
    timestamp: issPoint.timestamp,
    riseTime: null,
    setTime: null,
  };
}

/**
 * Ballesteros / blackbody approximation mapping B-V color index [-0.4 .. +2.0] to normalized RGB.
 */
export function bvToRgb(bv = 0.4) {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r = 1;
  let g = 1;
  let b = 1;

  if (t < 0.0) {
    const f = (t + 0.4) / 0.4;
    r = 0.62 + 0.16 * f;
    g = 0.74 + 0.12 * f;
    b = 1.0;
  } else if (t < 0.4) {
    const f = t / 0.4;
    r = 0.78 + 0.22 * f;
    g = 0.86 + 0.12 * f;
    b = 1.0;
  } else if (t < 0.85) {
    const f = (t - 0.4) / 0.45;
    r = 1.0;
    g = 0.98 - 0.09 * f;
    b = 0.98 - 0.24 * f;
  } else if (t < 1.4) {
    const f = (t - 0.85) / 0.55;
    r = 1.0;
    g = 0.89 - 0.18 * f;
    b = 0.74 - 0.30 * f;
  } else {
    const f = (t - 1.4) / 0.6;
    r = 1.0;
    g = 0.71 - 0.16 * f;
    b = 0.44 - 0.14 * f;
  }

  return [r, g, b];
}
