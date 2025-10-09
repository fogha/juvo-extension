import React from 'react';
import { User, Bot, Info, AlertTriangle } from 'lucide-react';
import '../styles/ChatMessage.css';

interface Message {
  id: string;
  type: 'user' | 'ai' | 'system';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
  error?: string;
}

interface ChatMessageProps {
  message: Message;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message }) => {
  const formatTime = (timestamp: Date) =>
    timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const formatContent = (content: string) => {
    // Handle code blocks
    const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
    const inlineCodeRegex = /`([^`]+)`/g;
    
    let formattedContent = content;
    
    // Replace code blocks
    formattedContent = formattedContent.replace(codeBlockRegex, (match, language, code) => {
      return `<pre class="code-block ${language || ''}"><code>${escapeHtml(code.trim())}</code></pre>`;
    });
    
    // Replace inline code
    formattedContent = formattedContent.replace(inlineCodeRegex, (match, code) => {
      return `<code class="inline-code">${escapeHtml(code)}</code>`;
    });
    
    // Handle line breaks
    formattedContent = formattedContent.replace(/\n/g, '<br>');
    
    return <div dangerouslySetInnerHTML={{ __html: formattedContent }} />;
  };

  const escapeHtml = (text: string) => {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  };

  const getAvatar = () => {
    if (message.type === 'user') {
      return (
        <div className="avatar user-avatar" title="You">
          <User size={16} style={{ color: 'white' }} />
        </div>
      );
    } else if (message.type === 'system') {
      return (
        <div className="avatar system-avatar" title="System">
          <Info size={16} style={{ color: 'white' }} />
        </div>
      );
    } else {
      return (
        <div className="avatar ai-avatar" title="Juvo AI">
          <Bot size={16} style={{ color: 'var(--juvo-accent-text)' }} />
        </div>
      );
    }
  };

  const getMessageClass = () => {
    let className = `chat-message ${message.type}-message`;
    if (message.isLoading) className += ' loading';
    if (message.error) className += ' error';
    return className;
  };

  return (
    <div className={getMessageClass()}>
      {getAvatar()}
      
      <div className={`bubble ${message.type}-bubble`}>
        {message.isLoading ? (
          <div className="loading-content">
            <div className="loading-dots">
              <span></span>
              <span></span>
              <span></span>
            </div>
            <span className="loading-text">Thinking...</span>
          </div>
        ) : message.error ? (
          <div className="error-content">
            <AlertTriangle 
              size={16} 
              style={{ 
                color: 'var(--juvo-error)', 
                flexShrink: 0 
              }} 
            />
            <div className="error-message">{message.error}</div>
          </div>
        ) : (
          <div className="message-content">{formatContent(message.content)}</div>
        )}
        
        <div className={`timestamp ${message.type}-timestamp`}>
          {formatTime(message.timestamp)}
        </div>
      </div>
    </div>
  );
};
