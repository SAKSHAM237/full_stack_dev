import React, { useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Lock,
  RotateCcw,
  Unlock,
  X,
} from 'lucide-react';
import { getSensorSourceLabel } from '../hooks/useGyroCompass.js';
import { formatMagneticDeclination } from '../utils/magneticDeclination.js';

export default function SensorHud({
  sensorEnabled,
  sensorSource,
  calibrationState,
  accuracyDeg,
  declinationDeg,
  yawOffsetDeg,
  horizonLocked,
  wakeLockActive,
  hasSelectedObject,
  onToggleHorizonLock,
  onResetYawOffset,
  onResetInterference,
}) {
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  if (!sensorEnabled) return null;

  const isWarning = calibrationState === 'low' || calibrationState === 'relative';
  const showDecl = sensorSource && sensorSource !== 'relative-gyro';
  const sourceBadge = getSensorSourceLabel(sensorSource);
  const roundedOffset = Math.round(yawOffsetDeg);

  return (
    <>
      {/* Subtle Stellarium-style center aiming reticle when no target finder ring is shown */}
      {!hasSelectedObject && (
        <div className="sensor-crosshair" aria-hidden="true">
          <span className="sensor-crosshair-dot" />
        </div>
      )}

      {/* Compact live sensor control bar below top HUD */}
      <div className="sensor-status-bar glass-panel hud-interactive" role="status" aria-live="polite">
        <span className="sensor-chip sensor-chip-source">
          <Compass size={12} />
          <span>{sourceBadge}</span>
        </span>

        {showDecl && (
          <span
            className="sensor-chip sensor-chip-muted"
            title="World Magnetic Model 2025 declination correction (Magnetic North → True North)"
          >
            DECL {formatMagneticDeclination(declinationDeg)}
          </span>
        )}

        <button
          type="button"
          className={`sensor-chip-btn${horizonLocked ? ' active' : ''}`}
          onClick={onToggleHorizonLock}
          title={
            horizonLocked
              ? 'Horizon level locked — tap for free roll'
              : 'Free roll enabled (labels stay upright) — tap to lock horizon level'
          }
          aria-pressed={horizonLocked}
        >
          {horizonLocked ? <Lock size={11} /> : <Unlock size={11} />}
          <span>{horizonLocked ? 'Level' : 'Free Roll'}</span>
        </button>

        {roundedOffset !== 0 && (
          <button
            type="button"
            className="sensor-chip-btn"
            onClick={onResetYawOffset}
            title="Reset manual horizontal compass alignment offset"
          >
            <RotateCcw size={11} />
            <span>
              {roundedOffset > 0 ? `+${roundedOffset}` : roundedOffset}°
            </span>
          </button>
        )}

        <button
          type="button"
          className={`sensor-chip-btn${isWarning ? ' warn' : ''}`}
          onClick={() => setCalibrateOpen(true)}
          title="Compass calibration & accuracy guide"
        >
          {isWarning && <AlertTriangle size={11} />}
          <span>
            {calibrationState === 'relative'
              ? 'Align'
              : calibrationState === 'low'
                ? 'Calibrate'
                : accuracyDeg !== null
                  ? `±${accuracyDeg}°`
                  : 'Calibrate'}
          </span>
        </button>
      </div>

      {/* Figure-8 Compass Calibration & Alignment Modal */}
      {calibrateOpen && (
        <div
          className="modal-backdrop hud-interactive"
          onClick={() => setCalibrateOpen(false)}
        >
          <div
            className="modal-card glass-panel sensor-cal-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Compass Calibration Guide"
          >
            <div className="info-card-header" style={{ marginBottom: 12 }}>
              <div>
                <h3 className="drawer-title">Compass &amp; Gyro Calibration</h3>
                <p className="drawer-subtitle">
                  Active feed: {sourceBadge}
                  {showDecl ? ` · WMM2025 ${formatMagneticDeclination(declinationDeg)}` : ''}
                  {wakeLockActive ? ' · Screen awake' : ''}
                </p>
              </div>
              <button
                type="button"
                className="info-close-btn"
                onClick={() => setCalibrateOpen(false)}
                aria-label="Close calibration guide"
              >
                <X size={14} />
              </button>
            </div>

            <div className="sensor-fig8-wrap" aria-hidden="true">
              <svg viewBox="0 0 180 86" className="sensor-fig8-svg">
                <path
                  d="M90 43 C66 8, 18 8, 18 43 C18 78, 66 78, 90 43 C114 8, 162 8, 162 43 C162 78, 114 78, 90 43 Z"
                  className="sensor-fig8-track"
                />
                <circle r="5" className="sensor-fig8-dot">
                  <animateMotion
                    dur="3.4s"
                    repeatCount="indefinite"
                    path="M90 43 C66 8, 18 8, 18 43 C18 78, 66 78, 90 43 C114 8, 162 8, 162 43 C162 78, 114 78, 90 43 Z"
                  />
                </circle>
              </svg>
              <span className="sensor-fig8-caption">
                Wave your phone in a figure-8 pattern a few times, away from metal or magnetic cases.
              </span>
            </div>

            <ul className="sensor-cal-tips">
              <li>
                <strong>Fine-tune heading:</strong> Drag left or right on the sky while Live Sensor is
                active to nudge alignment without turning off the gyro.
              </li>
              <li>
                <strong>True North correction:</strong>{' '}
                {showDecl
                  ? `Automatically applying ${formatMagneticDeclination(declinationDeg)} local magnetic declination (WMM2025) from your observer coordinates.`
                  : 'This device is providing relative gyro only. Drag left/right to align with North, the Moon, or a bright star.'}
              </li>
              {accuracyDeg !== null && (
                <li>
                  <strong>Reported compass accuracy:</strong> ±{accuracyDeg}°
                </li>
              )}
              <li>
                <strong>Tip:</strong> Holding your phone in portrait tilted forward slightly before
                raising it overhead gives the fastest initial lock on iOS Safari.
              </li>
            </ul>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  onResetYawOffset();
                  onResetInterference();
                }}
              >
                Reset Offset
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => setCalibrateOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
