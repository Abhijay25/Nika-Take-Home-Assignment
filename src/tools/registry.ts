import type { OllamaToolDefinition } from '../types/ollama';
import type { LocationSearchArgs } from '../types/tools';
import type { GeoFeatureCollection } from '../types/geo';
import { geocodeArea } from '../services/nominatim';
import { searchPlaces, type OverpassTag } from '../services/overpass';

export const TOOLS: OllamaToolDefinition[] = [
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
      radiusMeters: 5000,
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
