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
    type: 'sendMessage' | 'getFileTree' | 'getAllFiles' | 'readFile' | 'getContext' | 'clearMemory' | 'searchMemory' | 'getMemoryStatus' | 'exportMemory' | 'getConfig' | 'writeFile' | 'applyTextEdits' | 'createBehaviorFile' | 'getBehaviorConfig';
    text?: string;
    filePath?: string;
    path?: string;
    content?: string;
    createParents?: boolean;
    edits?: Array<{
        start: { line: number; character: number };
        end: { line: number; character: number };
        newText: string;
    }>;
    overwrite?: boolean;
    selectedFiles?: { path: string; type: 'file' | 'folder' }[];
    query?: string;
    limit?: number;
}

export interface ExtensionMessage {
    type:
        | 'chatResponse'
        | 'fileTreeUpdate'
        | 'allFilesUpdate'
        | 'fileContentUpdate'
        | 'error'
        | 'contextUpdate'
        | 'memoryStatus'
        | 'memorySearchResults'
        | 'memoryExported'
        | 'configUpdate'
        | 'actionExecution';
    message?: string;
    fileTree?: FileTreeNode;
    files?: Array<{ path: string; name: string; language: string }>;
    filePath?: string;
    content?: string;
    context?: WorkspaceContext;
    memoryStats?: any;
    searchResults?: any;
    exportData?: any;
    config?: ChatConfig;
    action?: string;
    status?: 'started' | 'done' | 'error' | 'unknown';
    error?: string;
    data?: any;
    path?: string;
}
