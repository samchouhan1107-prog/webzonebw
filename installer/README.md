# WEBZONEBW PC Cleaner Agent — Windows Installer (Inno Setup)

## Overview

This directory contains the Inno Setup compiler script (`.iss`) for building the
WEBZONEBW PC Cleaner Agent Windows installer.

**Important:** This installer is for internal testing and controlled deployment.
Do not distribute a signed installer without a valid code-signing certificate.

## Prerequisites

1. **Inno Setup 6** or later — https://jrsoftware.org/isinfo.php
2. **Python 3.8+** embedded distribution (or use `pyinstaller` to bundle)
3. **Code-signing certificate** (EV recommended) for release builds

## Files

| File | Purpose |
|------|---------|
| `WebZoneBWCleanerAgent.iss` | Inno Setup compiler script |
| `build-installer.bat` | Helper batch script to compile the installer |

## Installer Behavior

The installer:

1. Installs the agent files to `%LOCALAPPDATA%\WebZoneBW\CleanerAgent\`
2. Creates a startup shortcut (user opt-in during install)
3. Adds an uninstaller entry in "Add/Remove Programs"
4. Does NOT run the agent silently — first launch requires user interaction
5. Does NOT open any inbound network ports
6. Does NOT contain hardcoded secrets (token is provisioned via pairing)

## Configuration

The agent reads configuration from environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `WEBZONEBW_API_BASE` | WEBZONEBW API origin | `https://webzonebw.in` |
| `WEBZONEBW_PAIRING_CODE` | One-time pairing code (initial setup) | (none) |
| `WEBZONEBW_DEVICE_TOKEN` | Pre-provisioned token (enterprise) | (none) |
| `WEBZONEBW_AGENT_ID_FILE` | Token storage path | `%LOCALAPPDATA%\WebZoneBW\agent\identity.json` |

## Pairing Flow

1. User logs into WEBZONEBW dashboard and clicks "Pair Windows Device"
2. Dashboard displays an 8-character pairing code and QR code
3. User runs the installed agent and enters the pairing code
4. Agent registers with the server and receives a device token
5. Agent begins polling for commands (scan, cleanup, etc.)
6. User can queue operations from the dashboard; agent executes and reports

## Build Instructions

```bat
:: Build the installer (requires Inno Setup 6)
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" installer\WebZoneBWCleanerAgent.iss
```

Output: `installer\Output\WebZoneBW-Cleaner-Agent-Setup.exe`

## Signing (Release Only)

Sign the output executable with your code-signing certificate:

```bat
signtool sign /f your-cert.pfx /p your-password /t http://timestamp.digicert.com \
  /d "WEBZONEBW PC Cleaner Agent" /du https://webzonebw.in \
  installer\Output\WebZoneBW-Cleaner-Agent-Setup.exe
```

## Uninstall

The installer creates a standard Windows uninstaller entry. Uninstalling:

1. Stops the agent if running
2. Removes program files from `%LOCALAPPDATA%\WebZoneBW\CleanerAgent\`
3. Removes startup shortcut
4. Removes registry uninstall entry
5. Does NOT remove the device token file (user data preserved)

## Security Notes

- No inbound ports are opened by the agent or installer.
- The agent only initiates outbound HTTPS connections to the WEBZONEBW API.
- Device tokens are stored in a user-restricted file, never in the installer.
- No secrets are embedded in the installer executable.
- The installer does not elevate silently — UAC prompt shown for install.

## Rollback

To rollback, run the uninstaller and reinstall the previous version.
Device pairing survives reinstall (token file is preserved in `%LOCALAPPDATA%`).
