import React, { useState } from 'react';
import { MapPin, Navigation, X } from 'lucide-react';

const CITY_PRESETS = [
  { name: 'San Francisco, US', lat: 37.7749, lon: -122.4194 },
  { name: 'New York, US', lat: 40.7128, lon: -74.006 },
  { name: 'London, UK', lat: 51.5074, lon: -0.1278 },
  { name: 'Atacama (ALMA), CL', lat: -23.0234, lon: -67.7538 },
  { name: 'Mauna Kea, HI', lat: 19.8207, lon: -155.4681 },
  { name: 'Tokyo, JP', lat: 35.6762, lon: 139.6503 },
  { name: 'Sydney, AU', lat: -33.8688, lon: 151.2093 },
  { name: 'Reykjavik, IS', lat: 64.1466, lon: -21.9426 },
];

export default function LocationModal({
  location,
  geoStatus,
  onSaveLocation,
  onDetectGps,
  isOpen,
  onOpen,
  onClose,
}) {
  const [city, setCity] = useState(location.label);
  const [latInput, setLatInput] = useState(String(location.latitude));
  const [lonInput, setLonInput] = useState(String(location.longitude));
  const [error, setError] = useState('');

  const handleOpen = () => {
    setCity(location.label);
    setLatInput(location.latitude.toFixed(4));
    setLonInput(location.longitude.toFixed(4));
    setError('');
    onOpen();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const lat = Number.parseFloat(latInput);
    const lon = Number.parseFloat(lonInput);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setError('Latitude must be between -90° and +90°.');
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setError('Longitude must be between -180° and +180°.');
      return;
    }
    onSaveLocation({
      label: city.trim() || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
      latitude: lat,
      longitude: lon,
    });
    onClose();
  };

  return (
    <>
      <button
        type="button"
        className="location-pill glass-panel hud-interactive"
        onClick={handleOpen}
        title="Observer Location"
      >
        <MapPin size={14} color="#7db4ff" />
        <span>{location.label}</span>
        <span className="mono" style={{ color: '#6b7f9c', fontSize: 11 }}>
          {location.latitude.toFixed(2)}°, {location.longitude.toFixed(2)}°
        </span>
      </button>

      {isOpen && (
        <div className="modal-backdrop hud-interactive" onClick={onClose}>
          <div className="modal-card glass-panel" onClick={(e) => e.stopPropagation()}>
            <div className="info-card-header" style={{ marginBottom: 14 }}>
              <div>
                <h3 className="drawer-title">Observer Coordinates</h3>
                <p className="drawer-subtitle">
                  Status: {geoStatus === 'gps' ? 'Browser GPS active' : 'Manual / default site'}
                </p>
              </div>
              <button type="button" className="info-close-btn" onClick={onClose}>
                <X size={14} />
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <button
                type="button"
                className="secondary-btn"
                style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                onClick={() => {
                  onDetectGps();
                  onClose();
                }}
              >
                <Navigation size={14} />
                Auto-Detect via Browser Geolocation
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              {CITY_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className="time-mini-btn"
                  onClick={() => {
                    setCity(preset.name);
                    setLatInput(String(preset.lat));
                    setLonInput(String(preset.lon));
                    setError('');
                  }}
                >
                  {preset.name.split(',')[0]}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-field">
                <label className="form-label" htmlFor="obs-city">
                  Site / City Label
                </label>
                <input
                  id="obs-city"
                  className="form-input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Mauna Kea Observatory"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="obs-lat">
                    Latitude (°)
                  </label>
                  <input
                    id="obs-lat"
                    className="form-input mono"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="obs-lon">
                    Longitude (°)
                  </label>
                  <input
                    id="obs-lon"
                    className="form-input mono"
                    value={lonInput}
                    onChange={(e) => setLonInput(e.target.value)}
                  />
                </div>
              </div>

              {error && (
                <p style={{ color: '#f26c6c', fontSize: 12, marginBottom: 10 }}>{error}</p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="secondary-btn" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Apply Location
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
