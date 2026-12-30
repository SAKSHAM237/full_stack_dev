import assert from 'node:assert/strict';
import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import CONSTELLATIONS from '../src/data/constellations.json' with { type: 'json' };
import { DSOS, MINOR_BODIES, STARS } from '../src/utils/catalogs.js';
import {
  azAltToVector3,
  computeAllMinorBodies,
  computeDsoHorizontal,
  computeIssHorizontal,
  computeJupiterMoons,
  computeKeplerHelioEquatorial,
  computeSolarSystemBodies,
  computeStarHorizontal,
  dateToJulianDate,
  eqjToThreeQuaternion,
  eqjToUnitVector3,
  vector3ToAzAlt,
} from '../src/utils/astronomy.js';
import {
  IosCompassCalibrator,
  applyMagneticDeclination,
  applyYawOffset,
  computeAbsoluteSensorQuaternion,
  computeAdaptiveSlerpAlpha,
  computeDeviceCameraQuaternion,
  computeHorizonRoll,
  computeTargetGuidance,
  levelCameraHorizon,
} from '../src/utils/gyroOrientation.js';
import {
  computeMagneticDeclination,
  formatMagneticDeclination,
} from '../src/utils/magneticDeclination.js';

function assertClose(actual, expected, tol, label) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ± ${tol}, got ${actual}`
  );
}

function getCameraAzAlt(quat) {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
  return vector3ToAzAlt(dir);
}

console.log('1. Verifying imported Stellarium star, DSO, minor-body & constellation catalogs...');
assert.ok(STARS.length >= 25000, `Expected >= 25000 Stellarium stars, got ${STARS.length}`);
assert.ok(
  STARS.filter((s) => s.name).length >= 650,
  `Expected >= 650 proper-named stars, got ${STARS.filter((s) => s.name).length}`
);
assert.ok(CONSTELLATIONS.length >= 88, `Expected >= 88 constellations, got ${CONSTELLATIONS.length}`);
assert.ok(DSOS.length >= 1500, `Expected >= 1500 DSOs, got ${DSOS.length}`);
assert.equal(DSOS.filter((d) => d.isMessier).length, 110, 'Must contain all 110 Messier objects');
assert.equal(DSOS.filter((d) => d.isCaldwell).length, 110, 'Must contain all 110 Caldwell objects');
assert.ok(DSOS.find((d) => d.desig === 'M 31' && /Andromeda/i.test(d.name)), 'M 31 Andromeda present');
assert.ok(DSOS.find((d) => d.desig === 'M 42' && /Orion/i.test(d.name)), 'M 42 Orion Nebula present');
assert.ok(DSOS.find((d) => d.desig === 'M 45' && /Pleiades/i.test(d.name)), 'M 45 Pleiades present');
assert.ok(MINOR_BODIES.length >= 450, `Expected >= 450 minor bodies, got ${MINOR_BODIES.length}`);
assert.ok(MINOR_BODIES.find((m) => m.name === 'Ceres'), 'Ceres present');
assert.ok(MINOR_BODIES.find((m) => m.name === 'Vesta'), 'Vesta present');
assert.ok(MINOR_BODIES.find((m) => m.name === 'Eris'), 'Eris present');
assert.ok(MINOR_BODIES.find((m) => /Halley/i.test(m.name)), '1P/Halley present');

console.log('2. Verifying EQJ-to-Three.js rotation matrix matches Horizon()...');
const testDate = new Date('2026-12-22T06:00:00Z');
const obs = new Astronomy.Observer(37.7749, -122.4194, 0);
const sirius = STARS.find((s) => s.name === 'Sirius');
assert.ok(sirius, 'Sirius must be in star catalog');

const qSky = eqjToThreeQuaternion(testDate, obs);
const siriusWorld = eqjToUnitVector3(sirius.ra, sirius.dec).applyQuaternion(qSky);
const siriusAzAltFromQuat = vector3ToAzAlt(siriusWorld);
const siriusHor = computeStarHorizontal(sirius, testDate, obs);

assertClose(siriusAzAltFromQuat.azimuth, siriusHor.azimuth, 0.05, 'Sirius Azimuth match');
assertClose(siriusAzAltFromQuat.altitude, siriusHor.altitude, 0.5, 'Sirius Altitude match');

console.log('3. Verifying Solar System Ephemeris (incl. Pluto, Galilean Moons, Kepler Solver) & ISS Projection...');
const solar = computeSolarSystemBodies(testDate, obs);
assert.equal(solar.length, 10, 'Should compute Sun, Moon, 7 planets, and Pluto');
for (const body of solar) {
  assert.ok(Number.isFinite(body.azimuth) && Number.isFinite(body.altitude), `${body.name} finite Alt/Az`);
}

// Verify Jupiter's 4 Galilean moons cluster closely around Jupiter
const jupiter = solar.find((b) => b.key === 'Jupiter');
const jMoons = computeJupiterMoons(testDate, obs);
assert.equal(jMoons.length, 4, 'Should compute Io, Europa, Ganymede, Callisto');
for (const m of jMoons) {
  const dAz = Math.abs(((m.azimuth - jupiter.azimuth + 540) % 360) - 180) * Math.cos((jupiter.altitude * Math.PI) / 180);
  const dAlt = Math.abs(m.altitude - jupiter.altitude);
  const sep = Math.hypot(dAz, dAlt);
  assert.ok(sep < 0.35, `Galilean moon ${m.name} too far from Jupiter: ${sep.toFixed(3)}°`);
}

// Cross-check Keplerian solver (ecliptic -> equatorial J2000 frame) against astronomy-engine Mars
const marsRef = Astronomy.HelioVector(Astronomy.Body.Mars, testDate);
const marsKepler = computeKeplerHelioEquatorial(
  {
    epochJD: 2451545.0,
    aAU: 1.52366231,
    e: 0.09341233,
    iDeg: 1.85061,
    nodeDeg: 49.57854,
    argDeg: 286.4623,
    M0Deg: 19.41248,
    nDegDay: 0.52402068,
  },
  dateToJulianDate(testDate)
);
const marsErrAU = Math.hypot(marsKepler.x - marsRef.x, marsKepler.y - marsRef.y, marsKepler.z - marsRef.z);
assert.ok(marsErrAU < 0.04, `Kepler solver Mars error vs astronomy-engine too large: ${marsErrAU.toFixed(4)} AU`);

// Propagate all 457 minor bodies + verify Ceres, Vesta, Eris, Halley distances
const propagatedMinors = computeAllMinorBodies(MINOR_BODIES, testDate, obs);
assert.equal(propagatedMinors.length, MINOR_BODIES.length);
for (const mb of propagatedMinors) {
  assert.ok(Number.isFinite(mb.azimuth) && Number.isFinite(mb.altitude), `${mb.name} finite Alt/Az`);
}
const ceres = propagatedMinors.find((m) => m.name === 'Ceres');
assert.ok(ceres.helioDistAU > 2.4 && ceres.helioDistAU < 3.1, `Ceres r out of range: ${ceres.helioDistAU}`);
const vesta = propagatedMinors.find((m) => m.name === 'Vesta');
assert.ok(vesta.helioDistAU > 2.0 && vesta.helioDistAU < 2.7, `Vesta r out of range: ${vesta.helioDistAU}`);
const halley = propagatedMinors.find((m) => /Halley/i.test(m.name));
assert.ok(halley.helioDistAU > 0.55 && halley.helioDistAU < 36.0, `Halley r out of range: ${halley.helioDistAU}`);

// Verify DSO horizontal projection (M 31)
const m31 = DSOS.find((d) => d.desig === 'M 31');
const m31Hor = computeDsoHorizontal(m31, testDate, obs);
assert.ok(Number.isFinite(m31Hor.azimuth) && Number.isFinite(m31Hor.altitude), 'M 31 Alt/Az finite');

const issOverhead = computeIssHorizontal(
  { latitude: 37.7749, longitude: -122.4194, altitudeKm: 420, velocityKmh: 27600, visibility: 'daylight' },
  37.7749,
  -122.4194,
  0,
  testDate
);
assertClose(issOverhead.altitude, 90, 0.2, 'ISS directly overhead altitude');

const issNorth = computeIssHorizontal(
  { latitude: 42.7749, longitude: -122.4194, altitudeKm: 420, velocityKmh: 27600, visibility: 'eclipsed' },
  37.7749,
  -122.4194,
  0,
  testDate
);
assertClose(issNorth.azimuth, 0, 0.5, 'ISS 5° north azimuth');
assert.ok(issNorth.altitude > 20 && issNorth.altitude < 60, 'ISS 5° north altitude reasonable');

console.log('4. Verifying Mobile Quaternion Gyro/Compass Math...');
// Case A: Phone upright facing North -> Az = 0°, Alt = 0°
const qNorth = computeDeviceCameraQuaternion(0, 90, 0, 0);
const dirNorth = getCameraAzAlt(qNorth);
assertClose(dirNorth.azimuth, 0, 0.01, 'Upright North azimuth');
assertClose(dirNorth.altitude, 0, 0.01, 'Upright North altitude');

// Case B: Turn right (clockwise) to East -> W3C alpha = 270°, beta = 90°, gamma = 0° -> Az = 90°, Alt = 0°
const qEast = computeDeviceCameraQuaternion(270, 90, 0, 0);
const dirEast = getCameraAzAlt(qEast);
assertClose(dirEast.azimuth, 90, 0.01, 'Clockwise turn East azimuth');
assertClose(dirEast.altitude, 0, 0.01, 'Clockwise turn East altitude');

// Case C: Tilt upward smoothly from horizon (beta=90) to Zenith (beta=180) with zero flipping
let prevAlt = -1;
for (let beta = 90; beta <= 180; beta += 10) {
  const qTilt = computeDeviceCameraQuaternion(0, beta, 0, 0);
  const { altitude } = getCameraAzAlt(qTilt);
  assert.ok(altitude >= prevAlt - 1e-4, `Monotonic tilt to Zenith at beta=${beta}: ${altitude}`);
  prevAlt = altitude;
}
const qZenith = computeDeviceCameraQuaternion(0, 180, 0, 0);
assertClose(getCameraAzAlt(qZenith).altitude, 90, 0.01, 'Zenith altitude at beta=180');

// Case D: Tilt downward below horizon (beta=45) -> Alt = -45°
const qBelow = computeDeviceCameraQuaternion(0, 45, 0, 0);
const dirBelow = getCameraAzAlt(qBelow);
assertClose(dirBelow.azimuth, 0, 0.01, 'Below horizon North azimuth');
assertClose(dirBelow.altitude, -45, 0.01, 'Below horizon altitude');

// Case E: iOS Compass Calibrator (webkitCompassHeading=90 -> East, remains stable near Zenith & landscape)
const iosCal = new IosCompassCalibrator();
const alpha1 = iosCal.resolveAlpha({ alpha: 30, beta: 70, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 10 }, 0);
const qIosEast = computeDeviceCameraQuaternion(alpha1, 90, 0, 0);
assertClose(getCameraAzAlt(qIosEast).azimuth, 90, 0.5, 'iOS compass heading 90 -> East');
// Tilting up past vertical (beta > 85) with flipped webkitCompassHeading should NOT corrupt calibrated yaw
const alphaZenith = iosCal.resolveAlpha({ alpha: 30, beta: 140, gamma: 0, webkitCompassHeading: 270, webkitCompassAccuracy: 10 }, 0);
assertClose(alphaZenith, alpha1, 0.01, 'iOS calibrator ignores compass flip past beta=85°');
// Landscape orientation should also hold locked calibration offset instead of overwriting with top-edge heading
const alphaLandscape = iosCal.resolveAlpha({ alpha: 30, beta: 5, gamma: -80, webkitCompassHeading: 180, webkitCompassAccuracy: 10 }, 90);
assertClose(alphaLandscape, alpha1, 0.01, 'iOS calibrator holds offset in landscape');
// Poor accuracy triggers calibration flag
iosCal.resolveAlpha({ alpha: 30, beta: 70, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 65 }, 0);
assert.equal(iosCal.getAccuracyInfo().needsCalibration, true, 'iOS calibrator flags poor accuracy');

// Case F: Target Guidance Arrow pointing East (+90° screen right) when looking North
const guidanceEast = computeTargetGuidance(qNorth, 90, 0, 68);
assertClose(guidanceEast.angularSeparationDeg, 90, 0.1, 'Target guidance angle to East');
assertClose(guidanceEast.arrowRotationDeg, 90, 0.1, 'Arrow points right (+90°) for East');
assert.equal(guidanceEast.isInView, false);

// Locked on target when looking straight at it
const guidanceLocked = computeTargetGuidance(qNorth, 0, 0, 68);
assert.equal(guidanceLocked.isInView, true);

console.log('5. Verifying Stellarium-inspired Android Sensor Pipeline (WMM2025, AbsoluteOrientationSensor, Roll, FOV Damping)...');
// Case G: WMM2025 magnetic declination sanity checks for Dec 2026
const declDate = new Date('2026-12-24T00:00:00Z');
const sfDecl = computeMagneticDeclination(37.7749, -122.4194, declDate);
const nyDecl = computeMagneticDeclination(40.7128, -74.006, declDate);
const lonDecl = computeMagneticDeclination(51.5074, -0.1278, declDate);
const tokDecl = computeMagneticDeclination(35.6762, 139.6503, declDate);
const sydDecl = computeMagneticDeclination(-33.8688, 151.2093, declDate);
assertClose(sfDecl, 12.8, 1.0, 'SF WMM2025 East declination');
assertClose(nyDecl, -12.5, 1.0, 'NY WMM2025 West declination');
assertClose(lonDecl, 1.2, 1.0, 'London WMM2025 declination');
assertClose(tokDecl, -8.0, 1.0, 'Tokyo WMM2025 West declination');
assertClose(sydDecl, 12.8, 1.0, 'Sydney WMM2025 East declination');
assert.equal(formatMagneticDeclination(12.81), '12.8°E');
assert.equal(formatMagneticDeclination(-12.46), '12.5°W');

// Case H: AbsoluteOrientationSensor quaternion mapping (all 4 screen orientations + Zenith)
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const toArray = (q) => [q.x, q.y, q.z, q.w];
const qUpright = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.PI / 2);
const qAbsNorth = computeAbsoluteSensorQuaternion(toArray(qUpright), 0);
assertClose(getCameraAzAlt(qAbsNorth).azimuth, 0, 0.01, 'AbsSensor Portrait North az');
assertClose(getCameraAzAlt(qAbsNorth).altitude, 0, 0.01, 'AbsSensor Portrait North alt');

const qEastSensor = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -Math.PI / 2).multiply(qUpright);
const qAbsEast = computeAbsoluteSensorQuaternion(toArray(qEastSensor), 0);
assertClose(getCameraAzAlt(qAbsEast).azimuth, 90, 0.01, 'AbsSensor Portrait East az');
assertClose(getCameraAzAlt(qAbsEast).altitude, 0, 0.01, 'AbsSensor Portrait East alt');

const qZenithSensor = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.PI);
const qAbsZenith = computeAbsoluteSensorQuaternion(toArray(qZenithSensor), 0);
assertClose(getCameraAzAlt(qAbsZenith).altitude, 90, 0.01, 'AbsSensor Zenith alt (no gimbal lock)');

for (const angle of [90, 180, 270]) {
  const rad = THREE.MathUtils.degToRad(angle);
  const qRotSensor = qUpright.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, rad));
  const qCam = computeAbsoluteSensorQuaternion(toArray(qRotSensor), angle);
  assertClose(getCameraAzAlt(qCam).azimuth, 0, 0.01, `AbsSensor screenAngle=${angle} North az`);
  assertClose(getCameraAzAlt(qCam).altitude, 0, 0.01, `AbsSensor screenAngle=${angle} North alt`);
  const roll = computeHorizonRoll(qCam);
  assertClose(roll.rollDeg, 0, 0.01, `AbsSensor screenAngle=${angle} horizon level`);
}

// Case I: Magnetic Declination & Manual Yaw Offset (TrueAz = MagAz + D)
const qTrueFromSf = applyMagneticDeclination(qAbsNorth, 15);
assertClose(getCameraAzAlt(qTrueFromSf).azimuth, 15, 0.01, 'Positive (+15°E) decl shifts Mag North to Az 15°');
const qTrueFromNy = applyMagneticDeclination(qAbsNorth, -12.5);
assertClose(getCameraAzAlt(qTrueFromNy).azimuth, 347.5, 0.01, 'Negative (-12.5°W) decl shifts Mag North to Az 347.5°');
const qWithOffset = applyYawOffset(qTrueFromSf, -20);
assertClose(getCameraAzAlt(qWithOffset).azimuth, 355, 0.01, 'Yaw offset wraps smoothly across 0°/360°');

// Case J: Horizon roll counter-rotation & Roll Lock leveling
// Tilt phone 30° CW around look axis (local -Z -> positive rotation around +Z by -30° tilts top edge right/CW)
const qTiltedCw = qAbsEast.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, THREE.MathUtils.degToRad(-30)));
const rollCw = computeHorizonRoll(qTiltedCw);
assertClose(rollCw.rollDeg, -30, 0.05, 'CW 30° phone tilt gives -30° CSS label rotation to stay gravity-upright');
assertClose(rollCw.stability, 1, 0.01, 'Horizon roll stability is 1 at horizon');
assertClose(computeHorizonRoll(qAbsZenith).stability, 0, 0.01, 'Horizon roll stability attenuates to 0 at Zenith');

const qLeveled = levelCameraHorizon(qTiltedCw);
assertClose(getCameraAzAlt(qLeveled).azimuth, 90, 0.01, 'Horizon level preserves East azimuth');
assertClose(getCameraAzAlt(qLeveled).altitude, 0, 0.01, 'Horizon level preserves altitude');
assertClose(computeHorizonRoll(qLeveled).rollDeg, 0, 0.01, 'Horizon level zeroes camera roll');

// Case K: FOV-scaled, frame-rate-independent adaptive SLERP alpha
assert.equal(computeAdaptiveSlerpAlpha(68, 0.5, 1 / 60, true), 1, 'First measure snaps immediately');
const alphaNarrow = computeAdaptiveSlerpAlpha(15, 0.02, 1 / 60, false);
const alphaWide = computeAdaptiveSlerpAlpha(120, 0.02, 1 / 60, false);
assert.ok(alphaNarrow < alphaWide, 'Narrow FOV damps hand jitter more strongly than wide FOV');
const alphaSlow = computeAdaptiveSlerpAlpha(68, THREE.MathUtils.degToRad(0.05), 1 / 60, false);
const alphaFast = computeAdaptiveSlerpAlpha(68, THREE.MathUtils.degToRad(12), 1 / 60, false);
assert.ok(alphaSlow < alphaFast, 'Adaptive filter boosts fast pans while damping tiny magnetometer noise');
const a60 = computeAdaptiveSlerpAlpha(68, THREE.MathUtils.degToRad(1.2), 1 / 60, false);
const a120 = computeAdaptiveSlerpAlpha(68, THREE.MathUtils.degToRad(1.2), 1 / 120, false);
const remainingAfterTwo120 = (1 - a120) * (1 - a120);
assertClose(1 - remainingAfterTwo120, a60, 1e-6, 'SLERP smoothing is frame-rate invariant (60Hz == 2x 120Hz)');

console.log('Phase 2 & 3 Math/Gyro + Stellarium Sensor Pipeline Verification PASSED!');
