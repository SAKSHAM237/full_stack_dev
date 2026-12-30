import React from 'react';
import {
  Aperture,
  CloudSun,
  Compass,
  Eye,
  Globe,
  Grid3x3,
  Maximize2,
  Minimize2,
  Mountain,
  Orbit,
  Sparkles,
  Tag,
} from 'lucide-react';

export default function BottomToolbar({
  toggles,
  onToggle,
  nightMode,
  onToggleNightMode,
  sensorEnabled,
  onToggleSensor,
  isFullscreen,
  onToggleFullscreen,
}) {
  const buttons = [
    {
      key: 'constellations',
      label: 'Constellations',
      icon: Sparkles,
      active: toggles.constellations,
      onClick: () => onToggle('constellations'),
    },
    {
      key: 'constellationLabels',
      label: 'Constellation Labels',
      icon: Tag,
      active: toggles.constellationLabels,
      onClick: () => onToggle('constellationLabels'),
    },
    {
      key: 'dsos',
      label: 'Deep Sky Objects (Messier / Caldwell / NGC)',
      icon: Aperture,
      active: toggles.dsos,
      onClick: () => onToggle('dsos'),
    },
    {
      key: 'minorBodies',
      label: 'Dwarf Planets, Asteroids & Comets',
      icon: Orbit,
      active: toggles.minorBodies,
      onClick: () => onToggle('minorBodies'),
    },
    {
      key: 'azGrid',
      label: 'Azimuthal Grid (Alt/Az)',
      icon: Grid3x3,
      active: toggles.azGrid,
      onClick: () => onToggle('azGrid'),
    },
    {
      key: 'eqGrid',
      label: 'Equatorial Grid (RA/Dec)',
      icon: Globe,
      active: toggles.eqGrid,
      onClick: () => onToggle('eqGrid'),
    },
    {
      key: 'atmosphere',
      label: 'Atmosphere',
      icon: CloudSun,
      active: toggles.atmosphere,
      onClick: () => onToggle('atmosphere'),
    },
    {
      key: 'landscape',
      label: 'Landscape / Horizon',
      icon: Mountain,
      active: toggles.landscape,
      onClick: () => onToggle('landscape'),
    },
  ];

  return (
    <div className="toolbar-dock glass-panel hud-interactive" role="toolbar" aria-label="Sky view controls">
      {buttons.map(({ key, label, icon: Icon, active, onClick }) => (
        <button
          key={key}
          type="button"
          className={`tool-btn${active ? ' active' : ''}`}
          title={label}
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
        >
          <Icon size={16} />
        </button>
      ))}

      <div className="tool-divider" />

      <button
        type="button"
        className={`tool-btn${nightMode ? ' active' : ''}`}
        title="Night Mode (Red Filter)"
        aria-label="Night Mode"
        aria-pressed={nightMode}
        onClick={onToggleNightMode}
      >
        <Eye size={16} />
      </button>

      <button
        type="button"
        className={`tool-btn${sensorEnabled ? ' sensor-active' : ''}`}
        title="Live Gyro / Compass Mode"
        aria-label="Live Gyro / Compass Mode"
        aria-pressed={sensorEnabled}
        onClick={onToggleSensor}
      >
        <Compass size={16} />
      </button>

      <button
        type="button"
        className={`tool-btn${isFullscreen ? ' active' : ''}`}
        title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        aria-label="Toggle Fullscreen"
        aria-pressed={isFullscreen}
        onClick={onToggleFullscreen}
      >
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
    </div>
  );
}
