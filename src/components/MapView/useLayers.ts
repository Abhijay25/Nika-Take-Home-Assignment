import { useMemo } from 'react';
import { IconLayer } from '@deck.gl/layers';
import type { GeoFeature, GeoFeatureCollection } from '../../types/geo';

const PIN_W = 28;
const PIN_H = 38;

// Google Maps-style teardrop pin (red body, white inner circle)
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${PIN_W}" height="${PIN_H}" viewBox="0 0 ${PIN_W} ${PIN_H}">
  <path d="M14 0C6.27 0 0 6.27 0 14c0 9.8 14 24 14 24S28 23.8 28 14C28 6.27 21.73 0 14 0z" fill="%23ea4335" stroke="white" stroke-width="1.2"/>
  <circle cx="14" cy="13.5" r="5.5" fill="white" opacity="0.92"/>
</svg>`;

const ICON_ATLAS = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PIN_SVG)}`;
const ICON_MAPPING = {
  pin: { x: 0, y: 0, width: PIN_W, height: PIN_H, anchorX: PIN_W / 2, anchorY: PIN_H },
};

export function useLayers(geoData: GeoFeatureCollection | null, selectedId: number | null) {
  return useMemo(() => {
    if (!geoData?.features.length) return [];

    return [
      new IconLayer<GeoFeature>({
        id: 'pins',
        data: geoData.features,
        getPosition: (feature) => feature.geometry.coordinates,
        getIcon: () => 'pin',
        getSize: (feature) => (feature.id === selectedId ? 44 : 34),
        iconAtlas: ICON_ATLAS,
        iconMapping: ICON_MAPPING,
        pickable: true,
        updateTriggers: { getSize: selectedId },
      }),
    ];
  }, [geoData, selectedId]);
}
