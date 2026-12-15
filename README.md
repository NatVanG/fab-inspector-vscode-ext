[![Build Extension](https://github.com/NatVanG/fab-inspector-vscode-ext/actions/workflows/build.yml/badge.svg)](https://github.com/NatVanG/fab-inspector-vscode-ext/actions/workflows/build.yml)
[![Release Extension](https://github.com/NatVanG/fab-inspector-vscode-ext/actions/workflows/release.yml/badge.svg)](https://github.com/NatVanG/fab-inspector-vscode-ext/actions/workflows/release.yml)

# Fab Inspector for VS Code (Preview)

A Visual Studio Code extension that provides a seamless integration with the [Fab Inspector](https://github.com/NatVanG/fab-inspector) CLI executable, enabling developers to analyze and inspect Microsoft Fabric CI/CD items with Fab Inspector rules directly from their VS Code workspace.

> **✏️ NOTE** This is a community project that is not supported by Microsoft.

The repository for this extension can be found at https://github.com/NatVanG/fab-inspector-vscode-ext.

The repository for Fab Inspector can be found at https://github.com/NatVanG/fab-inspector.

> **⚠️ Platform Support**: Supports **Windows x64, Linux x64, and macOS x64/ARM64**. Requires the .NET 10.0 runtime matching the CLI architecture.

## 🚀 Features

### **📋 Commands**
- **Fab Inspector: Run** - Rules file execution with customizable output formats (Console or HTML)
- **Fab Inspector: Run Current Rules** - Quick execution of the currently open rules file  
- **Fab Inspector: Run Selected Rule** - Execute individual rules for quick testing and validation
- **Fab Inspector: Create New Rules File** - Creates a new rules file with a templated rule to get you started

### **🔧 JSON Rule Debug Commands**
- **Fab Inspector: Log Un\Wrap** - Un\Wrap a selected Fab Inspector rule operation with log nodes for debug output to console

### **🔧 CLI Management Commands**
- **Fab Inspector: Update CLI** - Manually download and update the Fab Inspector CLI
- **Fab Inspector: Show CLI Info** - Display current CLI version and status information

### **📁 Workspace Integration**
- **Rules Folder Support**: Organize rules in the `fab-inspector-rules` folder at the root of your VS Code folder

## **⬇️ Extension Installation**
The entension can be installed from the Visual Studio Marketplace at https://marketplace.visualstudio.com/items?itemName=NatVanG.fab-inspector.

## 📋 Requirements

### **Platform Requirements**
- **Operating System/CPU**: Windows x64, Linux x64, or macOS x64 (Intel) / ARM64 (Apple Silicon)
- **.NET Runtime**: .NET 10.0 matching the CLI architecture (x64 or ARM64) must be installed
- **ZIP Extraction**: PowerShell on Windows; `unzip` on Linux/macOS, available on `PATH`
- **Visual Studio Code**: Version 1.102.0 or higher
- **Internet Connection**: Required for Fab Inspector CLI downloads. 

### **Installing .NET 10**
The extension requires the .NET 10.0 runtime to execute the Fab Inspector CLI: x64 on Windows, Linux, and Intel macOS; ARM64 on Apple Silicon when using ARM64 VS Code. Platform selection follows the VS Code extension host, including remote hosts, not the desktop UI. .NET 8 and 9 do not satisfy this requirement; installing only a newer major runtime also does not replace .NET 10.

1. **Dependency check**: The extension checks for a local .NET 10.0 runtime and provides a download link if it cannot find one. Closing the prompt or opening the download/settings page stops the inspection; retry after installing the runtime. Only disable this check if the required runtime is installed but cannot be detected.
2. **Download .NET 10 runtime**: Visit https://dotnet.microsoft.com/en-us/download/dotnet/10.0 and select the .NET Runtime for your extension host's OS and architecture.
3. **Install**: Follow the installer or package-manager instructions for your platform, then restart VS Code.

### **Fab Inspector CLI**
- **Automatic Download**: The Fab Inspector CLI is automatically downloaded when first needed from the "CLI" releases published to https://github.com/NatVanG/fab-inspector/releases. The extension selects `win-x64-FabInspCLI.zip`, `linux-x64-FabInspCLI.zip`, `osx-x64-FabInspCLI.zip`, or `osx-arm64-FabInspCLI.zip` to match its host.
- **Version Management**: Settings allow for configurable CLI version selection (latest or specific versions)
- **Update Management**: Settings allow for optional auto-updates of the CLI (enabled by default) with configurable cache expiry intervals
- **Safe Updates**: Downloads are extracted and validated in a separate staging directory before replacing the installed CLI. Failed downloads leave the existing installation untouched; a failed replacement attempts to restore it. Stop the Fab Inspector MCP server and any running inspections before updating.
- **Native Execution**: Inspections and the MCP server use the same platform-specific binary. Linux/macOS executable permissions are set during installation. Unsupported OS/CPU combinations are rejected without downloading a different architecture; older pinned releases must include the matching platform artifact.

> **💡 Note**: Enabling auto-update is recommended to get the latest Fab Inspector CLI fixes and performance improvements.

### **Workspace Setup**
- **fab-inspector-rules folder**: Create this folder in your workspace root for rules files. The folder name can be configured in the extension's settings, by default it's set to `fab-inspector-rules`.
- **JSON Files**: Rules must be valid Fab Inspector Rules JSON files (with `.json` extension) stored at the root of the `fab-inspector-rules` folder.

#### **Rules File Format**
Your JSON rules files should follow the structure defined by the Fab Inspector project, see resources below.

**📚 Rule Creation Resources:**
- **Main Repository**: [Fab Inspector](https://github.com/NatVanG/PBI-InspectorV2) - Official Fab Inspector CLI repository
- **Documentation Wiki**: [Fab Inspector Wiki](https://github.com/NatVanG/PBI-InspectorV2/wiki) - Rule creation guide.

**Example workspace folder:**

Here is an example VS Code workspace folder. Note that, by default, a `fab-inspector-rules` folder must be present at the root of the workspace. The Fab Inspector rules file(s) must be present at the root of the `fab-inspector-rules` folder. The default `fab-inspector-rules` folder can be renamed via the extension's settings.

```
📁 fab-inspector-cicd-example/
├── 📁 fab-inspector-rules/
│   └── sample-report-rules.json
├── 📁 fab-inspector-catalogs/
│   └── sample-catalog.json
├── 📁 src/
│   └── 📁 payer-provider-healthcare/
│       ├── 📁 00_Start_Here/
│       │   └── 📁 HealthcareAnalyticsDashboard.Report/
│       │       ├── ...
│       │       └── .platform
│       ├── 📁 01_Data_Generation/
│       └── 📁 02_Medallion_Pipeline/
```

**Sample repository:**

The [fab-inspector-cicd-example repository](https://github.com/NatVanG/fab-inspector-cicd-example) contains sample Microsoft Fabric CI/CD items, rules, and catalogs to get you started with the Fab Inspector VS Code extension.

## 📖 Extension Usage Guide

### **1. Command Palette Operations**

#### **Fab Inspector: Run** (Interactive)
The main inspection command that provides the ability to define output formats.

**How to use:**
1. Open Command Palette (`Ctrl+Shift+P`)
2. Type and select `Fab Inspector: Run`
3. Follow the interactive prompts:
   - **Select Rules File**: Choose from available `.json` files in your `fab-inspector-rules` folder
   - **Select Output Format**: Choose between `console` or `html`. The `console` format logs test results to the "Fab Inspector" extension output channel in VS Code. The `html` option opens a browser page with locally generated HTML test results.

#### **Fab Inspector: Update CLI**
Manually download or update the Fab Inspector CLI to the latest version or the version specified in the extension's settings.

**How to use:**
1. Open Command Palette (`Ctrl+Shift+P`)
2. Type and select `Fab Inspector: Update CLI`
3. The extension will download and install the latest Fab Inspector CLI version or the version specified in the extension's settings.

#### **Fab Inspector: Show CLI Info**
Display information about the current CLI installation and version.

**How to use:**
1. Open Command Palette (`Ctrl+Shift+P`)
2. Type and select `Fab Inspector: Show CLI Info`
3. View CLI version, status, and configuration details

### **2. Right-Click Context Menu Operations**

#### **Fab Inspector: Run Current Rules**
Quickly execute the currently open rules file without additional prompts.

**How to use:**
1. Open a JSON rules file from your `fab-inspector-rules` folder
2. Right-click anywhere in the editor
3. Select `Fab Inspector: Run Current Rules` from the context menu
4. The extension will automatically execute the current rules file with GitHub-compatible output format

**Requirements:**
- Rules file must be located at the root of the `fab-inspector-rules` folder (itself at the root of the workspace)
- File must have a `.json` extension
- File must contain valid Fab Inspector Rules JSON definition

#### **Fab Inspector: Run Selected Rule** (Single Rule Testing)
Execute individual rules for quick testing or rule debugging.

**How to use:**
1. Select either a complete rule definition in your JSON editor or select the rule ID.
2. Right-click the selection
3. Choose `Fab Inspector: Run Selected Rule`
4. The extension will create a temporary rules file and execute just that rule

#### **Fab Inspector: Log Wrap** (JSON Wrapping)
Wrap selected JSON fragments with a log node for debugging or enhanced logging.

**How to use:**
1. Select a valid Fab Inspector rule's operator JSON in your editor
2. Right-click the selection
3. Choose `Fab Inspector: Log Wrap`
4. The selected JSON will be wrapped with a `log` node

**Example:**
```json
// Before (selected):
{
  "var": "visual.VisualType"
}

// After wrapping:
{
  "log": {
    "var": "visual.VisualType"
  }
}
```

#### **Fab Inspector: Log Unwrap** (JSON Unwrapping)
Remove log wrapper from JSON operator.

**How to use:**
1. Select a JSON object that contains a `log` node
2. Right-click the selection
3. Choose `Fab Inspector: Log Unwrap`
4. The log wrapper will be removed, leaving only the inner JSON

**Example:**
```json
// Before (selected):
{
  "log": {
    "var": "visual.VisualType"
  }
}

// After unwrapping:
{
  "var": "visual.VisualType"
}
```

## 🔧 Extension Settings

This extension exposes the following settings to VS Code:

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `fabInspector.autoUpdateCli` | boolean | `true` | Automatically check for and download CLI updates |
| `fabInspector.cliUpdateInterval` | number | `24` | Hours between CLI update checks (when auto-update is enabled) |
| `fabInspector.cliVersion` | string | `"latest"` | Version of the Fab Inspector CLI to download. Use 'latest' for the most recent release, or specify a version tag like 'v4.0.1' |

### **Command Reference**

| Command | ID | Trigger | Context | Description |
|---------|-----|---------|---------|-------------|
| `Fab Inspector: Run` | `fab-inspector.inspect` | Command Palette | Any time | Interactive inspection with full options |
| `Fab Inspector: Run Current Rules` | `fab-inspector.inspectWithCurrentRulesFile` | Right-click | JSON files in rules folder | Quick execution of current rules file |
| `Fab Inspector: Run Selected Rule` | `fab-inspector.runRule` | Right-click | JSON rule selection | Execute single rule for testing |
| `Fab Inspector: Log Wrap` | `fab-inspector.wrapWithLog` | Right-click | JSON selection | Wrap JSON fragment with log node |
| `Fab Inspector: Log Unwrap` | `fab-inspector.unwrapLog` | Right-click | JSON selection | Remove log wrapper from JSON |
| `Fab Inspector: Update CLI` | `fab-inspector.updateCli` | Command Palette | Any time | Manually update CLI to latest version |
| `Fab Inspector: Show CLI Info` | `fab-inspector.cliInfo` | Command Palette | Any time | Display CLI version and status |

## 🐛 Troubleshooting

### **Common Issues**

#### **".NET 10.0 runtime not installed"**
- Install the [.NET 10 runtime](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) for your extension host's OS and CPU architecture, then restart VS Code and retry.
- Run `dotnet --list-runtimes --arch x64` (or `--arch arm64` for ARM64 macOS) and check for `Microsoft.NETCore.App 10.0.x`. Having only .NET 8, 9, another major version, or a runtime for the wrong architecture is not sufficient.

#### **"No rules files found"**
- ✅ Ensure `fab-inspector-rules` folder exists in workspace root
- ✅ Verify files have `.json` extension
- ✅ Check that JSON syntax is valid

#### **"Right-click commands not appearing"**
- ✅ Ensure you're working with a `.json` file
- ✅ For selection-based commands, make sure a valid JSON fragment or rule ID is selected
- ✅ For rules file execution, ensure file is in the `fab-inspector-rules` folder

#### **"Rule execution failed"**
- ✅ Verify rule has valid JSON Logic syntax
- ✅ Ensure CLI is properly downloaded and accessible

#### **"CLI download failed"**
- ✅ Check internet connection
- ✅ Verify your firewall/antivirus isn't blocking downloads
- ✅ Try manually updating CLI using `Fab Inspector: Update CLI` command
- ✅ Check VS Code output panel for detailed error messages

#### **"ZIP extraction failed"**
- Ensure PowerShell (Windows) or `unzip` (Linux/macOS) is installed and available on `PATH`. On Debian/Ubuntu, install it with `sudo apt install unzip`; on other platforms use your system's package manager.
- Check that the selected CLI release includes the matching `<runtime>-FabInspCLI.zip` artifact. The extension does not switch versions or CPU architectures when an asset is missing.

#### **"Fab Inspector CLI does not support ..."**
- Supported extension hosts are Windows x64, Linux x64, and macOS x64/ARM64. Windows ARM64, Linux ARM64, and 32-bit hosts currently have no matching published CLI release.
- With Remote SSH, containers, or WSL, the remote extension host determines the required platform and runtime.

#### **"EBUSY: resource busy or locked" when updating the CLI**
Windows cannot replace the CLI executable while it is running, including when it is being used as the Fab Inspector MCP server.

1. Open the Command Palette and run `MCP: List Servers`.
2. Select `Fab Inspector MCP`, then select `Stop`. Stop the server in other VS Code windows or Copilot sessions using the same installation too.
3. Run `Fab Inspector: Update CLI` again.
4. Start the Fab Inspector MCP server again after the update succeeds.

If the server automatically restarts before the update completes, temporarily disable its automatic startup. Also wait for any running Fab Inspector inspections to finish before retrying. Repeated download attempts cannot release a lock held by a running process.

#### **"Temporary file errors"**
- ✅ Check workspace permissions for `.vscode` folder creation
- ✅ Restart VS Code to clear any locked temporary files
- ✅ Verify sufficient disk space in workspace directory

### **Performance Tips**

- **Large Rule Sets**: Split complex rule sets into multiple files for easier management
- **Quick Testing**: Use `Fab Inspector: Run Selected Rule` for rapid iteration during development
- **Output Format**: Use `console` format for fastest execution, `html` for visual output
- **CLI Updates**: Keep CLI up-to-date or specify 'latest' version in the extension settings for best performance and latest features

## 🔄 Known Issues and Limitations

### **Current Limitations**
- **Platform Support**: Limited to Windows x64, Linux x64, and macOS x64/ARM64 CLI releases; no emulation fallback.
- **CLI Dependency**: Requires internet connection for initial CLI download, the matching .NET 10.0 runtime, and PowerShell (Windows) or `unzip` (Linux/macOS).
- **JSON Rules Only**: Rules files must be valid JSON (JSONC/comments not supported)
---

## Building and Releasing

Use Node.js 24 LTS and `npm ci`. Run `npm test` and `npm run package` to validate and package the extension. Packaging builds the production bundle automatically. CI uses the lockfile-installed `vsce`, not a globally installed latest version.

Build checks run on Windows, Linux, and macOS (Intel and Apple Silicon). Linux GUI tests use `xvfb-run -a npm test`.

1. Update the version with `npm version <version> --no-git-tag-version` and commit both `package.json` and `package-lock.json`, along with the release changes.
2. Run **Release Extension** on that commit. It tests on Windows against the minimum supported VS Code version and current stable, packages the extension, tags the source commit, and creates a GitHub pre-release with the VSIX.
3. The release workflow explicitly calls **Publish to VS Code Marketplace**, which downloads and publishes that exact release VSIX without rebuilding it. Publishing uses GitHub OIDC (`vsce publish --oidc`), not a Marketplace PAT.

Before publishing, open publisher **NatVanG** at [Visual Studio Marketplace publisher management](https://marketplace.visualstudio.com/manage) and select **Trusted Publishing**. Configure policies for both workflow entry points:

| Field | Release policy | Direct publish/retry policy |
| --- | --- | --- |
| Policy name | `Fab Inspector release` | `Fab Inspector publish` |
| Repository owner | `NatVanG` | `NatVanG` |
| Repository | `fab-inspector-vscode-ext` | `fab-inspector-vscode-ext` |
| Workflow | `release.yml` | `publish.yml` |
| Environment (optional) | Leave empty | Leave empty |

The release entry point calls the reusable publishing workflow; the direct entry point supports manual retries and release events. Neither job uses a GitHub environment. Both the caller and publishing job grant `id-token: write`. See the [Trusted Publishing setup guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace).

Commit and push these changes before running the workflows. After the first successful OIDC publication, delete the unused `VSCE_PAT` repository secret and revoke its PAT. For a private repository, run each configured entry point within 48 hours of creating its policy to activate it.

To retry a failed Marketplace publication, manually run **Publish to VS Code Marketplace** from the updated branch with the existing release tag (for example `v0.0.18`). This workflow never bumps versions or creates a new package. It installs lockfile-pinned publishing tools from the workflow commit, so older release tags do not select an older, PAT-only CLI. It verifies the downloaded VSIX's name, publisher, and version against the selected tag. Manually published GitHub releases also trigger it; attach the matching VSIX before publishing the release.

The GitHub release remains marked as a pre-release; Marketplace publication retains the existing normal-channel behavior.

## **Feedback**

If you encounter issues or have suggestions for improvements, please:
- Check the troubleshooting section above
- Review the examples for usage guidance  
- Report issues or suggest improvments via the extension repository issues page at https://github.com/NatVanG/fab-inspector-vscode-ext/issues.

**🎉 Enjoy inspecting and validating your Microsoft Fabric items with enhanced productivity!**
