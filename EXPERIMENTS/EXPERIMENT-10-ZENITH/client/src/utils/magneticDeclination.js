import { magvar } from 'magvar';

/**
 * Computes World Magnetic Model (WMM2025) magnetic declination in degrees.
 * Positive = Magnetic North lies East (CW) of True North, so:
 *   TrueAzimuth = MagneticAzimuth + declinationDeg
 */
export function computeMagneticDeclination(latDeg, lonDeg, date = new Date(), altKm = 0) {
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) {
    return 0;
  }
  const lat = Math.max(-89.9, Math.min(89.9, latDeg));
  const lon = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  const alt = Number.isFinite(altKm) ? Math.max(-1, Math.min(850, altKm)) : 0;

  try {
    const decl = magvar(lat, lon, alt, date instanceof Date ? date : new Date());
    return Number.isFinite(decl) ? decl : 0;
  } catch {
    return 0;
  }
}

export function formatMagneticDeclination(declDeg) {
  if (!Number.isFinite(declDeg)) return '0.0°';
  const rounded = Math.abs(declDeg) < 0.05 ? 0 : declDeg;
  if (rounded === 0) return '0.0°';
  const dir = rounded > 0 ? 'E' : 'W';
  return `${Math.abs(rounded).toFixed(1)}°${dir}`;
}
