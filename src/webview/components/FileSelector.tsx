import React, { useState } from 'react';
import { X } from 'lucide-react';
import { PaperclipIcon } from '../icons';
import { FilePicker } from './FilePicker';
import '../styles/FileSelector.css';

interface SelectedFile {
  path: string;
  type: 'file' | 'folder';
}

interface FileSelectorProps {
  vscode: any;
  selectedFiles: SelectedFile[];
  onFileSelect: (file: SelectedFile) => void;
  onRemoveFile: (path: string) => void;
  onClearAll: () => void;
}

export const FileSelector: React.FC<FileSelectorProps> = ({
  vscode,
  selectedFiles,
  onFileSelect,
  onRemoveFile,
  onClearAll
}) => {
  const [showFilePicker, setShowFilePicker] = useState(false);

  const handleFileSelect = (file: { path: string; name: string; language: string }) => {
    onFileSelect({
      path: file.path,
      type: 'file'
    });
  };

  return (
    <div className="file-selector">
      <div className="file-selector-row">
        <div className="clip-trigger-container">
          <FilePicker
            vscode={vscode}
            isOpen={showFilePicker}
            onClose={() => setShowFilePicker(false)}
            onSelect={handleFileSelect}
            placeholder="Search files..."
            header="Select files"
            maxHeight={400}
          />

          <button
            className="clip-trigger"
            onClick={() => setShowFilePicker(!showFilePicker)}
            title="Attach files"
          >
            <PaperclipIcon size={12} />
          </button>
        </div>

        {selectedFiles.length > 0 && (
          <div className="selected-files">
            {selectedFiles.map((file) => (
              <div key={file.path} className="file-chip">
                <span className="file-icon">
                  {file.type === 'folder' ? '📁' : '📄'}
                </span>
                <span className="file-name" title={file.path}>
                  {file.path.split('/').pop() || file.path}
                </span>
                <button 
                  className="file-remove"
                  onClick={() => onRemoveFile(file.path)}
                  aria-label={`Remove ${file.path}`}
                  title="Remove file"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
            {selectedFiles.length > 1 && (
              <button 
                className="clear-all-btn"
                onClick={onClearAll}
                title="Clear all files"
              >
                Clear all
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
