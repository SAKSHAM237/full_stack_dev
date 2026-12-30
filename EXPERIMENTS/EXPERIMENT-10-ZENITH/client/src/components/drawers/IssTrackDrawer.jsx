import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { Crosshair, LocateFixed, RefreshCw } from 'lucide-react';

function splitAntimeridianSegments(points) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const segments = [[]];
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (i > 0) {
      const prev = points[i - 1];
      if (Math.abs(pt.longitude - prev.longitude) > 180) {
        segments.push([]);
      }
    }
    segments[segments.length - 1].push([pt.latitude, pt.longitude]);
  }
  return segments.filter((seg) => seg.length >= 2);
}

function RecenterMap({ center, recenterSignal }) {
  const map = useMap();
  const hasCenteredRef = useRef(false);
  const lastSignalRef = useRef(recenterSignal);

  useEffect(() => {
    if (!center) return;
    if (!hasCenteredRef.current) {
      hasCenteredRef.current = true;
      map.setView(center, map.getZoom(), { animate: false });
      return;
    }
    if (recenterSignal !== lastSignalRef.current) {
      lastSignalRef.current = recenterSignal;
      map.panTo(center, { animate: true });
    }
  }, [center, recenterSignal, map]);
  return null;
}

export default function IssTrackDrawer({
  issTrack,
  issObject,
  loading,
  error,
  onRefetch,
  onLocateInSky,
}) {
  const [recenterSignal, setRecenterSignal] = useState(0);
  const segments = useMemo(() => splitAntimeridianSegments(issTrack || []), [issTrack]);
  const latest = useMemo(() => {
    if (!issTrack || issTrack.length === 0) return null;
    return issTrack[issTrack.length - 1];
  }, [issTrack]);

  const mapCenter = latest ? [latest.latitude, latest.longitude] : [20, 0];
  const latestLat = latest?.latitude ?? null;
  const latestLon = latest?.longitude ?? null;
  const recenterTarget = useMemo(
    () => (latestLat !== null && latestLon !== null ? [latestLat, latestLon] : null),
    [latestLat, latestLon]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="stat-row">
        <div className="stat-tile">
          <div className="info-cell-label">Altitude</div>
          <div className="info-cell-value">
            {latest ? `${latest.altitudeKm.toFixed(1)} km` : '—'}
          </div>
        </div>
        <div className="stat-tile">
          <div className="info-cell-label">Velocity</div>
          <div className="info-cell-value">
            {latest ? `${Math.round(latest.velocityKmh).toLocaleString()} km/h` : '—'}
          </div>
        </div>
        <div className="stat-tile">
          <div className="info-cell-label">Track Points</div>
          <div className="info-cell-value">
            {issTrack ? issTrack.length : 0} ({latest?.visibility || 'live'})
          </div>
        </div>
      </div>

      <div
        style={{
          height: 310,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--glass-border)',
          position: 'relative',
        }}
      >
        <MapContainer
          center={mapCenter}
          zoom={2}
          minZoom={1}
          maxZoom={7}
          style={{ width: '100%', height: '100%' }}
          attributionControl={false}
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            className="zenith-dark-tiles"
          />
          <RecenterMap center={recenterTarget} recenterSignal={recenterSignal} />

          {segments.map((seg, idx) => (
            <Polyline
              key={idx}
              positions={seg}
              pathOptions={{ color: '#61d0ff', weight: 2, opacity: 0.75, dashArray: '4 4' }}
            />
          ))}

          {latest && (
            <>
              <Circle
                center={[latest.latitude, latest.longitude]}
                radius={((latest.footprintKm || 4400) * 1000) / 2}
                pathOptions={{
                  color: '#61d0ff',
                  weight: 1,
                  opacity: 0.38,
                  fillColor: '#61d0ff',
                  fillOpacity: 0.06,
                }}
              />
              <CircleMarker
                center={[latest.latitude, latest.longitude]}
                radius={6}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#61d0ff',
                  fillOpacity: 1,
                }}
              >
                <Popup>
                  <div className="mono" style={{ fontSize: 11.5 }}>
                    <strong>ISS (Zarya)</strong>
                    <br />
                    Lat: {latest.latitude.toFixed(3)}°
                    <br />
                    Lon: {latest.longitude.toFixed(3)}°
                    <br />
                    Alt: {latest.altitudeKm.toFixed(1)} km
                  </div>
                </Popup>
              </CircleMarker>
            </>
          )}
        </MapContainer>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
          {latest
            ? `Sub-satellite: ${latest.latitude.toFixed(2)}°, ${latest.longitude.toFixed(2)}°`
            : loading
            ? 'Loading time-series telemetry...'
            : 'Waiting for ISS telemetry...'}
          {error ? ` (${error.message})` : ''}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {latest && (
            <button
              type="button"
              className="secondary-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => setRecenterSignal((n) => n + 1)}
              title="Center map on current ISS position"
            >
              <LocateFixed size={13} />
              Center on ISS
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={() => onRefetch?.()} title="Refresh">
            <RefreshCw size={13} />
          </button>
          {issObject && (
            <button
              type="button"
              className="primary-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => onLocateInSky(issObject)}
            >
              <Crosshair size={13} />
              Locate in Sky
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
