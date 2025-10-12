import * as vscode from 'vscode';
import { ChatConfig } from '../types/chat';

export class ConfigService {
    private static instance: ConfigService;

    public static getInstance(): ConfigService {
        if (!ConfigService.instance) {
            ConfigService.instance = new ConfigService();
        }
        return ConfigService.instance;
    }

    getConfig(): ChatConfig {
        const config = vscode.workspace.getConfiguration('juvo');
        
        return {
            endpoint: config.get<string>('endpoint', ''),
            maxContextLines: config.get<number>('maxContextLines', 500),
            autoIncludeOpenFiles: config.get<boolean>('autoIncludeOpenFiles', true)
        };
    }

    getAllConfig(): vscode.WorkspaceConfiguration {
        return vscode.workspace.getConfiguration('juvo');
    }

    async updateConfig(key: keyof ChatConfig, value: any): Promise<void> {
        const config = vscode.workspace.getConfiguration('juvo');
        await config.update(key, value, vscode.ConfigurationTarget.Global);
    }

    isConfigured(): boolean {
        const config = this.getConfig();
        return config.endpoint.length > 0;
    }

    onConfigChanged(callback: () => void): vscode.Disposable {
        return vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration('juvo')) {
                callback();
            }
        });
    }
}
