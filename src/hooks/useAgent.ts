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

  // Stable ref so agent callbacks always read the latest messages without a stale closure
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const sendMessage = useCallback(async (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed || isRunning) return;

    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();

    // Add user message and empty assistant placeholder
    setMessages((prevMessages) => [
      ...prevMessages,
      { id: userId, role: 'user', content: trimmed, isStreaming: false },
      { id: assistantId, role: 'assistant', content: '', isStreaming: true },
    ]);
    setIsRunning(true);
    setActiveToolName(null);

    // Build Ollama message history, excluding the empty placeholder just added
    const history: OllamaMessage[] = messagesRef.current
      .filter((chatMessage) => chatMessage.content)
      .map((chatMessage) => ({ role: chatMessage.role, content: chatMessage.content }));
    history.push({ role: 'user', content: trimmed });

    try {
      // Run the agent loop, streaming tokens and map data back to UI
      await runAgentLoop(history, {
        onToken: (token) => {
          setMessages((prevMessages) =>
            prevMessages.map((chatMessage) =>
              chatMessage.id === assistantId ? { ...chatMessage, content: chatMessage.content + token } : chatMessage,
            ),
          );
        },
        onGeoData: setGeoData,
        onToolCall: setActiveToolName,
      });
    } catch (err) {
      setMessages((prevMessages) =>
        prevMessages.map((chatMessage) =>
          chatMessage.id === assistantId
            ? { ...chatMessage, content: `Error: ${String(err)}` }
            : chatMessage,
        ),
      );
    } finally {
      // Clean up streaming state regardless of success or failure
      setMessages((prevMessages) =>
        prevMessages.map((chatMessage) =>
          chatMessage.id === assistantId ? { ...chatMessage, isStreaming: false } : chatMessage,
        ),
      );
      setIsRunning(false);
      setActiveToolName(null);
    }
  }, [isRunning]);

  return { messages, geoData, isRunning, activeToolName, sendMessage };
}
