import type { OllamaMessage, OllamaToolCall } from '../types/ollama';
import type { GeoFeatureCollection } from '../types/geo';
import { streamChat } from './ollama';
import { TOOLS, dispatchTool } from '../tools/registry';

// Kept short intentionally — every token in the system prompt is re-processed on each request
const SYSTEM_PROMPT =
  'You are a location intelligence agent for Nika, helping users discover places in Singapore. ' +
  'When users ask about locations, places, or points of interest, always use the location_search tool. ' +
  'Never guess coordinates. After receiving tool results, give a concise helpful response.';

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
        history.push({ role: 'tool', content: JSON.stringify({ error: String(err) }) });
      }
    }
  }
}
