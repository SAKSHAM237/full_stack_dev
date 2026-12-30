import React, { useMemo, useState } from 'react';
import { useQuery } from '@apollo/client';
import { ExternalLink, Search } from 'lucide-react';
import { GET_NEAR_EARTH_OBJECTS } from '../../apollo/queries.js';

export default function NeoRadarDrawer() {
  const [hazardousOnly, setHazardousOnly] = useState(false);
  const [search, setSearch] = useState('');

  const { data, loading, error } = useQuery(GET_NEAR_EARTH_OBJECTS, {
    variables: { hazardousOnly: false, limit: 150 },
    pollInterval: 300000,
  });

  const allNeos = data?.nearEarthObjects || [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allNeos.filter((neo) => {
      if (hazardousOnly && !neo.isPotentiallyHazardous) return false;
      if (q && !neo.name.toLowerCase().includes(q) && !neo.neoId.includes(q)) return false;
      return true;
    });
  }, [allNeos, hazardousOnly, search]);

  const hazardCount = useMemo(
    () => allNeos.filter((n) => n.isPotentiallyHazardous).length,
    [allNeos]
  );

  const closestLd = useMemo(() => {
    let min = null;
    for (const n of allNeos) {
      if (typeof n.missDistanceLunar === 'number') {
        min = min === null ? n.missDistanceLunar : Math.min(min, n.missDistanceLunar);
      }
    }
    return min;
  }, [allNeos]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="stat-row">
        <div className="stat-tile">
          <div className="info-cell-label">Tracked NEOs</div>
          <div className="info-cell-value">{allNeos.length}</div>
        </div>
        <div className="stat-tile">
          <div className="info-cell-label">Hazardous</div>
          <div className="info-cell-value" style={{ color: hazardCount > 0 ? '#ffb4b4' : undefined }}>
            {hazardCount}
          </div>
        </div>
        <div className="stat-tile">
          <div className="info-cell-label">Closest Pass</div>
          <div className="info-cell-value">
            {closestLd !== null ? `${closestLd.toFixed(2)} LD` : '—'}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div
          style={{
            flex: 1,
            minWidth: 170,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 34,
            padding: '0 10px',
            borderRadius: 8,
            border: '1px solid var(--glass-border)',
            background: 'rgba(4, 8, 15, 0.72)',
          }}
        >
          <Search size={14} color="#6d819e" />
          <input
            className="search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter asteroid name or ID..."
          />
        </div>

        <button
          type="button"
          className={`time-mini-btn${hazardousOnly ? ' active' : ''}`}
          style={{ height: 34, padding: '0 12px' }}
          onClick={() => setHazardousOnly((h) => !h)}
        >
          Potentially Hazardous Only
        </button>
      </div>

      {loading && allNeos.length === 0 && (
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Querying MongoDB NEO radar...</p>
      )}
      {error && (
        <p style={{ color: 'var(--danger)', fontSize: 12.5 }}>GraphQL error: {error.message}</p>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Object</th>
              <th>Diameter</th>
              <th>Velocity</th>
              <th>Miss Dist</th>
              <th>Approach</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((neo) => {
              const dMin = neo.estimatedDiameterMinM;
              const dMax = neo.estimatedDiameterMaxM;
              const diameterText =
                typeof dMin === 'number' && typeof dMax === 'number'
                  ? `${Math.round(dMin)}–${Math.round(dMax)} m`
                  : '—';

              return (
                <tr key={neo.id}>
                  <td>
                    <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                      {neo.name}
                    </div>
                    {neo.nasaJplUrl && (
                      <a
                        href={neo.nasaJplUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 10.5,
                          color: 'var(--accent)',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        JPL <ExternalLink size={10} />
                      </a>
                    )}
                  </td>
                  <td className="mono" style={{ fontSize: 11.5 }}>{diameterText}</td>
                  <td className="mono" style={{ fontSize: 11.5 }}>
                    {typeof neo.relativeVelocityKmh === 'number'
                      ? `${Math.round(neo.relativeVelocityKmh).toLocaleString()} km/h`
                      : '—'}
                  </td>
                  <td className="mono" style={{ fontSize: 11.5 }}>
                    {typeof neo.missDistanceLunar === 'number'
                      ? `${neo.missDistanceLunar.toFixed(2)} LD`
                      : '—'}
                  </td>
                  <td className="mono" style={{ fontSize: 11.5 }}>{neo.closeApproachDate}</td>
                  <td>
                    {neo.isPotentiallyHazardous ? (
                      <span className="badge-hazard">Potentially Hazardous</span>
                    ) : (
                      <span className="badge-safe">Nominal</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                  No near-Earth objects match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
