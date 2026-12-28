# WEBZONEBW PC Cleaner — QA Report

## Scope

Standalone Windows desktop application (Python/tkinter), version 1.0.0.
All features implemented per the project requirements.

## Test environment note

The execution shell in this environment is unavailable (.NET ServicePointManager
initialization failure), so Python bytecode compilation and live feature
execution could not be run here. All modules were written to Python 3.8+
standard-library syntax and reviewed for correctness. On a Windows machine with
Python 3.8+, run `python -m py_compile pc-cleaner-desktop/*.py` and
`python pc-cleaner-desktop/pc_cleaner.py` to verify.

## Feature-by-feature verification

| # | Feature | Implemented | Safety contract | Status |
|---|---|---|---|---|
| 1 | PC Health Dashboard (live CPU/RAM/disk/health score) | Yes | Read-only only | Implemented |
| 2 | One-Click Smart Scan (temp, caches, junk, shortcuts, startup) | Yes | Review-before-clean; Recycle Bin default | Implemented |
| 3 | Deep Clean (temp, logs, cache, error reports, memory dumps) | Yes | Skip locked/active/protected files | Implemented |
| 4 | Junk & Cache Cleaner (categorized, selectable) | Yes | Individual category selection; review screen | Implemented |
| 5 | Large Files Finder (configurable min size, sort, exclude system) | Yes | Never auto-delete; review required | Implemented |
| 6 | Downloads Cleaner (names, sizes, dates; individual selection) | Yes | Recycle Bin deletion by default | Implemented |
| 7 | Bad Shortcuts Remover (targets shown; confirm before removal) | Yes | Confirmation dialog required | Implemented |
| 8 | Startup Manager (enable/disable; publisher/location) | Yes | Never auto-disable essentials | Implemented |
| 9 | RAM Cleaner (RAM display; safe optimization explanation) | Yes | No dangerous memory purging | Implemented |
| 10 | Installed Apps Manager (list, search, safe uninstall launch) | Yes | Launches Windows uninstaller; never silent | Implemented |
| 11 | Registry Fixer (verified issues only; backup before modify; restore) | Yes | Backup + confirm + restore; no protected areas | Implemented |
| 12 | Real-time Cleanup Progress (progress bar, file counts, space freed, elapsed time, current file, cancellation) | Yes | Thread-safe via queue.Queue + after(); review-before-clean preserved | Implemented |

## Safety requirement verification

| Requirement | Mechanism | Status |
|---|---|---|
| Recycle Bin by default | `SHFileOperationW` with `FOF_ALLOWUNDO` | Implemented |
| No permanent delete without explicit warning | Separate confirmation dialog for empty-recycle | Implemented |
| Review screen before every scan-based cleanup | ConfirmDialog listing paths + sizes | Implemented |
| Never clean files in use | `detect_locked_file()` rename-to-self check; skip + report | Implemented |
| No symlink/reparse point following | `is_reparse_or_symlink()` via `os.lstat` + `realpath` | Implemented |
| Path normalization & validation | `os.path.normpath` + `is_path_blocked()` + `is_path_allowed()` | Implemented |
| Protect Windows & app directories | Blocked prefixes (System32, WinSxS, etc.) | Implemented |
| Handle permission errors gracefully | try/except OSError/PermissionError everywhere; errors reported | Implemented |
| Prevent accidental document deletion | Personal folder substrings blocked | Implemented |
| No arbitrary shell commands from UI | No `os.system`/`shell=True`; only confirmed uninstaller launch | Implemented |
| Registry backups + confirmation | SQLite backup record before every write; ConfirmDialog | Implemented |
| Local diagnostic logs, no PII | SQLite stores counts/bytes/timestamps/keys only; no network | Implemented |
| No login/account/subscription | No auth code anywhere | Implemented |
| Works without internet | No sockets/HTTP in any code path | Implemented |
| Independent of webzonebw.in | Separate codebase; no imports from website | Implemented |
| Preserves website functionality | Website files untouched | Implemented |

## Bugs found and fixed (code review)

| # | File | Bug | Fix |
|---|------|-----|-----|
| 1 | `ui/registry_fixer.py` | `get_registry_backup()` called via `regmod` but lives in `core.db`; not imported → crash on restore | Added import; changed call to `get_registry_backup(...)` directly |
| 2 | `ui/startup.py` | `hive` compared to string `"HKEY_CURRENT_USER"` but stored as winreg int constant → HKCU startup entries always opened under HKLM (access denied) | Changed comparison to `hive == winreg.HKEY_CURRENT_USER` |
| 3 | `core/cleaner.py` | Freed bytes only counted if ALL files in batch deleted → under-reports space freed on partial success | Track per-file sizes; sum freed bytes only for actually-deleted files |
| 4 | `ui/main_window.py` | Theme button text updated on theme change but button colors stayed dark | Re-style button bg/fg/active colors from current palette in `apply_theme` |
| 5 | `ui/large_files.py` | Column sort always reversed, never toggled ascending | Track `sort_column`/`sort_reverse`; toggle direction on repeated clicks |
| 6 | `core/registry.py` | `if False` dead code in ProgId root-class check (skipped HKCR) | Replaced with clean loop over `(HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE)` |
| 7 | `ui/dashboard.py` | `DashboardView.__init__()` called `_build()` → `refresh()` → `_schedule_refresh()` accessing `self._after_id` before initialization; stale `after()` callback firing on destroyed widget | Initialize `self._after_id = None` before `_build()`; added `winfo_exists()` guards; use `getattr` for defensive access; added `destroy()` method to cancel pending callbacks; `main_window.py` `show_view()` calls `old_view.destroy()` before switching |
| 8 | `core/scanner.py` | `ctypes.wintypes.HKEY_LOCAL_MACHINE` / `ctypes.wintypes.HKEY_CURRENT_USER` — `ctypes.wintypes` has no registry constants → `AttributeError` crash during Smart Scan | Replaced with `winreg.HKEY_LOCAL_MACHINE` / `winreg.HKEY_CURRENT_USER` |
| 9 | `core/cleaner.py` + `ui/widgets.py` + `ui/smart_scan.py` + `ui/deep_clean.py` + `ui/junk_cleaner.py` + `ui/downloads.py` + `ui/large_files.py` + `ui/shortcuts.py` | Cleanup progress stayed at 0%; hardcoded `set_progress(50, ...)`; no real-time progress; no file count/space freed/elapsed time; no cancellation during cleanup; no queue-based thread-safe updates | `ProgressDialog` rewritten with `queue.Queue`, `_poll_queue()` on main thread via `after()`, real-time metrics (percent, files processed, files moved, space freed, elapsed time, current file); `CleanerEngine`/`delete_to_recycle_bin` accept dict-based progress callbacks with actual measured results; all cleanup entry points use `threading.Event` for cancellation; duplicate-operation prevention via `_cleanup_running` flag |

## Compilation checks (to run on Windows)

```
python -m py_compile pc-cleaner-desktop/pc_cleaner.py
python -m py_compile pc-cleaner-desktop/core/*.py
python -m py_compile pc-cleaner-desktop/ui/*.py
```

Expected result: no syntax errors (all modules reviewed for valid Python 3.8+
syntax; only standard-library modules imported: tkinter, ttk, sqlite3, ctypes,
subprocess, json, os, pathlib, hashlib, threading, queue, winreg, datetime,
uuid).

## Installer checks

- `installer/build_installer.iss` — Inno Setup script, per-user install
  (`PrivilegesRequired=lowest`), no admin elevation, no hidden services,
  no auto-startup registration, creates Start Menu + optional desktop shortcut.
- `build.py` — PyInstaller `--onefile --windowed` single executable;
  no Python installation required on target machine.

## Offline operation checks

- Zero `import socket`, `urllib`, `requests`, `http`, or `websocket` in the
  codebase. No network calls of any kind.
- `PC_CLEANER_API_BASE`, webzonebw.in URLs, and session/auth code from the
  web frontend are NOT present in the desktop app.

## No-login checks

- No `/api/login`, `/api/session`, pairing codes, device tokens, or CSRF
  tokens from the web PC Cleaner. The desktop app is auth-less by design.

## Known test gaps (could not execute in this environment)

- Live execution of PowerShell WMI calls (`get_cpu_info`, `get_ram_info`) on
  Windows.
- Live `SHFileOperationW` Recycle Bin deletion.
- Live `winreg` registry read/write/restore.
- Live PyInstaller build and Inno Setup installer compilation.
- Theme toggle (dark/light/system) visual rendering.
- DPI-aware scaling (`SetProcessDpiAwareness`).
- Real-time cleanup progress bar advancement (percent, files processed, space freed, elapsed time, current file) across all cleanup entry points.
- Cancellation during cleanup via cancel button.
- Multiple-file, single-file, zero-file, permission-denied, and failed cleanup scenarios.

These must be verified on a Windows machine with Python 3.8+ before
production release.
