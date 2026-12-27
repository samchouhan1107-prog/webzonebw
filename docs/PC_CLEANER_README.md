# WEBZONEBW PC Cleaner — Windows Companion Agent

## Overview

The WEBZONEBW PC Cleaner Agent is a Windows companion application that works with
the WEBZONEBW PC Cleaner workspace (https://webzonebw.in/pc-cleaner/) to provide
device health diagnostics and safe, user-approved cleanup.

## Architecture (Phase 2)

The agent uses **agent-initiated HTTPS polling**:

1. The agent registers with the WEBZONEBW server using a one-time pairing code
   (created on the dashboard).
2. The agent polls the server over HTTPS for commands (scan, cleanup, etc.).
3. The agent executes commands locally and posts results back over HTTPS.
4. The server NEVER connects to the agent's 127.0.0.1 — no inbound ports are opened.

## Prerequisites

**Python 3.8 or newer is required** to run the companion agent.

- Python is **not bundled** with the installer. You must install it separately.
- Verify your installation: `python --version` (should report 3.8 or higher).
- Download Python: https://www.python.org/downloads/windows/
- During installation, enable "Add Python to PATH" so `python.exe` is discoverable.
- Optional packages (installed via `pip install wmi winshell`):
  - `wmi>=1.5.1` — enhanced RAM/CPU info via WMI
  - `winshell>=0.6.0` — Recycle Bin operations
  The agent runs without these; features using them degrade gracefully.

## Installation

Run `pc-cleaner-setup.exe` (Inno Setup installer). The agent installs per-user
to `%LOCALAPPDATA%\WebZoneBW\CleanerAgent\` and requires no administrator rights.

## Pairing

1. Open https://webzonebw.in/pc-cleaner/ in your browser.
2. Sign in to your WEBZONEBW account.
3. Click "Pair Windows Device" — a one-time 8-character pairing code is shown.
4. Provide the pairing code to the agent (via `WEBZONEBW_PAIRING_CODE` env var
   or the agent's pairing prompt).
5. The agent registers and receives a device token. The token is stored locally
   (user-only access) and never transmitted except over TLS to the server.

## Security

- All agent-server communication is over HTTPS (TLS 1.2+).
- Device tokens are stored as SHA-256 hashes on the server.
- Read-only scans by default; explicit confirmation required for cleanup.
- Cleanup is limited to temp/cache directories only. System directories,
  personal folders (Documents, Desktop, Pictures, Downloads), and recovery
  partitions are protected.
- Symlink/junction/reparse-point attacks are blocked.
- Cancellation is supported at any point during an operation.
- Operation locking prevents concurrent destructive operations.

## Environment Variables

| Variable | Purpose | Example |
|----------|---------|---------|
| WEBZONEBW_API_BASE | Server URL (default: https://webzonebw.in) | https://api.webzonebw.in |
| WEBZONEBW_PAIRING_CODE | One-time pairing code for registration | ABCD1234 |
| WEBZONEBW_DEVICE_TOKEN | Pre-provisioned token (enterprise, optional) | |
| WEBZONEBW_AGENT_ID_FILE | Path to secure identity file | %LOCALAPPDATA%\WebZoneBW\agent\identity.json |

## Uninstallation

Use "Add or Remove Programs" to uninstall. The agent, shortcuts, and registry
entries are removed. The device identity file is NOT removed (to preserve
pairing state); delete it manually if you want to un-pair.

## Support

https://webzonebw.in/contact

## Verifying Agent Startup

After installing Python and the agent, run:

```cmd
python pc-cleaner-agent.py
```

Expected output on successful start:
- `[WEBZONEBW PC Cleaner Agent] Version 2.0.0`
- `[WEBZONEBW PC Cleaner Agent] API base: https://webzonebw.in`
- `[Agent] Device token loaded. Starting polling loop.` (if already paired)
- or `[Agent] ERROR: No device token and no pairing code...` (first run, expected)

If Python is too old:
- `ERROR: Python 3.8 or newer is required.`

If registration fails, the agent prints the error and exits — it does **not** report successful registration when initialization fails.

## Features Available Without the Companion Agent

The WEBZONEBW PC Cleaner workspace (web-only mode) remains available without installing the agent:

- Web storage, service worker, and site cache clearing (browser-based)
- PC Cleaner dashboard and device management UI
- Pairing code generation for Android/iOS native agents

The companion agent is required only for Windows-native device diagnostics and local filesystem cleanup.