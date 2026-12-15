import * as assert from 'assert';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import * as path from 'path';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import vscode = require('vscode');
import { CliManager } from '../core/cliManager';
import { getCliPlatform } from '../core/cliPlatform';
import { registerMcpServer } from '../mcp/mcpServerProvider';
import { runNativeCommand } from '../core/fabInspector';

function useHost(platform: NodeJS.Platform, architecture: string): void {
    let platformDescriptor: PropertyDescriptor;
    let archDescriptor: PropertyDescriptor;
    setup(() => {
        platformDescriptor = Object.getOwnPropertyDescriptor(os, 'platform')!;
        archDescriptor = Object.getOwnPropertyDescriptor(os, 'arch')!;
        Object.defineProperty(os, 'platform', { configurable: true, value: () => platform });
        Object.defineProperty(os, 'arch', { configurable: true, value: () => architecture });
    });
    teardown(() => {
        Object.defineProperty(os, 'platform', platformDescriptor);
        Object.defineProperty(os, 'arch', archDescriptor);
    });
}

suite('Native archive extraction', () => {
    test('Uses the host extraction tool with spaces and apostrophes in paths', async function () {
        this.timeout(15000);
        const platform = getCliPlatform();
        if (!platform) {
            this.skip();
        }
        // ZIP fixture with a text executable and Files/template.html for each published target.
        const archive = [
            'UEsDBBQAAAAIAPdGj10NymfAEQAAAA8AAAAkAAAAd2luLXg2NC9GYWJJbnNwQ0xJL2ZhYi1pbnNwZWN0b3IuZXhlK0ktLlFIrUhN',
            'Li1JTMpJBQBQSwMEFAAAAAgA90aPXdEYGS0PAAAADQAAACYAAAB3aW4teDY0L0ZhYkluc3BDTEkvRmlsZXMvdGVtcGxhdGUuaHRt',
            'bCtJLS5RKEnNLchJLEkFAFBLAwQUAAAACAD3Ro9dDcpnwBEAAAAPAAAAIgAAAGxpbnV4LXg2NC9GYWJJbnNwQ0xJL2ZhYi1pbnNw',
            'ZWN0b3IrSS0uUUitSE0uLUlMykkFAFBLAwQUAAAACAD3Ro9d0RgZLQ8AAAANAAAAKAAAAGxpbnV4LXg2NC9GYWJJbnNwQ0xJL0Zp',
            'bGVzL3RlbXBsYXRlLmh0bWwrSS0uUShJzS3ISSxJBQBQSwMEFAAAAAgA90aPXQ3KZ8ARAAAADwAAACAAAABvc3gteDY0L0ZhYklu',
            'c3BDTEkvZmFiLWluc3BlY3RvcitJLS5RSK1ITS4tSUzKSQUAUEsDBBQAAAAIAPdGj13RGBktDwAAAA0AAAAmAAAAb3N4LXg2NC9G',
            'YWJJbnNwQ0xJL0ZpbGVzL3RlbXBsYXRlLmh0bWwrSS0uUShJzS3ISSxJBQBQSwMEFAAAAAgA90aPXQ3KZ8ARAAAADwAAACIAAABv',
            'c3gtYXJtNjQvRmFiSW5zcENMSS9mYWItaW5zcGVjdG9yK0ktLlFIrUhNLi1JTMpJBQBQSwMEFAAAAAgA90aPXdEYGS0PAAAADQAA',
            'ACgAAABvc3gtYXJtNjQvRmFiSW5zcENMSS9GaWxlcy90ZW1wbGF0ZS5odG1sK0ktLlEoSc0tyEksSQUAUEsBAhQDFAAAAAgA90aP',
            'XQ3KZ8ARAAAADwAAACQAAAAAAAAAAAAAAIABAAAAAHdpbi14NjQvRmFiSW5zcENMSS9mYWItaW5zcGVjdG9yLmV4ZVBLAQIUAxQA',
            'AAAIAPdGj13RGBktDwAAAA0AAAAmAAAAAAAAAAAAAACAAVMAAAB3aW4teDY0L0ZhYkluc3BDTEkvRmlsZXMvdGVtcGxhdGUuaHRt',
            'bFBLAQIUAxQAAAAIAPdGj10NymfAEQAAAA8AAAAiAAAAAAAAAAAAAACAAaYAAABsaW51eC14NjQvRmFiSW5zcENMSS9mYWItaW5z',
            'cGVjdG9yUEsBAhQDFAAAAAgA90aPXdEYGS0PAAAADQAAACgAAAAAAAAAAAAAAIAB9wAAAGxpbnV4LXg2NC9GYWJJbnNwQ0xJL0Zp',
            'bGVzL3RlbXBsYXRlLmh0bWxQSwECFAMUAAAACAD3Ro9dDcpnwBEAAAAPAAAAIAAAAAAAAAAAAAAAgAFMAQAAb3N4LXg2NC9GYWJJ',
            'bnNwQ0xJL2ZhYi1pbnNwZWN0b3JQSwECFAMUAAAACAD3Ro9d0RgZLQ8AAAANAAAAJgAAAAAAAAAAAAAAgAGbAQAAb3N4LXg2NC9G',
            'YWJJbnNwQ0xJL0ZpbGVzL3RlbXBsYXRlLmh0bWxQSwECFAMUAAAACAD3Ro9dDcpnwBEAAAAPAAAAIgAAAAAAAAAAAAAAgAHuAQAA',
            'b3N4LWFybTY0L0ZhYkluc3BDTEkvZmFiLWluc3BlY3RvclBLAQIUAxQAAAAIAPdGj13RGBktDwAAAA0AAAAoAAAAAAAAAAAAAACA',
            'AT8CAABvc3gtYXJtNjQvRmFiSW5zcENMSS9GaWxlcy90ZW1wbGF0ZS5odG1sUEsFBgAAAAAIAAgAlAIAAJQCAAAAAA=='
        ].join('');
        const extensionPath = fs.mkdtempSync(path.join(os.tmpdir(), "fab CLI's extraction-"));
        try {
            const zipPath = path.join(extensionPath, "CLI's archive.zip");
            const binPath = path.join(extensionPath, "CLI's bin");
            fs.writeFileSync(zipPath, Buffer.from(archive, 'base64'));
            fs.mkdirSync(binPath);
            await new CliManager(extensionPath)['extractZip'](zipPath, binPath);
            assert.strictEqual(fs.readFileSync(path.join(binPath, platform.executableName), 'utf8'), 'test executable');
            assert.strictEqual(fs.readFileSync(path.join(binPath, 'Files', 'template.html'), 'utf8'), 'test template');
            assert.ok(!fs.existsSync(path.join(binPath, 'temp-extract')));
        } finally {
            fs.rmSync(extensionPath, { recursive: true, force: true });
        }
    });
});

suite('CLI update file-lock guidance', () => {
    useHost('win32', 'x64');
    for (const code of ['EBUSY', 'EACCES']) {
        test(`Reports ${code} with MCP instructions only for a busy file`, async () => {
            const extensionPath = fs.mkdtempSync(path.join(os.tmpdir(), 'fab-cli-lock-test-'));
            const binPath = path.join(extensionPath, 'bin');
            const sourcePath = path.join(binPath, 'temp-extract', 'win-x64', 'FabInspCLI');
            fs.mkdirSync(sourcePath, { recursive: true });
            fs.writeFileSync(path.join(sourcePath, 'fab-inspector.exe'), 'test');
            const execDescriptor = Object.getOwnPropertyDescriptor(cp, 'execFile')!;
            const copyDescriptor = Object.getOwnPropertyDescriptor(fs, 'copyFileSync')!;
            try {
                Object.defineProperty(cp, 'execFile', {
                    configurable: true,
                    value: (_command: string, _args: string[], _options: cp.ExecFileOptions,
                        callback: (error: Error | null, stdout: string, stderr: string) => void) => {
                        callback(null, '', '');
                    }
                });
                Object.defineProperty(fs, 'copyFileSync', {
                    configurable: true,
                    value: () => { throw Object.assign(new Error(`${code}: copyfile failed`), { code }); }
                });
                await assert.rejects(new CliManager(extensionPath)['extractZip'](
                    path.join(binPath, 'cli-temp.zip'), binPath), (error: Error) => {
                    assert.ok(error.message.includes(`${code}: copyfile failed`));
                    assert.strictEqual(error.message.includes('MCP: List Servers'), code === 'EBUSY');
                    if (code === 'EBUSY') {
                        assert.ok(error.message.includes('Fab Inspector MCP > Stop'));
                        assert.ok(error.message.includes('"Fab Inspector: Update CLI" again'));
                        assert.ok(error.message.includes('Restart the MCP server after the update succeeds'));
                    }
                    return true;
                });
            } finally {
                Object.defineProperty(cp, 'execFile', execDescriptor);
                Object.defineProperty(fs, 'copyFileSync', copyDescriptor);
                fs.rmSync(extensionPath, { recursive: true, force: true });
            }
        });
    }
});

suite('CLI runtime requirement', () => {
    useHost('win32', 'x64');
    for (const [runtimes, expected] of [
        ['Microsoft.NETCore.App 8.0.34 [dotnet]\nMicrosoft.NETCore.App 9.0.23 [dotnet]', null],
        ['Microsoft.NETCore.App 11.0.0 [dotnet]', null],
        ['Microsoft.NETCore.App 10.0.0-preview.1 [dotnet]', null],
        ['Microsoft.NETCore.App 10.0.15 [dotnet]', 'dotnet']
    ] as const) {
        test(`Checks the .NET 10 runtime in ${JSON.stringify(runtimes)}`, async () => {
            const original = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
            const child = new EventEmitter();
            const stdout = new PassThrough();
            Object.assign(child, { stdout });
            try {
                Object.defineProperty(cp, 'spawn', {
                    configurable: true,
                    value: (_command: string, args: string[]) => {
                        assert.deepStrictEqual(args, ['--list-runtimes', '--arch', 'x64']);
                        setImmediate(() => {
                            stdout.write(runtimes);
                            child.emit('close', 0);
                        });
                        return child;
                    }
                });
                assert.strictEqual(await new CliManager(os.tmpdir())['checkExistingDotNet'](), expected);
            } finally {
                Object.defineProperty(cp, 'spawn', original);
                stdout.destroy();
            }
        });
    }

    test('Does not continue when the missing-runtime prompt is dismissed', async () => {
        const manager = new CliManager(os.tmpdir());
        manager['checkExistingDotNet'] = async () => null;
        const configDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getConfiguration')!;
        const promptDescriptor = Object.getOwnPropertyDescriptor(vscode.window, 'showInformationMessage')!;
        try {
            Object.defineProperty(vscode.workspace, 'getConfiguration', {
                configurable: true, value: () => ({ get: () => false })
            });
            Object.defineProperty(vscode.window, 'showInformationMessage', {
                configurable: true, value: async () => undefined
            });
            await assert.rejects(manager['ensureDotNetRuntime'](), /Cannot proceed without the .NET 10.0 runtime/);
        } finally {
            Object.defineProperty(vscode.workspace, 'getConfiguration', configDescriptor);
            Object.defineProperty(vscode.window, 'showInformationMessage', promptDescriptor);
        }
    });
});

suite('Native CLI platforms', () => {
    for (const [platform, architecture, runtimeId, executableName] of [
        ['win32', 'x64', 'win-x64', 'fab-inspector.exe'],
        ['linux', 'x64', 'linux-x64', 'fab-inspector'],
        ['darwin', 'x64', 'osx-x64', 'fab-inspector'],
        ['darwin', 'arm64', 'osx-arm64', 'fab-inspector']
    ] as const) {
        suite(runtimeId, () => {
            useHost(platform, architecture);
            let extensionPath: string;
            setup(() => {
                extensionPath = fs.mkdtempSync(path.join(os.tmpdir(), "fab cli's platform-"));
            });
            teardown(() => fs.rmSync(extensionPath, { recursive: true, force: true }));

            for (const version of ['latest', 'v4.1.0']) {
                test(`Uses the native binary and ${version} release URL`, () => {
                    const descriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getConfiguration')!;
                    try {
                        Object.defineProperty(vscode.workspace, 'getConfiguration', {
                            configurable: true, value: () => ({ get: () => version })
                        });
                        const info = new CliManager(extensionPath).getCliInfo();
                        const releasePath = version === 'latest' ? 'latest/download' : `download/${version}`;
                        assert.strictEqual(info.downloadUrl,
                            `https://github.com/NatVanG/fab-inspector/releases/${releasePath}/${runtimeId}-FabInspCLI.zip`);
                        assert.strictEqual(info.path, path.join(extensionPath, 'bin', executableName));
                    } finally {
                        Object.defineProperty(vscode.workspace, 'getConfiguration', descriptor);
                    }
                });
            }

            test('Checks the matching .NET runtime architecture', async () => {
                const descriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
                const child = new EventEmitter();
                const stdout = new PassThrough();
                Object.assign(child, { stdout });
                try {
                    Object.defineProperty(cp, 'spawn', {
                        configurable: true,
                        value: (command: string, args: string[]) => {
                            assert.strictEqual(command, 'dotnet');
                            assert.deepStrictEqual(args, ['--list-runtimes', '--arch', architecture]);
                            setImmediate(() => {
                                stdout.write('Microsoft.NETCore.App 10.0.1 [dotnet]');
                                child.emit('close', 0);
                            });
                            return child;
                        }
                    });
                    assert.strictEqual(await new CliManager(extensionPath)['checkExistingDotNet'](), 'dotnet');
                } finally {
                    Object.defineProperty(cp, 'spawn', descriptor);
                    stdout.destroy();
                }
            });

            test('Extracts the matching archive layout with safely passed paths', async () => {
                const binPath = path.join(extensionPath, 'bin');
                const sourcePath = path.join(binPath, 'temp-extract', runtimeId, 'FabInspCLI');
                fs.mkdirSync(path.join(sourcePath, 'Files'), { recursive: true });
                fs.writeFileSync(path.join(sourcePath, executableName), 'executable');
                fs.writeFileSync(path.join(sourcePath, 'Files', 'template.html'), 'template');
                const zipPath = path.join(extensionPath, "cli's archive.zip");
                const descriptor = Object.getOwnPropertyDescriptor(cp, 'execFile')!;
                try {
                    Object.defineProperty(cp, 'execFile', {
                        configurable: true,
                        value: (command: string, args: string[], _options: cp.ExecFileOptions,
                            callback: (error: Error | null) => void) => {
                            if (platform === 'win32') {
                                assert.strictEqual(command, 'powershell');
                                assert.deepStrictEqual(args, ['-NoProfile', '-NonInteractive', '-Command',
                                    `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${path.join(binPath, 'temp-extract').replace(/'/g, "''")}' -Force`]);
                            } else {
                                assert.strictEqual(command, 'unzip');
                                assert.deepStrictEqual(args, ['-q', '-o', zipPath, '-d', path.join(binPath, 'temp-extract')]);
                            }
                            callback(null);
                        }
                    });
                    await new CliManager(extensionPath)['extractZip'](zipPath, binPath);
                    assert.strictEqual(fs.readFileSync(path.join(binPath, executableName), 'utf8'), 'executable');
                    assert.strictEqual(fs.readFileSync(path.join(binPath, 'Files', 'template.html'), 'utf8'), 'template');
                    assert.ok(!fs.existsSync(path.join(binPath, 'temp-extract')));
                } finally {
                    Object.defineProperty(cp, 'execFile', descriptor);
                }
            });

            test('Reports missing extraction tools with installation guidance', async () => {
                const descriptor = Object.getOwnPropertyDescriptor(cp, 'execFile')!;
                try {
                    Object.defineProperty(cp, 'execFile', {
                        configurable: true,
                        value: (_command: string, _args: string[], _options: cp.ExecFileOptions,
                            callback: (error: Error) => void) => {
                            callback(Object.assign(new Error('tool not found'), { code: 'ENOENT' }));
                        }
                    });
                    await assert.rejects(new CliManager(extensionPath)['extractZip'](
                        path.join(extensionPath, 'archive.zip'), extensionPath),
                        platform === 'win32' ? /Install powershell.*PATH/ : /Install unzip.*PATH/);
                } finally {
                    Object.defineProperty(cp, 'execFile', descriptor);
                }
            });

            test('Rejects an archive with the wrong platform layout', async () => {
                const descriptor = Object.getOwnPropertyDescriptor(cp, 'execFile')!;
                try {
                    Object.defineProperty(cp, 'execFile', {
                        configurable: true,
                        value: (_command: string, _args: string[], _options: cp.ExecFileOptions,
                            callback: (error: null) => void) => callback(null)
                    });
                    await assert.rejects(new CliManager(extensionPath)['extractZip'](
                        path.join(extensionPath, 'archive.zip'), extensionPath),
                        new RegExp(`Expected ${runtimeId}/FabInspCLI folder`));
                } finally {
                    Object.defineProperty(cp, 'execFile', descriptor);
                }
            });

            for (const failPermissions of platform === 'win32' ? [false] : [false, true]) {
                test(failPermissions ? 'Preserves the installed CLI if setting permissions fails'
                    : 'Installs the native binary with executable permissions', async () => {
                        const binPath = path.join(extensionPath, 'bin');
                        fs.mkdirSync(path.join(binPath, 'Files'), { recursive: true });
                        fs.writeFileSync(path.join(binPath, executableName), 'old executable');
                        const manager = new CliManager(extensionPath);
                        Object.defineProperty(manager, 'maxRetries', { value: 1 });
                        manager['downloadFile'] = async (_url, zipPath) => { fs.writeFileSync(zipPath, 'zip'); };
                        manager['extractZip'] = async (_zipPath, extractPath) => {
                            fs.mkdirSync(path.join(extractPath, 'Files'));
                            fs.writeFileSync(path.join(extractPath, executableName), 'new executable', { mode: 0o644 });
                        };
                        const configDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getConfiguration')!;
                        const promptDescriptor = Object.getOwnPropertyDescriptor(vscode.window, 'showInformationMessage')!;
                        const errorDescriptor = Object.getOwnPropertyDescriptor(vscode.window, 'showErrorMessage')!;
                        const chmodDescriptor = Object.getOwnPropertyDescriptor(fs, 'chmodSync')!;
                        try {
                            Object.defineProperty(vscode.workspace, 'getConfiguration', {
                                configurable: true,
                                value: () => ({ get: (key: string) => key === 'cliUserConsent' ? true : 'latest' })
                            });
                            Object.defineProperty(vscode.window, 'showInformationMessage', {
                                configurable: true, value: async () => undefined
                            });
                            Object.defineProperty(vscode.window, 'showErrorMessage', {
                                configurable: true, value: async () => undefined
                            });
                            if (failPermissions) {
                                Object.defineProperty(fs, 'chmodSync', {
                                    configurable: true,
                                    value: () => { throw new Error('permission change denied'); }
                                });
                                await assert.rejects(manager.forceUpdate(), /permission change denied/);
                                assert.strictEqual(fs.readFileSync(path.join(binPath, executableName), 'utf8'), 'old executable');
                            } else {
                                assert.strictEqual(await manager.forceUpdate(), path.join(binPath, executableName));
                                assert.strictEqual(fs.readFileSync(path.join(binPath, executableName), 'utf8'), 'new executable');
                                if (platform !== 'win32' && process.platform !== 'win32') {
                                    assert.strictEqual(fs.statSync(path.join(binPath, executableName)).mode & 0o777, 0o755);
                                    fs.accessSync(path.join(binPath, executableName), fs.constants.X_OK);
                                }
                            }
                            assert.ok(!fs.readdirSync(extensionPath).some(name => name.startsWith('.cli-update-')));
                        } finally {
                            Object.defineProperty(vscode.workspace, 'getConfiguration', configDescriptor);
                            Object.defineProperty(vscode.window, 'showInformationMessage', promptDescriptor);
                            Object.defineProperty(vscode.window, 'showErrorMessage', errorDescriptor);
                            Object.defineProperty(fs, 'chmodSync', chmodDescriptor);
                        }
                    });
            }

            test('Returns the cached native CLI for inspection and MCP', async () => {
                const manager = new CliManager(extensionPath);
                const binPath = path.join(extensionPath, 'bin', executableName);
                fs.mkdirSync(path.join(extensionPath, 'bin', 'Files'), { recursive: true });
                fs.writeFileSync(binPath, 'executable', { mode: 0o755 });
                const configDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getConfiguration')!;
                const mcpDescriptor = Object.getOwnPropertyDescriptor(vscode.lm, 'registerMcpServerDefinitionProvider')!;
                const cancellation = new vscode.CancellationTokenSource();
                let provider: vscode.McpServerDefinitionProvider | undefined;
                let disposables: vscode.Disposable[] = [];
                try {
                    Object.defineProperty(vscode.workspace, 'getConfiguration', {
                        configurable: true,
                        value: () => ({
                            get: (key: string, fallback: unknown) =>
                                key === 'skipDotNetCheck' ? true : key === 'autoUpdateCli' ? false : fallback
                        })
                    });
                    Object.defineProperty(vscode.lm, 'registerMcpServerDefinitionProvider', {
                        configurable: true,
                        value: (_id: string, value: vscode.McpServerDefinitionProvider) => {
                            provider = value;
                            return new vscode.Disposable(() => { });
                        }
                    });
                    const inspectionPath = await manager.ensureCliAvailable();
                    disposables = registerMcpServer({ extensionPath } as vscode.ExtensionContext);
                    const definitions = await provider!.provideMcpServerDefinitions(cancellation.token);
                    assert.strictEqual(inspectionPath, binPath);
                    assert.ok(definitions?.[0] instanceof vscode.McpStdioServerDefinition);
                    assert.strictEqual(definitions[0].command, inspectionPath);
                    assert.deepStrictEqual(definitions[0].args, ['serve']);
                } finally {
                    cancellation.dispose();
                    for (const disposable of disposables) {
                        disposable.dispose();
                    }
                    Object.defineProperty(vscode.workspace, 'getConfiguration', configDescriptor);
                    Object.defineProperty(vscode.lm, 'registerMcpServerDefinitionProvider', mcpDescriptor);
                }
            });

            test('Spawns the native inspection executable without a shell', async () => {
                const descriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
                const child = new EventEmitter();
                const stdout = new PassThrough();
                const stderr = new PassThrough();
                Object.assign(child, { stdout, stderr });
                const executable = path.join(extensionPath, 'bin', executableName);
                const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
                const rulesPath = path.join(root, 'test-rules.json');
                try {
                    Object.defineProperty(cp, 'spawn', {
                        configurable: true,
                        value: (command: string, args: string[], options: cp.SpawnOptions) => {
                            assert.strictEqual(command, executable);
                            assert.deepStrictEqual(args, ['-fabricitem', root, '-rules', rulesPath, '-formats', 'Console']);
                            assert.deepStrictEqual(options, { cwd: path.dirname(executable) });
                            setImmediate(() => child.emit('close', 0));
                            return child;
                        }
                    });
                    await runNativeCommand(executable, root, rulesPath, 'Console');
                } finally {
                    Object.defineProperty(cp, 'spawn', descriptor);
                    stdout.destroy();
                    stderr.destroy();
                }
            });
        });
    }

    for (const [platform, architecture] of [
        ['linux', 'arm64'], ['win32', 'arm64'], ['win32', 'ia32'], ['freebsd', 'x64']
    ] as const) {
        suite(`Unsupported ${platform}/${architecture}`, () => {
            useHost(platform, architecture);
            test('Rejects CLI operations without disrupting construction or MCP registration', async () => {
                assert.strictEqual(getCliPlatform(), undefined);
                const manager = new CliManager(os.tmpdir());
                const expected = new RegExp(`${platform}/${architecture}`);
                await assert.rejects(manager.ensureCliAvailable(), expected);
                await assert.rejects(manager.forceUpdate(), expected);
                const descriptor = Object.getOwnPropertyDescriptor(vscode.lm, 'registerMcpServerDefinitionProvider')!;
                const cancellation = new vscode.CancellationTokenSource();
                let provider: vscode.McpServerDefinitionProvider | undefined;
                let disposables: vscode.Disposable[] = [];
                try {
                    Object.defineProperty(vscode.lm, 'registerMcpServerDefinitionProvider', {
                        configurable: true,
                        value: (_id: string, value: vscode.McpServerDefinitionProvider) => {
                            provider = value;
                            return new vscode.Disposable(() => { });
                        }
                    });
                    disposables = registerMcpServer({ extensionPath: os.tmpdir() } as vscode.ExtensionContext);
                    assert.deepStrictEqual(await provider!.provideMcpServerDefinitions(cancellation.token), []);
                } finally {
                    cancellation.dispose();
                    disposables.forEach(disposable => disposable.dispose());
                    Object.defineProperty(vscode.lm, 'registerMcpServerDefinitionProvider', descriptor);
                }
            });
        });
    }
});

suite('Staged CLI updates', () => {
    useHost('win32', 'x64');
    let extensionPath: string;
    let binPath: string;
    let stagedBin: string;
    let backupPath: string;

    setup(() => {
        extensionPath = fs.mkdtempSync(path.join(os.tmpdir(), 'fab-cli-update-test-'));
        binPath = path.join(extensionPath, 'bin');
        stagedBin = path.join(extensionPath, 'staging', 'bin');
        backupPath = path.join(extensionPath, 'previous');
        for (const directory of [binPath, stagedBin]) {
            fs.mkdirSync(path.join(directory, 'Files'), { recursive: true });
        }
        fs.writeFileSync(path.join(binPath, 'fab-inspector.exe'), 'old executable');
        fs.writeFileSync(path.join(binPath, 'Files', 'template.html'), 'old template');
        fs.writeFileSync(path.join(stagedBin, 'fab-inspector.exe'), 'new executable');
    });

    teardown(() => fs.rmSync(extensionPath, { recursive: true, force: true }));

    test('Replaces a validated installation as a directory, removing obsolete files', () => {
        new CliManager(extensionPath)['installStagedCli'](stagedBin, backupPath);
        assert.strictEqual(fs.readFileSync(path.join(binPath, 'fab-inspector.exe'), 'utf8'), 'new executable');
        assert.ok(!fs.existsSync(path.join(binPath, 'Files', 'template.html')));
        assert.ok(!fs.existsSync(backupPath));
    });

    test('Rolls back the complete installation if replacement fails', () => {
        const original = fs.renameSync;
        const descriptor = Object.getOwnPropertyDescriptor(fs, 'renameSync')!;
        try {
            Object.defineProperty(fs, 'renameSync', {
                configurable: true,
                value: (source: fs.PathLike, destination: fs.PathLike) => {
                    if (source === stagedBin) {
                        throw Object.assign(new Error('locked'), { code: 'EBUSY' });
                    }
                    return original(source, destination);
                }
            });
            assert.throws(() => new CliManager(extensionPath)['installStagedCli'](stagedBin, backupPath),
                /MCP: List Servers/);
            assert.strictEqual(fs.readFileSync(path.join(binPath, 'fab-inspector.exe'), 'utf8'), 'old executable');
            assert.strictEqual(fs.readFileSync(path.join(binPath, 'Files', 'template.html'), 'utf8'), 'old template');
        } finally {
            Object.defineProperty(fs, 'renameSync', descriptor);
        }
    });

    test('Preserves the installed CLI when it cannot be moved because it is in use', () => {
        const descriptor = Object.getOwnPropertyDescriptor(fs, 'renameSync')!;
        try {
            Object.defineProperty(fs, 'renameSync', {
                configurable: true,
                value: () => { throw Object.assign(new Error('locked'), { code: 'EPERM' }); }
            });
            assert.throws(() => new CliManager(extensionPath)['installStagedCli'](stagedBin, backupPath),
                /MCP: List Servers/);
            assert.strictEqual(fs.readFileSync(path.join(binPath, 'fab-inspector.exe'), 'utf8'), 'old executable');
        } finally {
            Object.defineProperty(fs, 'renameSync', descriptor);
        }
    });

    test('Preserves the backup and reports its location if rollback also fails', () => {
        const original = fs.renameSync;
        const descriptor = Object.getOwnPropertyDescriptor(fs, 'renameSync')!;
        try {
            Object.defineProperty(fs, 'renameSync', {
                configurable: true,
                value: (source: fs.PathLike, destination: fs.PathLike) => {
                    if (source !== binPath) {
                        throw new Error('rename failed');
                    }
                    return original(source, destination);
                }
            });
            assert.throws(() => new CliManager(extensionPath)['installStagedCli'](stagedBin, backupPath),
                (error: Error) => error instanceof AggregateError && error.message.includes(backupPath));
            assert.strictEqual(fs.readFileSync(path.join(backupPath, 'fab-inspector.exe'), 'utf8'), 'old executable');
            assert.strictEqual(fs.readFileSync(path.join(backupPath, 'Files', 'template.html'), 'utf8'), 'old template');
        } finally {
            Object.defineProperty(fs, 'renameSync', descriptor);
        }
    });

    for (const failure of ['download', 'validation', 'consent']) {
        test(`Preserves the installed CLI after ${failure} failure`, async () => {
            const manager = new CliManager(extensionPath);
            Object.defineProperty(manager, 'maxRetries', { value: 1 });
            let downloadCalled = false;
            manager['downloadFile'] = async (_url, zipPath) => {
                downloadCalled = true;
                if (failure === 'download') {
                    throw new Error('network unavailable');
                }
                fs.writeFileSync(zipPath, 'zip');
            };
            manager['extractZip'] = async (_zipPath, extractPath) => {
                fs.writeFileSync(path.join(extractPath, 'fab-inspector.exe'), 'incomplete installation');
            };
            const configDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getConfiguration')!;
            const promptDescriptor = Object.getOwnPropertyDescriptor(vscode.window, 'showInformationMessage')!;
            const errorDescriptor = Object.getOwnPropertyDescriptor(vscode.window, 'showErrorMessage')!;
            try {
                Object.defineProperty(vscode.workspace, 'getConfiguration', {
                    configurable: true,
                    value: () => ({ get: (key: string) => key === 'cliUserConsent' ? failure !== 'consent' : 'latest' })
                });
                Object.defineProperty(vscode.window, 'showInformationMessage', {
                    configurable: true, value: async () => undefined
                });
                Object.defineProperty(vscode.window, 'showErrorMessage', {
                    configurable: true, value: async () => undefined
                });
                await assert.rejects(manager.forceUpdate());
                assert.strictEqual(downloadCalled, failure !== 'consent');
                assert.strictEqual(fs.readFileSync(path.join(binPath, 'fab-inspector.exe'), 'utf8'), 'old executable');
                assert.strictEqual(fs.readFileSync(path.join(binPath, 'Files', 'template.html'), 'utf8'), 'old template');
                assert.ok(!fs.readdirSync(extensionPath).some(name => name.startsWith('.cli-update-')));
            } finally {
                Object.defineProperty(vscode.workspace, 'getConfiguration', configDescriptor);
                Object.defineProperty(vscode.window, 'showInformationMessage', promptDescriptor);
                Object.defineProperty(vscode.window, 'showErrorMessage', errorDescriptor);
            }
        });
    }
});
