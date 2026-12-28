# WEBZONEBW PC Cleaner — Desktop Implementation Plan

## Architecture (standalone, offline, no-login)

```
pc-cleaner-desktop/
├── pc_cleaner.py              # Application entry point (tkinter mainloop)
├── core/
│   ├── __init__.py
│   ├── db.py                  # SQLite: settings, scan history, cleanup history, registry backups
│   ├── system.py              # CPU/RAM/disk/health score (PowerShell + ctypes, stdlib only)
│   ├── scanner.py             # Read-only scan engine (temp, cache, junk, large files, shortcuts, startup, apps)
│   ├── cleaner.py             # Cleanup engine (Recycle Bin via SHFileOperation, locked-file skip, path validation)
│   ├── registry.py            # Registry fixer: verified issues only, backup before modify, restore
│   └── shortcuts.py           # Shortcut (.lnk) parsing & broken-target detection
├── ui/
│   ├── __init__.py
│   ├── main_window.py         # Shell: sidebar nav, theme manager, DPI awareness, modal stack
│   ├── dashboard.py           # PC Health Dashboard
│   ├── smart_scan.py          # One-Click Smart Scan + review screen
│   ├── deep_clean.py          # Deep Clean + review screen
│   ├── junk_cleaner.py        # Junk & Cache Cleaner (categorized, selectable)
│   ├── large_files.py         # Large Files Finder (configurable min size, sort, exclude system)
│   ├── downloads.py           # Downloads Cleaner (individual selection, Recycle Bin)
│   ├── shortcuts.py           # Bad Shortcuts Remover (confirm before removal)
│   ├── startup.py             # Startup Manager (enable/disable, never auto-disable essentials)
│   ├── ram_cleaner.py         # RAM Cleaner (safe working-set trim, educational)
│   ├── installed_apps.py      # Installed Apps Manager (search, safe uninstall launch via Windows)
│   ├── registry_fixer.py      # Registry Fixer UI (backup, confirm, restore)
│   ├── settings.py            # Settings: theme (dark/light/system), DPI, searchable
│   └── widgets.py             # Shared: progress dialog, confirm dialog, result dialog, cards, themed buttons
├── resources/
│   └── icon.ico               # Windows application icon
├── installer/
│   └── build_installer.iss    # Inno Setup compiler script (standalone installer)
├── requirements.txt           # Build-time only: pyinstaller
├── build.py                   # PyInstaller build wrapper (single-file exe)
├── README_DESKTOP.md          # Installation + offline operating instructions
└── SECURITY_AUDIT.md          # Security audit
```

## Core design decisions

- **Language**: Python 3.8+ standard library only (tkinter, sqlite3, ctypes, subprocess, json, pathlib, hashlib, threading, queue). No third-party runtime deps.
- **Packaging**: PyInstaller single-file executable (build-time dependency only). Target machine needs nothing installed.
- **Recycle Bin**: `shell32.SHFileOperationW` with `FOF_ALLOWUNDO` — all deletions go to Recycle Bin by default. Permanent delete requires explicit separate warning + confirmation.
- **Database**: SQLite file at `%LOCALAPPDATA%\WebZoneBW\PC Cleaner\pc_cleaner.db` (settings, scan/cleanup history, registry backups).
- **Safety**: Path normalization, symlink/reparse-point blocking, System32/WinSxS/personal-folder protection, locked-file detection (rename test), per-item error reporting, never claim success on failure.
- **Themes**: Dark / Light / System, stored in SQLite, applied via tkinter ttk styles.
- **No network**: All code paths are local. No sockets, no HTTP, no cloud calls.
- **No login**: No accounts, no tokens, no pairing, no server.

## Feature -> module mapping

| Requirement | Module | Safety mechanism |
|---|---|---|
| PC Health Dashboard | ui/dashboard.py + core/system.py | Read-only only |
| One-Click Smart Scan | ui/smart_scan.py + core/scanner.py + core/cleaner.py | Review screen before apply |
| Deep Clean | ui/deep_clean.py | Skip active/locked/protected files |
| Junk & Cache Cleaner | ui/junk_cleaner.py | Categorized, selectable, review |
| Large Files Finder | ui/large_files.py | Configurable min size, exclude system dirs, never auto-delete |
| Downloads Cleaner | ui/downloads.py | Individual selection, Recycle Bin default |
| Bad Shortcuts Remover | ui/shortcuts.py + core/shortcuts.py | Confirm before removal |
| Startup Manager | ui/startup.py | Enable/disable supported entries, never auto-disable essentials |
| RAM Cleaner | ui/ram_cleaner.py | Safe working-set trim, educational note |
| Installed Apps Manager | ui/installed_apps.py | Launch Windows uninstaller, never silent uninstall |
| Registry Fixer | ui/registry_fixer.py + core/registry.py | Backup before every change, confirm, restore, no protected areas |

## QA / verification approach

- Python compile check: `python -m py_compile` on every module
- Offline operation: run with network disabled (no network code paths exist)
- No-login: no auth code anywhere
- Recycle Bin: verify SHFileOperation FOF_ALLOWUNDO used
- Theme/DPI: toggle dark/light/system; set DPI awareness via ctypes
- Installer: Inno Setup script reviewed for uninstall + shortcuts + icon

## Files NOT touched (preserve existing website)

- server.js, paypal-routes.js, pc-cleaner-device-routes.js (server API — unchanged)
- pc-cleaner.html, js/pc-cleaner*.js, css/pc-cleaner.css (web frontend — unchanged)
- All other website files
