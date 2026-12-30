import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@apollo/client';
import * as Astronomy from 'astronomy-engine';
import { AlertTriangle, Flame, Orbit, Radar, X } from 'lucide-react';
import { GET_ISS_TRACK } from './apollo/queries.js';
import BottomToolbar from './components/BottomToolbar.jsx';
import LocationModal from './components/LocationModal.jsx';
import ObjectInfoCard from './components/ObjectInfoCard.jsx';
import SearchBar from './components/SearchBar.jsx';
import SensorHud from './components/SensorHud.jsx';
import SkyDomeCanvas from './components/SkyDomeCanvas.jsx';
import TargetFinderOverlay from './components/TargetFinderOverlay.jsx';
import TimeScrubber from './components/TimeScrubber.jsx';
import ModuleDrawer from './components/drawers/ModuleDrawer.jsx';
import { useGyroCompass } from './hooks/useGyroCompass.js';
import {
  computeAllMinorBodies,
  computeConstellationHorizontal,
  computeDsoHorizontal,
  computeIssHorizontal,
  computeJupiterMoons,
  computeMinorBodyHorizontal,
  computeSolarSystemBodies,
  computeStarHorizontal,
  getCompassCardinal,
} from './utils/astronomy.js';
import { MINOR_BODIES } from './utils/catalogs.js';

const DEFAULT_LOCATION = {
  label: 'Greenwich, UK',
  latitude: 51.4779,
  longitude: 0.0015,
};

export default function App() {
  const skyRef = useRef(null);

  // Observer coordinates
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [geoStatus, setGeoStatus] = useState('default');
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  // Simulation time state (-48h to +48h around current real clock)
  const [baseTickMs, setBaseTickMs] = useState(() => Date.now());
  const [offsetMs, setOffsetMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);

  // Visual toggles
  const [toggles, setToggles] = useState({
    constellations: true,
    constellationLabels: true,
    dsos: true,
    minorBodies: true,
    azGrid: false,
    eqGrid: false,
    atmosphere: true,
    landscape: true,
  });
  const [nightMode, setNightMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Selection, telemetry, guidance, diagnostics, and active data drawer
  const [selectedRef, setSelectedRef] = useState(null);
  const [telemetry, setTelemetry] = useState({ azimuth: 180, altitude: 25, fov: 68 });
  const [guidance, setGuidance] = useState(null);
  const [diagnosticToast, setDiagnosticToast] = useState('');
  const [activeDrawer, setActiveDrawer] = useState(null);

  const showToast = useCallback((message) => {
    setDiagnosticToast(message);
  }, []);

  useEffect(() => {
    if (!diagnosticToast) return undefined;
    const t = window.setTimeout(() => setDiagnosticToast(''), 5500);
    return () => window.clearTimeout(t);
  }, [diagnosticToast]);

  const {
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
    nudgeYawOffset,
    resetYawOffset,
    toggleHorizonLock,
    resetInterferenceWarning,
  } = useGyroCompass({
    location,
    onDiagnostic: showToast,
  });

  // Geolocation auto-detect on mount (non-blocking)
  const detectGeolocation = useCallback(() => {
    if (!navigator?.geolocation) {
      setGeoStatus('manual');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          label: 'Current GPS',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setGeoStatus('gps');
      },
      () => {
        setGeoStatus('manual');
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  }, []);

  useEffect(() => {
    detectGeolocation();
  }, [detectGeolocation]);

  // Simulation clock loop
  useEffect(() => {
    if (!isPlaying) return undefined;
    let lastTime = performance.now();
    const interval = window.setInterval(() => {
      const nowPerf = performance.now();
      const dtMs = nowPerf - lastTime;
      lastTime = nowPerf;
      if (speedMultiplier === 1) {
        setBaseTickMs(Date.now());
      } else {
        const limitMs = 48 * 3600 * 1000;
        setOffsetMs((prev) => {
          const next = prev + dtMs * (speedMultiplier - 1);
          return Math.max(-limitMs, Math.min(limitMs, next));
        });
        setBaseTickMs(Date.now());
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [isPlaying, speedMultiplier]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Poll live ISS track every 20s from GraphQL backend
  const { data: issData, loading: issLoading, error: issError, refetch: refetchIss } = useQuery(
    GET_ISS_TRACK,
    {
      variables: { limit: 220, minutes: 95 },
      pollInterval: 20000,
    }
  );

  const simDate = useMemo(() => new Date(baseTickMs + offsetMs), [baseTickMs, offsetMs]);

  const observer = useMemo(
    () => new Astronomy.Observer(location.latitude, location.longitude, 0),
    [location.latitude, location.longitude]
  );

  const solarBodies = useMemo(
    () => computeSolarSystemBodies(simDate, observer),
    [simDate, observer]
  );

  const jupiterMoons = useMemo(
    () => computeJupiterMoons(simDate, observer),
    [simDate, observer]
  );

  // Propagate 450+ minor bodies on a 30s bucket (or immediately on time scrub / location change)
  const minorBucketMs = useMemo(
    () => Math.floor(simDate.getTime() / 30000) * 30000,
    [simDate]
  );
  const minorBodies = useMemo(
    () => computeAllMinorBodies(MINOR_BODIES, new Date(minorBucketMs), observer),
    [minorBucketMs, observer]
  );

  const latestIssPoint = useMemo(() => {
    const list = issData?.issTrack;
    if (!Array.isArray(list) || list.length === 0) return null;
    return list[list.length - 1];
  }, [issData]);

  const issObject = useMemo(
    () => computeIssHorizontal(latestIssPoint, location.latitude, location.longitude, 0, simDate),
    [latestIssPoint, location.latitude, location.longitude, simDate]
  );

  // Dynamically recompute selected object coordinates as time/location updates
  const selectedObject = useMemo(() => {
    if (!selectedRef) return null;
    if (selectedRef.kind === 'iss') return issObject;
    if (selectedRef.kind === 'solar') {
      return solarBodies.find((b) => b.key === selectedRef.key) || null;
    }
    if (selectedRef.kind === 'jupitermoon') {
      return jupiterMoons.find((m) => m.key === selectedRef.key) || null;
    }
    if (selectedRef.kind === 'dso' && selectedRef.dso) {
      return computeDsoHorizontal(selectedRef.dso, simDate, observer);
    }
    if (selectedRef.kind === 'minor' && selectedRef.minor) {
      return computeMinorBodyHorizontal(selectedRef.minor, simDate, observer);
    }
    if (selectedRef.kind === 'star' && selectedRef.star) {
      return computeStarHorizontal(selectedRef.star, simDate, observer);
    }
    if (selectedRef.kind === 'constellation' && selectedRef.constellation) {
      return computeConstellationHorizontal(selectedRef.constellation, simDate, observer);
    }
    return selectedRef.fallback || null;
  }, [selectedRef, issObject, solarBodies, jupiterMoons, simDate, observer]);

  const handleSelectCanvasObject = useCallback((obj) => {
    if (!obj) {
      setSelectedRef(null);
      return;
    }
    if (obj.category === 'iss') {
      setSelectedRef({ kind: 'iss', fallback: obj });
    } else if (obj.category === 'solar') {
      setSelectedRef({ kind: 'solar', key: obj.key, fallback: obj });
    } else if (obj.category === 'jupitermoon') {
      setSelectedRef({ kind: 'jupitermoon', key: obj.key, fallback: obj });
    } else if (obj.category === 'dso' && obj.dso) {
      setSelectedRef({ kind: 'dso', dso: obj.dso, fallback: obj });
    } else if (obj.category === 'minor' && obj.elem) {
      setSelectedRef({ kind: 'minor', minor: obj.elem, fallback: obj });
    } else if (obj.category === 'star') {
      setSelectedRef({
        kind: 'star',
        star: {
          id: Number(obj.key),
          name: obj.name,
          bayer: obj.bayer || '',
          con: obj.con || '',
          ra: obj.ra,
          dec: obj.dec,
          mag: obj.magnitude,
          bv: obj.bv,
        },
        fallback: obj,
      });
    } else if (obj.category === 'constellation') {
      setSelectedRef({
        kind: 'constellation',
        constellation: { id: obj.key, name: obj.name, ra: obj.ra, dec: obj.dec },
        fallback: obj,
      });
    } else {
      setSelectedRef({ kind: 'raw', fallback: obj });
    }
  }, []);

  const handleSearchSelect = useCallback(
    (resolved) => {
      if (resolved.kind === 'iss') setSelectedRef({ kind: 'iss' });
      else if (resolved.kind === 'solar') setSelectedRef({ kind: 'solar', key: resolved.key });
      else if (resolved.kind === 'jupitermoon') setSelectedRef({ kind: 'jupitermoon', key: resolved.key });
      else if (resolved.kind === 'dso') setSelectedRef({ kind: 'dso', dso: resolved.dso });
      else if (resolved.kind === 'minor') setSelectedRef({ kind: 'minor', minor: resolved.minor });
      else if (resolved.kind === 'star') setSelectedRef({ kind: 'star', star: resolved.star });
      else if (resolved.kind === 'constellation') {
        setSelectedRef({ kind: 'constellation', constellation: resolved.constellation });
      }

      if (!sensorEnabled && resolved.obj) {
        skyRef.current?.slewTo(resolved.obj.azimuth, resolved.obj.altitude);
      }
    },
    [sensorEnabled]
  );

  const handleToggleOption = useCallback((key) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleOffsetChange = useCallback((newOffsetMs) => {
    setOffsetMs(newOffsetMs);
    setBaseTickMs(Date.now());
  }, []);

  const handleResetNow = useCallback(() => {
    setOffsetMs(0);
    setBaseTickMs(Date.now());
    setSpeedMultiplier(1);
    setIsPlaying(true);
  }, []);

  return (
    <div className={`zenith-root${nightMode ? ' night-mode' : ''}${sensorEnabled ? ' sensor-mode' : ''}`}>
      <SkyDomeCanvas
        ref={skyRef}
        simDate={simDate}
        observer={observer}
        solarBodies={solarBodies}
        jupiterMoons={jupiterMoons}
        minorBodies={minorBodies}
        issObject={issObject}
        selectedObject={selectedObject}
        onSelectObject={handleSelectCanvasObject}
        toggles={toggles}
        sensorEnabled={sensorEnabled}
        sensorQuaternionRef={targetQuaternionRef}
        hasLiveSensorSampleRef={hasLiveSensorSampleRef}
        firstMeasureRef={firstMeasureRef}
        yawOffsetRef={yawOffsetRef}
        horizonLockedRef={horizonLockedRef}
        onNudgeYawOffset={nudgeYawOffset}
        onTelemetryUpdate={setTelemetry}
        onGuidanceUpdate={setGuidance}
      />

      <div className="hud-layer">
        {/* Top Floating Bar */}
        <header className="hud-top">
          <div className="brand-search-wrap">
            <div className="brand-badge glass-panel hud-interactive">
              <span className="brand-dot" />
              <span>Zenith</span>
            </div>

            <SearchBar
              simDate={simDate}
              observer={observer}
              solarBodies={solarBodies}
              jupiterMoons={jupiterMoons}
              minorBodies={minorBodies}
              issObject={issObject}
              onSelectTarget={handleSearchSelect}
            />
          </div>

          <nav className="module-nav-group glass-panel hud-interactive" aria-label="Space & Earth Data Modules">
            <button
              type="button"
              className={`module-nav-btn${activeDrawer === 'iss' ? ' active' : ''}`}
              onClick={() => setActiveDrawer((d) => (d === 'iss' ? null : 'iss'))}
            >
              <Orbit size={15} />
              <span>ISS Track</span>
            </button>
            <button
              type="button"
              className={`module-nav-btn${activeDrawer === 'neo' ? ' active' : ''}`}
              onClick={() => setActiveDrawer((d) => (d === 'neo' ? null : 'neo'))}
            >
              <Radar size={15} />
              <span>NEO Radar</span>
            </button>
            <button
              type="button"
              className={`module-nav-btn${activeDrawer === 'eonet' ? ' active' : ''}`}
              onClick={() => setActiveDrawer((d) => (d === 'eonet' ? null : 'eonet'))}
            >
              <Flame size={15} />
              <span>EONET Events</span>
            </button>
          </nav>
        </header>

        {/* Object Info Card */}
        <ObjectInfoCard
          object={selectedObject}
          sensorEnabled={sensorEnabled}
          onCenter={(obj) => skyRef.current?.slewTo(obj.azimuth, obj.altitude)}
          onClose={() => setSelectedRef(null)}
        />

        {/* Mobile Sensor Target Finder Guidance */}
        <TargetFinderOverlay
          selectedObject={selectedObject}
          guidance={guidance}
          sensorEnabled={sensorEnabled}
        />

        {/* Stellarium-style Live Compass / Gyro Status Bar & Calibration Guide */}
        <SensorHud
          sensorEnabled={sensorEnabled}
          sensorSource={sensorSource}
          calibrationState={calibrationState}
          accuracyDeg={accuracyDeg}
          declinationDeg={declinationDeg}
          yawOffsetDeg={yawOffsetDeg}
          horizonLocked={horizonLocked}
          wakeLockActive={wakeLockActive}
          hasSelectedObject={Boolean(selectedObject)}
          onToggleHorizonLock={toggleHorizonLock}
          onResetYawOffset={resetYawOffset}
          onResetInterference={resetInterferenceWarning}
        />

        {/* Slide-Over Data Drawers (ISS Map, NEO Radar, EONET Events) */}
        <ModuleDrawer
          activeDrawer={activeDrawer}
          onClose={() => setActiveDrawer(null)}
          issTrack={issData?.issTrack}
          issObject={issObject}
          issLoading={issLoading}
          issError={issError}
          onRefetchIss={refetchIss}
          onLocateIssInSky={(issObj) => {
            setSelectedRef({ kind: 'iss' });
            if (!sensorEnabled && issObj) {
              skyRef.current?.slewTo(issObj.azimuth, issObj.altitude);
            }
            setActiveDrawer(null);
          }}
        />

        {/* Diagnostics Toast */}
        {diagnosticToast && (
          <div className="hud-toast glass-panel hud-interactive" role="status">
            <AlertTriangle size={16} color="#f5b96b" style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{diagnosticToast}</span>
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setDiagnosticToast('')}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Telemetry Readout */}
        <div className="hud-telemetry">
          AZ {telemetry.azimuth.toFixed(1)}° ({getCompassCardinal(telemetry.azimuth)}) &nbsp;•&nbsp; ALT{' '}
          {telemetry.altitude.toFixed(1)}° &nbsp;•&nbsp; FOV {telemetry.fov.toFixed(0)}°
          {sensorEnabled ? '  •  LIVE SENSOR' : ''}
        </div>

        {/* Bottom Floating Bar */}
        <footer className="hud-bottom">
          <LocationModal
            location={location}
            geoStatus={geoStatus}
            onSaveLocation={(loc) => {
              setLocation(loc);
              setGeoStatus('manual');
            }}
            onDetectGps={detectGeolocation}
            isOpen={locationModalOpen}
            onOpen={() => setLocationModalOpen(true)}
            onClose={() => setLocationModalOpen(false)}
          />

          <BottomToolbar
            toggles={toggles}
            onToggle={handleToggleOption}
            nightMode={nightMode}
            onToggleNightMode={() => setNightMode((n) => !n)}
            sensorEnabled={sensorEnabled}
            onToggleSensor={toggleSensor}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />

          <TimeScrubber
            simDate={simDate}
            offsetMs={offsetMs}
            isPlaying={isPlaying}
            speedMultiplier={speedMultiplier}
            onOffsetChange={handleOffsetChange}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onCycleSpeed={setSpeedMultiplier}
            onResetNow={handleResetNow}
          />
        </footer>
      </div>
    </div>
  );
}
