# WEBZONEBW PC Cleaner — Desktop Application

Standalone Windows PC Cleaner. No login, no registration, no subscription,
no internet dependency, no cloud services. All data stays on your PC.

## What this is

A professional, offline-first Windows desktop application for system cleanup
and maintenance. It reuses the safe cleanup logic from the WebZoneBW PC
Cleaner project but runs entirely independently of the webzonebw.in website.

## Key properties

- **No account required** — no login, signup, subscription, or pairing.
- **Works offline** — no network code paths; does not contact webzonebw.in.
- **Local-only storage** — settings and history in a local SQLite database.
- **Recycle Bin by default** — all deletions go to the Windows Recycle Bin.
- **Review before clean** — every scan-based cleanup shows a review screen.
- **No arbitrary command execution** — no shell command execution from the UI.
- **Registry safety** — backups before every change; restore supported;
  protected Windows areas are never touched.

## Files in this folder

| File / folder | Purpose |
|---|---|
| `pc_cleaner.py` | Application entry point |
| `core/` | Core engine (DB, system info, scanner, cleaner, registry, shortcuts) |
| `ui/` | Desktop UI (tkinter): dashboard, scans, cleaners, settings, widgets |
| `resources/` | Application icons and assets |
| `installer/build_installer.iss` | Inno Setup installer script |
| `build.py` | PyInstaller single-file executable build script |
| `requirements.txt` | Build-time dependencies (pyinstaller only) |
| `README_DESKTOP.md` | This file |
| `SECURITY_AUDIT.md` | Security audit |

## Build a standalone executable

1. Install Python 3.8+ (https://www.python.org/).
2. Install build dependencies:
   ```
   pip install -r requirements.txt
   ```
3. Build the single-file exe:
   ```
   python build.py
   ```
4. Output: `dist\WEBZONEBW PC Cleaner.exe` — no Python installation needed
   on the target machine.

## Build the Windows installer

1. Install Inno Setup Compiler (https://jrsoftware.org/isinfo.php).
2. Build the exe first (`python build.py`).
3. Compile the installer:
   ```
   iscc installer\build_installer.iss
   ```
4. Output: a `setup.exe` that installs per-user (no admin elevation required).

## Run from source (development)

```
python pc_cleaner.py
```

## Offline operation

After installation, the application works completely offline. Disable your
network adapter or firewall the app — no features depend on internet access.

## No-login operation

There is no authentication of any kind. Launch the app and use it immediately.

## Local data location

Settings, scan history, cleanup history and registry backups are stored in:

```
%LOCALAPPDATA%\WebZoneBW\PC Cleaner\pc_cleaner.db
```

This is a standard SQLite file on your local machine. Nothing is uploaded.

## Uninstall

Use the installed uninstaller (Start Menu → WEBZONEBW PC Cleaner → Uninstall)
or Settings → Apps → WEBZONEBW PC Cleaner → Uninstall. The uninstaller removes
the program folder and shortcuts. Your local data file (pc_cleaner.db) is
left in place unless you delete it manually.

## Safety notes

- Files are moved to the Recycle Bin by default; they can be restored from
  the Recycle Bin if deleted by mistake.
- Permanent deletion (Recycle Bin emptying) requires explicit confirmation.
- Locked/in-use files are skipped and reported as errors — never forced.
- System directories (System32, WinSxS, etc.) and personal folders
  (Documents, Desktop, Pictures) are protected and never cleaned.
- Registry changes are backed up locally before every modification and can
  be restored from the Registry Fixer view.

## Relationship to the website

This desktop application is a separate, independent codebase. It does not
modify or depend on the WebZoneBW website (server.js, paypal-routes.js,
pc-cleaner.html, etc.). The website continues to operate unchanged.
