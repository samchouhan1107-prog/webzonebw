# WEBZONEBW PC Cleaner Desktop

Windows desktop utility with local per-user settings and history. Scans report measured progress and cleanup controls remain disabled until native Windows safety verification passes. The app does not request blanket access or run elevated automatically.

## Current features

- Dashboard using sampled CPU, memory, uptime and drive metrics. Unavailable readings are shown as unavailable.
- Smart and deep scans for approved user temporary and browser cache locations, broken shortcuts, startup entries and installed apps.
- Read-only large-file, Downloads and duplicate-file scans. Downloads are not cleaned by this build.
- Read-only aggregate Recycle Bin item-count and size analysis through the Windows Shell API. It does not open or change Recycle Bin items.
- Per-user startup and installed-app views, RAM guidance, and a registry issue scanner with restore records.
- Installed-app inventory includes version and publisher details. Uninstall launch parses Windows command lines natively, rejects command interpreters and known silent switches, and still requires explicit confirmation; update detection depends on WinGet and is unavailable on the current machine.
- Repair Toolkit with fixed Windows diagnostics. It previews each command, does not accept arbitrary commands, and asks before actions that change system state. Administrator-required tools are not auto-elevated.
- Local SQLite scan, cleanup and diagnostic history.

## Safety and measurements

Browser cookies, credentials, browsing databases and profile storage are excluded from cleanup targets. Personal folders and Downloads are not cleanup targets. Locked or unapproved paths are skipped. Cleanup is serialized within the app process and currently disabled by `CLEANUP_ENABLED = False`. When enabled in a future validated candidate, a successful Recycle Bin move is reported as “moved”; disk space reclaimed is measured separately and the app does not empty the Recycle Bin automatically. Native Recycle Bin behavior still needs live Windows verification.

Progress is based on known scan phases or enumerated items. When the total is not known, the dialog uses indeterminate progress instead of inventing a percentage. A cancelled or failed scan does not report 100% completion. No composite PC health score is displayed.

## Build

Requirements: Windows, Python 3.8+, and PyInstaller from `requirements.txt`.

The app icon is `resources/icon.ico`, generated from the shared WebZoneBW PC Cleaner shield/check mark. New builds include it automatically.

```bat
python -m pip install -r requirements.txt
python build.py
```

`build.py` is the canonical build configuration. It writes a versioned candidate executable to `dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe`; it does not replace the existing release executable or an earlier candidate. PyInstaller generates a spec under `build\candidate-1.0.7-spec`; that output is not a separate hand-maintained configuration. Installer compilation requires Inno Setup Compiler (ISCC) and is not part of the PyInstaller step. The installer script targets the versioned candidate executable and installs per user. See [SETUP.md](SETUP.md) for the installer build steps.

To launch that exact build from this checkout, run `run-candidate.bat`. It checks the full executable path first and reports the process exit code, avoiding `start` command title/quoting ambiguity.
For the earlier build implicated in the Terminal dialog, `run-candidate-1.0.1.bat` checks and runs that exact executable the same way.

Run the test suite with `python -B -m unittest discover -s tests -v` from this directory. Tests use temporary fixtures and mocks; they do not exercise destructive operations against a real user profile.
