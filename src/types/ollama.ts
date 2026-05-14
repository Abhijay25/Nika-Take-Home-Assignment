export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: OllamaToolCall[];
  tool_call_id?: string;
}

export interface OllamaToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON-stringified args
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
