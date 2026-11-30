import * as assert from 'assert';
import cp = require('child_process');
import fs = require('fs');
import * as os from 'os';
import * as path from 'path';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import vscode = require('vscode');
import { CliManager } from '../core/cliManager';

suite('CLI update file-lock guidance', () => {
    for (const code of ['EBUSY', 'EACCES']) {
        test(`Reports ${code} with MCP instructions only for a busy file`, async () => {
            const extensionPath = fs.mkdtempSync(path.join(os.tmpdir(), 'fab-cli-lock-test-'));
            const binPath = path.join(extensionPath, 'bin');
            const sourcePath = path.join(binPath, 'temp-extract', 'win-x64', 'FabInspCLI');
            fs.mkdirSync(sourcePath, { recursive: true });
            fs.writeFileSync(path.join(sourcePath, 'fab-inspector.exe'), 'test');
            const execDescriptor = Object.getOwnPropertyDescriptor(cp, 'exec')!;
            const copyDescriptor = Object.getOwnPropertyDescriptor(fs, 'copyFileSync')!;
            try {
                Object.defineProperty(cp, 'exec', {
                    configurable: true,
                    value: (_command: string, _options: cp.ExecOptions,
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
                Object.defineProperty(cp, 'exec', execDescriptor);
                Object.defineProperty(fs, 'copyFileSync', copyDescriptor);
                fs.rmSync(extensionPath, { recursive: true, force: true });
            }
        });
    }
});

suite('CLI runtime requirement', () => {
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

suite('Staged CLI updates', () => {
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
