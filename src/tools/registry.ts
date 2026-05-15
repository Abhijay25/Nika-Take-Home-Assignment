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
  const queryLower = query.toLowerCase();
  return CUISINE_TERMS.filter((term) => queryLower.includes(term));
}

function extractAmenityTypes(query: string): string[] {
  const queryLower = query.toLowerCase();
  const types: string[] = [];
  if (BAR_TERMS.some((term) => queryLower.includes(term))) types.push('bar', 'pub');
  if (CAFE_TERMS.some((term) => queryLower.includes(term))) types.push('cafe');
  if (RESTAURANT_TERMS.some((term) => queryLower.includes(term))) types.push('restaurant', 'food_court', 'fast_food');
  return types.length ? [...new Set(types)] : ['restaurant', 'bar', 'cafe', 'pub'];
}

function extractFeatures(query: string): OverpassTag[] {
  const queryLower = query.toLowerCase();
  return Object.entries(ACTIVITY_MAP)
    .filter(([keyword]) => queryLower.includes(keyword))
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
      nearbyNames.map((areaName) => geocodeArea(`${areaName}, Singapore`)),
    );

    const allResults = await Promise.allSettled(
      areaCoords.map((coordResult) => {
        const geo = coordResult.status === 'fulfilled' ? coordResult.value : null;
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
      for (const feature of result.features) {
        if (feature.id !== undefined && seenIds.has(feature.id)) continue;
        if (feature.id !== undefined) seenIds.add(feature.id);
        combined.features.push(feature);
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

    const summary = combined.features.slice(0, 15).map((feature) => ({
      name: feature.properties.name,
      type: feature.properties.type,
      address: feature.properties.address ?? 'Singapore',
    }));

    return {
      content: JSON.stringify({ searched_areas: nearbyNames, results: summary }),
      geoData: combined,
    };
  }

  if (name === 'location_search') {
    const { query, near, limit } = args as unknown as LocationSearchArgs;
    const effectiveLimit = Math.min(limit ?? 10, 20);
    const searchArea = near ?? 'Singapore';

    const nearLower = searchArea.toLowerCase().trim();

    // Geocode the area to coordinates; skip for island-wide searches
    let lat: number | null = null;
    let lon: number | null = null;
    if (nearLower !== 'singapore') {
      const geocoded = await geocodeArea(`${searchArea}, Singapore`);
      if (geocoded) { lat = geocoded.lat; lon = geocoded.lon; }
    }

    // Search Overpass by cuisine/amenity/activity tags near the geocoded coordinates
    const geoData = await searchPlaces({
      cuisines: extractCuisines(query),
      amenityTypes: extractAmenityTypes(query),
      features: extractFeatures(query),
      lat,
      lon,
      radiusMeters: 2000,
      limit: effectiveLimit,
    });

    if (!geoData.features.length) {
      return {
        content: JSON.stringify({
          results: [],
          message: `No results found for "${query}" ${nearLower !== 'singapore' ? `near ${searchArea}` : 'in Singapore'}. Try a broader area or different search terms.`,
        }),
      };
    }

    const summary = geoData.features.slice(0, 10).map((feature) => ({
      name: feature.properties.name,
      type: feature.properties.type,
      address: feature.properties.address ?? 'Singapore',
      lat: feature.geometry.coordinates[1],
      lon: feature.geometry.coordinates[0],
    }));

    return { content: JSON.stringify(summary), geoData };
  }

  return { content: JSON.stringify({ error: `Unknown tool: ${name}` }) };
}
