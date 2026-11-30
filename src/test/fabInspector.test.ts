import * as assert from 'assert';
import cp = require('child_process');
import * as path from 'path';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import * as vscode from 'vscode';
import { runNativeCommand } from '../core/fabInspector';

suite('CLI process completion', () => {
    for (const code of [0, 9]) {
        test(`Waits for closed output streams and handles exit code ${code}`, async () => {
            const descriptor = Object.getOwnPropertyDescriptor(cp, 'spawn')!;
            const child = new EventEmitter();
            const stdout = new PassThrough();
            const stderr = new PassThrough();
            Object.assign(child, { stdout, stderr });
            let cleanups = 0;
            let settled = false;
            try {
                Object.defineProperty(cp, 'spawn', { configurable: true, value: () => child });
                const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
                const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                    path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
                void execution.then(() => { settled = true; }, () => { settled = true; });
                child.emit('exit', code);
                await Promise.resolve();
                assert.strictEqual(settled, false, 'exit must not settle before output streams close');
                assert.strictEqual(cleanups, 0);
                stderr.write('final diagnostic output');
                child.emit('close', code);
                if (code === 0) {
                    await execution;
                } else {
                    await assert.rejects(execution, /final diagnostic output/);
                }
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
        try {
            Object.defineProperty(cp, 'spawn', { configurable: true, value: () => child });
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
            const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
            child.emit('error', new Error('spawn failed'));
            child.emit('close', -1);
            await assert.rejects(execution, /spawn failed/);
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
        let deadline: (() => void) | undefined;
        Object.assign(child, { stdout, stderr, kill: () => { kills++; return true; } });
        try {
            Object.defineProperty(cp, 'spawn', { configurable: true, value: () => child });
            Object.defineProperty(global, 'setTimeout', {
                configurable: true,
                value: (callback: () => void, delay: number) => {
                    if (delay === 5 * 60 * 1000) {
                        deadline = callback;
                    }
                    return originalSetTimeout(callback, delay);
                }
            });
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
            const execution = runNativeCommand(path.join(root, 'fab-inspector.exe'), root,
                path.join(root, 'test-rules.json'), 'Console', () => cleanups++);
            Object.defineProperty(global, 'setTimeout', timerDescriptor);
            assert.ok(deadline);
            deadline();
            assert.strictEqual(kills, 1);
            assert.strictEqual(cleanups, 0);
            child.emit('close', null);
            await assert.rejects(execution, /timed out after 5 minutes/);
            assert.strictEqual(cleanups, 1);
        } finally {
            Object.defineProperty(cp, 'spawn', spawnDescriptor);
            Object.defineProperty(global, 'setTimeout', timerDescriptor);
            stdout.destroy();
            stderr.destroy();
        }
    });
});
