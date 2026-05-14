import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../../hooks/useAgent';

interface Props {
  messages: ChatMessage[];
  activeToolName: string | null;
}

// Render **bold** and *italic* within a line
function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*'))
      return <em key={i}>{part.slice(1, -1)}</em>;
    return <span key={i}>{part}</span>;
  });
}

// Lightweight markdown renderer: handles numbered/bulleted lists, bold, italic, paragraphs
function MarkdownText({ content }: { content: string }) {
  const lines = content.split('\n');
  const output: React.ReactNode[] = [];
  const listItems: React.ReactNode[] = [];
  let listType: 'ol' | 'ul' | null = null;

  const flushList = () => {
    if (!listItems.length) return;
    output.push(
      listType === 'ol'
        ? <ol key={output.length} style={{ paddingLeft: 18, margin: '4px 0' }}>{[...listItems]}</ol>
        : <ul key={output.length} style={{ paddingLeft: 18, margin: '4px 0' }}>{[...listItems]}</ul>,
    );
    listItems.length = 0;
    listType = null;
  };

  lines.forEach((line, i) => {
    const olMatch = line.match(/^(\d+)\.\s+(.+)/);
    const ulMatch = line.match(/^[-*]\s+(.+)/);

    if (olMatch) {
      if (listType !== 'ol') { flushList(); listType = 'ol'; }
      listItems.push(<li key={i}>{renderInline(olMatch[2])}</li>);
    } else if (ulMatch) {
      if (listType !== 'ul') { flushList(); listType = 'ul'; }
      listItems.push(<li key={i}>{renderInline(ulMatch[1])}</li>);
    } else {
      flushList();
      if (line.trim() === '') {
        output.push(<div key={i} style={{ height: 6 }} />);
      } else {
        output.push(<div key={i}>{renderInline(line)}</div>);
      }
    }
  });
  flushList();

  return <div style={{ lineHeight: 1.6 }}>{output}</div>;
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
            wordBreak: 'break-word',
          }}>
            {msg.isStreaming && !msg.content ? (
              <span style={{ color: '#888', fontStyle: 'italic' }}>Thinking…</span>
            ) : (
              <>
                {msg.role === 'assistant'
                  ? <MarkdownText content={msg.content} />
                  : <span style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</span>
                }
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
