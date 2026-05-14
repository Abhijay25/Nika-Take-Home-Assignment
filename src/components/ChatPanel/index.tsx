import type { ChatMessage } from '../../hooks/useAgent';
import { MessageList } from './MessageList';
import { ChatInput } from './ChatInput';

interface Props {
  messages: ChatMessage[];
  isRunning: boolean;
  activeToolName: string | null;
  onSend: (text: string) => void;
}

export function ChatPanel({ messages, isRunning, activeToolName, onSend }: Props) {
  return (
    <div style={{
      width: '360px',
      flexShrink: 0,
      display: 'flex',
      flexDirection: 'column',
      background: '#12121f',
      borderLeft: '1px solid #2a2a3e',
    }}>
      <div style={{
        padding: '16px',
        borderBottom: '1px solid #2a2a3e',
        fontSize: '15px',
        fontWeight: 700,
        color: '#ffffff',
        letterSpacing: '0.03em',
      }}>
        Nika Location Agent
      </div>

      <MessageList messages={messages} activeToolName={activeToolName} />
      <ChatInput onSend={onSend} isRunning={isRunning} />
    </div>
  );
}
