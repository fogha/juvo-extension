import * as vscode from 'vscode';
import * as path from 'path';
import { FileService } from '../services/fileService';
import { ConfigService } from '../services/configService';
import { AIService } from '../services/aiService';
import { Logger } from '../utils/logger';
import { Agent } from '../agent';
import { MemoryConfig, LLMConfig, AgentConfig } from '../types/agent';
import { WebviewMessage, ExtensionMessage, WorkspaceContext } from '../types/chat';

export class ReactChatProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'juvoChatView';
    private _view?: vscode.WebviewView;
    private _fileWatcher?: vscode.FileSystemWatcher;
    private agent!: Agent;
    private statusBarItem?: vscode.StatusBarItem;

    constructor(private readonly _context: vscode.ExtensionContext) {
        this.setupFileWatcher();
        this.initializeAgent();
    }

    private initializeAgent() {
        const config = ConfigService.getInstance().getAllConfig();
        
        const memoryConfig: MemoryConfig = {
            maxShortTermMessages: config.get('memory.maxShortTermMessages', 20),
            maxLongTermItems: config.get('memory.maxLongTermItems', 1000),
            memoryRetentionDays: config.get('memory.retentionDays', 30),
            autoSummarizeThreshold: 50,
            importanceThreshold: 5,
            enableWorkspaceIsolation: config.get('memory.enableWorkspaceIsolation', true)
        };

        const llmConfig: LLMConfig = {
            provider: 'custom', // Will be auto-detected by AIService
            endpoint: config.get('endpoint', ''),
            apiKey: config.get('apiKey', ''),
            model: config.get('model', 'gpt-3.5-turbo'),
            temperature: config.get('temperature', 0.7),
            maxTokens: config.get('maxTokens', 2000),
            streaming: false,
            timeout: 30000
        };

        const agentConfig: AgentConfig = {
            memory: memoryConfig,
            llm: llmConfig,
            capabilities: ['analyzeCode', 'readFile', 'searchMemory', 'learnWorkspace', 'buildContext'],
            autoLearn: config.get('agent.autoLearn', true),
            contextWindow: config.get('agent.contextWindow', 10)
        };

        this.agent = new Agent(this._context, agentConfig);
        
        // Initialize status bar only once
        if (!this.statusBarItem) {
            this.initializeStatusBar();
        } else {
            this.updateStatusBar();
        }
        
        // Listen for config changes and reinitialize agent if needed
        ConfigService.getInstance().onConfigChanged(() => {
            this.initializeAgent();
            // Send updated config to webview
            const config = ConfigService.getInstance().getConfig();
            this.postMessage({
                type: 'configUpdate',
                config: config
            });
        });
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                this._context.extensionUri,
                vscode.Uri.joinPath(this._context.extensionUri, 'media')
            ]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        // Handle messages from the React webview
        webviewView.webview.onDidReceiveMessage(
            async (message: WebviewMessage) => {
                const logger = Logger.getInstance();
                const fileService = FileService.getInstance();

                try {
                    switch (message.type) {
                        case 'sendMessage':
                            if (message.text) {
                                await this.handleChatMessage(message.text, message.selectedFiles);
                            }
                            break;
                        case 'getFileTree':
                            const fileTree = await fileService.buildFileTree();
                            this.postMessage({
                                type: 'fileTreeUpdate',
                                fileTree: fileTree || undefined
                            });
                            break;
                        case 'readFile':
                            if (message.filePath) {
                                const content = await fileService.readFile(message.filePath);
                                this.postMessage({
                                    type: 'fileContentUpdate',
                                    filePath: message.filePath,
                                    content: content || undefined
                                });
                            }
                            break;
                        case 'getContext':
                            const context = await this.buildWorkspaceContext(message.selectedFiles);
                            this.postMessage({
                                type: 'contextUpdate',
                                context: context
                            });
                            break;
                        case 'clearMemory':
                            await this.handleClearMemory();
                            break;
                        case 'searchMemory':
                            if (message.query) {
                                await this.handleSearchMemory(message.query, message.limit);
                            }
                            break;
                        case 'getMemoryStatus':
                            await this.handleGetMemoryStatus();
                            break;
                        case 'exportMemory':
                            await this.handleExportMemory();
                            break;
                        case 'getConfig':
                            const configService = ConfigService.getInstance();
                            const config = configService.getConfig();
                            this.postMessage({
                                type: 'configUpdate',
                                config: config
                            });
                            break;
                    }
                } catch (error) {
                    logger.error('Error handling webview message', error as Error);
                    this.postMessage({
                        type: 'error',
                        message: 'An error occurred while processing your request'
                    });
                }
            },
            undefined,
            this._context.subscriptions
        );
    }

    private async handleChatMessage(message: string, selectedFiles?: {path: string; type: string}[]) {
        const logger = Logger.getInstance();
        const aiService = AIService.getInstance();

        try {
            if (!aiService.isConfigured()) {
                this.postMessage({
                    type: 'error',
                    message: 'Please configure your endpoint URL in Juvo settings'
                });
                return;
            }

            // Build workspace context
            const context = await this.buildWorkspaceContext(selectedFiles);
        

            // Use Agent instead of direct AIService
            const response = await this.agent.processMessage(message, context);
            
            this.postMessage({
                type: 'chatResponse',
                message: response
            });

            // Send updated memory status
            this.postMessage({
                type: 'memoryStatus',
                memoryStats: this.agent.getStatus().memoryStats
            });

            // Update status bar with new memory stats
            this.updateStatusBar();

            logger.info(`Agent processed message: ${message.substring(0, 50)}...`);

        } catch (error) {
            logger.error('Error handling chat message', error as Error);
            this.postMessage({
                type: 'error',
                message: `Error: ${(error as Error).message}`
            });
        }
    }

    private async handleClearMemory() {
        try {
            await this.agent.clearAllMemory();
            this.postMessage({
                type: 'chatResponse',
                message: '🧠 Memory cleared successfully!'
            });
            this.postMessage({
                type: 'memoryStatus',
                memoryStats: this.agent.getStatus().memoryStats
            });
        } catch (error) {
            this.postMessage({
                type: 'error',
                message: `Error clearing memory: ${(error as Error).message}`
            });
        }
    }

    private async handleSearchMemory(query: string, limit?: number) {
        try {
            const results = await this.agent.searchMemory(query, limit);
            this.postMessage({
                type: 'memorySearchResults',
                searchResults: results
            });
        } catch (error) {
            this.postMessage({
                type: 'error',
                message: `Error searching memory: ${(error as Error).message}`
            });
        }
    }

    private async handleGetMemoryStatus() {
        try {
            const status = this.agent.getStatus();
            this.postMessage({
                type: 'memoryStatus',
                memoryStats: status.memoryStats
            });
        } catch (error) {
            this.postMessage({
                type: 'error',
                message: `Error getting memory status: ${(error as Error).message}`
            });
        }
    }

    private async handleExportMemory() {
        try {
            const exportData = await this.agent.exportMemory();
            this.postMessage({
                type: 'memoryExported',
                exportData: exportData
            });
        } catch (error) {
            this.postMessage({
                type: 'error',
                message: `Error exporting memory: ${(error as Error).message}`
            });
        }
    }

    public openChat() {
        if (this._view) {
            this._view.show?.(true);
        } else {
            // Fallback: open in new panel
            const panel = vscode.window.createWebviewPanel(
                'juvoChat',
                'Juvo AI Chat',
                vscode.ViewColumn.Beside,
                {
                    enableScripts: true,
                    localResourceRoots: [
                        this._context.extensionUri,
                        vscode.Uri.joinPath(this._context.extensionUri, 'media')
                    ]
                }
            );

            panel.webview.html = this._getHtmlForWebview(panel.webview);
        }
    }

    private setupFileWatcher() {
        if (vscode.workspace.workspaceFolders) {
            this._fileWatcher = vscode.workspace.createFileSystemWatcher('**/*');
            this._fileWatcher.onDidChange(() => {
                // Optionally refresh context when files change
            });
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview): string {
        // Get the React bundle
        const scriptUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._context.extensionUri, 'media', 'webview.js')
        );

        // Use a nonce to only allow specific scripts to be run
        const nonce = getNonce();

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
    <title>Juvo</title>
</head>
<body>
    <div id="root"></div>
    <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
    }

    private async buildWorkspaceContext(selectedFiles?: {path: string; type: string}[]): Promise<WorkspaceContext> {
        const fileService = FileService.getInstance();
        const configService = ConfigService.getInstance();
        const config = configService.getConfig();

        const context: WorkspaceContext = {
            openFiles: [],
            workspaceRoot: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
        };

        // Add selected files context
        if (selectedFiles && selectedFiles.length > 0) {
            for (const selectedFile of selectedFiles) {
                if (selectedFile.type === 'file') {
                    const content = await fileService.readFile(selectedFile.path);
                    if (content) {
                        context.openFiles.push({
                            fileName: path.basename(selectedFile.path),
                            filePath: selectedFile.path,
                            content: content,
                            language: this.getLanguageFromPath(selectedFile.path),
                            lineCount: content.split('\n').length
                        });
                    }
                }
            }
        }

        // Add open files if configured
        if (config.autoIncludeOpenFiles) {
            const openFiles = await fileService.getAllOpenFiles();
            context.openFiles.push(...openFiles);
        }

        // Add active file context
        const currentFile = await fileService.getCurrentFileContext();
        if (currentFile) {
            context.activeFile = currentFile;
            
            // Add selection if available
            const editor = vscode.window.activeTextEditor;
            if (editor && !editor.selection.isEmpty) {
                context.selection = {
                    text: editor.document.getText(editor.selection),
                    start: {
                        line: editor.selection.start.line,
                        character: editor.selection.start.character
                    },
                    end: {
                        line: editor.selection.end.line,
                        character: editor.selection.end.character
                    }
                };
            }
        }

        return context;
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
            '.scala': 'scala',
            '.html': 'html',
            '.css': 'css',
            '.scss': 'scss',
            '.less': 'less',
            '.json': 'json',
            '.xml': 'xml',
            '.yaml': 'yaml',
            '.yml': 'yaml',
            '.md': 'markdown',
            '.sql': 'sql',
            '.sh': 'shellscript',
            '.ps1': 'powershell'
        };
        
        return languageMap[ext] || 'plaintext';
    }

    private postMessage(message: ExtensionMessage): void {
        this._view?.webview.postMessage(message);
    }

    public getAgent(): Agent {
        return this.agent;
    }

    private initializeStatusBar() {
        this.statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 
            100
        );
        this.updateStatusBar();
        this.statusBarItem.show();
    }

    private updateStatusBar() {
        if (!this.statusBarItem) return;

        const aiService = AIService.getInstance();
        const config = aiService.getConfig();
        
        if (!aiService.isConfigured()) {
            this.statusBarItem.text = '$(warning) Juvo: Setup Required';
            this.statusBarItem.tooltip = 'Click to configure Juvo AI Assistant';
            this.statusBarItem.command = 'juvo.configureEndpoint';
            this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        } else {
            const memoryStats = this.agent?.getStatus()?.memoryStats;
            
            this.statusBarItem.text = `$(check) Juvo`;
            this.statusBarItem.tooltip = `Juvo AI Assistant\n` +
                `Model: ${config.model}\n` +
                `Endpoint: ${config.endpoint}\n` +
                (memoryStats ? `Memory: ${memoryStats.shortTermCount}/${memoryStats.longTermCount} items\n` : '') +
                `\nLeft-click: Status | Right-click: Settings`;
            this.statusBarItem.command = 'juvo.showStatus';
            this.statusBarItem.backgroundColor = undefined;
        }
    }


    public dispose() {
        this._fileWatcher?.dispose();
        this.statusBarItem?.dispose();
        this.agent?.dispose();
    }
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}
