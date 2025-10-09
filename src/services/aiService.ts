import { ChatConfig, WorkspaceContext } from '../types/chat';
import { ConfigService } from './configService';
import { Logger } from '../utils/logger';

interface ChatRequest {
    message: string;
    context?: WorkspaceContext;
}

interface ChatResponse {
    response: string;
    error?: string;
}

export class AIService {
    private static instance: AIService;
    private endpoint: string | null = null;

    public static getInstance(): AIService {
        if (!AIService.instance) {
            AIService.instance = new AIService();
        }
        return AIService.instance;
    }

    private constructor() {
        this.initializeEndpoint();
        
        // Listen for config changes
        ConfigService.getInstance().onConfigChanged(() => {
            this.initializeEndpoint();
        });
    }

    private initializeEndpoint(): void {
        const config = ConfigService.getInstance().getConfig();
        this.endpoint = config.endpoint || null;
    }

    async sendMessage(message: string, context?: WorkspaceContext): Promise<string> {
        if (!this.endpoint) {
            throw new Error('AI endpoint not configured. Please set your endpoint URL in Juvo settings.');
        }

        const logger = Logger.getInstance();
        
        try {
            const requestBody: ChatRequest = {
                message: this.buildUserMessage(message, context),
                context: context
            };

            logger.info(`Sending request to endpoint: ${this.endpoint}`);

            const response = await fetch(this.endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data: ChatResponse = await response.json();
            
            if (data.error) {
                throw new Error(data.error);
            }

            return data.response || 'No response generated';

        } catch (error) {
            logger.error('AI endpoint error', error as Error);
            throw new Error(`AI endpoint error: ${(error as Error).message}`);
        }
    }

    private buildUserMessage(message: string, context?: WorkspaceContext): string {
        let userMessage = message;

        if (context) {
            userMessage += '\n\n--- WORKSPACE CONTEXT ---\n';
            
            if (context.workspaceRoot) {
                userMessage += `\nWorkspace: ${context.workspaceRoot}\n`;
            }
            
            if (context.activeFile) {
                userMessage += `\nActive File: ${context.activeFile.fileName} (${context.activeFile.language})\n`;
                if (context.selection) {
                    userMessage += `Selected Code:\n\`\`\`${context.activeFile.language}\n${context.selection.text}\n\`\`\`\n`;
                }
            }

            if (context.openFiles.length > 0) {
                userMessage += `\nOpen Files (${context.openFiles.length}):\n`;
                context.openFiles.forEach(file => {
                    userMessage += `\n--- ${file.fileName} (${file.language}) ---\n`;
                    userMessage += `\`\`\`${file.language}\n${file.content}\n\`\`\`\n`;
                });
            }
        }

        return userMessage;
    }

    isConfigured(): boolean {
        return this.endpoint !== null;
    }

    getEndpoint(): string {
        return this.endpoint || 'Not configured';
    }
}
