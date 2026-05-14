import type { OllamaToolDefinition } from '../types/ollama';
import type { LocationSearchArgs } from '../types/tools';
import type { GeoFeatureCollection } from '../types/geo';
import { searchLocations } from '../services/nominatim';

export const TOOLS: OllamaToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'location_search',
      description:
        'Search for places and locations using OpenStreetMap. Use this whenever the user asks about finding, locating, or showing places on a map.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'What to search for, e.g. "ramen restaurants" or "parks"',
          },
          near: {
            type: 'string',
            description: 'Location context, e.g. "Bugis, Singapore" or "Tanjong Pagar"',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results (default 10, max 20)',
          },
        },
        required: ['query', 'near'],
      },
    },
  },
];

export interface ToolCallResult {
  content: string;       // truncated JSON fed back to the model
  geoData?: GeoFeatureCollection; // full data for the map
}

export async function dispatchTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolCallResult> {
  if (name === 'location_search') {
    const { query, near, limit } = args as unknown as LocationSearchArgs;
    const geoData = await searchLocations(query, near, limit);

    // Strip verbose fields before feeding back to model — fewer tokens = faster next generation
    const summary = geoData.features.slice(0, 10).map((f) => ({
      name: f.properties.name,
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
      type: f.properties.type,
    }));

    return { content: JSON.stringify(summary), geoData };
  }

  return { content: JSON.stringify({ error: `Unknown tool: ${name}` }) };
}
