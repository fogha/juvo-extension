import * as vscode from 'vscode';
import { ReactChatProvider } from '../providers/reactChatProvider';
import { ConfigService } from '../services/configService';
import { AIService } from '../services/aiService';
import { Logger } from '../utils/logger';
import { Agent } from '../agent';

export class ChatCommands {
    constructor(
        private context: vscode.ExtensionContext,
        private chatProvider: ReactChatProvider,
        private agent?: Agent
    ) {}

    registerCommands(): void {
        const logger = Logger.getInstance();

        // Open chat command
        const openChatCommand = vscode.commands.registerCommand('juvo.openChat', () => {
            logger.info('Opening Juvo Chat');
            this.chatProvider.openChat();
        });

        // Toggle sidebar command
        const toggleSidebarCommand = vscode.commands.registerCommand('juvo.toggleSidebar', () => {
            logger.info('Toggling Juvo sidebar');
            vscode.commands.executeCommand('workbench.view.extension.juvoContainer');
        });

        // Show status command
        const showStatusCommand = vscode.commands.registerCommand('juvo.showStatus', () => {
            const configService = ConfigService.getInstance();
            const aiService = AIService.getInstance();
            const config = configService.getConfig();
            const aiConfig = aiService.getConfig();
            
            let status = `
Juvo AI Assistant Status:
- Configured: ${aiService.isConfigured() ? '✅' : '❌'}
- Endpoint: ${aiService.getEndpoint()}
- Model: ${aiConfig.model}
- Auto-include files: ${config.autoIncludeOpenFiles ? '✅' : '❌'}
- Max context lines: ${config.maxContextLines}`;

            vscode.window.showInformationMessage(status.trim(), { modal: true });
        });

        const clearConversationCommand = vscode.commands.registerCommand('juvo.clearConversation', () => {
            if (!this.agent) {
                vscode.window.showErrorMessage('Agent not initialized');
                return;
            }

            this.agent.clearConversation();
            vscode.window.showInformationMessage('Current conversation cleared!');
            logger.info('Conversation cleared by user command');
        });

        this.context.subscriptions.push(
            openChatCommand,
            toggleSidebarCommand,
            showStatusCommand,
            clearConversationCommand,
        );
    }
}
