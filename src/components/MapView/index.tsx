import { useEffect, useRef, useState, useCallback } from 'react';
import DeckGL from '@deck.gl/react';
import { Map } from 'react-map-gl/maplibre';
import { WebMercatorViewport } from '@deck.gl/core';
import type { MapViewState } from 'deck.gl';
import type { StyleSpecification } from 'maplibre-gl';
import type { GeoFeatureCollection, GeoFeature } from '../../types/geo';
import { useLayers } from './useLayers';
import { openUrl } from '@tauri-apps/plugin-opener';
import 'maplibre-gl/dist/maplibre-gl.css';

const MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

const DEFAULT_VIEW_STATE: MapViewState = {
  longitude: 103.8198,
  latitude: 1.3521,
  zoom: 11,
  pitch: 0,
  bearing: 0,
};

interface PopupState {
  feature: GeoFeature;
  x: number;
  y: number;
}

interface Props {
  geoData: GeoFeatureCollection | null;
}

export function MapView({ geoData }: Props) {
  const [viewState, setViewState] = useState<MapViewState>(DEFAULT_VIEW_STATE);
  const [popup, setPopup] = useState<PopupState | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const layers = useLayers(geoData, popup?.feature.id ?? null);

  // Auto-fit viewport whenever new geo results arrive
  useEffect(() => {
    if (!geoData?.features.length || !containerRef.current) return;
    setPopup(null);

    const lons = geoData.features.map((feature) => feature.geometry.coordinates[0]);
    const lats = geoData.features.map((feature) => feature.geometry.coordinates[1]);
    const { clientWidth, clientHeight } = containerRef.current;
    const vp = new WebMercatorViewport({ width: clientWidth, height: clientHeight });
    const fitted = vp.fitBounds(
      [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]],
      { padding: 60 },
    );
    setViewState({
      longitude: fitted.longitude,
      latitude: fitted.latitude,
      zoom: Math.min(fitted.zoom, 15),
      pitch: 0,
      bearing: 0,
    });
  }, [geoData]);

  const handleClick = useCallback(
    (info: { object?: unknown; x: number; y: number }) => {
      if (!info.object) { setPopup(null); return; }
      const clickedFeature = info.object as GeoFeature;
      // Toggle off if clicking the already-selected pin
      if (popup?.feature.id === clickedFeature.id) { setPopup(null); return; }
      const container = containerRef.current;
      if (!container) return;
      const popupW = 270, popupH = 200;
      const x = info.x + popupW > container.clientWidth ? info.x - popupW - 4 : info.x + 12;
      const y = info.y + popupH > container.clientHeight ? info.y - popupH - 4 : info.y - 12;
      setPopup({ feature: clickedFeature, x, y });
    },
    [popup],
  );

  const zoom = (delta: number) =>
    setViewState((currentState) => ({ ...currentState, zoom: Math.min(Math.max(currentState.zoom + delta, 1), 20) }));

  return (
    <div ref={containerRef} style={{ flex: 1, position: 'relative' }}>
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: updatedViewState }) => {
          const nextViewState = updatedViewState as MapViewState;
          setViewState({ ...nextViewState, zoom: Math.max(nextViewState.zoom, 9) }); // prevent zooming out past Singapore
        }}
        controller={true}
        layers={layers}
        onClick={handleClick}
        pickingRadius={16}
        useDevicePixels={0.75}
      >
        <Map mapStyle={MAP_STYLE} />
      </DeckGL>

      {/* Zoom controls */}
      <div style={{
        position: 'absolute', bottom: 24, right: 12, zIndex: 10,
        display: 'flex', flexDirection: 'column', gap: 4,
      }}>
        {[{ label: '+', delta: 1 }, { label: '−', delta: -1 }].map(({ label, delta }) => (
          <button
            key={label}
            onClick={() => zoom(delta)}
            style={{
              width: 32, height: 32,
              background: '#1e2035', border: '1px solid #334155',
              borderRadius: 6, color: '#e2e8f0', fontSize: 18, fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Pin info popup — stays until dismissed, links are clickable */}
      {popup && (
        <div
          style={{
            position: 'absolute',
            left: popup.x,
            top: popup.y,
            zIndex: 20,
            background: '#1e2035',
            border: '1px solid #334155',
            borderRadius: 10,
            padding: '12px 14px',
            width: 264,
            boxShadow: '0 4px 20px rgba(0,0,0,0.55)',
            color: '#e2e8f0',
            fontSize: 13,
            lineHeight: 1.7,
            pointerEvents: 'auto',
          }}
          onClick={(clickEvent) => clickEvent.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#f8fafc' }}>
                {popup.feature.properties.name}
              </div>
              <div style={{ color: '#94a3b8', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {popup.feature.properties.type}
              </div>
            </div>
            <button
              onClick={() => setPopup(null)}
              style={{
                background: 'none', border: 'none', color: '#64748b',
                cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 0 0 8px',
              }}
            >
              ×
            </button>
          </div>

          {popup.feature.properties.address && (
            <div style={{ color: '#cbd5e1', marginBottom: 2 }}>
              📍 {popup.feature.properties.address}
            </div>
          )}
          {popup.feature.properties.openingHours && (
            <div style={{ color: '#cbd5e1', marginBottom: 2 }}>
              🕐 {popup.feature.properties.openingHours}
            </div>
          )}
          {popup.feature.properties.phone && (
            <div style={{ color: '#cbd5e1', marginBottom: 2 }}>
              📞 {popup.feature.properties.phone}
            </div>
          )}

          <button
            onClick={() => {
              const [lon, lat] = popup.feature.geometry.coordinates;
              const searchTerm = popup.feature.properties.address
                ? `${popup.feature.properties.name}, ${popup.feature.properties.address}`
                : `${lat},${lon}`;
              const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchTerm)}`;
              openUrl(url).catch(() => window.open(url, '_blank'));
            }}
            style={{
              marginTop: 8, width: '100%', padding: '6px 10px',
              background: '#1d4ed8', border: 'none', borderRadius: 6,
              color: 'white', fontSize: 12, cursor: 'pointer', fontWeight: 600,
            }}
          >
            Open in Google Maps ↗
          </button>
        </div>
      )}
    </div>
  );
}
