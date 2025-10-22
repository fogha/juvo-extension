import React from 'react';
import { User, Bot, Info, AlertTriangle, RefreshCw } from 'lucide-react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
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
  onRetry?: () => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message, onRetry }) => {
  const formatTime = (timestamp: Date) =>
    timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Process and remove think tags
  const processThinkTags = (content: string): { displayContent: string; thoughts: string[] } => {
    const thoughts: string[] = [];
    const thinkRegex = /<think>([\s\S]*?)<\/think>/gi;
    
    let match;
    while ((match = thinkRegex.exec(content)) !== null) {
      thoughts.push(match[1].trim());
    }
    
    // Thoughts are filtered out from display
    
    const displayContent = content.replace(thinkRegex, '').trim();
    return { displayContent, thoughts };
  };

  // Define custom components for ReactMarkdown
  const markdownComponents: Components = {
    // Custom code block rendering with syntax highlighting
    code({ node, inline, className, children, ...props }: any) {
      const match = /language-(\w+)/.exec(className || '');
      const language = match ? match[1] : '';
      
      if (!inline && language) {
        const codeContent = String(children).replace(/\n$/, '');
        return (
          <SyntaxHighlighter
            style={oneDark}
            language={language}
            PreTag="div"
            className="code-block"
            showLineNumbers={true}
            wrapLines={true}
            customStyle={{
              margin: 'var(--juvo-space-sm) 0',
              borderRadius: 'var(--juvo-radius-md)',
              fontSize: 'var(--juvo-font-size-sm)',
              background: 'var(--juvo-bg-secondary)',
              border: '1px solid var(--juvo-border-primary)',
              padding: 'var(--juvo-space-md)',
            }}
          >
            {codeContent}
          </SyntaxHighlighter>
        );
      }
      
      return (
        <code className="inline-code" {...props}>
          {children}
        </code>
      );
    },
    
    // Custom link rendering (open in new tab)
    a({ node, children, href, ...props }) {
      return (
        <a 
          href={href}
          target="_blank" 
          rel="noopener noreferrer" 
          {...props}
        >
          {children}
        </a>
      );
    },
    
    // Custom image rendering
    img({ node, src, alt, ...props }) {
      return (
        <img 
          className="markdown-image"
          loading="lazy"
          src={src}
          alt={alt || ''}
          {...props} 
        />
      );
    },
    
    // Custom table rendering for better styling
    table({ node, children, ...props }) {
      return (
        <div className="table-wrapper">
          <table {...props}>{children}</table>
        </div>
      );
    },
    
    // Custom paragraph rendering to handle spacing
    p({ node, children, ...props }) {
      return <p className="markdown-paragraph" {...props}>{children}</p>;
    },
    
    // Custom list rendering
    ul({ node, children, ...props }) {
      return <ul className="markdown-list" {...props}>{children}</ul>;
    },
    
    ol({ node, children, ...props }) {
      return <ol className="markdown-list ordered" {...props}>{children}</ol>;
    },
    
    // Custom blockquote
    blockquote({ node, children, ...props }) {
      return (
        <blockquote className="markdown-blockquote" {...props}>
          {children}
        </blockquote>
      );
    },
    
    // Custom heading renderings
    h1({ node, children, ...props }) {
      return <h1 className="markdown-heading" {...props}>{children}</h1>;
    },
    h2({ node, children, ...props }) {
      return <h2 className="markdown-heading" {...props}>{children}</h2>;
    },
    h3({ node, children, ...props }) {
      return <h3 className="markdown-heading" {...props}>{children}</h3>;
    },
    h4({ node, children, ...props }) {
      return <h4 className="markdown-heading" {...props}>{children}</h4>;
    },
    h5({ node, children, ...props }) {
      return <h5 className="markdown-heading" {...props}>{children}</h5>;
    },
    h6({ node, children, ...props }) {
      return <h6 className="markdown-heading" {...props}>{children}</h6>;
    },
  };

  const formatContent = (content: string) => {
    const { displayContent } = processThinkTags(content);
    
    return (
      <div className="markdown-content">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={markdownComponents}
        >
          {displayContent}
        </ReactMarkdown>
      </div>
    );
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

  const getMessageComponent = (message: Message) => {
    if (message.isLoading) {
      return (
        <div className="loading-content">
          <div className="loading-dots">
            <span></span>
            <span></span>
            <span></span>
          </div>
          <span className="loading-text">Thinking...</span>
        </div>
      );
    }

    if (message.error) {
      return (
        <div className="error-content">
          <AlertTriangle 
            size={16} 
            style={{ 
              color: 'var(--juvo-error)', 
              flexShrink: 0 
            }} 
          />
          <div className="error-details">
            <div className="error-message">{message.error}</div>
            {onRetry && (
              <button 
                className="retry-button" 
                onClick={onRetry}
                title="Retry message"
              >
                <RefreshCw size={14} />
                Retry
              </button>
            )}
          </div>
        </div>
      );
    }

    return formatContent(message.content);
  };

  return (
    <div className={getMessageClass()}>
      {getAvatar()}
      
      <div className={`bubble ${message.type}-bubble`}>
        {getMessageComponent(message)}
        <div className={`timestamp ${message.type}-timestamp`}>
          {formatTime(message.timestamp)}
        </div>
      </div>
    </div>
  );
};