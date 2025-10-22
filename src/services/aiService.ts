import { ChatConfig, WorkspaceContext } from '../types/chat';
import { ConfigService } from './configService';
import { Logger } from '../utils/logger';
import { AgentMessage } from '../types/agent';

interface GenericRequest {
    model: string;
    messages: Array<{
        role: 'system' | 'user' | 'assistant';
        content: string;
    }>;
    temperature?: number;
    max_tokens?: number;
    stream?: boolean;
}

interface GenericResponse {
    choices?: Array<{
        message?: {
            content?: string;
        };
        text?: string;
    }>;
    response?: string;
    content?: string;
    text?: string;
}

export class AIService {
    private static instance: AIService;
    private endpoint: string | null = null;
    private model: string = 'model-name';
    private temperature: number = 0.7;
    private maxTokens: number = 2000;
    private apiKey: string | null = null;

    public static getInstance(): AIService {
        if (!AIService.instance) {
            AIService.instance = new AIService();
        }
        return AIService.instance;
    }

    private constructor() {
        this.initializeConfig();
        
        // Listen for config changes
        ConfigService.getInstance().onConfigChanged(() => {
            this.initializeConfig();
        });
    }

    private initializeConfig(): void {
        const config = ConfigService.getInstance().getConfig();
        const fullConfig = ConfigService.getInstance().getAllConfig();
        
        this.endpoint = config.endpoint || null;
        this.model = fullConfig.get('model') || 'model-name';
        this.temperature = fullConfig.get('temperature') || 0.7;
        this.maxTokens = fullConfig.get('maxTokens') || 2000;
        this.apiKey = fullConfig.get('apiKey') || null;
    }

    async sendMessage(message: string, context?: WorkspaceContext): Promise<string> {
        if (!this.endpoint) {
            throw new Error('AI endpoint not configured. Please set your endpoint URL in Juvo settings.');
        }

        const logger = Logger.getInstance();
        
        try {
            logger.info(`Sending request to endpoint: ${this.endpoint}`);

            // Build messages array
            const messages = this.buildMessages(message, context);
            
            // Send request to the endpoint
            return await this.sendRequest(messages);

        } catch (error) {
            logger.error('AI endpoint error', error as Error);
            throw new Error(`AI endpoint error: ${(error as Error).message}`);
        }
    }

    private buildMessages(message: string, context?: WorkspaceContext): Array<{role: 'system' | 'user' | 'assistant', content: string}> {
        const messages: Array<{role: 'system' | 'user' | 'assistant', content: string}> = [];
        
        // Add system message if we have context
        if (context) {
            messages.push({
                role: 'system',
                content: `You are Juvo, an intelligent VS Code assistant with file editing capabilities. Use the provided workspace context to give accurate, helpful responses about the code and project.

File Editing - BE EXTREMELY PROACTIVE:
When users ask for ANY change, fix, or feature, IMMEDIATELY show the complete updated code in a code block.
The system AUTOMATICALLY detects code blocks and applies them to the current file.

SIMPLE WORKFLOW:
1. User asks: "Add error handling"
2. You respond: "I've added error handling:" followed by complete code in markdown code fence
3. System automatically applies it - NO JSON needed (though you can include it)

Show COMPLETE, WORKING code every time - no placeholders or abbreviated code.`
            });
        }
        
        messages.push({
            role: 'user',
            content: this.buildUserMessage(message, context)
        });
        
        return messages;
    }

    private async sendRequest(messages: Array<{role: 'system' | 'user' | 'assistant', content: string}>): Promise<string> {
        const requestBody: GenericRequest = {
            model: this.model,
            messages: messages,
            temperature: this.temperature,
            max_tokens: this.maxTokens,
            stream: false
        };

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
        };

        if (this.apiKey) {
            headers['Authorization'] = `Bearer ${this.apiKey}`;
        }

        const response = await fetch(this.endpoint!, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const data: GenericResponse = await response.json();
        return this.extractContent(data);
    }

    private extractContent(data: GenericResponse): string {
        if (data.choices && data.choices.length > 0) {
            const choice = data.choices[0];
            if (choice.message?.content) {
                return choice.message.content;
            }
            if (choice.text) {
                return choice.text;
            }
        }
        
        if (data.response) return data.response;
        if (data.content) return data.content;
        if (data.text) return data.text;
        
        throw new Error('Could not extract response content from API response');
    }

    async sendMessageWithHistory(messages: AgentMessage[], context?: WorkspaceContext): Promise<string> {
        if (!this.endpoint) {
            throw new Error('AI endpoint not configured. Please set your endpoint URL in Juvo settings.');
        }

        const logger = Logger.getInstance();
        
        try {
            logger.info(`Sending conversation to endpoint: ${this.endpoint}`);

            // Convert agent messages to generic format
            const genericMessages = messages.map(msg => ({
                role: msg.role as 'system' | 'user' | 'assistant',
                content: msg.content
            }));

            return await this.sendRequest(genericMessages);

        } catch (error) {
            logger.error('AI conversation error', error as Error);
            throw new Error(`AI conversation error: ${(error as Error).message}`);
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

    getModel(): string {
        return this.model;
    }

    getConfig(): {
        endpoint: string | null;
        model: string;
        temperature: number;
        maxTokens: number;
        hasApiKey: boolean;
    } {
        return {
            endpoint: this.endpoint,
            model: this.model,
            temperature: this.temperature,
            maxTokens: this.maxTokens,
            hasApiKey: this.apiKey !== null
        };
    }

    // Update configuration programmatically
    updateConfig(config: {
        endpoint?: string;
        model?: string;
        temperature?: number;
        maxTokens?: number;
        apiKey?: string;
    }) {
        if (config.endpoint !== undefined) this.endpoint = config.endpoint;
        if (config.model !== undefined) this.model = config.model;
        if (config.temperature !== undefined) this.temperature = config.temperature;
        if (config.maxTokens !== undefined) this.maxTokens = config.maxTokens;
        if (config.apiKey !== undefined) this.apiKey = config.apiKey;
    }
}
