import * as vscode from 'vscode';
import { ReactChatProvider } from './providers/reactChatProvider';
import { ChatCommands } from './commands/chatCommands';
import { Logger } from './utils/logger';

let chatProvider: ReactChatProvider;
let chatCommands: ChatCommands;

export function activate(context: vscode.ExtensionContext) {
    const logger = Logger.getInstance();
    
    logger.info('Juvo AI Assistant extension is now active!');
    vscode.window.showInformationMessage('Juvo AI Assistant activated with memory capabilities!');

    // Create the chat provider (which initializes the Agent)
    chatProvider = new ReactChatProvider(context);

    // Create and register commands with access to the agent
    chatCommands = new ChatCommands(context, chatProvider, chatProvider.getAgent());
    chatCommands.registerCommands();

    // Register the webview provider
    const provider = vscode.window.registerWebviewViewProvider(
        ReactChatProvider.viewType,
        chatProvider,
        {
            webviewOptions: {
                retainContextWhenHidden: true
            }
        }
    );
    context.subscriptions.push(provider, chatProvider);
    
    // Auto-open the sidebar when extension activates
    setTimeout(() => {
        vscode.commands.executeCommand('workbench.view.extension.juvoContainer');
    }, 1000);
    
    logger.info('Juvo AI Assistant fully initialized with agent memory system');
}

export function deactivate() {
    const logger = Logger.getInstance();
    
    if (chatProvider) {
        chatProvider.dispose();
    }
    
    if (logger) {
        logger.dispose();
    }
}
