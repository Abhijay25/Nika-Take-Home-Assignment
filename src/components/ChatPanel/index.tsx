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
      <MessageList messages={messages} activeToolName={activeToolName} />
      <ChatInput onSend={onSend} isRunning={isRunning} />
    </div>
  );
}
