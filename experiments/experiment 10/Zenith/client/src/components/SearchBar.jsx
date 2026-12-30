import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import CONSTELLATIONS from '../data/constellations.json';
import {
  SOLAR_BODIES,
  computeConstellationHorizontal,
  computeDsoHorizontal,
  computeMinorBodyHorizontal,
  computeStarHorizontal,
  getCompassCardinal,
} from '../utils/astronomy.js';
import { DSOS, MINOR_BODIES, STARS } from '../utils/catalogs.js';

function normCompact(str) {
  return (str || '').toLowerCase().replace(/[\s\-_]+/g, '');
}

export default function SearchBar({
  simDate,
  observer,
  solarBodies,
  jupiterMoons,
  minorBodies,
  issObject,
  onSelectTarget,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    const onDocDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, []);

  const searchableItems = useMemo(() => {
    const items = [];
    if (issObject) {
      items.push({
        id: 'iss:25544',
        kind: 'iss',
        name: 'ISS (International Space Station)',
        aliases: 'iss zarya space station satellite',
        compact: 'isszarya',
        badge: 'Orbital',
        rank: 0,
      });
    }
    for (const b of SOLAR_BODIES) {
      items.push({
        id: `solar:${b.id}`,
        kind: 'solar',
        key: b.id,
        name: b.name,
        aliases: `${b.name} ${b.type}`.toLowerCase(),
        compact: normCompact(b.name),
        badge: b.type,
        rank: 0,
      });
    }
    for (const key of ['io', 'europa', 'ganymede', 'callisto']) {
      const name = key.charAt(0).toUpperCase() + key.slice(1);
      items.push({
        id: `moon:${key}`,
        kind: 'jupitermoon',
        key,
        name,
        aliases: `${name} jupiter galilean moon`.toLowerCase(),
        compact: key,
        badge: 'Galilean Moon (Jupiter)',
        rank: 1,
      });
    }
    for (const c of CONSTELLATIONS) {
      items.push({
        id: `constellation:${c.id}`,
        kind: 'constellation',
        constellation: c,
        name: c.name,
        aliases: `${c.name} ${c.id} constellation`.toLowerCase(),
        compact: normCompact(`${c.name} ${c.id}`),
        badge: `Constellation (${c.id})`,
        rank: 1,
      });
    }
    for (const d of DSOS) {
      const aliasRaw = `${d.desig} ${d.name} ${d.aliases} ${d.typeLabel}`.toLowerCase();
      items.push({
        id: `dso:${d.id}`,
        kind: 'dso',
        dso: d,
        name: d.displayName,
        aliases: aliasRaw,
        compact: normCompact(`${d.desig} ${d.aliases} ${d.name}`),
        badge: `${d.typeLabel}${d.mag !== null ? ` • mag ${d.mag.toFixed(1)}` : ''}`,
        mag: d.mag ?? 14,
        rank: d.isMessier ? 1 : d.isCaldwell ? 2 : d.name ? 2 : 3,
      });
    }
    for (const mb of MINOR_BODIES) {
      items.push({
        id: `minor:${mb.id}`,
        kind: 'minor',
        minor: mb,
        name: mb.name,
        aliases: `${mb.name} ${mb.id} ${mb.typeLabel}`.toLowerCase(),
        compact: normCompact(`${mb.name} ${mb.id}`),
        badge: mb.typeLabel,
        mag: mb.absMag ?? 15,
        rank: mb.typeCode === 'DP' ? 1 : mb.typeCode === 'COM' ? 2 : 3,
      });
    }
    for (const s of STARS) {
      if (!s.name && !s.bayer) continue;
      const displayName = s.name || `${s.bayer} ${s.con || ''}`.trim();
      items.push({
        id: `star:${s.id}`,
        kind: 'star',
        star: s,
        name: displayName,
        aliases: `${s.name || ''} ${s.bayer || ''} ${s.con || ''} hip ${s.id}`.toLowerCase(),
        compact: normCompact(`${s.name || ''} hip${s.id}`),
        badge: `Star • mag ${s.mag.toFixed(2)}`,
        mag: s.mag,
        rank: s.name ? 1 : 3,
      });
    }
    return items;
  }, [Boolean(issObject)]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qc = normCompact(q);
    if (!q) {
      // Quick highlights when focused with empty query
      return searchableItems.slice(0, 12);
    }
    const matches = searchableItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.aliases.includes(q) ||
        (qc.length >= 2 && item.compact.includes(qc))
    );
    matches.sort((a, b) => {
      const aExact = a.name.toLowerCase().startsWith(q) || a.compact.startsWith(qc) ? 0 : 1;
      const bExact = b.name.toLowerCase().startsWith(q) || b.compact.startsWith(qc) ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return (a.mag ?? 0) - (b.mag ?? 0);
    });
    return matches.slice(0, 20);
  }, [query, searchableItems]);

  const handlePick = (item) => {
    let resolved = null;
    if (item.kind === 'iss') {
      resolved = { kind: 'iss', obj: issObject };
    } else if (item.kind === 'solar') {
      const found = solarBodies.find((b) => b.key === item.key);
      if (found) resolved = { kind: 'solar', key: item.key, obj: found };
    } else if (item.kind === 'jupitermoon') {
      const found = (jupiterMoons || []).find((m) => m.key === item.key);
      if (found) resolved = { kind: 'jupitermoon', key: item.key, obj: found };
    } else if (item.kind === 'dso') {
      resolved = {
        kind: 'dso',
        dso: item.dso,
        obj: computeDsoHorizontal(item.dso, simDate, observer),
      };
    } else if (item.kind === 'minor') {
      const live = (minorBodies || []).find((m) => m.key === item.minor.id);
      const obj = live || computeMinorBodyHorizontal(item.minor, simDate, observer);
      resolved = { kind: 'minor', minor: item.minor, obj };
    } else if (item.kind === 'star') {
      resolved = {
        kind: 'star',
        star: item.star,
        obj: computeStarHorizontal(item.star, simDate, observer),
      };
    } else if (item.kind === 'constellation') {
      resolved = {
        kind: 'constellation',
        constellation: item.constellation,
        obj: computeConstellationHorizontal(item.constellation, simDate, observer),
      };
    }

    if (resolved?.obj) {
      onSelectTarget(resolved);
      setQuery(item.name);
      setOpen(false);
    }
  };

  const computeQuickPositionLabel = (item) => {
    if (item.kind === 'iss' && issObject) {
      return `${Math.round(issObject.altitude)}° ${getCompassCardinal(issObject.azimuth)}`;
    }
    if (item.kind === 'solar') {
      const found = solarBodies.find((b) => b.key === item.key);
      if (found) {
        return `${Math.round(found.altitude)}° ${getCompassCardinal(found.azimuth)}`;
      }
    }
    if (item.kind === 'jupitermoon') {
      const found = (jupiterMoons || []).find((m) => m.key === item.key);
      if (found) {
        return `${Math.round(found.altitude)}° ${getCompassCardinal(found.azimuth)}`;
      }
    }
    return item.badge;
  };

  return (
    <div ref={boxRef} className="search-box hud-interactive">
      <div className="search-input-wrap glass-panel">
        <Search size={15} color="#8ba3c4" />
        <input
          className="search-input"
          type="text"
          value={query}
          placeholder="Search 28,000+ stars, M31, Ceres, Halley..."
          aria-label="Search celestial objects"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results.length > 0) {
              handlePick(results[0]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {(query || open) && (
          <button
            type="button"
            className="search-clear-btn"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <div className="search-results glass-panel">
          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              className="search-result-item"
              onClick={() => handlePick(item)}
            >
              <div>
                <div className="search-result-name">{item.name}</div>
                <div className="search-result-meta">{item.badge}</div>
              </div>
              <div className="search-result-meta mono">{computeQuickPositionLabel(item)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
