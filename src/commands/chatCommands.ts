import * as vscode from 'vscode';
import { ReactChatProvider } from '../providers/reactChatProvider';
import { ConfigService } from '../services/configService';
import { AIService } from '../services/aiService';
import { Logger } from '../utils/logger';

export class ChatCommands {
    constructor(
        private context: vscode.ExtensionContext,
        private chatProvider: ReactChatProvider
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

        // Configure endpoint command
        const configureEndpointCommand = vscode.commands.registerCommand('juvo.configureEndpoint', async () => {
            const endpoint = await vscode.window.showInputBox({
                prompt: 'Enter your AI chat endpoint URL',
                placeHolder: 'https://your-api-endpoint.com/chat',
                value: ConfigService.getInstance().getConfig().endpoint
            });

            if (endpoint) {
                const configService = ConfigService.getInstance();
                await configService.updateConfig('endpoint', endpoint);
                vscode.window.showInformationMessage('Endpoint configured successfully!');
                logger.info('Endpoint configured');
            }
        });

        // Show status command
        const showStatusCommand = vscode.commands.registerCommand('juvo.showStatus', () => {
            const configService = ConfigService.getInstance();
            const aiService = AIService.getInstance();
            const config = configService.getConfig();
            
            const status = `
Juvo AI Chat Status:
- Configured: ${aiService.isConfigured() ? '✅' : '❌'}
- Endpoint: ${aiService.getEndpoint()}
- Auto-include files: ${config.autoIncludeOpenFiles ? '✅' : '❌'}
- Max context lines: ${config.maxContextLines}
            `.trim();

            vscode.window.showInformationMessage(status, { modal: true });
        });

        this.context.subscriptions.push(
            openChatCommand,
            toggleSidebarCommand,
            configureEndpointCommand,
            showStatusCommand
        );

        logger.info('Chat commands registered');
    }
}
