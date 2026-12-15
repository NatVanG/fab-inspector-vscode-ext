import * as os from 'os';

export interface CliPlatform {
    runtimeId: 'win-x64' | 'linux-x64' | 'osx-x64' | 'osx-arm64';
    architecture: 'x64' | 'arm64';
    executableName: 'fab-inspector.exe' | 'fab-inspector';
}

export function getCliPlatform(platform = os.platform(), architecture = os.arch()): CliPlatform | undefined {
    if (platform === 'win32' && architecture === 'x64') {
        return { runtimeId: 'win-x64', architecture, executableName: 'fab-inspector.exe' };
    }
    if (platform === 'linux' && architecture === 'x64') {
        return { runtimeId: 'linux-x64', architecture, executableName: 'fab-inspector' };
    }
    if (platform === 'darwin' && (architecture === 'x64' || architecture === 'arm64')) {
        return { runtimeId: `osx-${architecture}`, architecture, executableName: 'fab-inspector' };
    }
    return undefined;
}
