import React from 'react';
import { Navigation2 } from 'lucide-react';

export default function TargetFinderOverlay({ selectedObject, guidance, sensorEnabled }) {
  if (!sensorEnabled || !selectedObject || !guidance) return null;

  const { angularSeparationDeg, isInView, arrowRotationDeg, instructionText } = guidance;

  return (
    <div className="target-finder-overlay" aria-live="polite">
      <div className={`target-finder-ring${isInView ? ' locked' : ''}`}>
        {!isInView && (
          <div
            className="target-finder-arrow-wrap"
            style={{ transform: `rotate(${arrowRotationDeg.toFixed(1)}deg)` }}
          >
            <Navigation2
              size={22}
              color="#6ce8c2"
              fill="rgba(108, 232, 194, 0.35)"
            />
          </div>
        )}
      </div>
      <div className="target-finder-label glass-panel">
        {selectedObject.name}: {instructionText} ({Math.round(angularSeparationDeg)}°)
      </div>
    </div>
  );
}
