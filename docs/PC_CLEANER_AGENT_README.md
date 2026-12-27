# WEBZONEBW PC Cleaner Agent — Windows (v2.0.0)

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

## Quick Start

1. Install the agent using `pc-cleaner-setup.exe`.
2. Open the WEBZONEBW PC Cleaner workspace: https://webzonebw.in/pc-cleaner/
3. Sign in and click "Pair Windows Device".
4. Enter the pairing code when prompted by the agent (or set `WEBZONEBW_PAIRING_CODE`).
5. The agent registers and begins polling for commands.

## Running Manually

```cmd
set WEBZONEBW_API_BASE=https://webzonebw.in
set WEBZONEBW_PAIRING_CODE=YOUR_8_CHAR_CODE
python pc-cleaner-agent.py
```

## Diagnostics Performed

- OS version and Windows 10/11 compatibility
- CPU and memory usage
- Disk capacity and health (SMART where supported)
- Network adapters, IP, gateway, DNS
- Wi-Fi signal information (where permitted)
- Connectivity and latency
- Firewall and antivirus status
- Windows Update status
- Startup application analysis
- Temporary-file analysis
- Browser storage analysis
- Duplicate-file analysis

## Safe Cleanup

Cleanup is limited to:
- System temp directories (%TEMP%, %LOCALAPPDATA%\Temp, etc.)
- Browser cache directories (INetCache, WebCache)
- Recycle Bin (user-approved)
- Duplicate files (user-selected, at least one copy retained)

Never deleted:
- C:\Windows\System32, SysWOW64, WinSxS, Boot, WinRE
- Documents, Desktop, Pictures, Downloads
- Any path outside the allowlist after symlink resolution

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