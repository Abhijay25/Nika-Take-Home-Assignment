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

// Escapes special regex characters so tag values can be safely embedded in Overpass QL
function sanitize(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Returns a radius filter around a point, or Singapore's full bounding box if no coords given
function buildBounds(lat: number | null, lon: number | null, radius: number): string {
  return lat !== null && lon !== null
    ? `(around:${radius},${lat},${lon})`
    : `(${SG_BOUNDS})`;
}

// Assembles individual OSM address tags into a single readable string
function buildAddress(tags: Record<string, string>): string | undefined {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:neighbourhood'] ?? tags['addr:suburb'],
    tags['addr:city'],
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : (tags['addr:full'] ?? undefined);
}

// Sends an Overpass QL query and returns the raw elements array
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

// Converts raw Overpass elements to GeoJSON, deduplicating and skipping unnamed entries
function elementsToGeoJSON(elements: OverpassElement[], limit: number): GeoFeatureCollection {
  const seen = new Set<number>();
  const features: GeoFeature[] = [];

  for (const element of elements) {
    if (seen.has(element.id)) continue;
    seen.add(element.id);

    const lat = element.lat ?? element.center?.lat;
    const lon = element.lon ?? element.center?.lon;
    if (lat === undefined || lon === undefined) continue;

    const tags = element.tags ?? {};
    if (!tags['name']?.trim()) continue; // skip unnamed/useless entries
    // Normalise semicolon-separated OSM tags (e.g. "chinese;indian;western") to 2 items max
    const cleanTag = (raw: string | undefined) =>
      raw?.split(';').map((segment) => segment.trim()).filter(Boolean).slice(0, 2).join(', ');
    const cuisine = cleanTag(tags['cuisine']);
    const amenity = tags['amenity']?.replace(/_/g, ' ');
    const typeLabel = [cuisine, amenity].filter(Boolean).join(' · ') || 'place';

    features.push({
      id: element.id,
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

// Searches for POIs by cuisine, amenity type, and activity tags — used by get_nearby_areas
export async function searchPlaces(params: SearchParams): Promise<GeoFeatureCollection> {
  const bounds = buildBounds(params.lat, params.lon, params.radiusMeters);
  const amenities = params.amenityTypes.length
    ? params.amenityTypes.join('|')
    : 'restaurant|bar|cafe|pub|food_court|fast_food';

  // Build one query block per cuisine so each gets its own amenity+cuisine filter
  const nodeBlocks: string[] = [];

  if (params.cuisines.length > 0) {
    for (const cuisine of params.cuisines) {
      let block = `node["amenity"~"${amenities}"]["cuisine"~"${sanitize(cuisine)}",i]`;
      for (const activityTag of params.features) {
        block += `["${activityTag.key}"~"${sanitize(activityTag.value)}",i]`;
      }
      block += `${bounds};`;
      nodeBlocks.push(block);
    }
  } else if (params.features.length > 0) {
    let block = `node["amenity"~"${amenities}"]`;
    for (const activityTag of params.features) {
      block += `["${activityTag.key}"~"${sanitize(activityTag.value)}",i]`;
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
        ? params.cuisines.map(cuisine => `node["amenity"~"${amenities}"]["cuisine"~"${sanitize(cuisine)}",i]${bounds};`).join('\n')
        : `node["amenity"~"${amenities}"]${bounds};`
    }\n);\nout body ${params.limit * 3};`;
    elements = await runQuery(relaxed);
  }

  return elementsToGeoJSON(elements, params.limit);
}

// Static Singapore planning areas / neighbourhoods with approximate centroids.
// Using static data avoids Overpass rate-limit / timeout issues for this lookup.
const SG_AREAS: Array<{ name: string; lat: number; lon: number }> = [
  { name: 'Admiralty', lat: 1.4400, lon: 103.8010 },
  { name: 'Alexandra', lat: 1.2890, lon: 103.8010 },
  { name: 'Aljunied', lat: 1.3160, lon: 103.8860 },
  { name: 'Ang Mo Kio', lat: 1.3700, lon: 103.8450 },
  { name: 'Balestier', lat: 1.3230, lon: 103.8480 },
  { name: 'Bedok', lat: 1.3240, lon: 103.9300 },
  { name: 'Bendemeer', lat: 1.3230, lon: 103.8620 },
  { name: 'Bishan', lat: 1.3500, lon: 103.8480 },
  { name: 'Boon Lay', lat: 1.3390, lon: 103.7060 },
  { name: 'Bras Basah', lat: 1.2980, lon: 103.8530 },
  { name: 'Buangkok', lat: 1.3830, lon: 103.8920 },
  { name: 'Bugis', lat: 1.3009, lon: 103.8550 },
  { name: 'Bukit Batok', lat: 1.3490, lon: 103.7490 },
  { name: 'Bukit Panjang', lat: 1.3774, lon: 103.7719 },
  { name: 'Bukit Timah', lat: 1.3290, lon: 103.7760 },
  { name: 'Buona Vista', lat: 1.3060, lon: 103.7900 },
  { name: 'Changi', lat: 1.3590, lon: 103.9890 },
  { name: 'Chinatown', lat: 1.2820, lon: 103.8430 },
  { name: 'Choa Chu Kang', lat: 1.3840, lon: 103.7470 },
  { name: 'Clementi', lat: 1.3150, lon: 103.7650 },
  { name: 'Dempsey', lat: 1.3060, lon: 103.8090 },
  { name: 'Dover', lat: 1.3060, lon: 103.7780 },
  { name: 'East Coast', lat: 1.3010, lon: 103.9120 },
  { name: 'Farrer Park', lat: 1.3130, lon: 103.8560 },
  { name: 'Geylang', lat: 1.3171, lon: 103.8930 },
  { name: 'Ghim Moh', lat: 1.3110, lon: 103.7840 },
  { name: 'Harbourfront', lat: 1.2650, lon: 103.8220 },
  { name: 'Hillview', lat: 1.3620, lon: 103.7670 },
  { name: 'Holland Village', lat: 1.3130, lon: 103.7960 },
  { name: 'Hougang', lat: 1.3610, lon: 103.8920 },
  { name: 'Jurong East', lat: 1.3330, lon: 103.7420 },
  { name: 'Jurong West', lat: 1.3440, lon: 103.7070 },
  { name: 'Kallang', lat: 1.3110, lon: 103.8720 },
  { name: 'Katong', lat: 1.3050, lon: 103.8930 },
  { name: 'Kovan', lat: 1.3590, lon: 103.8820 },
  { name: 'Labrador', lat: 1.2720, lon: 103.8020 },
  { name: 'Lavender', lat: 1.3090, lon: 103.8660 },
  { name: 'Lentor', lat: 1.3850, lon: 103.8370 },
  { name: 'Lim Chu Kang', lat: 1.4350, lon: 103.7280 },
  { name: 'Little India', lat: 1.3070, lon: 103.8510 },
  { name: 'Macpherson', lat: 1.3270, lon: 103.8870 },
  { name: 'Mandai', lat: 1.4060, lon: 103.8050 },
  { name: 'Marine Parade', lat: 1.3020, lon: 103.9020 },
  { name: 'Marymount', lat: 1.3560, lon: 103.8300 },
  { name: 'Newton', lat: 1.3140, lon: 103.8390 },
  { name: 'Novena', lat: 1.3200, lon: 103.8440 },
  { name: 'Orchard', lat: 1.3040, lon: 103.8320 },
  { name: 'Outram', lat: 1.2800, lon: 103.8390 },
  { name: 'Pasir Panjang', lat: 1.2830, lon: 103.7800 },
  { name: 'Pasir Ris', lat: 1.3730, lon: 103.9490 },
  { name: 'Paya Lebar', lat: 1.3180, lon: 103.8920 },
  { name: 'Pioneer', lat: 1.3210, lon: 103.6920 },
  { name: 'Potong Pasir', lat: 1.3320, lon: 103.8680 },
  { name: 'Punggol', lat: 1.4040, lon: 103.9020 },
  { name: 'Queenstown', lat: 1.2940, lon: 103.8060 },
  { name: 'Redhill', lat: 1.2920, lon: 103.8190 },
  { name: 'River Valley', lat: 1.2940, lon: 103.8320 },
  { name: 'Sembawang', lat: 1.4490, lon: 103.8190 },
  { name: 'Sengkang', lat: 1.3910, lon: 103.8950 },
  { name: 'Sentosa', lat: 1.2490, lon: 103.8270 },
  { name: 'Serangoon', lat: 1.3502, lon: 103.8741 },
  { name: 'Simei', lat: 1.3400, lon: 103.9530 },
  { name: 'Stevens', lat: 1.3150, lon: 103.8230 },
  { name: 'Tampines', lat: 1.3520, lon: 103.9440 },
  { name: 'Tanglin', lat: 1.3060, lon: 103.8160 },
  { name: 'Tanjong Pagar', lat: 1.2760, lon: 103.8440 },
  { name: 'Tengah', lat: 1.3740, lon: 103.7260 },
  { name: 'Thomson', lat: 1.3460, lon: 103.8320 },
  { name: 'Toa Payoh', lat: 1.3340, lon: 103.8470 },
  { name: 'Tuas', lat: 1.3110, lon: 103.6430 },
  { name: 'Upper Thomson', lat: 1.3690, lon: 103.8270 },
  { name: 'Woodlands', lat: 1.4370, lon: 103.7860 },
  { name: 'Woodleigh', lat: 1.3360, lon: 103.8680 },
  { name: 'Yew Tee', lat: 1.3972, lon: 103.7469 },
  { name: 'Yishun', lat: 1.4290, lon: 103.8350 },
];

// Returns up to `count` nearby area names from the static list, sorted by distance.
export function findNearbyAreaNames(
  lat: number,
  lon: number,
  excludeName: string,
  count = 3,
): Promise<string[]> {
  const excludeLower = excludeName.toLowerCase();
  const results = SG_AREAS
    .filter((area) => area.name.toLowerCase() !== excludeLower)
    .map((area) => ({
      name: area.name,
      dist: Math.sqrt((area.lat - lat) ** 2 + (area.lon - lon) ** 2),
    }))
    .sort((areaA, areaB) => areaA.dist - areaB.dist)
    .slice(0, count)
    .map((area) => area.name);
  return Promise.resolve(results);
}
