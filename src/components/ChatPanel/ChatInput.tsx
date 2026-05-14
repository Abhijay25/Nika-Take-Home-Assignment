import { useState, useRef, type KeyboardEvent } from 'react';

interface Props {
  onSend: (text: string) => void;
  isRunning: boolean;
}

export function ChatInput({ onSend, isRunning }: Props) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function submit() {
    const trimmed = value.trim();
    if (!trimmed || isRunning) return;
    onSend(trimmed);
    setValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }

  function onKeyDown(keyEvent: KeyboardEvent<HTMLTextAreaElement>) {
    if (keyEvent.key === 'Enter' && !keyEvent.shiftKey) {
      keyEvent.preventDefault();
      submit();
    }
  }

  function onInput() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }

  return (
    <div style={{
      padding: '12px',
      borderTop: '1px solid #2a2a3e',
      display: 'flex',
      gap: '8px',
      alignItems: 'flex-end',
    }}>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(changeEvent) => setValue(changeEvent.target.value)}
        onKeyDown={onKeyDown}
        onInput={onInput}
        disabled={isRunning}
        placeholder={isRunning ? 'Thinking…' : 'Ask about places in Singapore…'}
        rows={1}
        style={{
          flex: 1,
          resize: 'none',
          background: '#1e1e2e',
          color: '#e0e0e0',
          border: '1px solid #333',
          borderRadius: '10px',
          padding: '10px 12px',
          fontSize: '14px',
          lineHeight: '1.4',
          outline: 'none',
          fontFamily: 'inherit',
          opacity: isRunning ? 0.5 : 1,
        }}
      />
      <button
        onClick={submit}
        disabled={isRunning || !value.trim()}
        style={{
          background: '#2563eb',
          color: '#fff',
          border: 'none',
          borderRadius: '10px',
          padding: '10px 16px',
          cursor: isRunning || !value.trim() ? 'not-allowed' : 'pointer',
          opacity: isRunning || !value.trim() ? 0.4 : 1,
          fontSize: '14px',
          fontWeight: 600,
          flexShrink: 0,
        }}
      >
        Send
      </button>
    </div>
  );
}
