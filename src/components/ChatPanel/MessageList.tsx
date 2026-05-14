import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../../hooks/useAgent';

interface Props {
  messages: ChatMessage[];
  activeToolName: string | null;
}

export function MessageList({ messages, activeToolName }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeToolName]);

  return (
    <div style={{
      flex: 1,
      overflowY: 'auto',
      padding: '16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
    }}>
      {messages.length === 0 && (
        <div style={{ color: '#999', fontSize: '14px', textAlign: 'center', marginTop: '40px', lineHeight: '1.7' }}>
          Ask me to find places in Singapore.<br />
          <span style={{ color: '#666', fontSize: '12px' }}>
            e.g. "Find ramen near Bugis"
          </span>
        </div>
      )}

      {messages.map((msg) => (
        <div
          key={msg.id}
          style={{
            display: 'flex',
            justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
          }}
        >
          <div style={{
            maxWidth: '85%',
            padding: '10px 14px',
            borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
            background: msg.role === 'user' ? '#2563eb' : '#252538',
            color: '#f0f0f0',
            fontSize: '14px',
            lineHeight: '1.5',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}>
            {msg.isStreaming && !msg.content ? (
              <span style={{ color: '#888', fontStyle: 'italic' }}>Thinking…</span>
            ) : (
              <>
                {msg.content}
                {msg.isStreaming && <span style={{ opacity: 0.4 }}>▊</span>}
              </>
            )}
          </div>
        </div>
      ))}

      {activeToolName && (
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <div style={{
            padding: '8px 14px',
            borderRadius: '12px',
            background: '#1e1e2e',
            color: '#aaa',
            fontSize: '12px',
            fontStyle: 'italic',
          }}>
            Searching with {activeToolName}…
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
