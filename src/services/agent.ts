import type { OllamaMessage, OllamaToolCall } from '../types/ollama';
import type { GeoFeatureCollection } from '../types/geo';
import { streamChat } from './ollama';
import { TOOLS, dispatchTool } from '../tools/registry';

// Kept short intentionally — every token in the system prompt is re-processed on each request
const SYSTEM_PROMPT =
  'You are a location intelligence agent for Nika, helping users discover places in Singapore. ' +
  'ONLY recommend places that appear in tool results. NEVER invent, guess, or recall places from memory — if the tool returns no results or an error, say so and stop. ' +
  'When users ask about places, food, bars, cafes, or activities, ALWAYS call location_search. ' +
  'If no specific area is mentioned, use near="Singapore" to search island-wide. ' +
  'When users ask for more results, to expand or widen a search, or want nearby options, call get_nearby_areas using the MOST RECENT search query and area — not any earlier ones in the conversation. ' +
  'After returning results, briefly summarise what was found. Suggest narrowing by neighbourhood if the search was island-wide.';

export interface AgentCallbacks {
  onToken: (token: string) => void;
  onGeoData: (data: GeoFeatureCollection) => void;
  onToolCall: (toolName: string) => void;
}

export async function runAgentLoop(
  userMessages: OllamaMessage[],
  callbacks: AgentCallbacks,
): Promise<void> {
  const history: OllamaMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...userMessages,
  ];

  // Limit to 3 tool-call iterations to avoid infinite loops on misbehaving models
  for (let iteration = 0; iteration < 3; iteration++) {
    let assistantContent = '';
    const pendingToolCalls: OllamaToolCall[] = [];

    for await (const chunk of streamChat(history, TOOLS)) {
      if (chunk.message.content) {
        assistantContent += chunk.message.content;
        callbacks.onToken(chunk.message.content);
      }
      if (chunk.message.tool_calls?.length) {
        pendingToolCalls.push(...chunk.message.tool_calls);
      }
    }

    history.push({
      role: 'assistant',
      content: assistantContent,
      ...(pendingToolCalls.length ? { tool_calls: pendingToolCalls } : {}),
    });

    // No tool calls means the model gave a final text answer — we're done
    if (!pendingToolCalls.length) return;

    // Execute each tool and feed results back into history
    for (const call of pendingToolCalls) {
      console.log('[agent] tool call:', call.function.name, call.function.arguments);
      callbacks.onToolCall(call.function.name);
      try {
        const result = await dispatchTool(call.function.name, call.function.arguments);
        console.log('[agent] tool result:', result.content);
        if (result.geoData) callbacks.onGeoData(result.geoData);
        history.push({ role: 'tool', content: result.content });
      } catch (err) {
        console.error('[agent] tool error:', err);
        history.push({
          role: 'tool',
          content: JSON.stringify({
            error: String(err),
            instruction: 'The tool failed. Do not suggest any places from memory. Tell the user the search could not be completed and ask them to try again.',
          }),
        });
      }
    }
  }
}
