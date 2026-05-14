import { config } from '../config';
import type {
  OllamaChatChunk,
  OllamaChatRequest,
  OllamaMessage,
  OllamaOptions,
  OllamaToolDefinition,
} from '../types/ollama';

// Tuned for CPU-only inference on modest hardware:
// - num_ctx=2048: attention is O(n²) in context length; small window ≈4x faster than 8192
// - num_predict=512: caps output to prevent runaway generation
// - num_thread=8: matches i7-8650U core count; explicit is safer than relying on defaults
// - temperature=0.1: near-deterministic keeps tool-call JSON well-formed
export const OLLAMA_OPTIONS: OllamaOptions = {
  num_ctx: 2048,
  num_predict: 512,
  num_thread: 8,
  temperature: 0.1,
};

export async function* streamChat(
  messages: OllamaMessage[],
  tools: OllamaToolDefinition[],
): AsyncGenerator<OllamaChatChunk> {
  const request: OllamaChatRequest = {
    model: config.ollamaModel,
    messages,
    tools,
    stream: true,
    options: OLLAMA_OPTIONS,
  };

  const response = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(`Ollama ${response.status}: ${response.statusText}. Is Ollama running?`);
  }

  if (!response.body) {
    throw new Error('No response body from Ollama');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const text = decoder.decode(value, { stream: true });
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        yield JSON.parse(trimmed) as OllamaChatChunk;
      } catch {
        // partial chunk — ndjson lines can split across read() boundaries
      }
    }
  }
}
