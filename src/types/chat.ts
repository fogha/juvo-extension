export interface ChatMessage {
    type: 'user' | 'ai' | 'system';
    content: string;
    timestamp: Date;
    id: string;
    isLoading?: boolean;
    error?: string;
}

export interface FileContext {
    fileName: string;
    filePath: string;
    content: string;
    language: string;
    selection?: string;
    lineCount?: number;
}

export interface WorkspaceContext {
    openFiles: FileContext[];
    activeFile?: FileContext;
    selection?: {
        text: string;
        start: { line: number; character: number };
        end: { line: number; character: number };
    };
    workspaceRoot?: string;
}

export interface FileTreeNode {
    name: string;
    type: 'file' | 'folder';
    path: string;
    children?: FileTreeNode[];
    isExpanded?: boolean;
}

export interface ChatConfig {
    endpoint: string;
    maxContextLines: number;
    autoIncludeOpenFiles: boolean;
}

export interface WebviewMessage {
    type: 'sendMessage' | 'getFileTree' | 'readFile' | 'getContext';
    text?: string;
    filePath?: string;
    selectedFiles?: { path: string; type: 'file' | 'folder' }[];
}

export interface ExtensionMessage {
    type: 'chatResponse' | 'fileTreeUpdate' | 'fileContentUpdate' | 'error' | 'contextUpdate';
    message?: string;
    fileTree?: FileTreeNode;
    filePath?: string;
    content?: string;
    context?: WorkspaceContext;
}
