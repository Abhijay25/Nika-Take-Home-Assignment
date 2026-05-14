import type { GeoFeature, GeoFeatureCollection } from '../types/geo';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'Nika-Location-Agent/1.0';

interface NominatimResult {
  place_id: number;
  display_name: string;
  name: string;
  lat: string;
  lon: string;
  type: string;
  class: string;
}

// Converts an area name to coordinates — used by registry.ts before Overpass searches
export async function geocodeArea(area: string): Promise<{ lat: number; lon: number } | null> {
  const params = new URLSearchParams({ q: area, format: 'json', limit: '1', addressdetails: '0' });
  try {
    const res = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (!res.ok) return null;
    const results = await res.json() as Array<{ lat: string; lon: string }>;
    if (!results.length) return null;
    return { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon) };
  } catch {
    return null;
  }
}

// Searches Nominatim for places matching a free-text query near an area
export async function searchLocations(
  query: string,
  near: string,
  limit = 10,
): Promise<GeoFeatureCollection> {
  // addressdetails:1 includes the full address string in display_name
  const params = new URLSearchParams({
    q: `${query} near ${near}, Singapore`,
    format: 'json',
    limit: String(Math.min(limit, 20)),
    addressdetails: '1',
  });

  const response = await fetch(`${NOMINATIM_URL}?${params}`, {
    headers: { 'User-Agent': USER_AGENT },
  });

  if (!response.ok) {
    throw new Error(`Nominatim ${response.status}: search request failed`);
  }

  const results = await response.json() as NominatimResult[];

  // Convert each Nominatim result to a GeoJSON Point feature
  const features: GeoFeature[] = results.map((result) => ({
    id: result.place_id,
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [parseFloat(result.lon), parseFloat(result.lat)],
    },
    properties: {
      // Nominatim sometimes returns an empty name — fall back to the first part of display_name
      name: result.name || result.display_name.split(',')[0].trim(),
      type: result.type,
      displayName: result.display_name,
      address: result.display_name,
    },
  }));

  return { type: 'FeatureCollection', features };
}
