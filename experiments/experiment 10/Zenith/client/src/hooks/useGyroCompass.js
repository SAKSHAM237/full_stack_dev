import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  IosCompassCalibrator,
  applyMagneticDeclination,
  computeAbsoluteSensorQuaternion,
  computeDeviceCameraQuaternion,
  getScreenOrientationAngle,
  normalizeSigned180,
} from '../utils/gyroOrientation.js';
import { computeMagneticDeclination } from '../utils/magneticDeclination.js';

// Sensor tier identifiers:
// 'absolute-sensor'           -> Generic Sensor API AbsoluteOrientationSensor (Android Chromium TYPE_ROTATION_VECTOR)
// 'deviceorientationabsolute' -> W3C absolute event (Android Firefox / older Chromium)
// 'webkitCompassHeading'      -> iOS Safari fused gyro + webkitCompassHeading
// 'relative-gyro'             -> Gyro-only fallback without magnetometer (manual drag alignment)
const SENSOR_LABELS = {
  'absolute-sensor': 'QUAT',
  deviceorientationabsolute: 'ABS',
  webkitCompassHeading: 'COMPASS',
  'relative-gyro': 'GYRO',
};

export function getSensorSourceLabel(source) {
  return SENSOR_LABELS[source] || 'SENSOR';
}

export function useGyroCompass({ location, onDiagnostic }) {
  const [sensorEnabled, setSensorEnabled] = useState(false);
  const [sensorSource, setSensorSource] = useState(null);
  const [calibrationState, setCalibrationState] = useState('calibrating'); // 'calibrating' | 'ok' | 'low' | 'relative'
  const [accuracyDeg, setAccuracyDeg] = useState(null);
  const [yawOffsetDeg, setYawOffsetDeg] = useState(0);
  const [horizonLocked, setHorizonLocked] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const targetQuaternionRef = useRef(new THREE.Quaternion());
  const rawMagQuatRef = useRef(new THREE.Quaternion());
  const prevSampleQuatRef = useRef(new THREE.Quaternion());
  const hasPrevSampleRef = useRef(false);
  const prevSampleTimeRef = useRef(0);
  const interferenceHitsRef = useRef(0);
  const lastInterferenceCheckRef = useRef(0);

  const hasLiveSensorSampleRef = useRef(false);
  const firstMeasureRef = useRef(true);
  const hasReceivedSampleRef = useRef(false);
  const activeSourceRef = useRef(null);
  const calibratorRef = useRef(new IosCompassCalibrator());
  const screenAngleRef = useRef(getScreenOrientationAngle());
  const yawOffsetRef = useRef(0);
  const horizonLockedRef = useRef(false);
  const lastCalibrationUiRef = useRef({ state: 'calibrating', accuracy: null });

  // Always evaluate WMM2025 declination for real-world "today", not simulation-scrubbed time
  const declinationDeg = useMemo(
    () => computeMagneticDeclination(location?.latitude, location?.longitude, new Date()),
    [location?.latitude, location?.longitude]
  );
  const declinationRef = useRef(declinationDeg);
  declinationRef.current = declinationDeg;

  const setSourceOnce = useCallback((nextSource) => {
    if (activeSourceRef.current !== nextSource) {
      activeSourceRef.current = nextSource;
      setSensorSource(nextSource);
    }
  }, []);

  const updateCalibrationUi = useCallback((nextState, nextAccuracy = null) => {
    const prev = lastCalibrationUiRef.current;
    if (prev.state === nextState && prev.accuracy === nextAccuracy) return;
    lastCalibrationUiRef.current = { state: nextState, accuracy: nextAccuracy };
    setCalibrationState(nextState);
    setAccuracyDeg(nextAccuracy);
  }, []);

  const nudgeYawOffset = useCallback((deltaDeg) => {
    if (!Number.isFinite(deltaDeg) || deltaDeg === 0) return;
    const next = normalizeSigned180(yawOffsetRef.current + deltaDeg);
    yawOffsetRef.current = next;
    setYawOffsetDeg(next);
  }, []);

  const resetYawOffset = useCallback(() => {
    yawOffsetRef.current = 0;
    setYawOffsetDeg(0);
  }, []);

  const toggleHorizonLock = useCallback(() => {
    setHorizonLocked((prev) => {
      const next = !prev;
      horizonLockedRef.current = next;
      return next;
    });
  }, []);

  const resetInterferenceWarning = useCallback(() => {
    interferenceHitsRef.current = 0;
    if (activeSourceRef.current === 'relative-gyro') {
      updateCalibrationUi('relative', null);
    } else {
      updateCalibrationUi('ok', lastCalibrationUiRef.current.accuracy);
    }
  }, [updateCalibrationUi]);

  const disableSensor = useCallback(() => {
    setSensorEnabled(false);
    activeSourceRef.current = null;
    setSensorSource(null);
    hasReceivedSampleRef.current = false;
    hasLiveSensorSampleRef.current = false;
    hasPrevSampleRef.current = false;
    firstMeasureRef.current = true;
    interferenceHitsRef.current = 0;
    calibratorRef.current.reset();
    lastCalibrationUiRef.current = { state: 'calibrating', accuracy: null };
    setCalibrationState('calibrating');
    setAccuracyDeg(null);
    yawOffsetRef.current = 0;
    setYawOffsetDeg(0);
  }, []);

  const toggleSensor = useCallback(async () => {
    if (sensorEnabled) {
      disableSensor();
      return;
    }

    if (typeof window === 'undefined') return;

    if (!window.isSecureContext) {
      onDiagnostic?.(
        'Live Gyro/Compass requires HTTPS on mobile browsers. Run `npm --prefix client run dev:https` and open https://<LAN-IP>:5173.'
      );
      return;
    }

    const hasGenericSensor = typeof window.AbsoluteOrientationSensor === 'function';
    const hasDeviceOrientation = typeof window.DeviceOrientationEvent !== 'undefined';

    if (!hasGenericSensor && !hasDeviceOrientation) {
      onDiagnostic?.(
        'Motion and compass sensors are unavailable in this browser. Drag with touch or mouse to explore.'
      );
      return;
    }

    // iOS 13+ Safari requires calling requestPermission() directly inside the user-gesture handler
    if (hasDeviceOrientation && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const result = await window.DeviceOrientationEvent.requestPermission();
        if (result !== 'granted') {
          onDiagnostic?.(
            'Motion & Orientation permission was denied. Enable Safari Motion access in Settings or drag manually.'
          );
          return;
        }
      } catch (err) {
        onDiagnostic?.(
          `Could not request motion sensor permission (${err?.message || 'error'}). Ensure HTTPS is enabled on iOS.`
        );
        return;
      }
    }

    hasReceivedSampleRef.current = false;
    hasLiveSensorSampleRef.current = false;
    hasPrevSampleRef.current = false;
    firstMeasureRef.current = true;
    interferenceHitsRef.current = 0;
    activeSourceRef.current = null;
    screenAngleRef.current = getScreenOrientationAngle();
    calibratorRef.current.reset();
    lastCalibrationUiRef.current = { state: 'calibrating', accuracy: null };
    setCalibrationState('calibrating');
    setAccuracyDeg(null);
    setSensorEnabled(true);
  }, [sensorEnabled, disableSensor, onDiagnostic]);

  // Keep screen orientation angle synchronized across all 4 rotations (0, 90, 180, 270)
  useEffect(() => {
    if (!sensorEnabled) return undefined;

    const handleScreenChange = () => {
      screenAngleRef.current = getScreenOrientationAngle();
    };
    handleScreenChange();

    const orientationObj = window.screen?.orientation;
    if (orientationObj?.addEventListener) {
      orientationObj.addEventListener('change', handleScreenChange);
    }
    window.addEventListener('orientationchange', handleScreenChange);
    window.addEventListener('resize', handleScreenChange);

    return () => {
      if (orientationObj?.removeEventListener) {
        orientationObj.removeEventListener('change', handleScreenChange);
      }
      window.removeEventListener('orientationchange', handleScreenChange);
      window.removeEventListener('resize', handleScreenChange);
    };
  }, [sensorEnabled]);

  // Acquire Screen Wake Lock while stargazing in sensor mode so phone doesn't dim
  useEffect(() => {
    if (!sensorEnabled || typeof navigator === 'undefined' || !navigator.wakeLock?.request) {
      setWakeLockActive(false);
      return undefined;
    }

    let cancelled = false;
    let sentinel = null;

    const requestWakeLock = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        setWakeLockActive(true);
        lock.addEventListener('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        requestWakeLock();
      }
    };

    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      setWakeLockActive(false);
      if (sentinel) {
        sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [sensorEnabled]);

  // Main 3-tier sensor pipeline
  useEffect(() => {
    if (!sensorEnabled) return undefined;

    let cancelled = false;
    let absSensor = null;
    let usingGenericAbsolute = false;
    let usingEventAbsolute = false;
    let relativeNoticeShown = false;

    const commitTrueNorthSample = (quat, applyDeclination = true) => {
      const now = performance.now();

      // Simple magnetic-interference / jump anomaly check (only after warmup)
      if (hasPrevSampleRef.current && now - prevSampleTimeRef.current < 80) {
        const angleRad = prevSampleQuatRef.current.angleTo(quat);
        if (angleRad > 0.62 && now - lastInterferenceCheckRef.current > 180) {
          // > ~35° instantaneous snap within <80ms hints at magnetic spike or glitch
          interferenceHitsRef.current += 1;
          lastInterferenceCheckRef.current = now;
        } else if (angleRad < 0.08 && interferenceHitsRef.current > 0) {
          interferenceHitsRef.current = Math.max(0, interferenceHitsRef.current - 0.15);
        }
      }
      prevSampleQuatRef.current.copy(quat);
      hasPrevSampleRef.current = true;
      prevSampleTimeRef.current = now;

      if (applyDeclination) {
        applyMagneticDeclination(quat, declinationRef.current, targetQuaternionRef.current);
      } else {
        targetQuaternionRef.current.copy(quat);
      }

      hasReceivedSampleRef.current = true;
      hasLiveSensorSampleRef.current = true;
    };

    const handleAbsoluteEvent = (event) => {
      if (usingGenericAbsolute) return;
      if (typeof event.alpha !== 'number' || typeof event.beta !== 'number') return;

      usingEventAbsolute = true;
      setSourceOnce('deviceorientationabsolute');

      computeDeviceCameraQuaternion(
        event.alpha,
        event.beta,
        event.gamma ?? 0,
        screenAngleRef.current,
        rawMagQuatRef.current
      );
      commitTrueNorthSample(rawMagQuatRef.current, true);
      updateCalibrationUi(interferenceHitsRef.current >= 4 ? 'low' : 'ok', null);
    };

    const handleOrientationEvent = (event) => {
      if (usingGenericAbsolute || usingEventAbsolute) return;
      if (typeof event.alpha !== 'number' || typeof event.beta !== 'number') return;

      const isEventAbsolute = event.absolute === true;
      const hasWebkitCompass = typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading);

      const alpha = calibratorRef.current.resolveAlpha(event, screenAngleRef.current);
      computeDeviceCameraQuaternion(
        alpha,
        event.beta,
        event.gamma ?? 0,
        screenAngleRef.current,
        rawMagQuatRef.current
      );

      if (isEventAbsolute) {
        setSourceOnce('deviceorientationabsolute');
        commitTrueNorthSample(rawMagQuatRef.current, true);
        updateCalibrationUi(interferenceHitsRef.current >= 4 ? 'low' : 'ok', null);
      } else if (hasWebkitCompass) {
        setSourceOnce('webkitCompassHeading');
        commitTrueNorthSample(rawMagQuatRef.current, true);
        const info = calibratorRef.current.getAccuracyInfo();
        updateCalibrationUi(
          info.needsCalibration || interferenceHitsRef.current >= 4 ? 'low' : 'ok',
          info.accuracyDeg !== null ? Math.round(info.accuracyDeg) : null
        );
      } else {
        setSourceOnce('relative-gyro');
        // No magnetometer: do not rotate by magnetic declination; let user drag to align
        commitTrueNorthSample(rawMagQuatRef.current, false);
        updateCalibrationUi('relative', null);
        if (!relativeNoticeShown) {
          relativeNoticeShown = true;
          onDiagnostic?.(
            'Relative gyro active (no compass sensor). Drag horizontally to align with North or a known star.'
          );
        }
      }
    };

    // Always attach fallback listeners right away so non-Chromium or denied Generic Sensor seamlessly work
    window.addEventListener('deviceorientationabsolute', handleAbsoluteEvent, true);
    window.addEventListener('deviceorientation', handleOrientationEvent, true);

    const tryStartAbsoluteOrientationSensor = async () => {
      if (typeof window.AbsoluteOrientationSensor !== 'function') return;

      // Query Permissions API safely where implemented
      if (navigator.permissions?.query) {
        try {
          const results = await Promise.all(
            ['accelerometer', 'gyroscope', 'magnetometer'].map((name) =>
              navigator.permissions.query({ name }).catch(() => null)
            )
          );
          if (results.some((r) => r && r.state === 'denied')) {
            return; // Fall through to deviceorientationabsolute / deviceorientation
          }
        } catch {
          // Permissions API not supported for motion sensors; attempt constructing directly
        }
      }

      if (cancelled) return;

      try {
        // Use referenceFrame: 'device' + explicit screen.orientation.angle so 0/90/180/270 flips
        // behave identically across Chromium builds (mirroring Stellarium Android's StelAndroid::getOrientation)
        const sensor = new window.AbsoluteOrientationSensor({
          frequency: 60,
          referenceFrame: 'device',
        });

        const onReading = () => {
          if (cancelled || !sensor.quaternion) return;
          usingGenericAbsolute = true;
          setSourceOnce('absolute-sensor');

          computeAbsoluteSensorQuaternion(
            sensor.quaternion,
            screenAngleRef.current,
            rawMagQuatRef.current,
            false
          );
          commitTrueNorthSample(rawMagQuatRef.current, true);
          updateCalibrationUi(interferenceHitsRef.current >= 4 ? 'low' : 'ok', null);
        };

        const onError = () => {
          usingGenericAbsolute = false;
          try {
            sensor.stop();
          } catch {
            // ignore
          }
        };

        sensor.addEventListener('reading', onReading);
        sensor.addEventListener('error', onError);
        sensor.start();
        absSensor = sensor;
      } catch {
        absSensor = null;
      }
    };

    tryStartAbsoluteOrientationSensor();

    const noSensorTimer = window.setTimeout(() => {
      if (!hasReceivedSampleRef.current && !cancelled) {
        onDiagnostic?.(
          'No live gyroscope or compass feed detected (typical on desktop browsers). Touch/mouse drag remains active.'
        );
        disableSensor();
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(noSensorTimer);
      window.removeEventListener('deviceorientationabsolute', handleAbsoluteEvent, true);
      window.removeEventListener('deviceorientation', handleOrientationEvent, true);
      if (absSensor) {
        try {
          absSensor.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [sensorEnabled, disableSensor, onDiagnostic, setSourceOnce, updateCalibrationUi]);

  return {
    sensorEnabled,
    sensorSource,
    calibrationState,
    accuracyDeg,
    declinationDeg,
    yawOffsetDeg,
    horizonLocked,
    wakeLockActive,
    targetQuaternionRef,
    hasLiveSensorSampleRef,
    firstMeasureRef,
    yawOffsetRef,
    horizonLockedRef,
    toggleSensor,
    disableSensor,
    nudgeYawOffset,
    resetYawOffset,
    toggleHorizonLock,
    resetInterferenceWarning,
  };
}
