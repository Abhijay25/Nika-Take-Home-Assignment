import { useMemo } from 'react';
import { ScatterplotLayer } from '@deck.gl/layers';
import type { GeoFeature, GeoFeatureCollection } from '../../types/geo';

export function useLayers(geoData: GeoFeatureCollection | null) {
  return useMemo(() => {
    if (!geoData?.features.length) return [];

    return [
      new ScatterplotLayer<GeoFeature>({
        id: 'locations',
        data: geoData.features,
        getPosition: (f) => f.geometry.coordinates,
        getRadius: 30,
        radiusMinPixels: 5,
        radiusMaxPixels: 12,
        getFillColor: [59, 130, 246, 230],
        getLineColor: [255, 255, 255, 200],
        stroked: true,
        lineWidthMinPixels: 1.5,
        pickable: true,
      }),
    ];
  }, [geoData]);
}
