import * as vscode from 'vscode';
import * as path from 'path';
import { Logger } from '../utils/logger';

interface FileIndex {
  path: string;
  name: string;
  language: string;
  size: number;
  lastModified: number;
}

interface WorkspaceIndex {
  files: Map<string, FileIndex>;
  lastUpdated: number;
  totalFiles: number;
}

export class WorkspaceIndexService {
  private static instance: WorkspaceIndexService;
  private index: WorkspaceIndex;
  private logger: Logger;
  private isIndexing: boolean = false;
  private indexWatcher?: vscode.FileSystemWatcher;

  private constructor() {
    this.logger = Logger.getInstance();
    this.index = {
      files: new Map(),
      lastUpdated: 0,
      totalFiles: 0
    };
    this.setupFileWatcher();
  }

  public static getInstance(): WorkspaceIndexService {
    if (!WorkspaceIndexService.instance) {
      WorkspaceIndexService.instance = new WorkspaceIndexService();
    }
    return WorkspaceIndexService.instance;
  }

  private setupFileWatcher() {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) return;

    this.indexWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(workspaceFolder, '**/*'),
      false,
      false,
      false
    );

    this.indexWatcher.onDidCreate(uri => this.addFileToIndex(uri));
    this.indexWatcher.onDidChange(uri => this.updateFileInIndex(uri));
    this.indexWatcher.onDidDelete(uri => this.removeFileFromIndex(uri));
  }

  public async buildIndex(): Promise<void> {
    if (this.isIndexing) {
      this.logger.info('Index build already in progress');
      return;
    }

    this.isIndexing = true;
    const startTime = Date.now();
    this.logger.info('Building workspace index...');

    try {
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (!workspaceFolder) {
        this.logger.warn('No workspace folder found');
        return;
      }

      const files = await vscode.workspace.findFiles(
        '**/*',
        '{**/node_modules/**,**/.git/**,**/dist/**,**/out/**,**/.vscode/**,**/.juvo/**}'
      );

      this.index.files.clear();

      for (const fileUri of files) {
        try {
          const stat = await vscode.workspace.fs.stat(fileUri);
          if (stat.type === vscode.FileType.File) {
            await this.addFileToIndex(fileUri, stat);
          }
        } catch (error) {
          // Skip files that can't be accessed
        }
      }

      this.index.lastUpdated = Date.now();
      this.index.totalFiles = this.index.files.size;

      const duration = Date.now() - startTime;
      this.logger.info(`Workspace index built: ${this.index.totalFiles} files in ${duration}ms`);
    } catch (error) {
      this.logger.error('Error building workspace index:', error as Error);
    } finally {
      this.isIndexing = false;
    }
  }

  private async addFileToIndex(uri: vscode.Uri, stat?: vscode.FileStat): Promise<void> {
    try {
      if (!stat) {
        stat = await vscode.workspace.fs.stat(uri);
      }

      if (stat.type !== vscode.FileType.File) return;

      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (!workspaceFolder) return;

      const relativePath = path.relative(workspaceFolder.uri.fsPath, uri.fsPath);
      
      this.index.files.set(uri.fsPath, {
        path: relativePath,
        name: path.basename(uri.fsPath),
        language: this.getLanguageFromPath(uri.fsPath),
        size: stat.size,
        lastModified: stat.mtime
      });
    } catch (error) {
      // Skip problematic files
    }
  }

  private async updateFileInIndex(uri: vscode.Uri): Promise<void> {
    await this.addFileToIndex(uri);
  }

  private removeFileFromIndex(uri: vscode.Uri): void {
    this.index.files.delete(uri.fsPath);
  }

  private getLanguageFromPath(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const languageMap: { [key: string]: string } = {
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
      '.json': 'json',
      '.md': 'markdown',
      '.sql': 'sql',
      '.sh': 'shellscript',
      '.yml': 'yaml',
      '.yaml': 'yaml',
      '.xml': 'xml'
    };
    return languageMap[ext] || 'plaintext';
  }

  public getAllFiles(): FileIndex[] {
    return Array.from(this.index.files.values());
  }

  public searchFiles(query: string): FileIndex[] {
    const lowerQuery = query.toLowerCase();
    return Array.from(this.index.files.values()).filter(file =>
      file.name.toLowerCase().includes(lowerQuery) ||
      file.path.toLowerCase().includes(lowerQuery)
    );
  }

  public getFileByPath(filePath: string): FileIndex | undefined {
    return this.index.files.get(filePath);
  }

  public getIndexStats() {
    const filesByLanguage = new Map<string, number>();
    this.index.files.forEach(file => {
      filesByLanguage.set(file.language, (filesByLanguage.get(file.language) || 0) + 1);
    });

    return {
      totalFiles: this.index.totalFiles,
      lastUpdated: this.index.lastUpdated,
      filesByLanguage: Object.fromEntries(filesByLanguage)
    };
  }

  public async getWorkspaceContext(): Promise<string> {
    const stats = this.getIndexStats();
    const files = this.getAllFiles();
    
    const fileTypes = Object.entries(stats.filesByLanguage)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([lang, count]) => `  - ${lang}: ${count} files`)
      .join('\n');

    const recentFiles = files
      .sort((a, b) => b.lastModified - a.lastModified)
      .slice(0, 20)
      .map(f => `  - ${f.path}`)
      .join('\n');

    return `
--- WORKSPACE STRUCTURE ---
Total Files: ${stats.totalFiles}
Last Indexed: ${new Date(stats.lastUpdated).toLocaleString()}

File Types:
${fileTypes}

Recent Files:
${recentFiles}
`;
  }

  public dispose() {
    this.indexWatcher?.dispose();
  }
}

