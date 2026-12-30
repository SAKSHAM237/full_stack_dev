import * as THREE from 'three';
import { azAltToVector3 } from './astronomy.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const LOCAL_FORWARD = new THREE.Vector3(0, 0, -1);
const LOCAL_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_RIGHT = new THREE.Vector3(1, 0, 0);
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// -90 deg around X converts W3C Earth ENU (East, North, Up) -> Three.js Sky Dome (East, Up, South)
// and makes camera look (-Z) point out the back of the device.
const Q_NEG_HALF_PI_X = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);

// Reusable scratch objects (single-threaded render loop; avoid per-frame allocations)
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _qScreen = new THREE.Quaternion();
const _qSensor = new THREE.Quaternion();
const _qRot = new THREE.Quaternion();
const _look = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _horizonRight = new THREE.Vector3();
const _horizonUp = new THREE.Vector3();
const _negLook = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _invQuat = new THREE.Quaternion();
const _localDir = new THREE.Vector3();
const _worldDir = new THREE.Vector3();

export function normalizeSigned180(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

export function normalize360(deg) {
  return ((deg % 360) + 360) % 360;
}

/**
 * Converts W3C DeviceOrientation (alpha, beta, gamma) + screen.orientation.angle
 * into a gimbal-lock-free Three.js Camera Quaternion aligned with our Sky Dome
 * (+X = East, +Y = Zenith, -Z = North).
 */
export function computeDeviceCameraQuaternion(
  alphaDeg,
  betaDeg,
  gammaDeg,
  screenAngleDeg = 0,
  target = new THREE.Quaternion()
) {
  const alpha = THREE.MathUtils.degToRad(alphaDeg || 0);
  const beta = THREE.MathUtils.degToRad(betaDeg || 0);
  const gamma = THREE.MathUtils.degToRad(gammaDeg || 0);
  const orient = THREE.MathUtils.degToRad(screenAngleDeg || 0);

  _euler.set(beta, alpha, -gamma, 'YXZ');
  target.setFromEuler(_euler);
  target.multiply(Q_NEG_HALF_PI_X);
  if (orient !== 0) {
    _qScreen.setFromAxisAngle(Z_AXIS, -orient);
    target.multiply(_qScreen);
  }
  return target;
}

/**
 * Converts a Generic Sensor API `AbsoluteOrientationSensor.quaternion` [x, y, z, w]
 * (with referenceFrame: 'device') directly into a Three.js Camera Quaternion aligned
 * with our Sky Dome (+X = East, +Y = Zenith, -Z = North).
 *
 * Avoids Euler-angle conversion and gimbal lock completely (backed by Android TYPE_ROTATION_VECTOR).
 */
export function computeAbsoluteSensorQuaternion(
  sensorQuatArray,
  screenAngleDeg = 0,
  target = new THREE.Quaternion(),
  isScreenFrame = false
) {
  if (!sensorQuatArray || sensorQuatArray.length < 4) {
    return target;
  }

  _qSensor.set(
    sensorQuatArray[0],
    sensorQuatArray[1],
    sensorQuatArray[2],
    sensorQuatArray[3]
  );
  if (_qSensor.lengthSq() === 0) {
    return target;
  }
  _qSensor.normalize();

  // Left-multiply Rx(-90 deg): maps Earth ENU (East, North, Up) -> Three.js (East, Up, South)
  target.multiplyQuaternions(Q_NEG_HALF_PI_X, _qSensor);

  if (!isScreenFrame && screenAngleDeg) {
    const orient = THREE.MathUtils.degToRad(screenAngleDeg);
    _qScreen.setFromAxisAngle(Z_AXIS, -orient);
    target.multiply(_qScreen);
  }

  return target;
}

/**
 * Rotates a Magnetic-North camera quaternion into True-North using WMM declination
 * (positive = Magnetic North is East / CW of True North, so TrueAz = MagAz + decl).
 *
 * Mirrors Stellarium Android's GeographicLib WMM correction (`SensorsMgr.cpp`),
 * updated to WMM2025.
 */
export function applyMagneticDeclination(
  cameraQuat,
  declinationDeg,
  target = new THREE.Quaternion()
) {
  target.copy(cameraQuat);
  if (!Number.isFinite(declinationDeg) || Math.abs(declinationDeg) < 1e-6) {
    return target;
  }
  _qRot.setFromAxisAngle(Y_AXIS, -THREE.MathUtils.degToRad(declinationDeg));
  target.premultiply(_qRot);
  return target;
}

/**
 * Applies a user-adjusted horizontal compass alignment offset (in degrees CW).
 * Lets mobile users compensate for local magnetic interference or align relative-gyro mode.
 */
export function applyYawOffset(cameraQuat, yawOffsetDeg, target = new THREE.Quaternion()) {
  target.copy(cameraQuat);
  if (!Number.isFinite(yawOffsetDeg) || Math.abs(yawOffsetDeg) < 1e-6) {
    return target;
  }
  _qRot.setFromAxisAngle(Y_AXIS, -THREE.MathUtils.degToRad(yawOffsetDeg));
  target.premultiply(_qRot);
  return target;
}

/**
 * Returns the camera's signed horizon roll angle in degrees (positive = tilted CW looking forward),
 * plus a smooth Zenith/Nadir stability weight [0..1] to prevent wild label spinning overhead
 * (inspired by Stellarium's `setDefautAngleForGravityText`).
 */
export function computeHorizonRoll(cameraQuat) {
  _look.copy(LOCAL_FORWARD).applyQuaternion(cameraQuat).normalize();
  _camUp.copy(LOCAL_UP).applyQuaternion(cameraQuat).normalize();
  _camRight.copy(LOCAL_RIGHT).applyQuaternion(cameraQuat).normalize();

  // Horizontal right = normalize(look x worldUp)
  _horizonRight.crossVectors(_look, WORLD_UP);
  const horizLen = _horizonRight.length();
  if (horizLen < 1e-4) {
    return { rollDeg: 0, stability: 0 };
  }
  _horizonRight.divideScalar(horizLen);
  _horizonUp.crossVectors(_horizonRight, _look).normalize();

  const cosRoll = _camUp.dot(_horizonUp);
  const sinRoll = _camRight.dot(_horizonUp);
  // Positive when phone tilts clockwise (right side down -> horizon tilts CCW)
  const rollDeg = THREE.MathUtils.radToDeg(Math.atan2(sinRoll, cosRoll));

  // Smooth fade-out between 66° and 82° altitude where roll becomes ill-conditioned
  const absAltDeg = THREE.MathUtils.radToDeg(Math.asin(Math.min(1, Math.abs(_look.y))));
  let stability = 1;
  if (absAltDeg > 66) {
    const t = Math.min(1, (absAltDeg - 66) / 16);
    stability = 1 - t * t * (3 - 2 * t);
  }

  return { rollDeg, stability };
}

/**
 * Strips roll around the viewing axis so the virtual horizon stays level with the screen,
 * while preserving the exact Azimuth/Altitude look vector. Smoothly holds near Zenith/Nadir.
 */
export function levelCameraHorizon(cameraQuat, target = new THREE.Quaternion()) {
  _look.copy(LOCAL_FORWARD).applyQuaternion(cameraQuat).normalize();
  _horizonRight.crossVectors(_look, WORLD_UP);
  const horizLen = _horizonRight.length();
  if (horizLen < 0.04) {
    // Near Zenith/Nadir, fall back to current quaternion to avoid singularity snap
    return target.copy(cameraQuat);
  }
  _horizonRight.divideScalar(horizLen);
  _horizonUp.crossVectors(_horizonRight, _look).normalize();

  // Camera local basis: +X = right, +Y = up, +Z = -look
  _negLook.copy(_look).negate();
  _basisMat.makeBasis(_horizonRight, _horizonUp, _negLook);
  return target.setFromRotationMatrix(_basisMat);
}

/**
 * Frame-rate-independent, FOV-scaled adaptive SLERP smoothing factor.
 * Mirrors Stellarium Android (`SensorsMgr.cpp` / `SensorsMgr.mm`):
 *   - First reading snaps instantly (1.0) so sky doesn't whip on enable.
 *   - Tighter zoom (smaller FOV) applies stronger damping to cancel hand jitter.
 *   - Larger angular velocity loosens damping so fast panning remains responsive.
 *   - Exponential decay ensures 60 Hz and 120 Hz mobile displays feel identical.
 */
export function computeAdaptiveSlerpAlpha(fovDeg, angularDeltaRad, dtSec = 1 / 60, firstMeasure = false) {
  if (firstMeasure) return 1;

  const clampedFov = Math.max(5, Math.min(130, Number.isFinite(fovDeg) ? fovDeg : 68));
  const clampedDt = Math.max(0.001, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 1 / 60));

  // Equivalent per-60Hz-frame base factor: ~0.04 at 5° zoom up to ~0.24 at 130° wide FOV
  const fovNorm = (clampedFov - 5) / 125;
  const baseCoef60 = 0.04 + fovNorm * 0.2;

  // Adaptive deadzone/velocity boost: dampen tiny magnetometer noise (<0.35°), speed up fast pans (>3°)
  const deltaDeg = THREE.MathUtils.radToDeg(Math.max(0, angularDeltaRad || 0));
  let velScale = 1;
  if (deltaDeg < 0.12) {
    velScale = 0.35;
  } else if (deltaDeg < 0.5) {
    velScale = 0.55 + ((deltaDeg - 0.12) / 0.38) * 0.45;
  } else if (deltaDeg > 2.5) {
    velScale = Math.min(2.2, 1 + (deltaDeg - 2.5) / 10);
  }

  const effectiveCoef60 = Math.max(0.015, Math.min(0.75, baseCoef60 * velScale));
  const rate = -Math.log(1 - effectiveCoef60) * 60;
  return 1 - Math.exp(-rate * clampedDt);
}

/**
 * Fuses iOS smooth relative `event.alpha` with magnetic `event.webkitCompassHeading`
 * without flipping when pointing toward Zenith (beta > 85°), and tracks heading accuracy
 * so the UI can prompt the user to calibrate with a figure-8 motion when needed.
 */
export class IosCompassCalibrator {
  constructor() {
    this.offsetDeg = null;
    this.lastAccuracyDeg = null;
    this.lowAccuracyStreak = 0;
  }

  reset() {
    this.offsetDeg = null;
    this.lastAccuracyDeg = null;
    this.lowAccuracyStreak = 0;
  }

  getAccuracyInfo() {
    const acc = this.lastAccuracyDeg;
    const isLow =
      acc !== null && (acc < 0 || acc > 35 || this.lowAccuracyStreak >= 6);
    return {
      accuracyDeg: acc !== null && acc >= 0 ? acc : null,
      needsCalibration: isLow,
      calibrated: this.offsetDeg !== null,
    };
  }

  resolveAlpha(event, screenAngleDeg = 0) {
    const rawAlpha = typeof event.alpha === 'number' ? event.alpha : 0;

    // Android Chrome deviceorientationabsolute gives magnetic North directly in alpha
    if (event.absolute === true && typeof event.alpha === 'number') {
      return rawAlpha;
    }

    const heading = event.webkitCompassHeading;
    if (typeof heading !== 'number' || Number.isNaN(heading)) {
      return rawAlpha;
    }

    const targetW3cAlpha = normalize360(360 - heading);
    const beta = typeof event.beta === 'number' ? event.beta : 90;
    const gamma = typeof event.gamma === 'number' ? event.gamma : 0;
    const accuracy =
      typeof event.webkitCompassAccuracy === 'number' ? event.webkitCompassAccuracy : 15;

    this.lastAccuracyDeg = accuracy;
    const isAccurate = accuracy >= 0 && accuracy <= 35;
    if (!isAccurate) {
      this.lowAccuracyStreak += 1;
    } else {
      this.lowAccuracyStreak = 0;
    }

    // Avoid recalibrating near/past vertical (beta > 85° flips webkitCompassHeading on iOS)
    // or in extreme side roll / landscape where top-edge heading diverges from back-camera heading.
    const isPortrait = screenAngleDeg === 0 || screenAngleDeg === 180;
    const isStableTilt = isPortrait && beta > 10 && beta < 85 && Math.abs(gamma) < 50;

    if (this.offsetDeg === null) {
      // Seed immediately on first sample so the view faces roughly the right direction
      this.offsetDeg = normalizeSigned180(targetW3cAlpha - rawAlpha);
    } else if (isStableTilt && isAccurate) {
      const candidateOffset = normalizeSigned180(targetW3cAlpha - rawAlpha);
      const delta = normalizeSigned180(candidateOffset - this.offsetDeg);
      // Use faster convergence when offset is large (>20°) right after an initial poor seed
      const gain = Math.abs(delta) > 20 ? 0.14 : 0.05;
      this.offsetDeg = normalizeSigned180(this.offsetDeg + delta * gain);
    }

    return normalize360(rawAlpha + this.offsetDeg);
  }
}

/**
 * Computes on-screen directional guidance from current camera Quaternion toward a target (Az, Alt).
 */
export function computeTargetGuidance(cameraQuaternion, targetAzDeg, targetAltDeg, fovDeg = 70) {
  azAltToVector3(targetAzDeg, targetAltDeg, 1, _worldDir);
  _invQuat.copy(cameraQuaternion).invert();
  _localDir.copy(_worldDir).applyQuaternion(_invQuat).normalize();

  // Camera looks along local -Z
  const cosAngle = Math.max(-1, Math.min(1, -_localDir.z));
  const angularSeparationDeg = THREE.MathUtils.radToDeg(Math.acos(cosAngle));
  const isInView = angularSeparationDeg <= Math.max(6, fovDeg * 0.28);

  // Screen plane angle: +X right, +Y up -> CSS rotation where 0 deg points UP (top of ring)
  const screenAngleRad = Math.atan2(_localDir.x, _localDir.y);
  const arrowRotationDeg = THREE.MathUtils.radToDeg(screenAngleRad);

  let instructionText = 'Locked on target';
  if (!isInView) {
    const hints = [];
    if (_localDir.x > 0.18) hints.push('turn right');
    else if (_localDir.x < -0.18) hints.push('turn left');

    if (_localDir.y > 0.18) hints.push('tilt up');
    else if (_localDir.y < -0.18) hints.push('tilt down');

    if (hints.length === 0 && _localDir.z > 0) {
      hints.push('turn around');
    }
    instructionText = hints.length > 0 ? hints.join(' & ') : 'Center target';
    instructionText = instructionText.charAt(0).toUpperCase() + instructionText.slice(1);
  }

  return {
    angularSeparationDeg,
    isInView,
    arrowRotationDeg,
    instructionText,
  };
}

export function getScreenOrientationAngle() {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  if (typeof window.orientation === 'number') {
    return window.orientation;
  }
  return 0;
}
