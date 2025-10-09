import React, { useState, useEffect } from 'react';
import DropdownTreeSelect from 'react-dropdown-tree-select';
import { X } from 'lucide-react';
import { PaperclipIcon } from '../icons';
import '../styles/FileSelector.css';
import 'react-dropdown-tree-select/dist/styles.css';

interface FileTreeNode {
  name: string;
  type: 'file' | 'folder';
  path: string;
  children?: FileTreeNode[];
  isExpanded?: boolean;
}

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
  fileTree: FileTreeNode | null;
}

// Transform FileNode to DropdownTreeSelect format
interface TreeNode {
  label: string;
  value: string;
  children?: TreeNode[];
  isLeaf?: boolean;
  className?: string;
}


export const FileSelector: React.FC<FileSelectorProps> = ({
  vscode,
  selectedFiles,
  onFileSelect,
  onRemoveFile,
  onClearAll,
  fileTree
}) => {
  const [treeData, setTreeData] = useState<TreeNode[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Transform FileTreeNode to TreeNode format
  const transformFileTree = (node: FileTreeNode, parentPath: string = ''): TreeNode => {
    // Use the node's path property directly since it's already the full relative path
    const fullPath = node.path;
    
    return {
      label: node.name,
      value: fullPath,
      isLeaf: node.type === 'file',
      className: node.type === 'file' ? 'file-node' : 'folder-node',
      children: node.children?.map(child => transformFileTree(child)) || []
    };
  };

  // Load file tree when component mounts
  useEffect(() => {
    setIsLoading(true);
    vscode.postMessage({ type: 'getFileTree' });
    
    // Set a timeout to stop loading if no response
    const timeout = setTimeout(() => {
      setIsLoading(false);
    }, 5000); // 5 second timeout
    
    return () => clearTimeout(timeout);
  }, [vscode]);

  // Update tree data when fileTree changes
  useEffect(() => {
    if (fileTree) {
      setTreeData([transformFileTree(fileTree)]);
      setIsLoading(false);
    } else if (fileTree === null) {
      // If fileTree is explicitly null (no workspace), stop loading
      setIsLoading(false);
      setTreeData([]);
    }
  }, [fileTree]);

  // Handle selection change
  const handleChange = (currentNode: any, selectedNodes: any[]) => {
    if (currentNode && currentNode.checked) {
      onFileSelect({
        path: currentNode.value,
        type: currentNode.isLeaf ? 'file' : 'folder'
      });
    }
  };

  // Handle node toggle (expand/collapse)
  const handleNodeToggle = (currentNode: any) => {
    // Optional: Add any custom logic when nodes are expanded/collapsed
  };


  return (
    <div className="file-selector">
      <div className="file-selector-row">
        {/* Clip trigger button - always on the left */}
        <div className="clip-trigger-container">
          {isLoading ? (
            <div className="clip-loading">
              <div className="loading-spinner-small"></div>
            </div>
           ) : (
            
             <div className="dropdown-wrapper">
                             <div className="clip-icon-overlay">
                 <PaperclipIcon size={12} />
               </div>
               <DropdownTreeSelect
                 data={treeData}
                 onChange={handleChange}
                 onNodeToggle={handleNodeToggle}
                 className="file-dropdown-compact"
                 clearSearchOnChange={false}
                 keepTreeOnSearch={true}
                 keepChildrenOnSearch={true}
                 showPartiallySelected={false}
                 showDropdown="default"
                 mode="multiSelect"
                 texts={{
                   placeholder: "",
                   inlineSearchPlaceholder: "Search files...",
                   noMatches: "No files found",
                   label: "Files",
                   labelRemove: "Remove"
                 }}
               />
             </div>
           )}
        </div>

        {/* Selected files display */}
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
