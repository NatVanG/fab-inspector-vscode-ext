import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { spawn } from 'child_process';
import { ensureCliAvailable } from '../utils/fileUtils';
import { getOutputChannel } from '../utils/outputChannel';
import { ValidationUtils } from '../utils/validationUtils';

/**
 * Run Fab Inspector with the provided parameters
 */
export async function runFabInspector(context: vscode.ExtensionContext, fabricItemPath: string, rulesPath: string, formats: string, cleanup?: () => void, isSingleRule: boolean = false, rulesSource: 'rules' | 'catalog' = 'rules') {
    const cleanupOnce = () => {
        const callback = cleanup;
        cleanup = undefined;
        callback?.();
    };
    try {
        const isCatalog = !isSingleRule && rulesSource === 'catalog';
        // Validate rules file exists (only for non-temporary files)
        if (!rulesPath.includes('fab-inspector-temp-rule') && !fs.existsSync(rulesPath)) {
            const rulesDir = path.dirname(rulesPath);
            const rulesFile = path.basename(rulesPath);
            const rulesFolderName = isCatalog
                ? ValidationUtils.getConfiguredRulesCatalogFolderName()
                : ValidationUtils.getConfiguredRulesFolderName();
            const fileLabel = isCatalog ? 'rules catalog' : 'rules';

            if (!fs.existsSync(rulesDir)) {
                vscode.window.showErrorMessage(`The "${rulesFolderName}" folder was not found in the workspace. Please create this folder at the root of your workspace and add your rules files.`);
            } else {
                vscode.window.showErrorMessage(`The ${fileLabel} file "${rulesFile}" was not found in the "${rulesFolderName}" folder.`);
            }
            cleanupOnce();
            return;
        }
        // Ensure CLI is available (download if necessary)
        const executablePath = await ensureCliAvailable(context);

        if (!fs.existsSync(executablePath)) {
            vscode.window.showErrorMessage('Fab Inspector CLI could not be downloaded or is not available. Please check your internet connection and try again.');
            cleanupOnce();
            return;
        }

        await runNativeCommand(executablePath, fabricItemPath, rulesPath, formats, cleanupOnce, isSingleRule, rulesSource);
    } catch (error) {
        vscode.window.showErrorMessage(`Failed to run Fab Inspector: ${error}`);
        cleanupOnce();
        throw error;
    }
}

/**
 * Execute the native Fab Inspector command
 */
export async function runNativeCommand(executablePath: string, fabricItemPath: string, rulesPath: string, formats: string, cleanup?: () => void, isSingleRule: boolean = false, rulesSource: 'rules' | 'catalog' = 'rules') {
    try {
        // Validate the rules file path while allowing the configured target folder
        // to be outside the workspace when explicitly requested.
        const workspaceRoot = (vscode.workspace.getWorkspaceFolder(vscode.Uri.file(rulesPath))
            ?? vscode.workspace.workspaceFolders?.[0])?.uri.fsPath;
        const isCatalog = !isSingleRule && rulesSource === 'catalog';
        
        // Validate file paths
        const safeFabricItemPath = path.normalize(fabricItemPath);
        const safeRulesPath = ValidationUtils.validateFilePath(rulesPath, workspaceRoot);
        
        // Validate file extensions
        if (!ValidationUtils.validateFileExtension(safeRulesPath, ['.json'])) {
            throw new Error(`${isCatalog ? 'Rules catalog' : 'Rules'} file must have .json extension`);
        }
        if (isCatalog && (!fs.existsSync(safeRulesPath) || !fs.statSync(safeRulesPath).isFile())) {
            throw new Error(`Rules catalog file does not exist or is not a file: ${safeRulesPath}`);
        }
        
        // Sanitize format string
        const safeFormats = ValidationUtils.sanitizeCommandArg(formats);
        
        const rulesFileName = path.basename(safeRulesPath);

        const channel = getOutputChannel();
        vscode.window.showInformationMessage(isSingleRule
            ? 'Running selected Fab Inspector rule...'
            : `Running Fab Inspector with ${isCatalog ? 'rules catalog' : 'rules file'} "${rulesFileName}"...`);
        if (!isSingleRule) {
            channel.clear();
        }
        channel.show();
        channel.appendLine(isSingleRule ? 'Starting selected Fab Inspector rule...' : 'Starting Fab Inspector...');
        const extIndex = executablePath.indexOf('extensions');
        if (extIndex !== -1) {
            channel.appendLine(`Executable: ${executablePath.substring(extIndex)}`);
        }
        channel.appendLine(`Fabric Item Path: ${safeFabricItemPath}`);
        channel.appendLine(`${isCatalog ? 'Rules Catalog' : 'Rules File'}: ${safeRulesPath}`);
        channel.appendLine(`Formats: ${safeFormats}`);
        channel.appendLine('');

        // Build command arguments with validated inputs
        // TODO: add interactive/azurecli authmethod here if needed, e.g. the user would invoke a "run (authenticated) command"
        const args = [
            '-fabricitem', safeFabricItemPath,
            isCatalog ? '-rulescatalog' : '-rules', safeRulesPath,
            '-formats', safeFormats
        ];

        console.log(`Running command: ${executablePath} ${args.join(' ')}`);
        if (isSingleRule) {
            console.log(`Temp rules file exists: ${fs.existsSync(safeRulesPath)}`);
            console.log(`Temp rules file content: ${fs.readFileSync(safeRulesPath, 'utf8')}`);
        }

    // Set working directory to the bin folder so the executable can find its Files folder
    const binDirectory = path.dirname(executablePath);

    return new Promise<void>((resolve, reject) => {
        let isResolved = false;
        let timedOut = false;
        const process = spawn(executablePath, args, {
            cwd: binDirectory
        });
        
        // Add a timeout to prevent hanging indefinitely
        const timeout = setTimeout(() => {
            if (!isResolved) {
                timedOut = true;
                console.error('Fab Inspector timed out; terminating its process.');
                try {
                    if (!process.kill()) {
                        cleanupAndResolve(new Error('Process timed out after 5 minutes and could not be terminated'));
                    }
                } catch (error) {
                    const failure = new Error(`Process timed out after 5 minutes; termination failed: ${error}`);
                    vscode.window.showErrorMessage(failure.message);
                    cleanupAndResolve(failure);
                }
            }
        }, 5 * 60 * 1000); // 5 minute timeout

        const cleanupAndResolve = (error?: Error) => {
            if (isResolved) {
                return;
            }
            isResolved = true;
            
            clearTimeout(timeout);
            console.log('Cleaning up and resolving...');
            
            // Call cleanup
            if (cleanup) {
                console.log('Calling cleanup function...');
                cleanup();
            } else {
                console.log('No cleanup function provided');
            }
            
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        };

        let stdout = '';
        let stderr = '';

        // Stream stdout in real-time
        process.stdout.on('data', (data) => {
            const output = data.toString();
            stdout += output;
            if (channel) {
                channel.append(output);
            }
        });

        // Stream stderr in real-time
        process.stderr.on('data', (data) => {
            const output = data.toString();
            stderr += output;
            if (channel) {
                channel.append(output);
            }
        });

        // Handle process completion
        process.on('close', (code) => {
            console.log(`Process closed with code: ${code}`);
            if (isResolved) {
                return;
            }
            if (timedOut) {
                const error = new Error('Process timed out after 5 minutes');
                vscode.window.showErrorMessage(error.message);
                cleanupAndResolve(error);
                return;
            }
            
            if (code === 0) {
                // Success
                const successMessage = isSingleRule ? 'Fab Inspector rule completed successfully!' : 'Fab Inspector completed successfully!';
                vscode.window.showInformationMessage(successMessage);

                if (channel) {
                    channel.appendLine('\nFab Inspector completed successfully.');
                }

                cleanupAndResolve();
            } else {
                // Error
                const errorMessage = stderr || `Process exited with code ${code}`;
                const failMessage = isSingleRule ? `Fab Inspector rule failed: ${errorMessage}` : `One or more Fab Inspector test(s) failed.`;
                vscode.window.showErrorMessage(failMessage);

                if (channel) {
                    channel.appendLine(`One or more Fab Inspector test(s) failed.`);
                }

                console.error('Fab Inspector stderr:', stderr);
                console.error('Fab Inspector stdout:', stdout);
                
                cleanupAndResolve(new Error(errorMessage));
            }
        });

        // Handle process errors
        process.on('error', (error) => {
            const errorMsg = `Fab Inspector execution failed: ${error.message}. Please ensure the executable has proper permissions and dependencies are installed.`;
            vscode.window.showErrorMessage(errorMsg);

            if (channel) {
                channel.appendLine(`\nError running Fab Inspector: ${error.message}`);
            }

            console.error('Process error:', error);
            cleanupAndResolve(error);
        });
    });
    } catch (error) {
        vscode.window.showErrorMessage(`Security validation failed: ${error}`);
        cleanup?.();
        throw error;
    }
}
