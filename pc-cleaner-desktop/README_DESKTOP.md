# WEBZONEBW PC Cleaner Desktop

Windows desktop utility with local per-user settings and history. Scans report measured progress; cleanup asks for explicit selection and moves approved temporary/cache files to the Windows Recycle Bin. The app does not request blanket access or run elevated automatically.

## Current features

- Dashboard using sampled CPU, memory, uptime and drive metrics. Unavailable readings are shown as unavailable.
- Smart and deep scans for approved user temporary and browser cache locations, broken shortcuts, startup entries and installed apps.
- Read-only large-file, Downloads and duplicate-file scans. Downloads are not cleaned by this build.
- Per-user startup and installed-app views, RAM guidance, and a registry issue scanner with restore records.
- Repair Toolkit with fixed Windows diagnostics. It previews each command, does not accept arbitrary commands, and asks before actions that change system state. Administrator-required tools are not auto-elevated.
- Local SQLite scan, cleanup and diagnostic history.

## Safety and measurements

Browser cookies, credentials, browsing databases and profile storage are excluded from cache cleanup. Personal folders and Downloads are not cleanup targets. Locked or unapproved paths are skipped. Cleanup is serialized within the app process. A successful Recycle Bin move is reported as “moved”; disk space reclaimed remains zero/unmeasured until the Recycle Bin is emptied. The app does not empty it automatically.

Progress is based on known scan phases or enumerated items. When the total is not known, the dialog uses indeterminate progress instead of inventing a percentage. A cancelled or failed scan does not report 100% completion.

## Build

Requirements: Windows, Python 3.8+, and PyInstaller from `requirements.txt`.

```bat
python -m pip install -r requirements.txt
python build.py
```

The build script writes a versioned candidate executable to `dist\candidate-1.0.1\WEBZONEBW PC Cleaner.exe`; it does not replace the existing release executable or an earlier candidate. Installer compilation requires Inno Setup Compiler (ISCC) and is not part of the PyInstaller step. The installer script targets the versioned candidate executable and installs per user.

Run the test suite with `python -B -m unittest discover -s tests -v` from this directory. Tests use temporary fixtures and mocks; they do not exercise destructive operations against a real user profile.
