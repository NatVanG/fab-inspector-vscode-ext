import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as https from 'https';
import * as cp from 'child_process';
import { getOutputChannel } from '../utils/outputChannel';
import { ValidationUtils } from '../utils/validationUtils';
import { cliDownloadedEvent } from '../utils/fileUtils';
import { CliPlatform, getCliPlatform } from './cliPlatform';

export class CliManager {
    private readonly extensionPath: string;
    private readonly cliDirectory: string;
    private readonly maxRetries: number = 3;
    private readonly cacheValidityHours: number = 24;
    private downloadPromise: Promise<void> | undefined;

    constructor(extensionPath: string) {
        this.extensionPath = extensionPath;
        this.cliDirectory = path.join(extensionPath, 'bin');
    }

    private get platform(): CliPlatform {
        const platform = getCliPlatform();
        if (!platform) {
            throw new Error(`Fab Inspector CLI does not support ${os.platform()}/${os.arch()}. Supported platforms: Windows x64, Linux x64, macOS x64 and ARM64.`);
        }
        return platform;
    }

    private get cliExecutable(): string {
        return path.join(this.cliDirectory, this.platform.executableName);
    }

    /**
     * Logs a message to both console and output channel
     */
    private log(message: string): void {
        console.log(message);
        getOutputChannel().appendLine(message);
    }

    /**
     * Logs a warning to both console and output channel
     */
    private logWarn(message: string): void {
        console.warn(message);
        getOutputChannel().appendLine(`WARNING: ${message}`);
    }

    /**
     * Logs an error to both console and output channel
     */
    private logError(message: string): void {
        console.error(message);
        getOutputChannel().appendLine(`ERROR: ${message}`);
    }

    /**
     * Gets the CLI download URL based on the configured version
     */
    private getCliUrl(): string {
        const config = vscode.workspace.getConfiguration('fabInspector');
        const version = config.get<string>('cliVersion', 'latest');

        // Validate version to prevent URL manipulation
        const safeVersion = ValidationUtils.validateCliVersion(version);
        const assetName = `${this.platform.runtimeId}-FabInspCLI.zip`;

        if (safeVersion === 'latest') {
            return `https://github.com/NatVanG/fab-inspector/releases/latest/download/${assetName}`;
        }
        else {
            return `https://github.com/NatVanG/fab-inspector/releases/download/${safeVersion}/${assetName}`;
        }
    }

    private async ensureDotNetRuntime(): Promise<void> {
        const { architecture } = this.platform;
        const config = vscode.workspace.getConfiguration('fabInspector');
        if (config.get<boolean>('skipDotNetCheck', false)) {
            this.log('Skipping .NET runtime check (disabled by user configuration)');
            return;
        }

        this.log('Checking for .NET 10.0 runtime...');
        if (await this.checkExistingDotNet()) {
            return;
        }

        const selection = await vscode.window.showInformationMessage(
            `Please install the .NET 10.0 runtime (${architecture}) required by Fab Inspector CLI.`,
            'Download .NET 10',
            'Skip .NET checks in settings',
            'Continue Anyway'
        );
        if (selection === 'Download .NET 10') {
            await vscode.env.openExternal(vscode.Uri.parse('https://dotnet.microsoft.com/en-us/download/dotnet/10.0'));
        } else if (selection === 'Skip .NET checks in settings') {
            await vscode.commands.executeCommand('workbench.action.openSettings', 'fabInspector');
        }
        if (selection !== 'Continue Anyway') {
            throw new Error(`Cannot proceed without the .NET 10.0 runtime. Install the ${architecture} runtime and retry.`);
        }
    }

    /**
     * Match the required major: .NET does not roll forward across majors by default.
     */
    private async checkExistingDotNet(): Promise<string | null> {
        const { architecture } = this.platform;
        const errorMessage = '.NET 10.0 runtime is not available or failed to start.';
        return new Promise((resolve) => {
            let dotnetProcess: cp.ChildProcess | null = null;
            try {
                dotnetProcess = cp.spawn('dotnet', ['--list-runtimes', '--arch', architecture], {
                    windowsHide: true
                });
            } catch (error) {
                this.logWarn(errorMessage);
                resolve(null);
                return;
            }

            if (!dotnetProcess || !dotnetProcess.stdout) {
                this.logWarn(errorMessage);
                resolve(null);
                return;
            }

            let output = '';
            dotnetProcess.stdout.on('data', (data) => {
                output += data.toString();
            });

            dotnetProcess.on('close', (code) => {
                if (code === 0) {
                    const lines = output.split(/\r?\n/);
                    const found = lines.find(line => {
                        const match = line.match(/^Microsoft\.NETCore\.App\s+(\d+)\.\d+\.\d+\s+\[/);
                        if (match) {
                            const majorVersion = parseInt(match[1]);
                            return majorVersion === 10;
                        }
                        return false;
                    });
                    if (found) {
                        resolve('dotnet');
                    } else {
                        this.log(errorMessage);
                        resolve(null);
                    }
                } else {
                    this.logWarn(errorMessage);
                    resolve(null);
                }
            });

            dotnetProcess.on('error', (err) => {
                this.logWarn(errorMessage);
                resolve(null);
            });
        });
    }



    /**
     * Ensures the CLI is available, downloading it if necessary
     */
    public async ensureCliAvailable(): Promise<string> {
        await this.ensureDotNetRuntime();

        // Check if CLI already exists and is valid
        if (await this.isCliValid()) {
            return this.cliExecutable;
        }

        // Download CLI with progress
        await this.downloadCli();
        return this.cliExecutable;
    }

    /**
     * Checks if the CLI is valid and recent
     */
    private async isCliValid(): Promise<boolean> {
        try {
            // Check if executable exists
            if (!fs.existsSync(this.cliExecutable)) {
                return false;
            }
            fs.accessSync(this.cliExecutable, this.platform.runtimeId === 'win-x64' ? fs.constants.R_OK : fs.constants.X_OK);

            // Check if Files folder exists (required dependency)
            const filesFolder = path.join(this.cliDirectory, 'Files');
            if (!fs.existsSync(filesFolder)) {
                return false;
            }

            // Check if CLI is recent (within cache validity period)
            const config = vscode.workspace.getConfiguration('fabInspector');
            const autoUpdate = config.get<boolean>('autoUpdateCli', true);

            if (autoUpdate) {
                const timestampFile = path.join(this.cliDirectory, '.download-timestamp');
                if (fs.existsSync(timestampFile)) {
                    const downloadTime = parseInt(fs.readFileSync(timestampFile, 'utf8'));
                    // Cache validity in ms (default: 24 hours, configurable via 'fabInspector.cliUpdateInterval')
                    const configCacheValidityHours = config.get<number>('cliUpdateInterval', this.cacheValidityHours);
                    const cacheValidityMs = configCacheValidityHours * 60 * 60 * 1000;
                    const cacheExpired = Date.now() - downloadTime > cacheValidityMs;

                    if (cacheExpired) {
                        this.log('CLI cache expired, will download fresh version');
                        return false;
                    }
                }
            }

            return true;
        } catch (error) {
            this.logError(`Error checking CLI validity: ${error}`);
            return false;
        }
    }

    /**
     * Downloads and extracts the CLI
     */
    private async downloadCli(): Promise<void> {
        // Reject unsupported hosts before prompting for consent or retrying downloads.
        this.platform;
        if (!this.downloadPromise) {
            this.downloadPromise = this.downloadCliWithProgress().finally(() => {
                this.downloadPromise = undefined;
            });
        }
        return this.downloadPromise;
    }

    private async downloadCliWithProgress(): Promise<void> {
        return vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Fab Inspector",
            cancellable: false
        }, async (progress) => {
            let retryCount = 0;

            const userConsentKey = 'cliUserConsent';
            const config = vscode.workspace.getConfiguration('fabInspector');
            let userConsent = config.get<boolean>(userConsentKey, false);

            if (!userConsent) {
                const consent = await vscode.window.showInformationMessage(
                    'The Fab Inspector extension needs to download and run the Fab Inspector CLI executable. Do you allow this?',
                    { modal: true },
                    'Yes', 'No'
                );
                if (consent !== 'Yes') {
                    throw new Error('User did not consent to download and run the Fab Inspector CLI executable.');
                }
                await config.update(userConsentKey, true, vscode.ConfigurationTarget.Global);
            }

            while (retryCount < this.maxRetries) {
                let stagingDirectory: string | undefined;
                try {
                    progress.report({
                        increment: 0,
                        message: `Downloading CLI... ${retryCount > 0 ? `(attempt ${retryCount + 1}/${this.maxRetries})` : ''}`
                    });

                    stagingDirectory = fs.mkdtempSync(path.join(this.extensionPath, '.cli-update-'));
                    const stagedBin = path.join(stagingDirectory, 'bin');
                    fs.mkdirSync(stagedBin);

                    const cliUrl = this.getCliUrl();

                    progress.report({ increment: 10, message: `Downloading...` });

                    this.log(`Downloading CLI from ${cliUrl}`);

                    const zipPath = path.join(stagingDirectory, 'cli-temp.zip');
                    await this.downloadFile(cliUrl, zipPath);

                    progress.report({ increment: 50, message: "Extracting..." });

                    await this.extractZip(zipPath, stagedBin);

                    progress.report({ increment: 30, message: "Validating..." });

                    // Verify extraction was successful
                    const stagedExecutable = path.join(stagedBin, this.platform.executableName);
                    if (!fs.statSync(stagedExecutable).isFile()
                        || !fs.statSync(path.join(stagedBin, 'Files')).isDirectory()) {
                        throw new Error('CLI executable or required Files directory missing after extraction');
                    }
                    if (this.platform.runtimeId !== 'win-x64') {
                        fs.chmodSync(stagedExecutable, 0o755);
                        fs.accessSync(stagedExecutable, fs.constants.X_OK);
                    }

                    // Clean up ZIP file
                    fs.unlinkSync(zipPath);

                    // After successful extraction, create timestamp file
                    const timestampFile = path.join(stagedBin, '.download-timestamp');
                    fs.writeFileSync(timestampFile, Date.now().toString());
                    this.installStagedCli(stagedBin, `${stagingDirectory}-previous`);

                    progress.report({ increment: 10, message: "Complete!" });

                    vscode.window.showInformationMessage('Fab Inspector CLI downloaded successfully!');
                    cliDownloadedEvent.fire();
                    return;

                } catch (error) {
                    retryCount++;
                    this.logError(`CLI download attempt ${retryCount} failed: ${error}`);
                    if (error instanceof AggregateError) {
                        throw error;
                    }

                    if (retryCount >= this.maxRetries) {
                        const errorMessage = `Failed to download CLI after ${this.maxRetries} attempts: ${error}`;
                        vscode.window.showErrorMessage(errorMessage, 'Retry', 'Open Settings').then(selection => {
                            if (selection === 'Retry') {
                                void vscode.commands.executeCommand('fab-inspector.updateCli');
                            } else if (selection === 'Open Settings') {
                                vscode.commands.executeCommand('workbench.action.openSettings', 'fabInspector');
                            }
                        });
                        throw new Error(errorMessage);
                    }

                    // Wait before retry
                    await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
                } finally {
                    if (stagingDirectory) {
                        try {
                            fs.rmSync(stagingDirectory, { recursive: true, force: true });
                        } catch (error) {
                            this.logWarn(`Could not remove CLI staging directory ${stagingDirectory}: ${error}`);
                        }
                    }
                }
            }
        });
    }

    /**
     * Downloads a file from a URL
     */
    private downloadFile(url: string, destinationPath: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const file = fs.createWriteStream(destinationPath);
            let settled = false;

            const resolveOnce = async () => {
                if (settled) {
                    return;
                }
                settled = true;

                try {
                    // Ensure the file is actually accessible before extraction begins.
                    fs.accessSync(destinationPath, fs.constants.R_OK);
                    const stats = fs.statSync(destinationPath);
                    if (stats.size <= 0) {
                        throw new Error('Downloaded file is empty');
                    }
                    resolve();
                } catch (error) {
                    reject(error);
                }
            };

            const rejectOnce = (error: Error) => {
                if (settled) {
                    return;
                }
                settled = true;
                reject(error);
            };

            const request = https.get(url, {
                timeout: 60000,
                agent: new https.Agent({
                    keepAlive: true,
                    maxSockets: 1,
                    minVersion: 'TLSv1.2'
                })
            }, (response) => {
                // Handle redirects
                if (response.statusCode === 302 || response.statusCode === 301) {
                    const redirectUrl = response.headers.location;
                    if (redirectUrl) {
                        file.close();
                        if (fs.existsSync(destinationPath)) {
                            fs.unlinkSync(destinationPath);
                        }
                        return this.downloadFile(redirectUrl, destinationPath)
                            .then(resolve)
                            .catch(reject);
                    }
                }

                if (response.statusCode !== 200) {
                    file.close();
                    if (fs.existsSync(destinationPath)) {
                        fs.unlinkSync(destinationPath);
                    }
                    rejectOnce(new Error(`Download failed with status ${response.statusCode}: ${response.statusMessage}`));
                    return;
                }

                response.pipe(file);

                file.on('finish', () => {
                    // Wait for close callback so Windows releases the file handle.
                    file.close((closeError) => {
                        if (closeError) {
                            rejectOnce(closeError);
                            return;
                        }
                        resolveOnce();
                    });
                });

                file.on('error', (err) => {
                    file.close();
                    fs.unlink(destinationPath, () => { }); // Clean up on error
                    rejectOnce(err);
                });
            });

            request.on('error', (err) => {
                file.close();
                fs.unlink(destinationPath, () => { }); // Clean up on error
                rejectOnce(err);
            });

            // Set timeout
            request.setTimeout(60000, () => {
                request.destroy();
                file.close();
                fs.unlink(destinationPath, () => {});
                rejectOnce(new Error('Download timeout'));
            });
        });
    }

    /**
     * Keep the previous installation intact until the staged CLI is ready.
     */
    private installStagedCli(stagedBin: string, backupDirectory: string): void {
        let backedUp = false;
        try {
            if (fs.existsSync(this.cliDirectory)) {
                fs.renameSync(this.cliDirectory, backupDirectory);
                backedUp = true;
            }
            fs.renameSync(stagedBin, this.cliDirectory);
        } catch (error) {
            if (backedUp) {
                try {
                    fs.renameSync(backupDirectory, this.cliDirectory);
                } catch (rollbackError) {
                    throw new AggregateError([error, rollbackError],
                        `CLI update and rollback failed. The previous installation is preserved at ${backupDirectory}.`);
                }
            }
            const guidance = error instanceof Error && 'code' in error
                && ['EBUSY', 'EACCES', 'EPERM'].includes(String(error.code))
                ? ' Stop the Fab Inspector MCP server (Command Palette > MCP: List Servers > Fab Inspector MCP > Stop) and any running inspections, then run "Fab Inspector: Update CLI" again. Check other VS Code windows or Copilot sessions too. Restart the MCP server after the update succeeds.'
                : '';
            throw new Error(`Could not install CLI update: ${error}${guidance}`, { cause: error });
        }
        if (backedUp) {
            try {
                fs.rmSync(backupDirectory, { recursive: true, force: true });
            } catch (error) {
                this.logWarn(`CLI updated, but the previous installation could not be removed at ${backupDirectory}: ${error}`);
            }
        }
    }

    /**
     * Forces a CLI update by invalidating the cache
     */
    public async forceUpdate(): Promise<string> {
        return this.downloadCli().then(() => this.cliExecutable);
    }

    /**
     * Gets CLI information
     */
    public getCliInfo(): { exists: boolean; path: string; lastModified?: Date; version: string; downloadUrl: string } {
        const exists = fs.existsSync(this.cliExecutable);
        const config = vscode.workspace.getConfiguration('fabInspector');
        const version = config.get<string>('cliVersion', 'latest');

        const info: { exists: boolean; path: string; lastModified?: Date; version: string; downloadUrl: string } = {
            exists,
            path: this.cliExecutable,
            version: version,
            downloadUrl: this.getCliUrl()
        };

        if (exists) {
            const stats = fs.statSync(this.cliExecutable);
            info.lastModified = stats.mtime;
        }

        return info;
    }

    private async extractZip(zipPath: string, extractPath: string): Promise<void> {
        const { runtimeId } = this.platform;
        return new Promise((resolve, reject) => {
            // Create a temporary extraction directory
            const tempExtractPath = path.join(extractPath, 'temp-extract');

            const isWindows = runtimeId === 'win-x64';
            const tool = isWindows ? 'powershell' : 'unzip';
            // PowerShell literals escape apostrophes by doubling them; execFile avoids a shell.
            const args = isWindows
                ? ['-NoProfile', '-NonInteractive', '-Command',
                    `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${tempExtractPath.replace(/'/g, "''")}' -Force`]
                : ['-q', '-o', zipPath, '-d', tempExtractPath];

            cp.execFile(tool, args, { windowsHide: true }, async (error) => {
                if (error) {
                    const guidance = error.code === 'ENOENT'
                        ? ` Install ${tool} and ensure it is available on PATH, then retry "Fab Inspector: Update CLI".`
                        : '';
                    this.logError(`${tool} extraction failed: ${error.message}${guidance}`);
                    reject(new Error(`ZIP extraction failed: ${error.message}${guidance}`, { cause: error }));
                    return;
                }

                try {
                    const sourcePath = path.join(tempExtractPath, runtimeId, 'FabInspCLI');

                    if (!fs.existsSync(sourcePath)) {
                        throw new Error(`Expected ${runtimeId}/FabInspCLI folder not found in extracted content`);
                    }

                    // Read all items in the CLI folder
                    const items = fs.readdirSync(sourcePath, { withFileTypes: true });

                    for (const item of items) {
                        const sourceItemPath = path.join(sourcePath, item.name);
                        const destItemPath = path.join(extractPath, item.name);

                        if (item.isDirectory()) {
                            // Copy directory recursively (like Files folder)
                            await this.copyDirectory(sourceItemPath, destItemPath);
                        } else {
                            // Copy file directly to bin root
                            fs.copyFileSync(sourceItemPath, destItemPath);
                        }
                    }

                    // Clean up temporary extraction directory
                    fs.rmSync(tempExtractPath, { recursive: true, force: true });

                    resolve();
                } catch (moveError) {
                    this.logError(`File movement failed: ${moveError}`);
                    // Clean up temporary directory on error
                    try {
                        fs.rmSync(tempExtractPath, { recursive: true, force: true });
                    } catch (cleanupError) {
                        this.logWarn(`Failed to clean up temporary directory: ${cleanupError}`);
                    }
                    const guidance = moveError instanceof Error && 'code' in moveError && moveError.code === 'EBUSY'
                        ? ' The CLI file is in use. Stop the Fab Inspector MCP server (Command Palette > MCP: List Servers > Fab Inspector MCP > Stop), then run "Fab Inspector: Update CLI" again. Stop it in other VS Code windows or Copilot sessions too if necessary. Restart the MCP server after the update succeeds.'
                        : '';
                    reject(new Error(`File extraction and movement failed: ${moveError}${guidance}`));
                }
            });
        });
    }

    /**
     * Recursively copy a directory
     */
    private async copyDirectory(source: string, destination: string): Promise<void> {
        // Create destination directory
        fs.mkdirSync(destination, { recursive: true });

        const items = fs.readdirSync(source, { withFileTypes: true });

        for (const item of items) {
            const sourceItemPath = path.join(source, item.name);
            const destItemPath = path.join(destination, item.name);

            if (item.isDirectory()) {
                await this.copyDirectory(sourceItemPath, destItemPath);
            } else {
                fs.copyFileSync(sourceItemPath, destItemPath);
            }
        }
    }
}
