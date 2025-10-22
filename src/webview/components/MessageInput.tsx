import React, { useState, useRef, useEffect } from 'react';
import { Send, FileText } from 'lucide-react';
import { FilePicker } from './FilePicker';
import '../styles/MessageInput.css';

interface MessageInputProps {
  onSendMessage: (message: string) => void;
  selectedFiles: {path: string; type: 'file' | 'folder'}[];
  isLoading?: boolean;
  autoContextEnabled?: boolean;
  onFileSelect?: (file: {path: string; type: 'file' | 'folder'}) => void;
  vscode?: any;
}

export const MessageInput: React.FC<MessageInputProps> = ({ 
  onSendMessage, 
  selectedFiles,
  isLoading = false,
  autoContextEnabled = true,
  onFileSelect,
  vscode
}) => {
  const [message, setMessage] = useState('');
  const [showFilePicker, setShowFilePicker] = useState(false);
  const [mentionStartPos, setMentionStartPos] = useState(-1);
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

  const handleFileSelect = (file: {path: string; name: string; language: string}) => {
    if (mentionStartPos !== -1 && textareaRef.current) {
      const beforeMention = message.substring(0, mentionStartPos);
      const afterMention = message.substring(textareaRef.current.selectionStart || message.length);
      const newMessage = `${beforeMention}@${file.path} ${afterMention}`;
      setMessage(newMessage);
      
      if (onFileSelect) {
        onFileSelect({ path: file.path, type: 'file' });
      }
      
      setMentionStartPos(-1);
      setTimeout(() => {
        textareaRef.current?.focus();
        const newCursorPos = beforeMention.length + file.path.length + 2;
        textareaRef.current?.setSelectionRange(newCursorPos, newCursorPos);
      }, 0);
    }
  };

  const handleKeyPress = (event: React.KeyboardEvent) => {
    if (showFilePicker) {
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    const cursorPos = event.target.selectionStart;
    
    if (value.length <= maxLength) {
      setMessage(value);
      
      const lastAtPos = value.lastIndexOf('@', cursorPos - 1);
      if (lastAtPos !== -1 && (lastAtPos === 0 || /\s/.test(value[lastAtPos - 1]))) {
        const textAfterAt = value.substring(lastAtPos + 1, cursorPos);
        
        if (!textAfterAt.includes(' ') && !textAfterAt.includes('\n')) {
          if (!showFilePicker) {
            setShowFilePicker(true);
            setMentionStartPos(lastAtPos);
          }
        } else {
          setShowFilePicker(false);
          setMentionStartPos(-1);
        }
      } else if (showFilePicker) {
        setShowFilePicker(false);
        setMentionStartPos(-1);
      }
      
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

  const canSend = message.trim().length > 0 && !isLoading;

  return (
    <div className={`message-input-container ${isLoading ? 'loading' : ''}`}>
      {showFilePicker && vscode && (
        <FilePicker
          vscode={vscode}
          isOpen={showFilePicker}
          onClose={() => {
            setShowFilePicker(false);
            setMentionStartPos(-1);
          }}
          onSelect={handleFileSelect}
          placeholder="Search files..."
          header="Mention a file"
          maxHeight={320}
        />
      )}
      
      <div className="input-row">
        <textarea
          ref={textareaRef}
          value={message}
          onChange={handleInputChange}
          onKeyDown={handleKeyPress}
          placeholder="Ask me anything about your code... (type @ to mention files)"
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
          <span className="kbd">@</span> to mention files • <span className="kbd">Enter</span> to send • <span className="kbd">Shift + Enter</span> for new line
        </div>
      </div>
    </div>
  );
};
