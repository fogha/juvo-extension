import * as vscode from 'vscode';
import { ReactChatProvider } from './providers/reactChatProvider';
import { ChatCommands } from './commands/chatCommands';
import { Logger } from './utils/logger';
import { WorkspaceIndexService } from './services/workspaceIndexService';
import { fileExists, getLanguageFromPath, resolveWorkspacePath, ensureParentDirs } from './utils/fileUtils';

let chatProvider: ReactChatProvider | undefined;
let chatCommands: ChatCommands | undefined;

type Edit = {
  start: { line: number; character: number };
  end: { line: number; character: number };
  newText: string;
};

type BehaviorConfig = {
  $schema?: string;
  name?: string;
  model?: string;
  endpoint?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  autoIncludeOpenFiles?: boolean;
  writePermissions?: 'ask' | 'always' | 'never';
  allowedPaths?: string[];
  blockedPaths?: string[];
  patchPreview?: boolean;
  onSaveFormat?: 'prettier' | 'monaco' | 'none';
};

const DEFAULT_BEHAVIOR_REL_PATH = '.juvo/agent.json';

export async function activate(context: vscode.ExtensionContext) {
  const logger = Logger.getInstance();

  logger.info('Juvo AI Assistant extension activating…');

  // Initialize workspace indexing
  const workspaceIndex = WorkspaceIndexService.getInstance();
  if (vscode.workspace.workspaceFolders) {
    workspaceIndex.buildIndex();
  }

  // Keep your existing setup
  chatProvider = new ReactChatProvider(context);
  chatCommands = new ChatCommands(context, chatProvider, chatProvider.getAgent());
  chatCommands.registerCommands();

  // Register the webview provider
  const provider = vscode.window.registerWebviewViewProvider(
    'juvoChatView',
    chatProvider,
    {
      webviewOptions: {
        retainContextWhenHidden: true
      }
    }
  );
  context.subscriptions.push(provider, chatProvider);

  context.subscriptions.push(
    vscode.commands.registerCommand('juvo.writeFile', async (args?: { path: string; content: string; createParents?: boolean; showDiff?: boolean }) => {
      const { path, content, createParents = true, showDiff } = args ?? ({} as any);
      if (!path) throw new Error('juvo.writeFile requires a "path"');

      const uri = await resolveWorkspacePath(path);
      logger.info(`[writeFile] ${path}`);

      try {
        const stat = await vscode.workspace.fs.stat(uri);
        if (stat.type === vscode.FileType.Directory) {
          throw new Error(`Cannot write file: "${path}" is a directory. Please specify a file path with an extension (e.g., "${path}/file.js").`);
        }
      } catch (error: any) {
        if (error.message?.includes('is a directory')) {
          throw error;
        }
      }

      const config = await readBehaviorConfig();
      await enforceWritePolicy(uri, config);

      const fileExists = await (async () => {
        try {
          await vscode.workspace.fs.stat(uri);
          return true;
        } catch {
          return false;
        }
      })();

      if (createParents) await ensureParentDirs(uri);
      
      const shouldShowDiff = showDiff ?? (config?.patchPreview && fileExists);
      
      if (shouldShowDiff && fileExists) {
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: false });
        
        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(
          doc.positionAt(0),
          doc.positionAt(doc.getText().length)
        );
        edit.replace(uri, fullRange, content ?? '');
        
        if (config?.patchPreview) {
          const choice = await vscode.window.showInformationMessage(
            `Apply changes to ${path}?`,
            { modal: true },
            'Accept',
            'Reject'
          );
          
          if (choice === 'Accept') {
            await vscode.workspace.applyEdit(edit);
            await doc.save();
          } else {
            throw new Error('User rejected the changes');
          }
        } else {
          await vscode.workspace.applyEdit(edit);
          await doc.save();
        }
      } else {
        await vscode.workspace.fs.writeFile(uri, Buffer.from(content ?? '', 'utf8'));
        
        try {
          const doc = await vscode.workspace.openTextDocument(uri);
          await vscode.window.showTextDocument(doc, { preview: false });
        } catch { }
      }

      vscode.window.setStatusBarMessage(`Juvo: wrote ${path}`, 2000);
      return true;
    }),

    vscode.commands.registerCommand('juvo.applyTextEdits', async (args?: { path: string; edits: Edit[] }) => {
      const { path, edits } = args ?? ({} as any);
      if (!path || !Array.isArray(edits) || edits.length === 0) {
        throw new Error('juvo.applyTextEdits requires "path" and non-empty "edits" array');
      }

      const uri = await resolveWorkspacePath(path);
      logger.info(`[applyTextEdits] ${path} (${edits.length} edits)`);

      const config = await readBehaviorConfig();
      await enforceWritePolicy(uri, config);

      const workspaceEdit = new vscode.WorkspaceEdit();
      for (const e of edits) {
        workspaceEdit.replace(
          uri,
          new vscode.Range(
            new vscode.Position(e.start.line, e.start.character),
            new vscode.Position(e.end.line, e.end.character)
          ),
          e.newText
        );
      }

      const applied = await vscode.workspace.applyEdit(workspaceEdit);
      if (!applied) throw new Error('applyEdit returned false');

      const doc = await vscode.workspace.openTextDocument(uri);
      await doc.save();

      vscode.window.setStatusBarMessage(`Juvo: applied edits to ${path}`, 2000);
      return true;
    }),

    vscode.commands.registerCommand('juvo.diffAndApply', async (args?: { path: string; newContent: string; preview?: boolean }) => {
      const { path, newContent, preview = true } = args ?? ({} as any);
      if (!path) throw new Error('juvo.diffAndApply requires "path"');

      const uri = await resolveWorkspacePath(path);
      const config = await readBehaviorConfig();
      await enforceWritePolicy(uri, config);

      const tempDoc = await vscode.workspace.openTextDocument({ 
        language: getLanguageFromPath(path), 
        content: newContent ?? '' 
      });

      await vscode.commands.executeCommand('vscode.diff', uri, tempDoc.uri, `Proposed changes — ${path}`);

      if (preview) {
        const choice = await vscode.window.showInformationMessage(`Apply proposed changes to ${path}?`, 'Apply', 'Cancel');
        if (choice !== 'Apply') return false;
      }

      await vscode.workspace.fs.writeFile(uri, Buffer.from(newContent ?? '', 'utf8'));
      const doc = await vscode.workspace.openTextDocument(uri);
      await doc.save();
      return true;
    }),

    vscode.commands.registerCommand('juvo.createBehaviorFile', async (args?: { path?: string; overwrite?: boolean }) => {
      const rel = args?.path || DEFAULT_BEHAVIOR_REL_PATH;
      const overwrite = !!args?.overwrite;
      const uri = await resolveWorkspacePath(rel);

      const exists = await fileExists(uri);
      if (exists && !overwrite) {
        const choice = await vscode.window.showWarningMessage(`${rel} already exists. Overwrite?`, 'Overwrite', 'Cancel');
        if (choice !== 'Overwrite') return false;
      }

      await ensureParentDirs(uri);

      const initial = getDefaultBehaviorJson();
      await vscode.workspace.fs.writeFile(uri, Buffer.from(initial, 'utf8'));

      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: false });

      vscode.window.setStatusBarMessage(`Juvo: created ${rel}`, 2000);
      return true;
    }),

    vscode.commands.registerCommand('juvo.getBehaviorConfig', async () => {
      return await readBehaviorConfig();
    }),

    vscode.commands.registerCommand('juvo.openFile', async (args?: { path: string }) => {
      const { path } = args ?? ({} as any);
      if (!path) throw new Error('juvo.openFile requires "path"');
      const uri = await resolveWorkspacePath(path);
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: false });
      return true;
    })
  );

  const root = vscode.workspace.workspaceFolders?.[0];
  if (root) {
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(root, DEFAULT_BEHAVIOR_REL_PATH)
    );
    watcher.onDidChange(async () => {
      logger.info('[behavior] config changed');
      const cfg = await readBehaviorConfig();
      vscode.commands.executeCommand('setContext', 'juvo.behaviorLoaded', !!cfg);
    });
    watcher.onDidCreate(async () => {
      logger.info('[behavior] config created');
      const cfg = await readBehaviorConfig();
      vscode.commands.executeCommand('setContext', 'juvo.behaviorLoaded', !!cfg);
    });
    watcher.onDidDelete(async () => {
      logger.info('[behavior] config deleted');
      vscode.commands.executeCommand('setContext', 'wakiti.behaviorLoaded', false);
    });
    context.subscriptions.push(watcher);
  }

  logger.info('Juvo AI Assistant extension activated with file write + behavior support.');
}

export function deactivate() {
  const logger = Logger.getInstance();
  if (chatProvider) chatProvider.dispose();
  if (logger) logger.dispose();
}


function getDefaultBehaviorJson(): string {
  const obj: BehaviorConfig = {
    $schema: 'https://example.com/juvo/agent.schema.json',
    name: 'Juvo Project Agent',
    model: 'anthropic/claude-3.5-sonnet',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    temperature: 0.7,
    maxTokens: 2000,
    systemPrompt: 'You are Juvo, a proactive coding assistant. When users ask for changes, fixes, or implementations, AUTOMATICALLY edit the files - don\'t ask permission. Include JSON actions: {"action": "write", "path": "file.ts", "content": "..."} or {"action": "applyEdits", "path": "file.ts", "edits": [...]}. Be helpful and implement solutions directly.',
    autoIncludeOpenFiles: true,
    writePermissions: 'ask',              // "ask" | "always" | "never"
    allowedPaths: ['src/**', 'tests/**', 'lib/**'],
    blockedPaths: ['node_modules/**', 'dist/**', 'build/**', '.git/**'],
    patchPreview: false,  // Set to false for instant edits like Cursor, or true to review changes first
    onSaveFormat: 'prettier'
  };
  return JSON.stringify(obj, null, 2);
}

async function readBehaviorConfig(): Promise<BehaviorConfig | null> {
  try {
    const uri = await resolveWorkspacePath(DEFAULT_BEHAVIOR_REL_PATH);
    const buf = await vscode.workspace.fs.readFile(uri);
    const raw = Buffer.from(buf).toString('utf8');
    const parsed = JSON.parse(raw) as BehaviorConfig;
    return parsed;
  } catch {
    return null;
  }
}

async function enforceWritePolicy(target: vscode.Uri, config: BehaviorConfig | null) {
  const rel = vscode.workspace.asRelativePath(target, false);

  if (config?.blockedPaths?.some((p) => minimatch(rel, p))) {
    throw new Error(`Write blocked by behavior file: ${rel}`);
  }

  if (Array.isArray(config?.allowedPaths) && config!.allowedPaths!.length > 0) {
    const ok = config!.allowedPaths!.some((p) => minimatch(rel, p));
    if (!ok) throw new Error(`Path not allowed by behavior file: ${rel}`);
  }

  const mode = config?.writePermissions ?? 'ask';
  if (mode === 'never') {
    throw new Error('Writes are disabled by behavior file (writePermissions=never)');
  }
  if (mode === 'ask') {
    const choice = await vscode.window.showInformationMessage(`Allow write to ${rel}?`, 'Allow', 'Cancel');
    if (choice !== 'Allow') throw new Error('User canceled write');
  }
}

function minimatch(text: string, pattern: string): boolean {
  const esc = (s: string) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const reStr =
    '^' +
    pattern
      .split('/')
      .map((seg) => {
        if (seg === '**') return '(?:.+/)*?';
        const part = esc(seg).replace(/\\\*/g, '[^/]*');
        return part;
      })
      .join('/') +
    '$';
  return new RegExp(reStr).test(text);
}

