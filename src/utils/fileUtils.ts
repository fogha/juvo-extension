import * as vscode from 'vscode';

/**
 * Check if a file exists at the given URI
 */
export async function fileExists(uri: vscode.Uri): Promise<boolean> {
    try {
        await vscode.workspace.fs.stat(uri);
        return true;
    } catch {
        return false;
    }
}

/**
 * Get language ID from file path based on extension
 */
export function getLanguageFromPath(filePath: string): string {
    const ext = filePath.substring(filePath.lastIndexOf('.')).toLowerCase();
    const languageMap: Record<string, string> = {
        '.ts': 'typescript',
        '.tsx': 'typescriptreact',
        '.js': 'javascript',
        '.jsx': 'javascriptreact',
        '.py': 'python',
        '.java': 'java',
        '.cpp': 'cpp',
        '.c': 'c',
        '.cs': 'csharp',
        '.go': 'go',
        '.rs': 'rust',
        '.php': 'php',
        '.rb': 'ruby',
        '.swift': 'swift',
        '.kt': 'kotlin',
        '.html': 'html',
        '.css': 'css',
        '.scss': 'scss',
        '.json': 'json',
        '.xml': 'xml',
        '.md': 'markdown',
        '.sql': 'sql',
        '.sh': 'shellscript',
        '.yaml': 'yaml',
        '.yml': 'yaml'
    };
    return languageMap[ext] || 'plaintext';
}

/**
 * Resolve a path to a URI, handling both relative and absolute paths
 */
export async function resolveWorkspacePath(relPath: string): Promise<vscode.Uri> {
    // If it's an absolute path, use it directly
    if (relPath.startsWith('/') || relPath.match(/^[a-zA-Z]:\\/)) {
        return vscode.Uri.file(relPath);
    }

    // Otherwise, resolve relative to workspace
    const workspace = vscode.workspace.workspaceFolders?.[0];
    if (!workspace) {
        throw new Error('No workspace is open');
    }
    const cleaned = relPath.replace(/^[/\\]+/, '');
    return vscode.Uri.joinPath(workspace.uri, cleaned);
}

/**
 * Ensure parent directories exist for a given file URI
 */
export async function ensureParentDirs(uri: vscode.Uri): Promise<void> {
    try {
        const pathParts = uri.path.split('/');
        pathParts.pop(); // Remove filename

        if (pathParts.length <= 1) return;

        const parentDirPath = pathParts.join('/');
        const parentDir = uri.with({ path: parentDirPath });

        await vscode.workspace.fs.createDirectory(parentDir);
    } catch {
        // Ignore errors - directory might already exist
    }
}

