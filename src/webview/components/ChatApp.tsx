import React, { useState, useEffect, useRef } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { GripVertical } from 'lucide-react';
import { FileSelector } from './FileSelector';
import { ChatMessage } from './ChatMessage';
import { MessageInput } from './MessageInput';
import '../styles/ChatApp.css';

interface Message {
  id: string;
  type: 'user' | 'ai' | 'system';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
  error?: string;
  isPending?: boolean; // Add this flag to track which message is waiting for response
}

interface ChatAppProps {
  vscode: any;
}

export const ChatApp: React.FC<ChatAppProps> = ({ vscode }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      type: 'ai',
      content: "Hello! I'm your AI coding assistant. How can I help you today?",
      timestamp: new Date(),
    },
  ]);

  const [selectedFiles, setSelectedFiles] = useState<
    { path: string; type: 'file' | 'folder' }[]
  >([]);
  const [fileTree, setFileTree] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [lastUserMessage, setLastUserMessage] = useState<string>('');
  const [autoContextEnabled, setAutoContextEnabled] = useState<boolean>(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Request initial config on mount
  useEffect(() => {
    vscode.postMessage({ type: 'getConfig' });
  }, []);

  // Listen for messages from extension
  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case 'chatResponse':
          // Update the pending message directly
          setMessages((prev) => {
            const pendingIndex = prev.findIndex(m => m.isPending && m.isLoading);
            if (pendingIndex !== -1) {
              const updated = [...prev];
              updated[pendingIndex] = {
                ...updated[pendingIndex],
                content: msg.message,
                isLoading: false,
                isPending: false,
                error: undefined
              };
              return updated;
            } else {
              // Fallback: add new message if no pending message found
              return [...prev, {
                id: Date.now().toString(),
                type: 'ai' as const,
                content: msg.message,
                timestamp: new Date(),
                isLoading: false,
                isPending: false
              }];
            }
          });
          setIsLoading(false);
          break;
          
        case 'fileTreeUpdate':
          setFileTree(msg.fileTree);
          break;
          
        case 'error':
          // Handle error by updating the pending message
          setMessages((prev) => {
            const pendingIndex = prev.findIndex(m => m.isPending && m.isLoading);
            if (pendingIndex !== -1) {
              const updated = [...prev];
              updated[pendingIndex] = {
                ...updated[pendingIndex],
                content: 'Failed to get response',
                isLoading: false,
                isPending: false,
                error: msg.message
              };
              return updated;
            } else {
              // Fallback: add new error message
              return [...prev, {
                id: Date.now().toString(),
                type: 'ai' as const,
                content: 'An error occurred',
                timestamp: new Date(),
                isLoading: false,
                isPending: false,
                error: msg.message
              }];
            }
          });
          setIsLoading(false);
          break;
          
        case 'memoryStatus':
          // Handle memory status updates if needed
          // Memory status updated
          break;
          
        case 'configUpdate':
          if (msg.config && typeof msg.config.autoIncludeOpenFiles === 'boolean') {
            setAutoContextEnabled(msg.config.autoIncludeOpenFiles);
          }
          break;
      }
    };

    window.addEventListener('message', messageHandler);
    return () => window.removeEventListener('message', messageHandler);
  }, []); // Empty dependency array - no dependencies needed

  const handleSendMessage = (content: string) => {
    if (!content || !content.trim() || isLoading) return;
    const text = content.trim();
    setLastUserMessage(text); // Store for retry functionality
    
    // Add user message
    const userMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: text,
      timestamp: new Date(),
      isLoading: false,
      isPending: false
    };
    
    // Add loading AI message with pending flag
    const loadingMessage: Message = {
      id: (Date.now() + 1).toString(),
      type: 'ai',
      content: '...Thinking',
      timestamp: new Date(),
      isLoading: true,
      isPending: true // Mark this message as pending response
    };
    
    // Add both messages at once
    setMessages(prev => [...prev, userMessage, loadingMessage]);
    setIsLoading(true);
    
    // Send message to extension
    try {
      vscode.postMessage({ type: 'sendMessage', text, selectedFiles });
    } catch (error) {
      console.error('Failed to send message:', error);
      // Handle error inline
      setMessages((prev) => {
        const pendingIndex = prev.findIndex(m => m.isPending && m.isLoading);
        if (pendingIndex !== -1) {
          const updated = [...prev];
          updated[pendingIndex] = {
            ...updated[pendingIndex],
            content: 'Failed to send message',
            isLoading: false,
            isPending: false,
            error: 'Failed to send message. Please try again.'
          };
          return updated;
        }
        return prev;
      });
      setIsLoading(false);
    }
  };

  const handleRetry = () => {
    if (lastUserMessage && !isLoading) {
      // Remove the last two messages (error message and previous user message)
      setMessages(prev => {
        // Find the last error message
        const lastErrorIndex = prev.findIndex((msg, index) => 
          msg.error && index === prev.length - 1
        );
        
        if (lastErrorIndex > 0) {
          // Remove the error message and the user message before it
          return prev.slice(0, lastErrorIndex - 1);
        }
        // Fallback: just remove last message
        return prev.slice(0, -1);
      });
      
      // Resend the last message
      handleSendMessage(lastUserMessage);
    }
  };

  const handleFileSelect = (file: { path: string; type: 'file' | 'folder' }) => {
    // Check if file is already selected
    if (!selectedFiles.some(f => f.path === file.path)) {
      setSelectedFiles(prev => [...prev, file]);
    }
  };

  const handleRemoveFile = (path: string) => {
    setSelectedFiles(prev => prev.filter(f => f.path !== path));
  };

  const handleClearAllFiles = () => setSelectedFiles([]);

  // Inside ChatApp component
  const writeTextFile = (path: string, content: string, createParents = true) => {
    vscode.postMessage({ type: 'writeFile', path, content, createParents });
  };

  const applyEdits = (path: string, edits: { start:{line:number,character:number}, end:{line:number,character:number}, newText:string }[]) => {
    vscode.postMessage({ type: 'applyTextEdits', path, edits });
  };

  const createBehaviorFile = (path = '.juvo/agent.json', overwrite = false) => {
    vscode.postMessage({ type: 'createBehaviorFile', path, overwrite });
  };

  const getBehaviorConfig = () => {
    vscode.postMessage({ type: 'getBehaviorConfig' });
  };
  
  return (
    <div className="chat-app-container">
      <PanelGroup direction="horizontal">
        {/* Invisible left panel to allow resizing from the left */}
        <Panel defaultSize={0} minSize={0} maxSize={0} style={{ display: 'none' }} />

        {/* Main chat panel */}
        <Panel defaultSize={100} minSize={30} maxSize={80}>
          <div className="chat-app">
            <div className="chat-container">
              <div className="messages-container">
                {messages.map((m) => (
                  <ChatMessage 
                    key={m.id} 
                    message={m} 
                    onRetry={m.error && m.type === 'ai' ? handleRetry : undefined}
                  />
                ))}
                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="input-section">
              <FileSelector
                vscode={vscode}
                selectedFiles={selectedFiles}
                onFileSelect={handleFileSelect}
                onRemoveFile={handleRemoveFile}
                onClearAll={handleClearAllFiles}
              />
              <MessageInput 
                onSendMessage={handleSendMessage} 
                selectedFiles={selectedFiles} 
                isLoading={isLoading}
                autoContextEnabled={autoContextEnabled}
                onFileSelect={handleFileSelect}
                vscode={vscode}
              />
            </div>
          </div>
        </Panel>
      </PanelGroup>
    </div>
  );
};