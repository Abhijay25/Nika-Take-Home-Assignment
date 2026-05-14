export interface GeoFeatureProperties {
  name: string;
  type: string;
  displayName: string;
  address?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
}

export interface GeoFeature {
  id?: number;
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lon, lat]
  };
  properties: GeoFeatureProperties;
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}
