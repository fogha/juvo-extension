import React, { useState, useRef, useEffect } from 'react';
import { Send, FileText } from 'lucide-react';
import '../styles/MessageInput.css';

interface MessageInputProps {
  onSendMessage: (message: string) => void;
  selectedFiles: {path: string; type: 'file' | 'folder'}[];
  isLoading?: boolean;
  autoContextEnabled?: boolean;
}

export const MessageInput: React.FC<MessageInputProps> = ({ 
  onSendMessage, 
  selectedFiles,
  isLoading = false,
  autoContextEnabled = true
}) => {
  const [message, setMessage] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const maxLength = 4000;

  const handleSend = () => {
    if (message.trim() && !isLoading) {
      onSendMessage(message.trim());
      setMessage('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleKeyPress = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    if (value.length <= maxLength) {
      setMessage(value);
      autoResize();
    }
  };

  const autoResize = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  };

  useEffect(() => {
    autoResize();
  }, [message]);

  const getCharacterCountClass = () => {
    const length = message.length;
    if (length > maxLength * 0.9) return 'error';
    if (length > maxLength * 0.8) return 'warning';
    return '';
  };

  const canSend = message.trim().length > 0 && !isLoading;

  return (
    <div className={`message-input-container ${isLoading ? 'loading' : ''}`}>      
      <div className="input-row">
        <textarea
          ref={textareaRef}
          value={message}
          onChange={handleInputChange}
          onKeyDown={handleKeyPress}
          placeholder="Ask me anything about your code..."
          className="message-input"
          disabled={isLoading}
          rows={1}
        />
        <button 
          onClick={handleSend} 
          className="send-button"
          disabled={!canSend}
          title={canSend ? 'Send message (Enter)' : 'Type a message to send'}
        >
          {isLoading ? (
            'Sending...'
          ) : (
            <>
              <Send 
                size={12} 
                style={{ 
                  transition: 'transform var(--juvo-transition-fast)' 
                }} 
              />
              <span>Send</span>
            </>
          )}
        </button>
      </div>
      
      <div className="input-hints">
        <div className="keyboard-hint">
          <span className="kbd">Enter</span> to send, <span className="kbd">Shift + Enter</span> for new line
        </div>
        {autoContextEnabled && (
          <div className="context-indicator" title="Auto-context enabled: Open tabs will be automatically included">
            <FileText size={12} />
            <span>Auto-context enabled</span>
          </div>
        )}
      </div>
    </div>
  );
};
