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
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Listen for messages from extension
  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case 'chatResponse':
          setIsLoading(false);
          addMessage('ai', msg.message);
          break;
        case 'fileTreeUpdate':
          setFileTree(msg.fileTree);
          break;
        case 'error':
          setIsLoading(false);
          addMessage('ai', `Error: ${msg.message}`);
          break;
      }
    };

    window.addEventListener('message', messageHandler);
    return () => window.removeEventListener('message', messageHandler);
  }, []);

  const addMessage = (type: 'user' | 'ai', content: string) => {
    const newMessage: Message = {
      id: Date.now().toString(),
      type,
      content,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, newMessage]);
  };

  const handleSendMessage = (content: string) => {
    if (!content || !content.trim() || isLoading) return;
    const text = content.trim();
    addMessage('user', text);
    setIsLoading(true);
    vscode.postMessage({ type: 'sendMessage', text, selectedFiles });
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

  return (
    <div className="chat-app-container">
      <PanelGroup direction="horizontal">
        {/* Invisible left panel to allow resizing from the left */}
        <Panel defaultSize={0} minSize={0} maxSize={0} style={{ display: 'none' }} />
        
        {/* Resize handle */}
        <PanelResizeHandle className="resize-handle">
          <GripVertical 
            size={16} 
            style={{ 
              color: 'var(--juvo-text-muted)',
              cursor: 'col-resize'
            }} 
          />
        </PanelResizeHandle>
        
        {/* Main chat panel */}
        <Panel defaultSize={100} minSize={30} maxSize={80}>
          <div className="chat-app">
            <div className="chat-container">
              <div className="messages-container">
                {messages.map((m) => (
                  <ChatMessage key={m.id} message={m} />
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
                fileTree={fileTree}
              />
              <MessageInput onSendMessage={handleSendMessage} selectedFiles={selectedFiles} isLoading={isLoading} />
            </div>
          </div>
        </Panel>
      </PanelGroup>
    </div>
  );
};
