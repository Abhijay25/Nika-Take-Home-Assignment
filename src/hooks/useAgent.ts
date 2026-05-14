import { useState, useCallback, useRef } from 'react';
import type { OllamaMessage } from '../types/ollama';
import type { GeoFeatureCollection } from '../types/geo';
import { runAgentLoop } from '../services/agent';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isStreaming: boolean;
}

export function useAgent() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [geoData, setGeoData] = useState<GeoFeatureCollection | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);

  // Stable ref so agent callbacks don't capture stale message state
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const sendMessage = useCallback(async (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed || isRunning) return;

    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();

    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: trimmed, isStreaming: false },
      { id: assistantId, role: 'assistant', content: '', isStreaming: true },
    ]);
    setIsRunning(true);
    setActiveToolName(null);

    // Build Ollama message history from current chat (exclude empty assistant placeholder)
    const history: OllamaMessage[] = messagesRef.current
      .filter((m) => m.content)
      .map((m) => ({ role: m.role, content: m.content }));
    history.push({ role: 'user', content: trimmed });

    try {
      await runAgentLoop(history, {
        onToken: (token) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + token } : m,
            ),
          );
        },
        onGeoData: setGeoData,
        onToolCall: setActiveToolName,
      });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: `Error: ${String(err)}` }
            : m,
        ),
      );
    } finally {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, isStreaming: false } : m,
        ),
      );
      setIsRunning(false);
      setActiveToolName(null);
    }
  }, [isRunning]);

  return { messages, geoData, isRunning, activeToolName, sendMessage };
}
