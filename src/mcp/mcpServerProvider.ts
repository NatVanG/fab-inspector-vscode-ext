import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { cliDownloadedEvent } from '../utils/fileUtils';
import { getCliPlatform } from '../core/cliPlatform';

function isMcpAutoStartEnabled(): boolean {
    const config = vscode.workspace.getConfiguration('chat.mcp');
    const autostart = config.get<string>('autostart');
    return autostart === 'newAndOutdated' || autostart === 'all';
}

function showMcpManualStartNotification(): void {
    const message = 'Fab Inspector MCP Server settings changed. Please restart the server manually: Command Palette → MCP: List Servers → Fab Inspector MCP → Start';
    const openCommandPalette = 'Open Command Palette';

    void vscode.window.showInformationMessage(message, openCommandPalette).then(selection => {
        if (selection === openCommandPalette) {
            void vscode.commands.executeCommand('workbench.action.quickOpen', '>MCP: List Servers');
        }
    });
}

export function registerMcpServer(context: vscode.ExtensionContext): vscode.Disposable[] {
    const disposables: vscode.Disposable[] = [];
    const didChangeEmitter = new vscode.EventEmitter<void>();
    disposables.push(didChangeEmitter);

    const provider = vscode.lm.registerMcpServerDefinitionProvider('fabInspectorMcpProvider', {
        onDidChangeMcpServerDefinitions: didChangeEmitter.event,

        provideMcpServerDefinitions: async () => {
            const config = vscode.workspace.getConfiguration('fabInspector');
            const enabled = config.get<boolean>('mcp.enabled', true);

            if (!enabled) {
                return [];
            }

            const platform = getCliPlatform();
            if (!platform) {
                return [];
            }
            const binPath = path.join(context.extensionPath, 'bin', platform.executableName);
            if (!fs.existsSync(binPath)) {
                return [];
            }

            const args: string[] = config.get<string[]>('mcp.args', ['serve']);

            return [
                new vscode.McpStdioServerDefinition(
                    'Fab Inspector MCP',
                    binPath,
                    args
                )
            ];
        },

        resolveMcpServerDefinition: async (server: vscode.McpServerDefinition) => {
            return server;
        }
    });
    disposables.push(provider);

    // Re-register on config changes
    disposables.push(
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (
                event.affectsConfiguration('fabInspector.mcp.enabled') ||
                event.affectsConfiguration('fabInspector.mcp.args')
            ) {
                if (!isMcpAutoStartEnabled()) {
                    showMcpManualStartNotification();
                }
                didChangeEmitter.fire();
            }
        })
    );

    // Re-register when CLI is downloaded so MCP picks up the new binary
    disposables.push(
        cliDownloadedEvent.event(() => {
            didChangeEmitter.fire();
        })
    );

    return disposables;
}
