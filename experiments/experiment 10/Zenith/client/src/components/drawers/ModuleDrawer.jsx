import React from 'react';
import { X } from 'lucide-react';
import EonetEventsDrawer from './EonetEventsDrawer.jsx';
import IssTrackDrawer from './IssTrackDrawer.jsx';
import NeoRadarDrawer from './NeoRadarDrawer.jsx';

const META = {
  iss: {
    title: 'ISS Ground-Track Telemetry',
    subtitle: 'MongoDB Time-Series orbital trajectory & live visibility footprint',
  },
  neo: {
    title: 'Near-Earth Object (NEO) Radar',
    subtitle: 'NASA NeoWs close approaches cached server-side',
  },
  eonet: {
    title: 'NASA EONET Natural Events',
    subtitle: 'Active Earth observatory events categorized by telemetry feed',
  },
};

export default function ModuleDrawer({
  activeDrawer,
  onClose,
  issTrack,
  issObject,
  issLoading,
  issError,
  onRefetchIss,
  onLocateIssInSky,
}) {
  if (!activeDrawer || !META[activeDrawer]) return null;
  const info = META[activeDrawer];

  return (
    <section className="drawer-panel glass-panel hud-interactive" aria-label={info.title}>
      <div className="drawer-header">
        <div>
          <h2 className="drawer-title">{info.title}</h2>
          <p className="drawer-subtitle">{info.subtitle}</p>
        </div>
        <button
          type="button"
          className="info-close-btn"
          aria-label="Close drawer"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <div className="drawer-body">
        {activeDrawer === 'iss' && (
          <IssTrackDrawer
            issTrack={issTrack}
            issObject={issObject}
            loading={issLoading}
            error={issError}
            onRefetch={onRefetchIss}
            onLocateInSky={onLocateIssInSky}
          />
        )}
        {activeDrawer === 'neo' && <NeoRadarDrawer />}
        {activeDrawer === 'eonet' && <EonetEventsDrawer />}
      </div>
    </section>
  );
}
