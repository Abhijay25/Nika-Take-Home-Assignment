import type { GeoFeature, GeoFeatureCollection } from '../types/geo';

const OVERPASS_URL = 'https://overpass.kumi.systems/api/interpreter';
// Singapore's bounding box: south,west,north,east
const SG_BOUNDS = '1.1495,103.5940,1.4784,104.0945';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassTag {
  key: string;
  value: string;
}

export interface SearchParams {
  cuisines: string[];
  amenityTypes: string[];
  features: OverpassTag[];
  lat: number | null;
  lon: number | null;
  radiusMeters: number;
  limit: number;
}

function sanitize(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBounds(lat: number | null, lon: number | null, radius: number): string {
  return lat !== null && lon !== null
    ? `(around:${radius},${lat},${lon})`
    : `(${SG_BOUNDS})`;
}

function buildAddress(tags: Record<string, string>): string | undefined {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:neighbourhood'] ?? tags['addr:suburb'],
    tags['addr:city'],
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : (tags['addr:full'] ?? undefined);
}

async function runQuery(ql: string): Promise<OverpassElement[]> {
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(ql)}`,
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const data = await res.json() as { elements: OverpassElement[] };
  return data.elements;
}

function elementsToGeoJSON(elements: OverpassElement[], limit: number): GeoFeatureCollection {
  const seen = new Set<number>();
  const features: GeoFeature[] = [];

  for (const el of elements) {
    if (seen.has(el.id)) continue;
    seen.add(el.id);

    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat === undefined || lon === undefined) continue;

    const tags = el.tags ?? {};
    if (!tags['name']?.trim()) continue; // skip unnamed/useless entries
    // Normalise semicolon-separated OSM tags (e.g. "chinese;indian;western") to 2 items max
    const cleanTag = (raw: string | undefined) =>
      raw?.split(';').map((s) => s.trim()).filter(Boolean).slice(0, 2).join(', ');
    const cuisine = cleanTag(tags['cuisine']);
    const amenity = tags['amenity']?.replace(/_/g, ' ');
    const typeLabel = [cuisine, amenity].filter(Boolean).join(' · ') || 'place';

    features.push({
      id: el.id,
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        name: tags['name'] ?? 'Unnamed',
        type: typeLabel,
        displayName: tags['name'] ?? 'Unnamed',
        address: buildAddress(tags),
        phone: tags['phone'] ?? tags['contact:phone'],
        website: tags['website'] ?? tags['contact:website'],
        openingHours: tags['opening_hours'],
      },
    });

    if (features.length >= limit) break;
  }

  return { type: 'FeatureCollection', features };
}

export async function searchPlaces(params: SearchParams): Promise<GeoFeatureCollection> {
  const bounds = buildBounds(params.lat, params.lon, params.radiusMeters);
  const amenities = params.amenityTypes.length
    ? params.amenityTypes.join('|')
    : 'restaurant|bar|cafe|pub|food_court|fast_food';

  const nodeBlocks: string[] = [];

  if (params.cuisines.length > 0) {
    for (const cuisine of params.cuisines) {
      let block = `node["amenity"~"${amenities}"]["cuisine"~"${sanitize(cuisine)}",i]`;
      for (const f of params.features) {
        block += `["${f.key}"~"${sanitize(f.value)}",i]`;
      }
      block += `${bounds};`;
      nodeBlocks.push(block);
    }
  } else if (params.features.length > 0) {
    let block = `node["amenity"~"${amenities}"]`;
    for (const f of params.features) {
      block += `["${f.key}"~"${sanitize(f.value)}",i]`;
    }
    block += `${bounds};`;
    nodeBlocks.push(block);
  } else {
    nodeBlocks.push(`node["amenity"~"${amenities}"]${bounds};`);
  }

  const ql = `[out:json][timeout:20];\n(\n${nodeBlocks.join('\n')}\n);\nout body ${params.limit * 3};`;

  let elements = await runQuery(ql);

  // If strict multi-trait query returned nothing, relax features and retry
  if (elements.length === 0 && params.features.length > 0) {
    const relaxed = `[out:json][timeout:20];\n(\n${
      params.cuisines.length > 0
        ? params.cuisines.map(c => `node["amenity"~"${amenities}"]["cuisine"~"${sanitize(c)}",i]${bounds};`).join('\n')
        : `node["amenity"~"${amenities}"]${bounds};`
    }\n);\nout body ${params.limit * 3};`;
    elements = await runQuery(relaxed);
  }

  return elementsToGeoJSON(elements, params.limit);
}

// Returns up to `count` nearby suburb/neighbourhood names, sorted by distance from the given point
export async function findNearbyAreaNames(
  lat: number,
  lon: number,
  excludeName: string,
  count = 3,
): Promise<string[]> {
  const ql = `[out:json][timeout:15];
node["place"~"suburb|neighbourhood|quarter|town|village"](around:8000,${lat},${lon});
out body ${count * 4};`;

  const elements = await runQuery(ql);

  interface PlaceNode { name: string; dist: number }
  const seen = new Set<string>();
  const places: PlaceNode[] = [];

  for (const el of elements) {
    const name = el.tags?.['name'];
    if (!name || seen.has(name) || name.toLowerCase() === excludeName.toLowerCase()) continue;
    seen.add(name);
    const elLat = el.lat ?? el.center?.lat ?? lat;
    const elLon = el.lon ?? el.center?.lon ?? lon;
    const dist = Math.sqrt((elLat - lat) ** 2 + (elLon - lon) ** 2);
    places.push({ name, dist });
  }

  return places
    .sort((a, b) => a.dist - b.dist)
    .slice(0, count)
    .map((p) => p.name);
}
