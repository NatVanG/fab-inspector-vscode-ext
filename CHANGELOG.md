# Change Log

All notable changes to the "fab-inspector" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Unreleased]

- Support native Fab Inspector CLI downloads and MCP execution on Windows x64, Linux x64, and macOS x64/ARM64, with matching .NET runtime checks and Unix executable permissions.
- Add macOS Intel and Apple Silicon build checks alongside Windows and Linux.

## [0.0.19] - 2026-11-30

- Require the .NET 10.0 x64 runtime and stop inspections when the prerequisite check is declined.
- Stage and validate CLI updates before replacing the existing installation, with rollback and MCP file-lock guidance.
- Wait for CLI output streams to close before resolving or rejecting execution, and terminate timed-out processes.
- Use Node.js 24 and lockfile-installed publishing tools in CI, with Windows compatibility checks.
- Publish the exact tagged GitHub release VSIX through an explicitly chained Marketplace workflow.