import * as vscode from 'vscode';
import * as path from 'path';
import { FileContext, FileTreeNode } from '../types/chat';

export class FileService {
    private static instance: FileService;

    public static getInstance(): FileService {
        if (!FileService.instance) {
            FileService.instance = new FileService();
        }
        return FileService.instance;
    }

    async getCurrentFileContext(): Promise<FileContext | null> {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            return null;
        }

        const document = editor.document;
        const config = vscode.workspace.getConfiguration('juvo');
        const maxLines = config.get<number>('maxContextLines', 500);

        const totalLines = document.lineCount;
        const startLine = Math.max(0, totalLines - maxLines);
        const range = new vscode.Range(startLine, 0, totalLines - 1, Number.MAX_VALUE);
        const content = document.getText(range);

        return {
            fileName: path.basename(document.fileName),
            filePath: document.fileName,
            content: content,
            language: document.languageId,
            selection: editor.selection.isEmpty ? undefined : document.getText(editor.selection)
        };
    }

    async getAllOpenFiles(): Promise<FileContext[]> {
        const openFiles: FileContext[] = [];
        const config = vscode.workspace.getConfiguration('juvo');
        const maxLines = config.get<number>('maxContextLines', 500);
        
        for (const document of vscode.workspace.textDocuments) {
            if (document.uri.scheme === 'file') {
                let content = document.getText();
                if (content.split('\n').length > maxLines) {
                    const lines = content.split('\n');
                    content = lines.slice(0, maxLines).join('\n') + '\n... (truncated)';
                }

                openFiles.push({
                    fileName: path.basename(document.fileName),
                    filePath: document.fileName,
                    content: content,
                    language: document.languageId
                });
            }
        }

        return openFiles;
    }

    async getWorkspaceFiles(): Promise<string[]> {
        if (!vscode.workspace.workspaceFolders) {
            return [];
        }

        const workspaceFiles: string[] = [];
        const excludePatterns = ['**/node_modules/**', '**/out/**', '**/.git/**', '**/dist/**'];
        
        try {
            const files = await vscode.workspace.findFiles(
                '**/*',
                `{${excludePatterns.join(',')}}`
            );
            
            for (const file of files) {
                workspaceFiles.push(vscode.workspace.asRelativePath(file));
            }

            return workspaceFiles;
        } catch (error) {
            console.error('Error getting workspace files:', error);
            return [];
        }
    }

    async buildFileTree(): Promise<FileTreeNode | null> {
        if (!vscode.workspace.workspaceFolders) {
            return null;
        }

        const workspaceFolder = vscode.workspace.workspaceFolders[0];
        return this.buildFileTreeNode(workspaceFolder.uri);
    }

    private async buildFileTreeNode(uri: vscode.Uri): Promise<FileTreeNode> {
        const stat = await vscode.workspace.fs.stat(uri);
        const name = path.basename(uri.fsPath);
        const relativePath = vscode.workspace.asRelativePath(uri);
        
        if (stat.type === vscode.FileType.Directory) {
            const children: FileTreeNode[] = [];
            try {
                const entries = await vscode.workspace.fs.readDirectory(uri);
                
                const ignoreDirs = ['node_modules', '.git', 'out', 'dist', '.vscode-test'];
                const ignoreFiles = ['.DS_Store'];
                
                for (const [entryName, entryType] of entries) {
                    if (ignoreDirs.includes(entryName) || ignoreFiles.includes(entryName)) {
                        continue;
                    }
                    
                    const childUri = vscode.Uri.joinPath(uri, entryName);
                    const childNode = await this.buildFileTreeNode(childUri);
                    children.push(childNode);
                }
                
                children.sort((a, b) => {
                    if (a.type !== b.type) {
                        return a.type === 'folder' ? -1 : 1;
                    }
                    return a.name.localeCompare(b.name);
                });
            } catch (error) {
                console.warn(`Could not read directory ${uri.fsPath}:`, error);
            }
            
            return {
                name: name,
                type: 'folder',
                path: relativePath,
                children: children
            };
        } else {
            return {
                name: name,
                type: 'file',
                path: relativePath
            };
        }
    }

    async readFile(filePath: string): Promise<string | null> {
        try {
            let uri: vscode.Uri;
            
            if (path.isAbsolute(filePath)) {
                uri = vscode.Uri.file(filePath);
            } else {
                const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                if (!workspaceFolder) {
                    throw new Error('No workspace folder found');
                }
                uri = vscode.Uri.joinPath(workspaceFolder.uri, filePath);
            }

            const document = await vscode.workspace.openTextDocument(uri);
            return document.getText();
        } catch (error) {
            console.error(`Error reading file ${filePath}:`, error);
            return null;
        }
    }
}
