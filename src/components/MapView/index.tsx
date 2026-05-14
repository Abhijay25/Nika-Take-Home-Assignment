import { useEffect, useRef, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { Map } from 'react-map-gl/maplibre';
import { WebMercatorViewport } from '@deck.gl/core';
import type { MapViewState, PickingInfo } from 'deck.gl';
import type { StyleSpecification } from 'maplibre-gl';
import type { GeoFeatureCollection, GeoFeature } from '../../types/geo';
import { useLayers } from './useLayers';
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

interface Props {
  geoData: GeoFeatureCollection | null;
}

export function MapView({ geoData }: Props) {
  const [viewState, setViewState] = useState<MapViewState>(DEFAULT_VIEW_STATE);
  const containerRef = useRef<HTMLDivElement>(null);
  const layers = useLayers(geoData);

  // Auto-fit viewport whenever new geo results arrive
  useEffect(() => {
    if (!geoData?.features.length || !containerRef.current) return;

    const lons = geoData.features.map((f) => f.geometry.coordinates[0]);
    const lats = geoData.features.map((f) => f.geometry.coordinates[1]);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);

    const { clientWidth, clientHeight } = containerRef.current;

    const vp = new WebMercatorViewport({ width: clientWidth, height: clientHeight });
    const fitted = vp.fitBounds([[minLon, minLat], [maxLon, maxLat]], { padding: 60 });

    setViewState({
      longitude: fitted.longitude,
      latitude: fitted.latitude,
      zoom: Math.min(fitted.zoom, 15),
      pitch: 0,
      bearing: 0,
    });
  }, [geoData]);

  function getTooltip({ object }: PickingInfo) {
    if (!object) return null;
    const feature = object as GeoFeature;
    return {
      html: `<strong>${feature.properties.name}</strong><br/><span style="opacity:0.7">${feature.properties.type}</span>`,
      style: {
        background: '#1a1a2e',
        color: '#e0e0e0',
        borderRadius: '6px',
        padding: '8px 12px',
        fontSize: '13px',
        border: '1px solid #333',
      },
    };
  }

  return (
    <div ref={containerRef} style={{ flex: 1, position: 'relative' }}>
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: vs }) => setViewState(vs as MapViewState)}
        controller={true}
        layers={layers}
        getTooltip={getTooltip}
      >
        <Map mapStyle={MAP_STYLE} />
      </DeckGL>
    </div>
  );
}
