import type { GeoFeature, GeoFeatureCollection } from '../types/geo';

export async function geocodeArea(area: string): Promise<{ lat: number; lon: number } | null> {
  const params = new URLSearchParams({ q: area, format: 'json', limit: '1', addressdetails: '0' });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'Nika-Location-Agent/1.0' },
    });
    if (!res.ok) return null;
    const results = await res.json() as Array<{ lat: string; lon: string }>;
    if (!results.length) return null;
    return { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon) };
  } catch {
    return null;
  }
}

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

  const url = `https://nominatim.openstreetmap.org/search?${params}`;
  console.log('[nominatim] fetching:', url);

  const response = await fetch(url, { headers: { 'User-Agent': 'Nika-Location-Agent/1.0' } });
  console.log('[nominatim] status:', response.status);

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
