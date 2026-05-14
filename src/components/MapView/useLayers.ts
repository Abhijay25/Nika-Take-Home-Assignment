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
        getRadius: 80,
        radiusMinPixels: 6,
        radiusMaxPixels: 20,
        getFillColor: [255, 100, 50, 220],
        getLineColor: [255, 255, 255, 255],
        stroked: true,
        lineWidthMinPixels: 2,
        pickable: true,
      }),
    ];
  }, [geoData]);
}
