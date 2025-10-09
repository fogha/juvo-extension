import * as vscode from 'vscode';
import { ReactChatProvider } from './providers/reactChatProvider';
import { ChatCommands } from './commands/chatCommands';
import { Logger } from './utils/logger';

let chatProvider: ReactChatProvider;
let chatCommands: ChatCommands;

export function activate(context: vscode.ExtensionContext) {
    const logger = Logger.getInstance();
    
    logger.info('Juvo extension is now active!');
    vscode.window.showInformationMessage('Juvo extension activated!');

    // Create the chat provider
    chatProvider = new ReactChatProvider(context);
    logger.info('Chat provider created');

    // Create and register commands
    chatCommands = new ChatCommands(context, chatProvider);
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
    logger.info(`Webview provider registered for: ${ReactChatProvider.viewType}`);

    context.subscriptions.push(provider, chatProvider);
    
    // Auto-open the sidebar when extension activates
    setTimeout(() => {
        vscode.commands.executeCommand('workbench.view.extension.juvoContainer');
    }, 1000);
    
    logger.info('Extension fully activated');
}

export function deactivate() {
    const logger = Logger.getInstance();
    logger.info('Juvo extension is deactivated');
    
    if (chatProvider) {
        chatProvider.dispose();
    }
    
    if (logger) {
        logger.dispose();
    }
}
