import { WorkspaceContext } from '../types/chat';

// Core message interface for agent memory
export interface AgentMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: Date;
    context?: WorkspaceContext;
    metadata?: {
        tokens?: number;
        model?: string;
        temperature?: number;
        [key: string]: any;
    };
}

// Conversation context for the agent
export interface ConversationContext {
    sessionId: string;
    workspaceId: string;
    messages: AgentMessage[];
    workspaceContext?: WorkspaceContext;
    currentFile?: string;
    selectedCode?: string;
}

// Memory storage interfaces
export interface AgentMemory {
    shortTerm: AgentMessage[];
    longTerm: Map<string, MemoryItem>;
    workspaceKnowledge: Map<string, WorkspaceKnowledge>;
    conversationSummaries: Map<string, ConversationSummary>;
}

export interface MemoryItem {
    id: string;
    type: 'instruction' | 'knowledge' | 'preference' | 'context';
    content: string;
    timestamp: Date;
    importance: number; // 1-10 scale
    tags: string[];
    workspaceId?: string;
    relatedFiles?: string[];
}

export interface WorkspaceKnowledge {
    id: string;
    workspaceId: string;
    type: 'codebase' | 'patterns' | 'conventions' | 'architecture';
    summary: string;
    details: string;
    confidence: number; // 0-1 scale
    lastUpdated: Date;
    sources: string[]; // file paths or conversation IDs
}

export interface ConversationSummary {
    id: string;
    workspaceId: string;
    startTime: Date;
    endTime: Date;
    messageCount: number;
    topics: string[];
    keyInsights: string[];
    actionItems: string[];
    filesDiscussed: string[];
}

// Agent capability system
export interface AgentCapability {
    name: string;
    description: string;
    category: 'analysis' | 'generation' | 'search' | 'memory' | 'workspace';
    execute: (context: CapabilityContext) => Promise<CapabilityResult>;
    requiredPermissions?: string[];
}

export interface CapabilityContext {
    message: string;
    workspaceContext?: WorkspaceContext;
    memory: AgentMemory;
    parameters?: { [key: string]: any };
}

export interface CapabilityResult {
    success: boolean;
    data?: any;
    message?: string;
    error?: string;
    shouldRemember?: boolean;
    memoryTags?: string[];
}

// Memory management configuration
export interface MemoryConfig {
    maxShortTermMessages: number;
    maxLongTermItems: number;
    memoryRetentionDays: number;
    autoSummarizeThreshold: number;
    importanceThreshold: number;
    enableWorkspaceIsolation: boolean;
}

// LLM configuration for different providers
export interface LLMConfig {
    provider: 'custom' | 'openai' | 'llm-studio';
    endpoint: string;
    apiKey?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    streaming?: boolean;
    timeout?: number;
}

// Agent configuration
export interface AgentConfig {
    systemPrompt?: string;
    memory: MemoryConfig;
    llm: LLMConfig;
    capabilities: string[]; // enabled capability names
    autoLearn: boolean;
    contextWindow: number;
}

// Memory search and query interfaces
export interface MemoryQuery {
    query: string;
    type?: 'all' | 'knowledge' | 'conversations' | 'instructions';
    workspaceId?: string;
    timeRange?: {
        start: Date;
        end: Date;
    };
    tags?: string[];
    limit?: number;
}

export interface MemorySearchResult {
    items: MemoryItem[];
    knowledge: WorkspaceKnowledge[];
    conversations: ConversationSummary[];
    totalCount: number;
    relevanceScores: number[];
}

// Agent state and status
export interface AgentStatus {
    isActive: boolean;
    currentWorkspace?: string;
    memoryStats: {
        shortTermCount: number;
        longTermCount: number;
        knowledgeCount: number;
        conversationCount: number;
    };
    lastActivity?: Date;
    capabilities: string[];
}

// Events for agent lifecycle
export interface AgentEvent {
    type: 'memory_added' | 'memory_cleared' | 'knowledge_learned' | 'conversation_started' | 'conversation_ended';
    timestamp: Date;
    data: any;
    workspaceId?: string;
}

// Storage interface for persistence
export interface AgentStorage {
    save(key: string, data: any): Promise<void>;
    load(key: string): Promise<any>;
    delete(key: string): Promise<void>;
    exists(key: string): Promise<boolean>;
    clear(): Promise<void>;
}
