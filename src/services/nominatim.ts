import type { GeoFeature, GeoFeatureCollection } from '../types/geo';

interface NominatimResult {
  place_id: number;
  display_name: string;
  name: string;
  lat: string;
  lon: string;
  type: string;
  class: string;
}

export async function searchLocations(
  query: string,
  near: string,
  limit = 10,
): Promise<GeoFeatureCollection> {
  const params = new URLSearchParams({
    q: `${query} near ${near}`,
    format: 'json',
    limit: String(Math.min(limit, 20)),
    addressdetails: '0',
  });

  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { 'User-Agent': 'Nika-Location-Agent/1.0' } },
  );

  if (!response.ok) {
    throw new Error(`Nominatim ${response.status}: geocoding request failed`);
  }

  const results = (await response.json()) as NominatimResult[];

  const features: GeoFeature[] = results.map((r) => ({
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [parseFloat(r.lon), parseFloat(r.lat)],
    },
    properties: {
      name: r.name || r.display_name.split(',')[0].trim(),
      type: r.type,
      displayName: r.display_name,
    },
  }));

  return { type: 'FeatureCollection', features };
}
