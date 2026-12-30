import React, { useMemo, useState } from 'react';
import { useQuery } from '@apollo/client';
import { ExternalLink, MapPin, Search } from 'lucide-react';
import { GET_NATURAL_EVENTS } from '../../apollo/queries.js';

export default function EonetEventsDrawer() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');

  const { data, loading, error } = useQuery(GET_NATURAL_EVENTS, {
    variables: { limit: 120 },
    pollInterval: 300000,
  });

  const events = data?.naturalEvents || [];

  const categories = useMemo(() => {
    const map = new Map();
    for (const ev of events) {
      for (const cat of ev.categories || []) {
        map.set(cat.id, (map.get(cat.id) || { id: cat.id, title: cat.title, count: 0 }));
        map.get(cat.id).count += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [events]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (
        selectedCategory !== 'all' &&
        !(ev.categories || []).some((c) => c.id === selectedCategory)
      ) {
        return false;
      }
      if (q && !ev.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [events, selectedCategory, search]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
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
          placeholder="Search active wildfires, storms, volcanoes..."
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button
          type="button"
          className={`time-mini-btn${selectedCategory === 'all' ? ' active' : ''}`}
          onClick={() => setSelectedCategory('all')}
        >
          All ({events.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`time-mini-btn${selectedCategory === cat.id ? ' active' : ''}`}
            onClick={() => setSelectedCategory(cat.id)}
          >
            {cat.title} ({cat.count})
          </button>
        ))}
      </div>

      {loading && events.length === 0 && (
        <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Loading NASA EONET natural events...</p>
      )}
      {error && (
        <p style={{ color: 'var(--danger)', fontSize: 12.5 }}>GraphQL error: {error.message}</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.map((ev) => {
          const catTitle = ev.categories?.[0]?.title || 'Natural Event';
          const dateStr = ev.latestDate
            ? new Date(ev.latestDate).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : 'Active';
          const sourceUrl = ev.sources?.[0]?.url || ev.link;

          return (
            <div
              key={ev.id}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--glass-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                  {ev.title}
                </div>
                <span
                  style={{
                    fontSize: 10.5,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {catTitle}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <MapPin size={12} color="#7db4ff" />
                  {typeof ev.latitude === 'number' && typeof ev.longitude === 'number'
                    ? `${ev.latitude.toFixed(2)}°, ${ev.longitude.toFixed(2)}°`
                    : 'No point coordinates'}
                  {' • '}
                  {dateStr}
                  {typeof ev.magnitudeValue === 'number' && ev.magnitudeUnit
                    ? ` • ${ev.magnitudeValue} ${ev.magnitudeUnit}`
                    : ''}
                </span>

                {sourceUrl && (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: 'var(--accent)',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    Source <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </div>
          );
        })}

        {!loading && filtered.length === 0 && (
          <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20, fontSize: 12.5 }}>
            No natural events match the current filter.
          </p>
        )}
      </div>
    </div>
  );
}
