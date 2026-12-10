import * as vscode from 'vscode';
import * as path from 'path';
import { runFabInspector } from '../core/fabInspector';
import { ValidationUtils } from '../utils/validationUtils';

/**
 * Register and return the main Fab Inspector command
 */
export function registerInspectCommand(context: vscode.ExtensionContext): vscode.Disposable {
    return registerRunCommand(context, 'fab-inspector.inspect', false);
}

export function registerInspectCatalogCommand(context: vscode.ExtensionContext): vscode.Disposable {
    return registerRunCommand(context, 'fab-inspector.inspectCatalog', true);
}

function registerRunCommand(context: vscode.ExtensionContext, commandId: string, isCatalog: boolean): vscode.Disposable {
    return vscode.commands.registerCommand(commandId, async () => {
        // Get the first workspace folder
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('No workspace folder is open.');
            return;
        }

        const fileLabel = isCatalog ? 'Rules catalog' : 'Rules';
        let rulesFolderName: string;
        try {
            rulesFolderName = isCatalog
                ? ValidationUtils.getConfiguredRulesCatalogFolderName()
                : ValidationUtils.getConfiguredRulesFolderName();
            if (!rulesFolderName) {
                throw new Error('Configure a rules catalog folder name before running a catalog.');
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Invalid ${fileLabel.toLowerCase()} folder name: ${error}`);
            return;
        }

        const rulesFile = await vscode.window.showInputBox({
            placeHolder: `Enter the name of the rules file within your ${rulesFolderName} folder (e.g., rules.json)`,
            prompt: isCatalog ? 'Rules Catalog File Path' : 'Rules File Path',
            validateInput: (value) => {
                if (!value) {
                    return `${fileLabel} file path cannot be empty.`;
                }
                try {
                    ValidationUtils.validateRulesFileName(value);
                    return null;
                } catch (error) {
                    return error instanceof Error ? error.message : 'Invalid file name format';
                }
            }
        });
        if (rulesFile === undefined) {
            return;
        }

        let formats = await vscode.window.showInputBox({
            placeHolder: 'Enter the output format: Console (default) or HTML.',
            prompt: 'Output Formats',
            validateInput: (value) => {
            const allowedFormats = ['Console', 'HTML'];
            if (!value || value.trim() === '') {
                return null; // Allow empty, will default to Console
            }
            const input = value.trim().toLowerCase();
            if (!allowedFormats.map(f => f.toLowerCase()).includes(input)) {
                return `Format must be one of: ${allowedFormats.join(', ')}`;
            }
            return null;
            }
        });
        if (formats === undefined) {
            return;
        }
        if (!formats || formats.trim() === '') {
            formats = 'Console';
        }

        // Run Fab Inspector with the provided inputs
        if (rulesFile && formats) {
            const rulesPath = path.join(workspaceFolder.uri.fsPath, rulesFolderName,
                ValidationUtils.validateRulesFileName(rulesFile));
            let fabricItemPath: string;

            try {
                fabricItemPath = ValidationUtils.resolveTargetFolderPath(workspaceFolder.uri.fsPath, rulesPath);
            } catch (error) {
                vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Invalid target folder path configuration.');
                return;
            }

            try {
                await runFabInspector(context, fabricItemPath, rulesPath, formats, undefined, false,
                    isCatalog ? 'catalog' : 'rules');
            } catch (error) {
                console.error('Fab Inspector command failed:', error);
            }
        } else {
            vscode.window.showErrorMessage('All inputs (rules file and formats) are required.');
        }
    });
}
