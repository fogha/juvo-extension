import React, { useState, useRef, useEffect } from 'react';
import { FileText } from 'lucide-react';
import '../styles/FilePicker.css';

interface FileItem {
  path: string;
  name: string;
  language: string;
}

interface FilePickerProps {
  vscode: any;
  isOpen: boolean;
  onClose: () => void;
  onSelect: (file: FileItem) => void;
  placeholder?: string;
  header?: string;
  maxHeight?: number;
}

export const FilePicker: React.FC<FilePickerProps> = ({
  vscode,
  isOpen,
  onClose,
  onSelect,
  placeholder = 'Search files...',
  header = 'Select a file',
  maxHeight = 320
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [allFiles, setAllFiles] = useState<FileItem[]>([]);
  const [filteredFiles, setFilteredFiles] = useState<FileItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const pickerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      vscode.postMessage({ type: 'getAllFiles' });
    }
  }, [isOpen, vscode]);

  useEffect(() => {
    const messageHandler = (event: MessageEvent) => {
      const msg = event.data;
      if (msg.type === 'allFilesUpdate' && msg.files) {
        setAllFiles(msg.files);
        setIsLoading(false);
      }
    };

    window.addEventListener('message', messageHandler);
    return () => window.removeEventListener('message', messageHandler);
  }, []);

  useEffect(() => {
    if (searchQuery) {
      const filtered = allFiles.filter(file => 
        file.path.toLowerCase().includes(searchQuery.toLowerCase()) ||
        file.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
      setFilteredFiles(filtered);
    } else {
      setFilteredFiles(allFiles);
    }
    setSelectedIndex(0);
  }, [searchQuery, allFiles]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  const handleSelect = (file: FileItem) => {
    onSelect(file);
    onClose();
  };

  const handleKeyPress = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex(prev => Math.min(prev + 1, filteredFiles.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex(prev => Math.max(prev - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (filteredFiles[selectedIndex]) {
        handleSelect(filteredFiles[selectedIndex]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="file-picker" ref={pickerRef} style={{ maxHeight }}>
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleKeyPress}
          placeholder={placeholder}
          className="file-picker-input"
        />

      {isLoading ? (
        <div className="file-picker-loading">
          <div className="loading-spinner-small"></div>
          <span>Loading files...</span>
        </div>
      ) : (
        <>
          <div className="file-picker-list">
            {filteredFiles.length > 0 ? (
              filteredFiles.map((file, index) => (
                <div
                  key={file.path}
                  className={`file-picker-item ${index === selectedIndex ? 'selected' : ''}`}
                  onClick={() => handleSelect(file)}
                  onMouseEnter={() => setSelectedIndex(index)}
                >
                  <span className="file-picker-icon">📄</span>
                  <div className="file-picker-info">
                    <span className="file-picker-name">{file.name}</span>
                    <span className="file-picker-path">{file.path}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="file-picker-empty">
                {searchQuery ? 'No files found' : 'No files in workspace'}
              </div>
            )}
          </div>
          
          {/* {filteredFiles.length > 0 && (
            <div className="file-picker-footer">
              {filteredFiles.length < allFiles.length && 
                `Showing ${filteredFiles.length} of ${allFiles.length} • `}
            </div>
          )} */}
        </>
      )}
    </div>
  );
};

