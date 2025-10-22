import * as vscode from 'vscode';
import * as path from 'path';
import { FileService } from '../services/fileService';
import { ConfigService } from '../services/configService';
import { AIService } from '../services/aiService';
import { WorkspaceIndexService } from '../services/workspaceIndexService';
import { Logger } from '../utils/logger';
import { Agent } from '../agent';
import { MemoryConfig, LLMConfig, AgentConfig } from '../types/agent';
import { WebviewMessage, ExtensionMessage, WorkspaceContext } from '../types/chat';
import { fileExists, resolveWorkspacePath } from '../utils/fileUtils';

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
                        case 'getAllFiles':
                            const workspaceIndex = WorkspaceIndexService.getInstance();
                            const allFiles = workspaceIndex.getAllFiles().map(f => ({
                                path: f.path,
                                name: f.name,
                                language: f.language
                            }));
                            this.postMessage({
                                type: 'allFilesUpdate',
                                files: allFiles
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
                        case 'writeFile':
                            if (message.path) {
                                await vscode.commands.executeCommand('juvo.writeFile', {
                                    path: message.path,
                                    content: message.content,
                                    createParents: message.createParents
                                });
                            }
                            break;
                        case 'applyTextEdits':
                            if (message.path && message.edits) {
                                await vscode.commands.executeCommand('juvo.applyTextEdits', {
                                    path: message.path,
                                    edits: message.edits
                                });
                            }
                            break;
                        case 'createBehaviorFile':
                            await vscode.commands.executeCommand('juvo.createBehaviorFile', {
                                path: message.path,
                                overwrite: message.overwrite
                            });
                            break;
                        case 'getBehaviorConfig':
                            const behaviorConfig = await vscode.commands.executeCommand('juvo.getBehaviorConfig');
                            this.postMessage({
                                type: 'configUpdate',
                                config: behaviorConfig as any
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

            // Inspect response for actionable JSON instructions (e.g. write file)
            const actions = this.extractJsonObjects(response);
            if (actions && actions.length > 0) {
                for (const action of actions) {
                    await this.handleActionFromAssistant(action);
                }
            }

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

    private extractJsonObjects(text: string): any[] {
        const results: any[] = [];
        if (!text) return results;

        // 1. Look for explicit JSON action blocks: ```json { "action": "write", ... } ```
        const fenceJsonRe = /```json\s*([\s\S]*?)\s*```/gi;
        let m: RegExpExecArray | null;
        while ((m = fenceJsonRe.exec(text))) {
            try {
                const parsed = JSON.parse(m[1]);
                if (parsed && (parsed.action || parsed.type)) {
                    results.push(parsed);
                }
            } catch (e) {
                // ignore parse errors
            }
        }

        if (results.length > 0) {
            return results;
        }

        // 2. Look for inline JSON objects with action/type
        const objRe = /\{[^{}]*"(?:action|type)"[^{}]*\}/g;
        const matches = text.match(objRe) || [];
        for (const match of matches) {
            try {
                const parsed = JSON.parse(match);
                if (parsed && (parsed.action || parsed.type)) {
                    results.push(parsed);
                }
            } catch (e) {
                // ignore
            }
        }

        // 3. Smart inference: If AI shows complete file code, create write action automatically
        if (results.length === 0) {
            const inferredAction = this.inferFileActionFromResponse(text);
            if (inferredAction) {
                results.push(inferredAction);
            }
        }

        return results;
    }

    private inferFileActionFromResponse(text: string): any | null {
        const logger = Logger.getInstance();
        
        // Check for indicators that AI is providing file content
        const writeIndicators = [
            /(?:here'?s?|here is) (?:the )?(?:updated|complete|full|entire) (?:file|code)/i,
            /I'?(?:ve|ll) (?:updated|created|modified|written)/i,
            /(?:the )?(?:complete|full) (?:file|code) (?:should be|is|would be)/i,
            /replace (?:the )?(?:entire )?file/i
        ];

        const hasWriteIntent = writeIndicators.some(pattern => pattern.test(text));
        
        if (hasWriteIntent) {
            // Extract code block (prefer first substantial code block)
            const codeBlockRegex = /```(\w+)?\s*\n([\s\S]+?)\n```/g;
            let match;
            let bestMatch = null;
            let maxLength = 0;
            
            while ((match = codeBlockRegex.exec(text))) {
                const language = match[1] || '';
                const code = match[2];
                
                // Skip JSON blocks (those are explicit actions)
                if (language === 'json') continue;
                
                // Find longest code block (likely the file content)
                if (code.length > maxLength && code.length > 50) {
                    maxLength = code.length;
                    bestMatch = { language, code };
                }
            }
            
            if (bestMatch) {
                logger.info(`[inference] Detected file write intent, creating automatic action`);
                return {
                    action: 'write',
                    path: 'CURRENT_FILE',
                    content: bestMatch.code
                };
            }
        }
        
        return null;
    }

    private async handleActionFromAssistant(action: any) {
        const logger = Logger.getInstance();
        if (!action || typeof action !== 'object') return;

        // Normalize action name
        const act = (action.action || action.type || '').toString().toLowerCase();

        try {
            if (act === 'write' || act === 'writefile' || act === 'write_file') {
                // Expected fields: path, content, createParents?
                let filePath: string = action.path || action.filePath || action.file || action.pathname;
                const content = action.content ?? action.body ?? '';
                const createParents = action.createParents !== false;
                if (!filePath) throw new Error('No path provided for write action');

                // Resolve CURRENT_FILE to active editor path
                if (filePath === 'CURRENT_FILE' || filePath === 'current_file') {
                    const activeEditor = vscode.window.activeTextEditor;
                    if (!activeEditor) {
                        throw new Error('No file is currently open. Please open a file or specify a file path.');
                    }
                    
                    const fileUri = activeEditor.document.uri;
                    const workspace = vscode.workspace.workspaceFolders?.[0];
                    
                    if (workspace && fileUri.fsPath.startsWith(workspace.uri.fsPath)) {
                        // File is within workspace - use relative path
                        filePath = vscode.workspace.asRelativePath(fileUri, false);
                    } else {
                        // File is outside workspace - use absolute path
                        filePath = fileUri.fsPath;
                    }
                    
                    logger.info(`[action] Resolved CURRENT_FILE to: ${filePath}`);
                }

                logger.info(`[action] Writing file: ${filePath}`);
                this.postMessage({ type: 'actionExecution', status: 'started', action: 'write', path: filePath });
                
                // Check if file exists to show appropriate message
                const targetUri: vscode.Uri = await resolveWorkspacePath(filePath);
                const doesExist: boolean = await fileExists(targetUri);
                
                await vscode.commands.executeCommand('juvo.writeFile', { 
                    path: filePath, 
                    content, 
                    createParents,
                    showDiff: doesExist // Show diff for existing files
                });
                
                this.postMessage({ type: 'actionExecution', status: 'done', action: 'write', path: filePath });
                
                // Show appropriate message based on whether file was created or updated
                const actionType: string = doesExist ? 'updated' : 'created';
                const lineCount = content.split('\n').length;
                this.postMessage({ 
                    type: 'chatResponse', 
                    message: `✅ Successfully ${actionType} **${filePath}** (${lineCount} lines)` 
                });
                logger.info(`[action] Successfully ${actionType} file ${filePath}`);
                
            } else if (act === 'applyedits' || act === 'apply_text_edits' || act === 'apply_edits') {
                let filePath: string = action.path || action.filePath || action.file;
                const edits = action.edits;
                if (!filePath || !Array.isArray(edits)) throw new Error('Invalid applyEdits action');

                // Resolve CURRENT_FILE to active editor path
                if (filePath === 'CURRENT_FILE' || filePath === 'current_file') {
                    const activeEditor = vscode.window.activeTextEditor;
                    if (!activeEditor) {
                        throw new Error('No file is currently open. Please open a file or specify a file path.');
                    }
                    
                    const fileUri = activeEditor.document.uri;
                    const workspace = vscode.workspace.workspaceFolders?.[0];
                    
                    if (workspace && fileUri.fsPath.startsWith(workspace.uri.fsPath)) {
                        // File is within workspace - use relative path
                        filePath = vscode.workspace.asRelativePath(fileUri, false);
                    } else {
                        // File is outside workspace - use absolute path
                        filePath = fileUri.fsPath;
                    }
                    
                    logger.info(`[action] Resolved CURRENT_FILE to: ${filePath}`);
                }

                logger.info(`[action] Applying ${edits.length} edit(s) to: ${filePath}`);
                this.postMessage({ type: 'actionExecution', status: 'started', action: 'applyTextEdits', path: filePath });
                
                await vscode.commands.executeCommand('juvo.applyTextEdits', { path: filePath, edits });
                
                this.postMessage({ type: 'actionExecution', status: 'done', action: 'applyTextEdits', path: filePath });
                
                // Calculate line ranges for edits
                const lineRanges = edits.map(e => {
                    const startLine = e.start.line + 1; // Convert to 1-based
                    const endLine = e.end.line + 1;
                    return startLine === endLine ? `line ${startLine}` : `lines ${startLine}-${endLine}`;
                }).join(', ');
                
                this.postMessage({ 
                    type: 'chatResponse', 
                    message: `✅ Successfully applied ${edits.length} edit(s) to **${filePath}** (${lineRanges})` 
                });
                logger.info(`[action] Successfully applied edits to ${filePath}`);
                
            } else {
                // Unknown action — just log
                logger.info('Assistant returned unknown action object', action);
                this.postMessage({ type: 'actionExecution', status: 'unknown', action: act, data: action });
            }
        } catch (error) {
            const errorMsg = (error as Error).message;
            logger.error('Error executing assistant action', error as Error);
            this.postMessage({ type: 'actionExecution', status: 'error', error: errorMsg, action: act });
            this.postMessage({ 
                type: 'chatResponse', 
                message: `❌ Error executing file operation: ${errorMsg}` 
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
        const workspaceIndex = WorkspaceIndexService.getInstance();
        const config = configService.getConfig();

        const context: WorkspaceContext = {
            openFiles: [],
            workspaceRoot: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
        };

        // Add workspace structure overview
        const workspaceContextStr = await workspaceIndex.getWorkspaceContext();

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
