import type { OllamaToolDefinition } from '../types/ollama';
import type { LocationSearchArgs } from '../types/tools';
import type { GeoFeatureCollection } from '../types/geo';
import { geocodeArea } from '../services/nominatim';
import { searchPlaces, findNearbyAreaNames, type OverpassTag } from '../services/overpass';

export const TOOLS: OllamaToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_nearby_areas',
      description:
        'When the user wants more results or asks to expand/widen a search, use this tool. ' +
        'It finds up to 3 adjacent neighbourhoods near the original area, runs the same search in each one, ' +
        'and returns all results combined. Use the same query as the previous location_search.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The same search query as before, e.g. "italian restaurants" or "ramen"',
          },
          near: {
            type: 'string',
            description: 'The original area the user searched in, e.g. "Yew Tee" or "Bugis"',
          },
        },
        required: ['query', 'near'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'location_search',
      description:
        'Search for restaurants, bars, cafes, and points of interest in Singapore using OpenStreetMap. ' +
        'Call this whenever a user asks about finding or locating places. ' +
        'If no specific area is given, use near="Singapore" to search island-wide.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'What to search for, e.g. "italian restaurants", "ramen", "bars with darts", "coffee shops"',
          },
          near: {
            type: 'string',
            description: 'Where to search. Use "Singapore" for island-wide, or a specific area like "Bugis", "Orchard Road", "Bukit Panjang"',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results (default 10)',
          },
        },
        required: ['query', 'near'],
      },
    },
  },
];

// --- Keyword extraction ---

const CUISINE_TERMS = [
  'italian', 'pizza', 'japanese', 'ramen', 'sushi', 'tempura', 'udon', 'soba',
  'chinese', 'dimsum', 'dim sum', 'cantonese', 'szechuan', 'indian', 'korean',
  'thai', 'vietnamese', 'pho', 'western', 'american', 'mexican', 'french',
  'spanish', 'malay', 'halal', 'seafood', 'vegetarian', 'vegan', 'burger',
  'steak', 'bbq', 'barbeque', 'noodle', 'hotpot', 'fondue', 'tapas',
];

const BAR_TERMS = ['bar', 'pub', 'cocktail', 'craft beer', 'brewery', 'whisky', 'wine bar', 'sports bar'];
const CAFE_TERMS = ['cafe', 'café', 'coffee', 'brunch', 'bakery', 'tea', 'dessert'];
const RESTAURANT_TERMS = ['restaurant', 'food', 'eat', 'dining', 'dine', 'lunch', 'dinner', 'cuisine'];

const ACTIVITY_MAP: Record<string, OverpassTag> = {
  'darts': { key: 'sport', value: 'darts' },
  'dart': { key: 'sport', value: 'darts' },
  'billiards': { key: 'sport', value: 'billiards' },
  'pool table': { key: 'sport', value: 'billiards' },
  'snooker': { key: 'sport', value: 'snooker' },
  'karaoke': { key: 'amenity', value: 'karaoke' },
  'live music': { key: 'live_music', value: 'yes' },
  'bowling': { key: 'leisure', value: 'bowling_alley' },
};

function extractCuisines(query: string): string[] {
  const q = query.toLowerCase();
  return CUISINE_TERMS.filter((term) => q.includes(term));
}

function extractAmenityTypes(query: string): string[] {
  const q = query.toLowerCase();
  const types: string[] = [];
  if (BAR_TERMS.some((t) => q.includes(t))) types.push('bar', 'pub');
  if (CAFE_TERMS.some((t) => q.includes(t))) types.push('cafe');
  if (RESTAURANT_TERMS.some((t) => q.includes(t))) types.push('restaurant', 'food_court', 'fast_food');
  return types.length ? [...new Set(types)] : ['restaurant', 'bar', 'cafe', 'pub'];
}

function extractFeatures(query: string): OverpassTag[] {
  const q = query.toLowerCase();
  return Object.entries(ACTIVITY_MAP)
    .filter(([keyword]) => q.includes(keyword))
    .map(([, tag]) => tag);
}

// --- Tool plumbing ---

export interface ToolCallResult {
  content: string;
  geoData?: GeoFeatureCollection;
}

export async function dispatchTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolCallResult> {
  if (name === 'get_nearby_areas') {
    const { query, near } = args as unknown as { query: string; near: string };

    const geocoded = await geocodeArea(`${near}, Singapore`);
    if (!geocoded) {
      return { content: JSON.stringify({ error: `Could not geocode "${near}".` }) };
    }

    const { lat, lon } = geocoded;
    const nearbyNames = await findNearbyAreaNames(lat, lon, near);

    if (!nearbyNames.length) {
      return { content: JSON.stringify({ error: 'No adjacent areas found.' }) };
    }

    const cuisines = extractCuisines(query);
    const amenityTypes = extractAmenityTypes(query);
    const features = extractFeatures(query);

    // Geocode all 3 areas in parallel, then search all 3 in parallel
    // Use allSettled so a single failure (rate limit, network) doesn't abort the whole batch
    const empty: GeoFeatureCollection = { type: 'FeatureCollection', features: [] };

    const areaCoords = await Promise.allSettled(
      nearbyNames.map((n) => geocodeArea(`${n}, Singapore`)),
    );

    const allResults = await Promise.allSettled(
      areaCoords.map((r) => {
        const geo = r.status === 'fulfilled' ? r.value : null;
        return geo
          ? searchPlaces({ cuisines, amenityTypes, features, lat: geo.lat, lon: geo.lon, radiusMeters: 2000, limit: 5 })
          : Promise.resolve(empty);
      }),
    );

    // Merge and deduplicate by OSM node id
    const seenIds = new Set<number>();
    const combined: GeoFeatureCollection = { type: 'FeatureCollection', features: [] };
    for (const settled of allResults) {
      const result = settled.status === 'fulfilled' ? settled.value : empty;
      for (const f of result.features) {
        if (f.id !== undefined && seenIds.has(f.id)) continue;
        if (f.id !== undefined) seenIds.add(f.id);
        combined.features.push(f);
      }
    }

    if (!combined.features.length) {
      return {
        content: JSON.stringify({
          searched_areas: nearbyNames,
          results: [],
          message: `No results found in the nearby areas: ${nearbyNames.join(', ')}.`,
        }),
      };
    }

    const summary = combined.features.slice(0, 15).map((f) => ({
      name: f.properties.name,
      type: f.properties.type,
      address: f.properties.address ?? 'Singapore',
    }));

    return {
      content: JSON.stringify({ searched_areas: nearbyNames, results: summary }),
      geoData: combined,
    };
  }

  if (name === 'location_search') {
    const { query, near, limit } = args as unknown as LocationSearchArgs;
    const effectiveLimit = Math.min(limit ?? 10, 20);
    const nearLower = (near ?? '').toLowerCase().trim();

    // Geocode specific areas; skip for Singapore-wide searches
    let lat: number | null = null;
    let lon: number | null = null;
    if (nearLower && nearLower !== 'singapore') {
      const geocoded = await geocodeArea(`${near}, Singapore`);
      if (geocoded) { lat = geocoded.lat; lon = geocoded.lon; }
    }

    const cuisines = extractCuisines(query);
    const amenityTypes = extractAmenityTypes(query);
    const features = extractFeatures(query);

    console.log('[registry] search params:', { query, near, cuisines, amenityTypes, features, lat, lon });

    const geoData = await searchPlaces({
      cuisines,
      amenityTypes,
      features,
      lat,
      lon,
      radiusMeters: 2000,
      limit: effectiveLimit,
    });

    console.log('[registry] results:', geoData.features.length);

    if (!geoData.features.length) {
      return {
        content: JSON.stringify({
          results: [],
          message: `No results found for "${query}" ${nearLower !== 'singapore' ? `near ${near}` : 'in Singapore'}. Try a broader area or different search terms.`,
        }),
      };
    }

    const summary = geoData.features.slice(0, 10).map((f) => ({
      name: f.properties.name,
      type: f.properties.type,
      address: f.properties.address ?? 'Singapore',
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
    }));

    return { content: JSON.stringify(summary), geoData };
  }

  return { content: JSON.stringify({ error: `Unknown tool: ${name}` }) };
}
