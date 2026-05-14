export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: OllamaToolCall[];
}

export interface OllamaToolCall {
  function: {
    name: string;
    arguments: Record<string, unknown>; // Ollama returns parsed object, not a string
  };
}

export interface OllamaOptions {
  num_ctx: number;
  num_predict: number;
  num_thread: number;
  temperature: number;
}

export interface OllamaChatRequest {
  model: string;
  messages: OllamaMessage[];
  tools?: OllamaToolDefinition[];
  stream: boolean;
  options: OllamaOptions;
}

export interface OllamaChatChunk {
  model: string;
  created_at: string;
  message: {
    role: string;
    content: string;
    tool_calls?: OllamaToolCall[];
  };
  done: boolean;
}

export interface OllamaToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: OllamaToolParameters;
  };
}

export interface OllamaToolParameters {
  type: 'object';
  properties: Record<string, OllamaParameterProperty>;
  required: string[];
}

export interface OllamaParameterProperty {
  type: string;
  description: string;
}
