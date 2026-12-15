import * as assert from 'assert';
import cp = require('child_process');
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import * as vscode from 'vscode';
import { runNativeCommand } from '../core/fabInspector';
import inspector = require('../core/fabInspector');
import { registerInspectCommand, registerInspectCatalogCommand } from '../commands/inspectCommand';
import { ValidationUtils } from '../utils/validationUtils';
import outputChannels = require('../utils/outputChannel');

suite('Rules catalog execution', () => {
    let root: string;
    let catalogName: string;
    const descriptors = new Map<object, Map<string, PropertyDescriptor>>();

    function replace(target: object, key: string, value: unknown) {
        let properties = descriptors.get(target);
        if (!properties) {
            properties = new Map();
            descriptors.set(target, properties);
        }
        properties.set(key, Object.getOwnPropertyDescriptor(target, key)!);
        Object.defineProperty(target, key, { configurable: true, value });
    }

    setup(() => {
        root = vscode.Uri.file(fs.mkdtempSync(path.join(os.tmpdir(), 'fab-catalog-test-'))).fsPath;
        catalogName = 'Rules Catalog';
        fs.mkdirSync(path.join(root, catalogName));
        replace(vscode.workspace, 'getWorkspaceFolder', () => ({
            uri: vscode.Uri.file(root), name: 'test', index: 0
        }));
        replace(vscode.workspace, 'getConfiguration', () => ({
            get: (key: string, fallback: unknown) => key === 'rulesCatalogFolderName' ? catalogName : fallback
        }));
    });

    teardown(() => {
        for (const [target, properties] of descriptors) {
            for (const [key, descriptor] of properties) {
                Object.defineProperty(target, key, descriptor);
            }
        }
        descriptors.clear();
        fs.rmSync(root, { recursive: true, force: true });
    });

    for (const mode of ['catalog', 'file', 'selection'] as const) {
        test(`Passes mutually exclusive CLI arguments for ${mode} runs`, async () => {
            const rulesPath = mode === 'catalog'
                ? path.join(root, catalogName, 'catalog.json')
                : path.join(root, 'rules.json');
            fs.writeFileSync(rulesPath, '{"rules":[]}');
            const child = new EventEmitter();
            const stdout = new PassThrough();
            const stderr = new PassThrough();
            Object.assign(child, { stdout, stderr });
            let actualArgs: string[] | undefined;
            replace(cp, 'spawn', (_executable: string, args: string[]) => {
                actualArgs = args;
                return child;
            });
            try {
                const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                    rulesPath, 'Console', undefined, mode === 'selection',
                    mode === 'catalog' ? 'catalog' : 'rules');
                child.emit('close', 0);
                await execution;
                assert.deepStrictEqual(actualArgs, [
                    '-fabricitem', root,
                    mode === 'catalog' ? '-rulescatalog' : '-rules',
                    rulesPath,
                    '-formats', 'Console'
                ]);
            } finally {
                stdout.destroy();
                stderr.destroy();
            }
        });
    }

    for (const invalidCatalog of ['missing.json', 'directory.json', 'catalog.txt']) {
        test(`Rejects invalid catalog "${invalidCatalog}" without spawning`, async () => {
            fs.mkdirSync(path.join(root, catalogName, 'directory.json'));
            fs.writeFileSync(path.join(root, catalogName, 'catalog.txt'), '{}');
            let spawned = false;
            let cleanups = 0;
            replace(cp, 'spawn', () => { spawned = true; });
            await assert.rejects(runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                path.join(root, catalogName, invalidCatalog), 'Console', () => cleanups++, false, 'catalog'),
            /does not exist or is not a file|must have .json extension/);
            assert.strictEqual(spawned, false);
            assert.strictEqual(cleanups, 1);
        });
    }

    for (const [format, code] of [['Console', 0], ['console', 0], ['Console', 9]] as const) {
        test(`Selected rule exposes ${format} output with exit code ${code}`, async () => {
            const rulesPath = path.join(root, 'rule.json');
            fs.writeFileSync(rulesPath, '{"rules":[]}');
            const child = new EventEmitter();
            const stdout = new PassThrough();
            const stderr = new PassThrough();
            Object.assign(child, { stdout, stderr });
            replace(cp, 'spawn', () => child);
            let shown = false;
            let output = '';
            replace(outputChannels, 'getOutputChannel', () => ({
                show: () => { shown = true; },
                append: (value: string) => { output += value; },
                appendLine: (value: string) => { output += `${value}\n`; }
            }));
            let documentOpened = false;
            replace(vscode.workspace, 'openTextDocument', () => { documentOpened = true; });
            let editorShown = false;
            replace(vscode.window, 'showTextDocument', () => { editorShown = true; });
            let cleanups = 0;
            try {
                const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                    rulesPath, format, () => cleanups++, true);
                const completion = code === 0 ? execution : assert.rejects(execution, /rule diagnostic/);
                stdout.write('rule evaluation result');
                stderr.write('rule diagnostic');
                child.emit('close', code);
                await completion;
                assert.strictEqual(shown, true);
                assert.ok(output.includes('rule evaluation result'));
                assert.ok(output.includes('rule diagnostic'));
                assert.strictEqual(documentOpened, false);
                assert.strictEqual(editorShown, false);
                assert.strictEqual(cleanups, 1);
            } finally {
                stdout.destroy();
                stderr.destroy();
            }
        });
    }

    for (const isCatalog of [true, false]) {
    test(`Run ${isCatalog ? 'catalog' : 'rules'} prompts for the appropriate file`, async () => {
        const workspaceFolder = { uri: vscode.Uri.file(root), name: 'test', index: 0 };
        replace(vscode.workspace, 'workspaceFolders', [workspaceFolder]);
        let command: (() => Promise<void>) | undefined;
        let commandId: string | undefined;
        replace(vscode.commands, 'registerCommand', (id: string, callback: () => Promise<void>) => {
            commandId = id;
            command = callback;
            return new vscode.Disposable(() => {});
        });
        const prompts: string[] = [];
        replace(vscode.window, 'showInputBox', async (options: vscode.InputBoxOptions) => {
            prompts.push(options.prompt ?? '');
            return options.prompt === 'Output Formats' ? 'Console' : 'selected.json';
        });
        let actualArgs: unknown[] | undefined;
        replace(inspector, 'runFabInspector', async (...args: unknown[]) => { actualArgs = args; });
        const context = {} as vscode.ExtensionContext;
        const registration = isCatalog ? registerInspectCatalogCommand(context) : registerInspectCommand(context);
        try {
            assert.strictEqual(commandId, isCatalog ? 'fab-inspector.inspectCatalog' : 'fab-inspector.inspect');
            assert.ok(command);
            await command();
            assert.deepStrictEqual(prompts, [isCatalog ? 'Rules Catalog File Path' : 'Rules File Path', 'Output Formats']);
            assert.deepStrictEqual(actualArgs, [
                context, root, path.join(root, isCatalog ? catalogName : 'fab-inspector-rules', 'selected.json'),
                'Console', undefined, false, isCatalog ? 'catalog' : 'rules'
            ]);
        } finally {
            registration.dispose();
        }
    });
    }

    for (const isCatalog of [true, false]) {
        for (const cancelAt of [1, 2]) {
            test(`Cancelling ${isCatalog ? 'catalog' : 'rules'} prompt ${cancelAt} does not run`, async () => {
                replace(vscode.workspace, 'workspaceFolders', [{ uri: vscode.Uri.file(root), name: 'test', index: 0 }]);
                let command: (() => Promise<void>) | undefined;
                replace(vscode.commands, 'registerCommand', (_id: string, callback: () => Promise<void>) => {
                    command = callback;
                    return new vscode.Disposable(() => {});
                });
                let prompts = 0;
                replace(vscode.window, 'showInputBox', async () => ++prompts === cancelAt ? undefined : 'rules.json');
                let ran = false;
                replace(inspector, 'runFabInspector', async () => { ran = true; });
                const context = {} as vscode.ExtensionContext;
                const registration = isCatalog ? registerInspectCatalogCommand(context) : registerInspectCommand(context);
                try {
                    assert.ok(command);
                    await command();
                    assert.strictEqual(prompts, cancelAt);
                    assert.strictEqual(ran, false);
                } finally {
                    registration.dispose();
                }
            });
        }
    }
});

suite('CLI process completion', () => {
    let root: string;
    let catalogDescriptor: PropertyDescriptor;
    let workspaceFolderDescriptor: PropertyDescriptor;
    let workspaceFoldersDescriptor: PropertyDescriptor;

    setup(() => {
        root = vscode.Uri.file(fs.mkdtempSync(path.join(os.tmpdir(), 'fab-process-test-'))).fsPath;
        fs.writeFileSync(path.join(root, 'test-rules.json'), '{"rules":[]}');
        const workspaceFolder = { uri: vscode.Uri.file(root), name: 'test', index: 0 };
        catalogDescriptor = Object.getOwnPropertyDescriptor(ValidationUtils, 'getConfiguredRulesCatalogFolderName')!;
        workspaceFolderDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'getWorkspaceFolder')!;
        workspaceFoldersDescriptor = Object.getOwnPropertyDescriptor(vscode.workspace, 'workspaceFolders')!;
        Object.defineProperty(ValidationUtils, 'getConfiguredRulesCatalogFolderName', {
            configurable: true, value: () => ''
        });
        Object.defineProperty(vscode.workspace, 'getWorkspaceFolder', {
            configurable: true, value: () => workspaceFolder
        });
        Object.defineProperty(vscode.workspace, 'workspaceFolders', {
            configurable: true, value: [workspaceFolder]
        });
    });

    teardown(() => {
        Object.defineProperty(ValidationUtils, 'getConfiguredRulesCatalogFolderName', catalogDescriptor);
        Object.defineProperty(vscode.workspace, 'getWorkspaceFolder', workspaceFolderDescriptor);
        Object.defineProperty(vscode.workspace, 'workspaceFolders', workspaceFoldersDescriptor);
        fs.rmSync(root, { recursive: true, force: true });
    });

    for (const code of [0, 9]) {
        test(`Waits for closed output streams and handles exit code ${code}`, async () => {
            const descriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
            const child = new EventEmitter();
            const stdout = new PassThrough();
            const stderr = new PassThrough();
            Object.assign(child, { stdout, stderr });
            let cleanups = 0;
            let settled = false;
            let spawned = false;
            try {
                Object.defineProperty(cp, 'spawn', {
                    configurable: true, value: () => { spawned = true; return child; }
                });
                const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                    path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
                void execution.then(() => { settled = true; }, () => { settled = true; });
                const completion = code === 0 ? execution : assert.rejects(execution, /final diagnostic output/);
                assert.strictEqual(spawned, true, 'execution must reach spawn before testing process events');
                child.emit('exit', code);
                await Promise.resolve();
                assert.strictEqual(settled, false, 'exit must not settle before output streams close');
                assert.strictEqual(cleanups, 0);
                stderr.write('final diagnostic output');
                child.emit('close', code);
                await completion;
                assert.strictEqual(cleanups, 1);
            } finally {
                Object.defineProperty(cp, 'spawn', descriptor);
                stdout.destroy();
                stderr.destroy();
            }
        });
    }

    test('Rejects a spawn error and cleans up only once when close follows', async () => {
        const descriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
        const child = new EventEmitter();
        const stdout = new PassThrough();
        const stderr = new PassThrough();
        Object.assign(child, { stdout, stderr });
        let cleanups = 0;
        let spawned = false;
        try {
            Object.defineProperty(cp, 'spawn', {
                configurable: true, value: () => { spawned = true; return child; }
            });
            const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
            const rejection = assert.rejects(execution, /spawn failed/);
            assert.strictEqual(spawned, true, 'execution must reach spawn before testing process events');
            child.emit('error', new Error('spawn failed'));
            child.emit('close', -1);
            await rejection;
            assert.strictEqual(cleanups, 1);
        } finally {
            Object.defineProperty(cp, 'spawn', descriptor);
            stdout.destroy();
            stderr.destroy();
        }
    });

    test('Terminates a timed-out process and waits for close before cleanup', async () => {
        const spawnDescriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
        const timerDescriptor = Object.getOwnPropertyDescriptor(global, 'setTimeout')!;
        const originalSetTimeout = setTimeout;
        const child = new EventEmitter();
        const stdout = new PassThrough();
        const stderr = new PassThrough();
        let kills = 0;
        let cleanups = 0;
        let spawned = false;
        let deadline: (() => void) | undefined;
        Object.assign(child, { stdout, stderr, kill: () => { kills++; return true; } });
        try {
            Object.defineProperty(cp, 'spawn', {
                configurable: true, value: () => { spawned = true; return child; }
            });
            Object.defineProperty(global, 'setTimeout', {
                configurable: true,
                value: (callback: () => void, delay: number) => {
                    if (delay === 5 * 60 * 1000) {
                        deadline = callback;
                    }
                    return originalSetTimeout(callback, delay);
                }
            });
            const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
            const rejection = assert.rejects(execution, /timed out after 5 minutes/);
            Object.defineProperty(global, 'setTimeout', timerDescriptor);
            assert.strictEqual(spawned, true, 'execution must reach spawn before testing process events');
            assert.ok(deadline);
            deadline();
            assert.strictEqual(kills, 1);
            assert.strictEqual(cleanups, 0);
            child.emit('close', null);
            await rejection;
            assert.strictEqual(cleanups, 1);
        } finally {
            Object.defineProperty(cp, 'spawn', spawnDescriptor);
            Object.defineProperty(global, 'setTimeout', timerDescriptor);
            stdout.destroy();
            stderr.destroy();
        }
    });
});
