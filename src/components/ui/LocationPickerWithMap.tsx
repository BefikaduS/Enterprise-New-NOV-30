import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SolarIcon } from './SolarIcon';

/**
 * Reusable location selector providing instant 1+ character local auto-suggest,
 * live Nominatim geocoding fallback, a relative landmark description field, and an
 * interactive SVG area map that updates latitude/longitude and directional landmarks on click.
 */
export interface LocationValue {
  address: string;
  city?: string;
  country?: string;
  relativeLocation: string;
  latitude: number | null;
  longitude: number | null;
}

interface AreaPreset {
  id: string;
  label: string;
  address: string;
  city: string;
  country: string;
  relativeLocation: string;
  lat: number;
  lng: number;
  water?: boolean;
  landmarks: Array<{ name: string; dx: number; dy: number; kind: 'landmark' | 'transit' | 'park' | 'water' }>;
}

const AREA_PRESETS: AreaPreset[] = [
  {
    id: 'bole-medhanialem',
    label: 'Bole Medhanialem, Addis Ababa',
    address: 'Cameroon Street, Bole Medhanialem',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '200m east of Bole Medhanialem Cathedral & Edna Mall',
    lat: 8.9974,
    lng: 38.7868,
    landmarks: [
      { name: 'Medhanialem Cathedral', dx: -0.22, dy: -0.14, kind: 'landmark' },
      { name: 'Edna Mall', dx: -0.1, dy: 0.16, kind: 'landmark' },
      { name: 'Friendship Business Center', dx: 0.18, dy: 0.08, kind: 'landmark' },
      { name: 'Bole Brass Junction', dx: 0.28, dy: -0.22, kind: 'transit' },
    ],
  },
  {
    id: 'bole-atlas',
    label: 'Bole Atlas / Cape Verde St, Addis Ababa',
    address: 'Cape Verde Street, Bole Atlas',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '150m south of Atlas Traffic Light, near EU Delegation',
    lat: 9.0052,
    lng: 38.7795,
    landmarks: [
      { name: 'Atlas Junction', dx: -0.16, dy: -0.2, kind: 'transit' },
      { name: 'EU Delegation', dx: 0.18, dy: 0.12, kind: 'landmark' },
      { name: 'Desalegn Hotel Area', dx: -0.24, dy: 0.18, kind: 'landmark' },
      { name: 'Bole Park', dx: 0.26, dy: -0.16, kind: 'park' },
    ],
  },
  {
    id: 'kazanchis',
    label: 'Kazanchis / Nani Building, Addis Ababa',
    address: 'Tito Street, Kazanchis, Kirkos',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '120m north of UNECA Conference Hall & Nani Tower',
    lat: 9.0167,
    lng: 38.7686,
    landmarks: [
      { name: 'UNECA Hall', dx: -0.2, dy: 0.14, kind: 'landmark' },
      { name: 'Nani Building', dx: 0.06, dy: -0.1, kind: 'landmark' },
      { name: 'Menelik II Ave', dx: 0.25, dy: 0.2, kind: 'transit' },
      { name: 'Kazanchis Green', dx: -0.26, dy: -0.2, kind: 'park' },
    ],
  },
  {
    id: 'taitu-sheraton',
    label: 'Taitu Street / Kirkos (Sheraton District), Addis Ababa',
    address: 'Taitu Street, Kirkos Sub-City',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '300m northeast of National Palace & 450m south of Menelik II Square',
    lat: 9.0192,
    lng: 38.7618,
    landmarks: [
      { name: 'National Palace', dx: -0.2, dy: 0.18, kind: 'landmark' },
      { name: 'Menelik II Square', dx: -0.12, dy: -0.26, kind: 'landmark' },
      { name: 'Unity Park', dx: 0.22, dy: -0.06, kind: 'park' },
      { name: 'Hilton Junction', dx: 0.24, dy: 0.22, kind: 'transit' },
    ],
  },
  {
    id: 'piassa',
    label: 'Piassa / Churchill Avenue, Addis Ababa',
    address: 'Churchill Avenue, Piassa, Arada',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '180m south of St. George Cathedral, opposite City Hall',
    lat: 9.0331,
    lng: 38.7501,
    landmarks: [
      { name: 'Addis City Hall', dx: 0.14, dy: 0.14, kind: 'landmark' },
      { name: 'St. George Cathedral', dx: -0.18, dy: -0.2, kind: 'landmark' },
      { name: 'Piassa Square', dx: 0.08, dy: -0.14, kind: 'transit' },
      { name: 'Arada Park', dx: -0.25, dy: 0.22, kind: 'park' },
    ],
  },
  {
    id: 'meskel-square',
    label: 'Meskel Square / Ras Abebe Aregay, Addis Ababa',
    address: 'Ras Abebe Aregay Street, Kirkos',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '250m west of Meskel Square Plaza & Light Rail Station',
    lat: 9.0104,
    lng: 38.7611,
    landmarks: [
      { name: 'Meskel Square', dx: 0.22, dy: -0.08, kind: 'landmark' },
      { name: 'Stadium Station', dx: 0.08, dy: 0.2, kind: 'transit' },
      { name: 'National Theatre', dx: -0.24, dy: -0.14, kind: 'landmark' },
      { name: 'Ambassador Park', dx: -0.12, dy: 0.22, kind: 'park' },
    ],
  },
  {
    id: 'ict-park',
    label: 'Bole Lemi ICT Park, Addis Ababa',
    address: 'ICT Park Boulevard, Bole Lemi',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: 'Inside Ethio ICT Village, 400m north of Ring Road East',
    lat: 8.9585,
    lng: 38.8542,
    landmarks: [
      { name: 'ICT Park Main Gate', dx: -0.2, dy: 0.1, kind: 'transit' },
      { name: 'Tech Innovation Hub', dx: 0.14, dy: -0.12, kind: 'landmark' },
      { name: 'Green Campus Reserve', dx: 0.24, dy: 0.22, kind: 'park' },
    ],
  },
  {
    id: 'lideta',
    label: 'Sudan Street, Lideta, Addis Ababa',
    address: 'Sudan Street, Lideta Sub-City',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '200m east of Mexico Square, adjacent to Financial District',
    lat: 9.0109,
    lng: 38.7429,
    landmarks: [
      { name: 'Mexico Square', dx: -0.22, dy: 0.14, kind: 'transit' },
      { name: 'National Bank', dx: 0.18, dy: -0.14, kind: 'landmark' },
      { name: 'Lideta Plaza', dx: -0.08, dy: -0.22, kind: 'landmark' },
    ],
  },
  {
    id: 'sarbet',
    label: 'Sarbet / Old Airport, Addis Ababa',
    address: 'Africa Union Avenue, Sarbet',
    city: 'Addis Ababa',
    country: 'Ethiopia',
    relativeLocation: '300m south of African Union HQ, near Adams Pavilion',
    lat: 8.9965,
    lng: 38.7385,
    landmarks: [
      { name: 'African Union HQ', dx: 0.1, dy: -0.24, kind: 'landmark' },
      { name: 'Adams Pavilion', dx: -0.18, dy: 0.12, kind: 'landmark' },
      { name: 'Bisrate Gabriel', dx: -0.26, dy: -0.12, kind: 'transit' },
    ],
  },
  {
    id: 'hawassa-lakefront',
    label: 'Lake Hawassa Shoreline, Hawassa',
    address: 'Lake Hawassa Shoreline Boulevard',
    city: 'Hawassa',
    country: 'Ethiopia',
    relativeLocation: '150m west of Amora Gedel Pier along Lake Hawassa Promenade',
    lat: 7.0558,
    lng: 38.4682,
    water: true,
    landmarks: [
      { name: 'Lake Hawassa Pier', dx: 0.2, dy: -0.12, kind: 'water' },
      { name: 'Amora Gedel Park', dx: -0.16, dy: 0.18, kind: 'park' },
      { name: 'Hawassa Piazza', dx: 0.24, dy: 0.2, kind: 'landmark' },
    ],
  },
  {
    id: 'bishoftu-kuriftu',
    label: 'Lake Kuriftu Rim, Bishoftu',
    address: 'Lake Kuriftu Rim Road',
    city: 'Bishoftu',
    country: 'Ethiopia',
    relativeLocation: '100m from Lake Kuriftu Crater Promenade, 2km north of Town Center',
    lat: 8.7782,
    lng: 38.9994,
    water: true,
    landmarks: [
      { name: 'Lake Kuriftu Crater', dx: -0.18, dy: -0.16, kind: 'water' },
      { name: 'Kuriftu Boardwalk', dx: 0.16, dy: -0.06, kind: 'landmark' },
      { name: 'Bishoftu Green Belt', dx: 0.22, dy: 0.2, kind: 'park' },
    ],
  },
  {
    id: 'bahir-dar',
    label: 'Lake Tana Shore, Bahir Dar',
    address: 'Palm Boulevard, Lake Tana Shore',
    city: 'Bahir Dar',
    country: 'Ethiopia',
    relativeLocation: '200m east of Tana Ferry Terminal along Palm Boulevard',
    lat: 11.5936,
    lng: 37.3908,
    water: true,
    landmarks: [
      { name: 'Lake Tana Marina', dx: -0.22, dy: -0.18, kind: 'water' },
      { name: 'Palm Promenade', dx: 0.14, dy: 0.1, kind: 'park' },
      { name: 'Blue Nile Bridge Rd', dx: 0.26, dy: 0.22, kind: 'transit' },
    ],
  },
  {
    id: 'gondar',
    label: 'Fasil Ghebbi Quarter, Gondar',
    address: 'Royal Enclosure Avenue, Gondar',
    city: 'Gondar',
    country: 'Ethiopia',
    relativeLocation: '400m northeast of Fasil Ghebbi Royal Enclosure',
    lat: 12.603,
    lng: 37.4521,
    landmarks: [
      { name: 'Fasil Ghebbi Enclosure', dx: -0.2, dy: 0.14, kind: 'landmark' },
      { name: 'Piassa Gondar', dx: 0.18, dy: 0.18, kind: 'transit' },
      { name: 'Hillside Overlook', dx: 0.22, dy: -0.2, kind: 'park' },
    ],
  },
  {
    id: 'adama',
    label: 'Industrial Corridor Zone B, Adama',
    address: 'Adama-Modjo Express Corridor',
    city: 'Adama',
    country: 'Ethiopia',
    relativeLocation: '350m south of Adama Expressway Exit 2',
    lat: 8.54,
    lng: 39.27,
    landmarks: [
      { name: 'Expressway Exit 2', dx: -0.22, dy: -0.14, kind: 'transit' },
      { name: 'Adama Trade Center', dx: 0.2, dy: 0.12, kind: 'landmark' },
    ],
  },
];

function computeDirectionAndDistance(
  pinX: number,
  pinY: number,
  landmarks: AreaPreset['landmarks']
): string {
  if (!landmarks.length) return '';
  let nearest = landmarks[0];
  let minDist = Infinity;
  for (const lm of landmarks) {
    const lmX = 0.5 + lm.dx;
    const lmY = 0.5 + lm.dy;
    const dist = Math.hypot(pinX - lmX, pinY - lmY);
    if (dist < minDist) {
      minDist = dist;
      nearest = lm;
    }
  }
  const lmX = 0.5 + nearest.dx;
  const lmY = 0.5 + nearest.dy;
  const dx = pinX - lmX;
  const dy = pinY - lmY;
  const meters = Math.max(20, Math.round(minDist * 1400));
  const ns = Math.abs(dy) > 0.04 ? (dy < 0 ? 'N' : 'S') : '';
  const ew = Math.abs(dx) > 0.04 ? (dx > 0 ? 'E' : 'W') : '';
  const dir = ns + ew || 'near';
  return dir === 'near'
    ? `Adjacent to ${nearest.name} (~${meters}m)`
    : `${meters}m ${dir} of ${nearest.name}`;
}

export const LocationPickerWithMap: React.FC<{
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  showCityCountry?: boolean;
  label?: string;
  placeholder?: string;
  compactMap?: boolean;
}> = ({
  value,
  onChange,
  showCityCountry = false,
  label = 'Address / Location *',
  placeholder = 'Start typing street, neighborhood, or landmark (auto-suggests)...',
  compactMap = false,
}) => {
  const [focused, setFocused] = useState(false);
  const [liveSuggestions, setLiveSuggestions] = useState<AreaPreset[]>([]);
  const [zoom, setZoom] = useState(1);
  const [showMap, setShowMap] = useState(true);
  const [pinPos, setPinPos] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const containerRef = useRef<HTMLDivElement>(null);

  const query = value.address.trim().toLowerCase();

  // Instant local suggestions even from 1 character!
  const localMatches = useMemo(() => {
    if (!query) {
      return AREA_PRESETS.slice(0, 6);
    }
    return AREA_PRESETS.filter((p) => {
      const hay = `${p.label} ${p.address} ${p.city} ${p.country} ${p.relativeLocation}`.toLowerCase();
      return hay.includes(query);
    }).slice(0, 6);
  }, [query]);

  // Background Nominatim autocomplete (gracefully falls back to instant localMatches if offline)
  useEffect(() => {
    if (query.length < 2) {
      setLiveSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(value.address)}`,
          { signal: ctrl.signal, headers: { Accept: 'application/json' } }
        );
        if (!res.ok) return;
        const rows = (await res.json()) as Array<{
          place_id: number;
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const mapped: AreaPreset[] = rows.map((r) => {
          const parts = r.display_name.split(',').map((s) => s.trim());
          return {
            id: `osm-${r.place_id}`,
            label: parts.slice(0, 3).join(', '),
            address: parts.slice(0, 2).join(', '),
            city: parts[1] || value.city || 'Addis Ababa',
            country: parts[parts.length - 1] || value.country || 'Ethiopia',
            relativeLocation: parts.length > 2 ? `Near ${parts[2]}` : 'Pinned via area search',
            lat: Number(r.lat),
            lng: Number(r.lon),
            landmarks: [
              { name: parts[1] || 'District Center', dx: -0.15, dy: -0.12, kind: 'landmark' },
              { name: parts[2] || 'Main Arterial Rd', dx: 0.2, dy: 0.16, kind: 'transit' },
            ],
          };
        });
        setLiveSuggestions(mapped);
      } catch {
        // Offline or rate-limited: instant local suggestions still work seamlessly
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, value.address, value.city, value.country]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const allSuggestions = useMemo(() => {
    const seen = new Set(localMatches.map((m) => m.label.toLowerCase()));
    const merged = [...localMatches];
    for (const s of liveSuggestions) {
      if (!seen.has(s.label.toLowerCase())) {
        merged.push(s);
        seen.add(s.label.toLowerCase());
      }
    }
    return merged.slice(0, 7);
  }, [localMatches, liveSuggestions]);

  // Active preset for map rendering based on coordinates or city/address match
  const activePreset = useMemo<AreaPreset>(() => {
    if (value.latitude && value.longitude) {
      let best = AREA_PRESETS[0];
      let bestDist = Infinity;
      for (const p of AREA_PRESETS) {
        const d = Math.hypot(p.lat - value.latitude, p.lng - value.longitude);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (bestDist < 0.35) return best;
    }
    const q = `${value.address} ${value.city || ''}`.toLowerCase();
    const matched = AREA_PRESETS.find(
      (p) => q.includes(p.city.toLowerCase()) || q.includes(p.address.split(',')[0].toLowerCase())
    );
    return matched || AREA_PRESETS[0];
  }, [value.address, value.city, value.latitude, value.longitude]);

  const currentLat = value.latitude ?? activePreset.lat;
  const currentLng = value.longitude ?? activePreset.lng;

  const selectPreset = (p: AreaPreset) => {
    setPinPos({ x: 0.5, y: 0.5 });
    onChange({
      address: p.address,
      city: p.city,
      country: p.country,
      relativeLocation: p.relativeLocation,
      latitude: p.lat,
      longitude: p.lng,
    });
    setFocused(false);
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / rect.height));
    setPinPos({ x: rx, y: ry });
    const span = 0.018 / zoom;
    const nextLat = Number((activePreset.lat + (0.5 - ry) * span).toFixed(5));
    const nextLng = Number((activePreset.lng + (rx - 0.5) * span).toFixed(5));
    const autoRel = computeDirectionAndDistance(rx, ry, activePreset.landmarks);
    onChange({
      ...value,
      address: value.address || activePreset.address,
      city: value.city || activePreset.city,
      country: value.country || activePreset.country,
      relativeLocation: autoRel || value.relativeLocation,
      latitude: nextLat,
      longitude: nextLng,
    });
  };

  return (
    <div ref={containerRef} className="space-y-3.5">
      {showCityCountry && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">City *</label>
            <input
              value={value.city || ''}
              onChange={(e) => onChange({ ...value, city: e.target.value })}
              placeholder="e.g. Addis Ababa"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Country *</label>
            <input
              value={value.country || ''}
              onChange={(e) => onChange({ ...value, country: e.target.value })}
              placeholder="e.g. Ethiopia"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </div>
      )}

      {/* Address / Location with instant Auto-Suggest */}
      <div className="relative">
        <div className="flex items-center justify-between mb-1">
          <label className="block text-xs font-medium text-ink">{label}</label>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="text-[11px] font-medium text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <SolarIcon name="map-point" size={13} />
            {showMap ? 'Hide area map' : 'Show area map'}
          </button>
        </div>
        <div className="relative">
          <SolarIcon
            name="map-point-search"
            size={17}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-accent pointer-events-none"
          />
          <input
            value={value.address}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              onChange({ ...value, address: e.target.value });
              setFocused(true);
            }}
            placeholder={placeholder}
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-elevated border border-line text-sm text-ink focus:outline-none focus:border-accent"
          />
        </div>

        {/* Instant Auto-Suggest Dropdown */}
        {focused && allSuggestions.length > 0 && (
          <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl bg-surface border border-line shadow-xl overflow-hidden max-h-64 overflow-y-auto">
            <div className="px-3 py-1.5 bg-elevated border-b border-line text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
              <span>Instant Location Suggestions</span>
              <span>Click to pin on map</span>
            </div>
            {allSuggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectPreset(s);
                }}
                className="w-full px-3.5 py-2.5 text-left hover:bg-elevated transition-colors flex items-start gap-2.5 border-b border-line/60 last:border-b-0 cursor-pointer"
              >
                <SolarIcon name="map-point" active size={16} className="text-accent mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-ink truncate">{s.label}</div>
                  <div className="text-[11px] text-muted truncate">{s.relativeLocation}</div>
                </div>
                <span className="text-[10px] font-mono text-muted shrink-0 mt-0.5">
                  {s.lat.toFixed(3)}, {s.lng.toFixed(3)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Relative Location Input */}
      <div>
        <label className="block text-xs font-medium text-ink mb-1">
          Relative Location / Landmark Directions
        </label>
        <input
          value={value.relativeLocation}
          onChange={(e) => onChange({ ...value, relativeLocation: e.target.value })}
          placeholder="e.g. 200m east of Edna Mall, opposite Friendship Building"
          className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-xs text-ink focus:outline-none focus:border-accent"
        />
        <p className="text-[11px] text-muted mt-1">
          Click anywhere on the area map below to drop a precise pin and auto-calculate relative landmark directions.
        </p>
      </div>

      {/* Interactive Area Map */}
      {showMap && (
        <div className="rounded-2xl border border-line bg-surface overflow-hidden">
          <div className="px-3.5 py-2 bg-elevated border-b border-line flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-ink font-medium">
              <SolarIcon name="compass" active size={15} className="text-accent" />
              <span>Area Map · {value.city || activePreset.city}</span>
              <span className="font-mono text-muted">
                ({currentLat.toFixed(4)}° N, {currentLng.toFixed(4)}° E)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.3).toFixed(1))))}
                className="w-6 h-6 rounded-md bg-surface border border-line text-ink font-semibold hover:border-accent cursor-pointer"
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.3).toFixed(1))))}
                className="w-6 h-6 rounded-md bg-surface border border-line text-ink font-semibold hover:border-accent cursor-pointer"
                title="Zoom out"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPinPos({ x: 0.5, y: 0.5 });
                }}
                className="px-2 h-6 rounded-md bg-surface border border-line text-[10px] text-muted hover:text-ink cursor-pointer"
              >
                Recenter
              </button>
            </div>
          </div>

          <div
            onClick={handleMapClick}
            role="application"
            aria-label="Interactive area location map. Click to set precise location pin."
            className={`relative w-full overflow-hidden select-none cursor-crosshair bg-canvas ${
              compactMap ? 'h-44' : 'h-56'
            }`}
          >
            {/* Vector Street Grid & District Features */}
            <svg
              viewBox="0 0 600 260"
              preserveAspectRatio="none"
              className="w-full h-full block"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center', transition: 'transform 160ms ease' }}
            >
              {/* City Blocks */}
              <rect width="600" height="260" fill="var(--bg-canvas)" />
              <g opacity="0.55" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1">
                <rect x="24" y="20" width="110" height="65" rx="6" />
                <rect x="155" y="20" width="130" height="65" rx="6" />
                <rect x="308" y="20" width="120" height="65" rx="6" />
                <rect x="450" y="20" width="125" height="65" rx="6" />
                <rect x="24" y="105" width="110" height="72" rx="6" />
                <rect x="155" y="105" width="130" height="72" rx="6" />
                <rect x="308" y="105" width="120" height="72" rx="6" />
                <rect x="450" y="105" width="125" height="72" rx="6" />
                <rect x="24" y="196" width="110" height="46" rx="6" />
                <rect x="155" y="196" width="130" height="46" rx="6" />
                <rect x="308" y="196" width="120" height="46" rx="6" />
                <rect x="450" y="196" width="125" height="46" rx="6" />
              </g>

              {/* Water feature if lakeside preset */}
              {activePreset.water && (
                <path
                  d="M0,0 C90,45 140,120 60,260 L0,260 Z"
                  fill="#426C9C"
                  opacity="0.22"
                />
              )}

              {/* Primary Arterial Roads */}
              <g stroke="var(--border-subtle)" strokeWidth="6" fill="none">
                <line x1="0" y1="95" x2="600" y2="95" />
                <line x1="0" y1="186" x2="600" y2="186" />
                <line x1="145" y1="0" x2="145" y2="260" />
                <line x1="296" y1="0" x2="296" y2="260" />
                <line x1="438" y1="0" x2="438" y2="260" />
              </g>
              <g stroke="var(--accent-primary)" strokeOpacity="0.28" strokeWidth="2.5" strokeDasharray="6 4" fill="none">
                <path d="M 10,235 Q 295,130 590,40" />
              </g>

              {/* Landmarks */}
              {activePreset.landmarks.map((lm) => {
                const lx = (0.5 + lm.dx) * 600;
                const ly = (0.5 + lm.dy) * 260;
                const fill =
                  lm.kind === 'park'
                    ? '#1F7A52'
                    : lm.kind === 'water'
                    ? '#2B5EA7'
                    : lm.kind === 'transit'
                    ? '#B4690E'
                    : '#7A6F67';
                return (
                  <g key={lm.name} transform={`translate(${lx}, ${ly})`}>
                    <circle r="5" fill={fill} opacity="0.9" />
                    <rect
                      x="8"
                      y="-10"
                      width={Math.min(148, lm.name.length * 6.4 + 12)}
                      height="18"
                      rx="5"
                      fill="var(--bg-surface)"
                      stroke="var(--border-subtle)"
                      strokeWidth="1"
                    />
                    <text x="14" y="2" fontSize="9.5" fontWeight="600" fill="var(--text-primary)">
                      {lm.name}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Dropped Location Pin */}
            <div
              style={{
                left: `${pinPos.x * 100}%`,
                top: `${pinPos.y * 100}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-full pointer-events-none transition-all duration-150"
            >
              <div className="flex flex-col items-center">
                <div className="px-2 py-0.5 rounded-md bg-accent text-white text-[10px] font-semibold shadow-md whitespace-nowrap mb-1">
                  {value.address ? value.address.split(',')[0] : 'Pinned Location'}
                </div>
                <div className="w-7 h-7 rounded-full bg-accent text-white flex items-center justify-center shadow-lg border-2 border-white">
                  <SolarIcon name="map-point" active size={15} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

