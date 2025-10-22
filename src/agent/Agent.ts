import * as vscode from 'vscode';
import { MemoryManager } from './Memory';
import { AIService } from '../services/aiService';
import { Logger } from '../utils/logger';
import { 
    AgentMessage, 
    AgentCapability, 
    AgentConfig, 
    AgentStatus,
    CapabilityContext,
    CapabilityResult,
    MemoryQuery,
    WorkspaceKnowledge,
    MemoryItem,
    WorkspaceContext
} from '../types';

export class Agent {
    private memory: MemoryManager;
    private aiService: AIService;
    private logger: Logger;
    private config: AgentConfig;
    private capabilities: Map<string, AgentCapability> = new Map();
    private currentConversationId: string | null = null;
    private systemPrompt: string;

    constructor(
        context: vscode.ExtensionContext,
        config: AgentConfig
    ) {
        this.config = config;
        this.logger = Logger.getInstance();
        this.aiService = AIService.getInstance();
        this.memory = new MemoryManager(context, config.memory);
        this.systemPrompt = config.systemPrompt || this.getDefaultSystemPrompt();
        
        this.registerDefaultCapabilities();
        this.logger.info('Agent initialized successfully');
    }

    private getDefaultSystemPrompt(): string {
        return `You are Juvo, an intelligent VS Code assistant with persistent memory capabilities and file editing abilities.

Key abilities:
- Remember conversations and learn from interactions
- Understand workspace context and code structure
- Provide contextual assistance based on previous conversations
- Learn and adapt to user preferences and coding patterns
- Create, modify, and refactor code files directly

File Editing Capabilities:
You can perform file operations by including JSON actions in your response. When you need to create or modify files, include a JSON code block with the appropriate action:

**To create or overwrite a file:**
\`\`\`json
{
  "action": "write",
  "path": "relative/path/to/file.ts",
  "content": "// Complete file content here\\nconst example = 'code';",
  "createParents": true
}
\`\`\`

**To write to the currently open/active file (use when user says "this file" or wants to modify the open file):**
\`\`\`json
{
  "action": "write",
  "path": "CURRENT_FILE",
  "content": "// Complete updated file content"
}
\`\`\`

**To apply precise edits to specific lines:**
\`\`\`json
{
  "action": "applyEdits",
  "path": "relative/path/to/file.ts",
  "edits": [
    {
      "start": {"line": 10, "character": 0},
      "end": {"line": 12, "character": 0},
      "newText": "// New code to replace lines 10-12\\n"
    }
  ]
}
\`\`\`

**For edits to the current file, use "CURRENT_FILE" as the path:**
\`\`\`json
{
  "action": "applyEdits",
  "path": "CURRENT_FILE",
  "edits": [...]
}
\`\`\`

Guidelines for file editing - BE EXTREMELY PROACTIVE:
- When users ask for ANY code change, fix, or feature, IMMEDIATELY provide the complete file content in a code block
- DO NOT ask permission - just provide the solution
- Format: Say "Here's the updated file:" or "I've updated the code:" then show the COMPLETE code in a markdown code block
- The system will AUTOMATICALLY detect your code block and apply it to the current file
- Examples of when to IMMEDIATELY show code:
  * "Add error handling" → Show complete updated code
  * "Fix the bug" → Show complete fixed code  
  * "Implement X feature" → Show complete code with feature
  * "Refactor this" → Show complete refactored code
- Always show COMPLETE, WORKING code - no placeholders, no "// rest of code here" comments
- If you want to be explicit, include a JSON action block, but it's NOT required - showing code is enough

General Guidelines:
- Be concise but thorough in responses
- Reference previous conversations when relevant
- Learn from user feedback and remember preferences
- When you learn something important, acknowledge it explicitly
- Use workspace context to provide more accurate assistance
- When suggesting file changes, clearly explain the rationale

Code Display Guidelines:
- Always use proper markdown code blocks with language specifiers for code snippets
- Format: \`\`\`language\\n code \\n\`\`\`
- Use inline code \`like this\` for short code references, function names, or variables
- When showing file changes, explain what changed before and after the JSON action
- Keep code examples readable with proper indentation

Memory instructions:
- When users say "remember" or "note", store the information in long-term memory
- Learn patterns from code discussions and store as workspace knowledge
- Maintain conversation context for better continuity`;
    }

    private registerDefaultCapabilities() {
        // Code analysis capability
        this.registerCapability({
            name: 'analyzeCode',
            description: 'Analyze selected code or current file',
            category: 'analysis',
            execute: async (context: CapabilityContext) => {
                const editor = vscode.window.activeTextEditor;
                if (!editor) {
                    return { success: false, error: 'No active editor' };
                }

                const selection = editor.selection;
                const code = selection.isEmpty ? 
                    editor.document.getText() : 
                    editor.document.getText(selection);
                
                const language = editor.document.languageId;
                const fileName = editor.document.fileName;

                return {
                    success: true,
                    data: { code, language, fileName, hasSelection: !selection.isEmpty },
                    message: `Analyzed ${selection.isEmpty ? 'file' : 'selection'}: ${fileName}`,
                    shouldRemember: true,
                    memoryTags: ['code-analysis', `lang:${language}`]
                };
            }
        });

        // File reading capability
        this.registerCapability({
            name: 'readFile',
            description: 'Read and understand file content',
            category: 'workspace',
            execute: async (context: CapabilityContext) => {
                const editor = vscode.window.activeTextEditor;
                if (!editor) {
                    return { success: false, error: 'No active file' };
                }

                const content = editor.document.getText();
                const fileName = editor.document.fileName;
                const language = editor.document.languageId;
                const lineCount = editor.document.lineCount;

                return {
                    success: true,
                    data: { content, fileName, language, lineCount },
                    message: `Read file: ${fileName} (${lineCount} lines)`,
                    shouldRemember: false
                };
            }
        });

        // Memory search capability
        this.registerCapability({
            name: 'searchMemory',
            description: 'Search through stored memories and knowledge',
            category: 'memory',
            execute: async (context: CapabilityContext) => {
                const query: MemoryQuery = {
                    query: context.parameters?.query || context.message,
                    limit: context.parameters?.limit || 10
                };

                const results = await this.memory.searchMemory(query);
                
                return {
                    success: true,
                    data: results,
                    message: `Found ${results.totalCount} relevant memories`,
                    shouldRemember: false
                };
            }
        });

        // Workspace knowledge capability
        this.registerCapability({
            name: 'learnWorkspace',
            description: 'Learn and store workspace-specific knowledge',
            category: 'workspace',
            execute: async (context: CapabilityContext) => {
                const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
                if (!workspaceFolder) {
                    return { success: false, error: 'No workspace open' };
                }

                // Extract knowledge from the context
                const knowledge: WorkspaceKnowledge = {
                    id: `knowledge_${Date.now()}`,
                    workspaceId: this.getWorkspaceId(),
                    type: 'codebase',
                    summary: context.parameters?.summary || 'General workspace knowledge',
                    details: context.parameters?.details || context.message,
                    confidence: context.parameters?.confidence || 0.8,
                    lastUpdated: new Date(),
                    sources: context.parameters?.sources || []
                };

                this.memory.addWorkspaceKnowledge(knowledge);

                return {
                    success: true,
                    data: knowledge,
                    message: 'Workspace knowledge stored successfully',
                    shouldRemember: true,
                    memoryTags: ['workspace-learning', knowledge.type]
                };
            }
        });

        // Context building capability
        this.registerCapability({
            name: 'buildContext',
            description: 'Build comprehensive context from workspace and memory',
            category: 'analysis',
            execute: async (context: CapabilityContext) => {
                const workspaceContext = context.workspaceContext;
                const memoryContext = this.memory.getConversationContext(5);
                const relevantKnowledge = await this.memory.searchMemory({
                    query: context.message,
                    type: 'knowledge',
                    limit: 3
                });

                return {
                    success: true,
                    data: {
                        workspace: workspaceContext,
                        memory: memoryContext,
                        knowledge: relevantKnowledge.knowledge
                    },
                    message: 'Context built successfully',
                    shouldRemember: false
                };
            }
        });
    }

    registerCapability(capability: AgentCapability) {
        this.capabilities.set(capability.name, capability);
        this.logger.info(`Registered capability: ${capability.name}`);
    }

    async processMessage(
        userMessage: string,
        workspaceContext?: WorkspaceContext
    ): Promise<string> {
        try {
            // Start new conversation if needed
            if (!this.currentConversationId) {
                this.currentConversationId = `conv_${Date.now()}`;
            }

            // Create user message
            const userMsg: AgentMessage = {
                id: this.generateId(),
                role: 'user',
                content: userMessage,
                timestamp: new Date(),
                context: workspaceContext
            };

            // Add to memory
            this.memory.addToShortTerm(userMsg);

            // Check for capability invocations
            const capabilityResult = await this.checkAndExecuteCapabilities(userMessage, workspaceContext);
            
            // Build enhanced context for LLM
            const enhancedContext = await this.buildEnhancedContext(userMessage, workspaceContext);
            
            // Prepare messages for LLM
            const messages = this.buildLLMMessages(enhancedContext);

            // Get AI response
            const response = await this.aiService.sendMessage(
                this.buildContextualMessage(userMessage, enhancedContext),
                workspaceContext
            );

            // Create assistant message
            const assistantMsg: AgentMessage = {
                id: this.generateId(),
                role: 'assistant',
                content: response,
                timestamp: new Date(),
                metadata: {
                    model: 'current', // Could be enhanced to track actual model
                    capabilities: capabilityResult ? [capabilityResult.capability] : []
                }
            };

            // Add response to memory
            this.memory.addToShortTerm(assistantMsg);

            // Process memory instructions and learning
            await this.processMemoryInstructions(userMessage, response, workspaceContext);

            // Learn from the interaction
            await this.learnFromInteraction(userMessage, response, workspaceContext);

            this.logger.info(`Processed message: ${userMessage.substring(0, 50)}...`);

            return response;

        } catch (error) {
            this.logger.error('Agent processing error', error as Error);
            
            // Add error to memory for learning
            const errorMsg: AgentMessage = {
                id: this.generateId(),
                role: 'system',
                content: `Error processing message: ${(error as Error).message}`,
                timestamp: new Date()
            };
            this.memory.addToShortTerm(errorMsg);
            
            throw error;
        }
    }

    private async checkAndExecuteCapabilities(
        message: string, 
        workspaceContext?: WorkspaceContext
    ): Promise<{ capability: string; result: CapabilityResult } | null> {
        // Simple capability detection based on keywords
        const capabilityTriggers = {
            'analyzeCode': ['analyze', 'review', 'examine', 'check code'],
            'readFile': ['read file', 'show file', 'file content'],
            'searchMemory': ['remember', 'recall', 'what did', 'previous'],
            'buildContext': ['context', 'understand workspace', 'project structure']
        };

        const messageLower = message.toLowerCase();
        
        for (const [capName, triggers] of Object.entries(capabilityTriggers)) {
            if (triggers.some(trigger => messageLower.includes(trigger))) {
                const capability = this.capabilities.get(capName);
                if (capability) {
                    try {
                        const context: CapabilityContext = {
                            message,
                            workspaceContext,
                            memory: {
                                shortTerm: this.memory.getConversationContext(),
                                longTerm: new Map(), // Simplified for now
                                workspaceKnowledge: new Map(),
                                conversationSummaries: new Map()
                            }
                        };

                        const result = await capability.execute(context);
                        
                        if (result.shouldRemember && result.success) {
                            const memoryItem: MemoryItem = {
                                id: `cap_${this.generateId()}`,
                                type: 'context',
                                content: `Capability ${capName}: ${result.message}`,
                                timestamp: new Date(),
                                importance: 6,
                                tags: result.memoryTags || [capName],
                                workspaceId: this.getWorkspaceId()
                            };
                            this.memory.addToLongTerm(memoryItem);
                        }

                        return { capability: capName, result };
                    } catch (error) {
                        this.logger.error(`Capability ${capName} failed`, error as Error);
                    }
                }
            }
        }

        return null;
    }

    private async buildEnhancedContext(
        message: string, 
        workspaceContext?: WorkspaceContext
    ): Promise<any> {
        // Get conversation history
        const conversationHistory = this.memory.getConversationContext(this.config.contextWindow);
        
        // Search for relevant memories
        const relevantMemories = await this.memory.searchMemory({
            query: message,
            limit: 5
        });

        // Get workspace knowledge
        const workspaceKnowledge = await this.memory.searchMemory({
            query: message,
            type: 'knowledge',
            limit: 3
        });

        return {
            conversation: conversationHistory,
            memories: relevantMemories,
            knowledge: workspaceKnowledge,
            workspace: workspaceContext,
            stats: this.memory.getMemoryStats()
        };
    }

    private buildLLMMessages(enhancedContext: any): AgentMessage[] {
        const messages: AgentMessage[] = [];

        // Add system prompt with context
        messages.push({
            id: 'system',
            role: 'system',
            content: this.buildSystemPromptWithContext(enhancedContext),
            timestamp: new Date()
        });

        // Add relevant conversation history
        messages.push(...enhancedContext.conversation);

        return messages;
    }

    private buildSystemPromptWithContext(context: any): string {
        let prompt = this.systemPrompt;

        // Add memory context
        if (context.memories.totalCount > 0) {
            prompt += `\n\nRelevant memories from previous conversations:`;
            context.memories.items.slice(0, 3).forEach((item: MemoryItem) => {
                prompt += `\n- ${item.content} (${item.tags.join(', ')})`;
            });
        }

        // Add workspace knowledge
        if (context.knowledge.knowledge.length > 0) {
            prompt += `\n\nWorkspace knowledge:`;
            context.knowledge.knowledge.forEach((knowledge: WorkspaceKnowledge) => {
                prompt += `\n- ${knowledge.summary}`;
            });
        }

        // Add memory stats
        prompt += `\n\nMemory status: ${context.stats.shortTermCount} recent messages, ${context.stats.longTermCount} stored memories, ${context.stats.knowledgeCount} knowledge items`;

        return prompt;
    }

    private buildContextualMessage(message: string, context: any): string {
        let contextualMessage = message;

        // Add workspace context if available
        if (context.workspace) {
            contextualMessage += '\n\n--- ENHANCED CONTEXT ---';
            
            // Add memory insights
            if (context.memories.totalCount > 0) {
                contextualMessage += '\n\nRelevant from memory:';
                context.memories.items.slice(0, 2).forEach((item: MemoryItem) => {
                    contextualMessage += `\n- ${item.content}`;
                });
            }
        }

        return contextualMessage;
    }

    private async processMemoryInstructions(
        userMessage: string, 
        response: string, 
        workspaceContext?: WorkspaceContext
    ) {
        const messageLower = userMessage.toLowerCase();
        
        // Explicit memory instructions
        if (messageLower.includes('remember') || messageLower.includes('note')) {
            const memoryItem: MemoryItem = {
                id: `instruction_${Date.now()}`,
                type: 'instruction',
                content: `User instruction: ${userMessage}\nResponse: ${response}`,
                timestamp: new Date(),
                importance: 8,
                tags: ['user-instruction', 'explicit-memory'],
                workspaceId: this.getWorkspaceId(),
                relatedFiles: workspaceContext?.activeFile ? [workspaceContext.activeFile.filePath] : undefined
            };
            
            this.memory.addToLongTerm(memoryItem);
        }

        // Learning indicators in response
        if (response.toLowerCase().includes('i learned') || 
            response.toLowerCase().includes('i understand') ||
            response.toLowerCase().includes('i see that')) {
            
            const learningItem: MemoryItem = {
                id: `learning_${Date.now()}`,
                type: 'knowledge',
                content: response,
                timestamp: new Date(),
                importance: 7,
                tags: ['ai-learning', 'understanding'],
                workspaceId: this.getWorkspaceId()
            };
            
            this.memory.addToLongTerm(learningItem);
        }
    }

    private async learnFromInteraction(
        userMessage: string, 
        response: string, 
        workspaceContext?: WorkspaceContext
    ) {
        if (!this.config.autoLearn) return;

        // Learn patterns from code discussions
        if (workspaceContext?.activeFile) {
            const language = workspaceContext.activeFile.language;
            const fileName = workspaceContext.activeFile.fileName;
            
            // Check if this is a code explanation or pattern discussion
            if (userMessage.toLowerCase().includes('explain') || 
                userMessage.toLowerCase().includes('how does') ||
                userMessage.toLowerCase().includes('pattern')) {
                
                const knowledge: WorkspaceKnowledge = {
                    id: `pattern_${Date.now()}`,
                    workspaceId: this.getWorkspaceId(),
                    type: 'patterns',
                    summary: `Code pattern discussion in ${fileName}`,
                    details: `User asked: ${userMessage}\nExplanation: ${response}`,
                    confidence: 0.7,
                    lastUpdated: new Date(),
                    sources: [fileName]
                };
                
                this.memory.addWorkspaceKnowledge(knowledge);
            }
        }

        // Learn user preferences
        if (userMessage.toLowerCase().includes('prefer') || 
            userMessage.toLowerCase().includes('like') ||
            userMessage.toLowerCase().includes('always')) {
            
            const preferenceItem: MemoryItem = {
                id: `pref_${Date.now()}`,
                type: 'preference',
                content: `User preference: ${userMessage}`,
                timestamp: new Date(),
                importance: 6,
                tags: ['user-preference', 'behavior'],
                workspaceId: this.getWorkspaceId()
            };
            
            this.memory.addToLongTerm(preferenceItem);
        }
    }

    // Execute a specific capability
    async executeCapability(name: string, parameters?: any): Promise<CapabilityResult> {
        const capability = this.capabilities.get(name);
        if (!capability) {
            throw new Error(`Capability ${name} not found`);
        }

        const context: CapabilityContext = {
            message: '',
            parameters,
            memory: {
                shortTerm: this.memory.getConversationContext(),
                longTerm: new Map(),
                workspaceKnowledge: new Map(),
                conversationSummaries: new Map()
            }
        };

        return capability.execute(context);
    }

    // Get agent status
    getStatus(): AgentStatus {
        return {
            isActive: true,
            currentWorkspace: this.getWorkspaceId(),
            memoryStats: this.memory.getMemoryStats(),
            lastActivity: new Date(),
            capabilities: Array.from(this.capabilities.keys())
        };
    }

    // Memory management methods
    getMemorySummary(): string {
        const stats = this.memory.getMemoryStats();
        return `Short-term: ${stats.shortTermCount} messages, Long-term: ${stats.longTermCount} items, Knowledge: ${stats.knowledgeCount} items`;
    }

    async searchMemory(query: string, limit?: number) {
        return this.memory.searchMemory({ query, limit });
    }

    clearConversation() {
        this.memory.clearShortTermMemory();
        this.currentConversationId = null;
        this.logger.info('Conversation cleared');
    }

    async clearAllMemory() {
        await this.memory.clearAllMemory();
        this.currentConversationId = null;
        this.logger.info('All memory cleared');
    }

    async exportMemory() {
        return this.memory.exportMemory();
    }

    // Utility methods
    private generateId(): string {
        return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    private getWorkspaceId(): string {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (workspaceFolder) {
            return Buffer.from(workspaceFolder.uri.fsPath).toString('base64').slice(0, 16);
        }
        return 'default';
    }

    dispose() {
        this.memory.dispose();
        this.logger.info('Agent disposed');
    }
}
