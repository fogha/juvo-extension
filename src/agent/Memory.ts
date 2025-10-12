import * as vscode from 'vscode';
import { 
    AgentMessage, 
    MemoryItem, 
    WorkspaceKnowledge, 
    ConversationSummary,
    MemoryConfig, 
    MemoryQuery, 
    MemorySearchResult,
    AgentStorage
} from '../types';
import { Logger } from '../utils/logger';

export class MemoryManager {
    private context: vscode.ExtensionContext;
    private logger: Logger;
    private config: MemoryConfig;
    private storage: VSCodeStorage;
    
    // In-memory caches for performance
    private shortTermMemory: AgentMessage[] = [];
    private longTermMemory: Map<string, MemoryItem> = new Map();
    private workspaceKnowledge: Map<string, WorkspaceKnowledge> = new Map();
    private conversationSummaries: Map<string, ConversationSummary> = new Map();
    
    private currentWorkspaceId: string;
    
    constructor(context: vscode.ExtensionContext, config: MemoryConfig) {
        this.context = context;
        this.logger = Logger.getInstance();
        this.config = config;
        this.storage = new VSCodeStorage(context);
        this.currentWorkspaceId = this.getWorkspaceId();
        
        this.initialize();
    }

    private async initialize() {
        try {
            await this.loadMemoryFromStorage();
            this.logger.info('Memory manager initialized successfully');
        } catch (error) {
            this.logger.error('Failed to initialize memory manager', error as Error);
        }
    }

    private getWorkspaceId(): string {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (workspaceFolder) {
            // Create a stable ID based on workspace path
            return Buffer.from(workspaceFolder.uri.fsPath).toString('base64').slice(0, 16);
        }
        return 'default';
    }

    private getStorageKey(type: string, workspaceId?: string): string {
        const wsId = workspaceId || this.currentWorkspaceId;
        return `juvo-agent-${type}-${wsId}`;
    }

    // Load memory from persistent storage
    private async loadMemoryFromStorage() {
        if (!this.config.enableWorkspaceIsolation) {
            // Load global memory
            await this.loadGlobalMemory();
        } else {
            // Load workspace-specific memory
            await this.loadWorkspaceMemory(this.currentWorkspaceId);
        }
    }

    private async loadWorkspaceMemory(workspaceId: string) {
        try {
            // Load long-term memory
            const longTermData = await this.storage.load(this.getStorageKey('longterm', workspaceId));
            if (longTermData) {
                this.longTermMemory = new Map(longTermData);
            }

            // Load workspace knowledge
            const knowledgeData = await this.storage.load(this.getStorageKey('knowledge', workspaceId));
            if (knowledgeData) {
                this.workspaceKnowledge = new Map(knowledgeData);
            }

            // Load conversation summaries
            const summariesData = await this.storage.load(this.getStorageKey('summaries', workspaceId));
            if (summariesData) {
                this.conversationSummaries = new Map(summariesData);
            }

            this.logger.info(`Loaded memory for workspace: ${workspaceId}`);
        } catch (error) {
            this.logger.error('Failed to load workspace memory', error as Error);
        }
    }

    private async loadGlobalMemory() {
        try {
            const globalData = await this.storage.load('juvo-agent-global-memory');
            if (globalData) {
                this.longTermMemory = new Map(globalData.longTerm || []);
                this.workspaceKnowledge = new Map(globalData.knowledge || []);
                this.conversationSummaries = new Map(globalData.summaries || []);
            }
        } catch (error) {
            this.logger.error('Failed to load global memory', error as Error);
        }
    }

    // Save memory to persistent storage
    async saveMemory() {
        try {
            if (!this.config.enableWorkspaceIsolation) {
                await this.saveGlobalMemory();
            } else {
                await this.saveWorkspaceMemory(this.currentWorkspaceId);
            }
        } catch (error) {
            this.logger.error('Failed to save memory', error as Error);
        }
    }

    private async saveWorkspaceMemory(workspaceId: string) {
        await Promise.all([
            this.storage.save(
                this.getStorageKey('longterm', workspaceId),
                Array.from(this.longTermMemory.entries())
            ),
            this.storage.save(
                this.getStorageKey('knowledge', workspaceId),
                Array.from(this.workspaceKnowledge.entries())
            ),
            this.storage.save(
                this.getStorageKey('summaries', workspaceId),
                Array.from(this.conversationSummaries.entries())
            )
        ]);
    }

    private async saveGlobalMemory() {
        const globalData = {
            longTerm: Array.from(this.longTermMemory.entries()),
            knowledge: Array.from(this.workspaceKnowledge.entries()),
            summaries: Array.from(this.conversationSummaries.entries())
        };
        await this.storage.save('juvo-agent-global-memory', globalData);
    }

    // Short-term memory management with sliding window
    addToShortTerm(message: AgentMessage) {
        this.shortTermMemory.push(message);
        
        // Implement sliding window
        if (this.shortTermMemory.length > this.config.maxShortTermMessages) {
            const removedMessages = this.shortTermMemory.splice(0, 
                this.shortTermMemory.length - this.config.maxShortTermMessages);
            
            // Check if any removed messages should be preserved in long-term
            for (const msg of removedMessages) {
                if (this.shouldPreserveMessage(msg)) {
                    this.addToLongTerm({
                        id: `msg_${msg.id}`,
                        type: 'context',
                        content: msg.content,
                        timestamp: msg.timestamp,
                        importance: this.calculateImportance(msg),
                        tags: this.extractTags(msg),
                        workspaceId: this.currentWorkspaceId
                    });
                }
            }
        }
    }

    private shouldPreserveMessage(message: AgentMessage): boolean {
        // Preserve messages with high importance indicators
        const importanceKeywords = [
            'remember', 'important', 'note', 'save', 'learn', 'understand',
            'architecture', 'pattern', 'convention', 'rule', 'principle'
        ];
        
        const content = message.content.toLowerCase();
        return importanceKeywords.some(keyword => content.includes(keyword)) ||
               message.role === 'system' ||
               Boolean(message.context?.activeFile && content.includes('explain'));
    }

    private calculateImportance(message: AgentMessage): number {
        let importance = 5; // base importance
        
        const content = message.content.toLowerCase();
        
        // Increase importance for certain keywords
        if (content.includes('remember') || content.includes('important')) importance += 3;
        if (content.includes('architecture') || content.includes('pattern')) importance += 2;
        if (content.includes('error') || content.includes('bug')) importance += 2;
        if (message.context?.activeFile) importance += 1;
        if (message.context?.selection) importance += 1;
        
        return Math.min(importance, 10);
    }

    private extractTags(message: AgentMessage): string[] {
        const tags: string[] = [];
        const content = message.content.toLowerCase();
        
        // Extract file-based tags
        if (message.context?.activeFile) {
            const ext = message.context.activeFile.fileName.split('.').pop();
            if (ext) tags.push(`file:${ext}`);
            tags.push('code-context');
        }
        
        // Extract topic-based tags
        const topicKeywords = {
            'debug': ['error', 'bug', 'debug', 'fix'],
            'architecture': ['architecture', 'design', 'structure'],
            'refactor': ['refactor', 'improve', 'optimize'],
            'feature': ['feature', 'implement', 'add'],
            'documentation': ['document', 'comment', 'explain']
        };
        
        for (const [tag, keywords] of Object.entries(topicKeywords)) {
            if (keywords.some(keyword => content.includes(keyword))) {
                tags.push(tag);
            }
        }
        
        return tags;
    }

    // Long-term memory management
    addToLongTerm(item: MemoryItem) {
        // Check if we're at capacity
        if (this.longTermMemory.size >= this.config.maxLongTermItems) {
            this.evictLeastImportantMemory();
        }
        
        this.longTermMemory.set(item.id, item);
        this.saveMemory(); // Auto-save
    }

    private evictLeastImportantMemory() {
        let leastImportant: MemoryItem | null = null;
        let leastImportantId = '';
        
        for (const [id, item] of this.longTermMemory) {
            if (!leastImportant || item.importance < leastImportant.importance) {
                leastImportant = item;
                leastImportantId = id;
            }
        }
        
        if (leastImportantId) {
            this.longTermMemory.delete(leastImportantId);
            this.logger.info(`Evicted memory item: ${leastImportantId}`);
        }
    }

    // Workspace knowledge management
    addWorkspaceKnowledge(knowledge: WorkspaceKnowledge) {
        this.workspaceKnowledge.set(knowledge.id, knowledge);
        this.saveMemory();
    }

    updateWorkspaceKnowledge(id: string, updates: Partial<WorkspaceKnowledge>) {
        const existing = this.workspaceKnowledge.get(id);
        if (existing) {
            const updated = { ...existing, ...updates, lastUpdated: new Date() };
            this.workspaceKnowledge.set(id, updated);
            this.saveMemory();
        }
    }

    // Memory search and retrieval
    async searchMemory(query: MemoryQuery): Promise<MemorySearchResult> {
        const result: MemorySearchResult = {
            items: [],
            knowledge: [],
            conversations: [],
            totalCount: 0,
            relevanceScores: []
        };

        const searchTerm = query.query.toLowerCase();
        
        // Search long-term memory
        if (!query.type || query.type === 'all' || query.type === 'instructions') {
            for (const item of this.longTermMemory.values()) {
                if (this.matchesQuery(item, query, searchTerm)) {
                    result.items.push(item);
                    result.relevanceScores.push(this.calculateRelevance(item, searchTerm));
                }
            }
        }

        // Search workspace knowledge
        if (!query.type || query.type === 'all' || query.type === 'knowledge') {
            for (const knowledge of this.workspaceKnowledge.values()) {
                if (this.matchesKnowledgeQuery(knowledge, query, searchTerm)) {
                    result.knowledge.push(knowledge);
                }
            }
        }

        // Search conversation summaries
        if (!query.type || query.type === 'all' || query.type === 'conversations') {
            for (const summary of this.conversationSummaries.values()) {
                if (this.matchesSummaryQuery(summary, query, searchTerm)) {
                    result.conversations.push(summary);
                }
            }
        }

        // Sort by relevance and apply limit
        result.items.sort((a, b) => {
            const aIndex = result.items.indexOf(a);
            const bIndex = result.items.indexOf(b);
            return result.relevanceScores[bIndex] - result.relevanceScores[aIndex];
        });

        if (query.limit) {
            result.items = result.items.slice(0, query.limit);
            result.knowledge = result.knowledge.slice(0, query.limit);
            result.conversations = result.conversations.slice(0, query.limit);
        }

        result.totalCount = result.items.length + result.knowledge.length + result.conversations.length;
        
        return result;
    }

    private matchesQuery(item: MemoryItem, query: MemoryQuery, searchTerm: string): boolean {
        // Check workspace isolation
        if (this.config.enableWorkspaceIsolation && query.workspaceId) {
            if (item.workspaceId !== query.workspaceId) return false;
        }

        // Check time range
        if (query.timeRange) {
            if (item.timestamp < query.timeRange.start || item.timestamp > query.timeRange.end) {
                return false;
            }
        }

        // Check tags
        if (query.tags && query.tags.length > 0) {
            if (!query.tags.some(tag => item.tags.includes(tag))) {
                return false;
            }
        }

        // Check content match
        return item.content.toLowerCase().includes(searchTerm) ||
               item.tags.some(tag => tag.toLowerCase().includes(searchTerm));
    }

    private matchesKnowledgeQuery(knowledge: WorkspaceKnowledge, query: MemoryQuery, searchTerm: string): boolean {
        if (this.config.enableWorkspaceIsolation && query.workspaceId) {
            if (knowledge.workspaceId !== query.workspaceId) return false;
        }

        return knowledge.summary.toLowerCase().includes(searchTerm) ||
               knowledge.details.toLowerCase().includes(searchTerm) ||
               knowledge.type.toLowerCase().includes(searchTerm);
    }

    private matchesSummaryQuery(summary: ConversationSummary, query: MemoryQuery, searchTerm: string): boolean {
        if (this.config.enableWorkspaceIsolation && query.workspaceId) {
            if (summary.workspaceId !== query.workspaceId) return false;
        }

        return summary.topics.some(topic => topic.toLowerCase().includes(searchTerm)) ||
               summary.keyInsights.some(insight => insight.toLowerCase().includes(searchTerm)) ||
               summary.filesDiscussed.some(file => file.toLowerCase().includes(searchTerm));
    }

    private calculateRelevance(item: MemoryItem, searchTerm: string): number {
        let relevance = 0;
        
        const content = item.content.toLowerCase();
        
        // Exact match gets highest score
        if (content.includes(searchTerm)) relevance += 10;
        
        // Tag matches
        relevance += item.tags.filter(tag => tag.toLowerCase().includes(searchTerm)).length * 5;
        
        // Importance factor
        relevance += item.importance;
        
        // Recency factor (more recent = higher score)
        const daysSince = (Date.now() - item.timestamp.getTime()) / (1000 * 60 * 60 * 24);
        relevance += Math.max(0, 10 - daysSince);
        
        return relevance;
    }

    // Get conversation context for LLM
    getConversationContext(limit?: number): AgentMessage[] {
        const contextLimit = limit || this.config.maxShortTermMessages;
        return this.shortTermMemory.slice(-contextLimit);
    }

    // Memory statistics
    getMemoryStats() {
        return {
            shortTermCount: this.shortTermMemory.length,
            longTermCount: this.longTermMemory.size,
            knowledgeCount: this.workspaceKnowledge.size,
            conversationCount: this.conversationSummaries.size,
            currentWorkspace: this.currentWorkspaceId
        };
    }

    // Clear memory operations
    clearShortTermMemory() {
        this.shortTermMemory = [];
        this.logger.info('Short-term memory cleared');
    }

    async clearLongTermMemory() {
        this.longTermMemory.clear();
        await this.saveMemory();
        this.logger.info('Long-term memory cleared');
    }

    async clearWorkspaceKnowledge() {
        this.workspaceKnowledge.clear();
        await this.saveMemory();
        this.logger.info('Workspace knowledge cleared');
    }

    async clearAllMemory() {
        this.shortTermMemory = [];
        this.longTermMemory.clear();
        this.workspaceKnowledge.clear();
        this.conversationSummaries.clear();
        
        if (this.config.enableWorkspaceIsolation) {
            await this.storage.delete(this.getStorageKey('longterm'));
            await this.storage.delete(this.getStorageKey('knowledge'));
            await this.storage.delete(this.getStorageKey('summaries'));
        } else {
            await this.storage.delete('juvo-agent-global-memory');
        }
        
        this.logger.info('All memory cleared');
    }

    // Switch workspace context
    async switchWorkspace(workspaceId: string) {
        if (workspaceId !== this.currentWorkspaceId) {
            // Save current workspace memory
            await this.saveMemory();
            
            // Clear in-memory caches
            this.shortTermMemory = [];
            this.longTermMemory.clear();
            this.workspaceKnowledge.clear();
            this.conversationSummaries.clear();
            
            // Load new workspace memory
            this.currentWorkspaceId = workspaceId;
            await this.loadWorkspaceMemory(workspaceId);
            
            this.logger.info(`Switched to workspace: ${workspaceId}`);
        }
    }

    // Export memory for backup/analysis
    async exportMemory(): Promise<any> {
        return {
            workspaceId: this.currentWorkspaceId,
            timestamp: new Date().toISOString(),
            shortTerm: this.shortTermMemory,
            longTerm: Array.from(this.longTermMemory.entries()),
            knowledge: Array.from(this.workspaceKnowledge.entries()),
            summaries: Array.from(this.conversationSummaries.entries()),
            stats: this.getMemoryStats()
        };
    }

    dispose() {
        // Save memory before disposal
        this.saveMemory();
    }
}

// VSCode storage adapter
class VSCodeStorage implements AgentStorage {
    constructor(private context: vscode.ExtensionContext) {}

    async save(key: string, data: any): Promise<void> {
        await this.context.globalState.update(key, data);
    }

    async load(key: string): Promise<any> {
        return this.context.globalState.get(key);
    }

    async delete(key: string): Promise<void> {
        await this.context.globalState.update(key, undefined);
    }

    async exists(key: string): Promise<boolean> {
        return this.context.globalState.get(key) !== undefined;
    }

    async clear(): Promise<void> {
        // VSCode doesn't provide a clear all method, so we'd need to track keys
        // For now, this is a placeholder
        throw new Error('Clear all not implemented for VSCode storage');
    }
}
