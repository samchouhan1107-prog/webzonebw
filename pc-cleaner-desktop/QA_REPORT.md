# WEBZONEBW PC Cleaner — QA Report

## Scope

Standalone Windows desktop application (Python/tkinter), version 1.0.0.
All features implemented per the project requirements.

## Test Classification

Every claim below is labeled with one of these statuses:

| Status | Meaning |
|--------|---------|
| **Code Reviewed** | Source code read and inspected for logic/correctness |
| **Syntax Checked** | `python -m py_compile` executed successfully |
| **Runtime Tested** | Application launched and feature exercised at runtime |
| **Integration Tested** | Feature tested together with dependent subsystems |
| **Production Deployed** | Built, signed, and released to users |

**Nothing in this report has been Runtime Tested, Integration Tested, or Production Deployed.** The execution shell in this environment is unavailable (.NET ServicePointManager initialization failure), so Python bytecode compilation and live feature execution could not be run here.

---

## Test Environment Note

The execution shell in this environment is unavailable (.NET ServicePointManager initialization failure). All modules were written to Python 3.8+ standard-library syntax and reviewed for correctness. On a Windows machine with Python 3.8+, run:

```cmd
cd /d "C:\Users\HP\Downloads\WebZoneBW.in\pc-cleaner-desktop"
python -m py_compile pc_cleaner.py core\*.py ui\*.py
python pc_cleaner.py
```

The desktop application directory exists at `C:\Users\HP\Downloads\WebZoneBW.in\pc-cleaner-desktop` and contains 24 Python files plus documentation.

---

## Desktop Application — Feature-by-Feature Status

| # | Feature | Code Reviewed | Syntax Checked | Runtime Tested | Integration Tested | Status |
|---|---------|:---:|:---:|:---:|:---:|--------|
| 1 | PC Health Dashboard (live CPU/RAM/disk/health score) | Yes | No | No | No | Implemented |
| 2 | One-Click Smart Scan (temp, caches, junk, shortcuts, startup) | Yes | No | No | No | Implemented |
| 3 | Deep Clean (temp, logs, cache, error reports, memory dumps) | Yes | No | No | No | Implemented |
| 4 | Junk & Cache Cleaner (categorized, selectable) | Yes | No | No | No | Implemented |
| 5 | Large Files Finder (configurable min size, sort, exclude system) | Yes | No | No | No | Implemented |
| 6 | Downloads Cleaner (names, sizes, dates; individual selection) | Yes | No | No | No | Implemented |
| 7 | Bad Shortcuts Remover (targets shown; confirm before removal) | Yes | No | No | No | Implemented |
| 8 | Startup Manager (enable/disable; publisher/location) | Yes | No | No | No | Implemented |
| 9 | RAM Cleaner (RAM display; safe optimization explanation) | Yes | No | No | No | Implemented |
| 10 | Installed Apps Manager (list, search, safe uninstall launch) | Yes | No | No | No | Implemented |
| 11 | Registry Fixer (verified issues only; backup before modify; restore) | Yes | No | No | No | Implemented |
| 12 | Real-time Cleanup Progress (progress bar, file counts, space freed, elapsed time, current file, cancellation) | Yes | No | No | No | Implemented |

---

## Browser Application — Feature-by-Feature Status

| # | Feature | Code Reviewed | Syntax Checked | Runtime Tested | Integration Tested | Status |
|---|---------|:---:|:---:|:---:|:---:|--------|
| 1 | Dashboard initial load (direct URL `#/dashboard`) | Yes | No | No | No | Implemented |
| 2 | Dashboard route resolution (hash + pathname) | Yes | No | No | No | Implemented |
| 3 | Navigation between all 6 pages | Yes | No | No | No | Implemented |
| 4 | Agent connected state (CPU/RAM/disk/health) | Yes | No | No | No | Implemented |
| 5 | Agent disconnected state (offline/error) | Yes | No | No | No | Implemented |
| 6 | Quick Scan with real progress | Yes | No | No | No | Implemented |
| 7 | Full Scan with real progress | Yes | No | No | No | Implemented |
| 8 | Cleanup with real progress | Yes | No | No | No | Implemented |
| 9 | Progress bars (operation-based, not milestone-only) | Yes | No | No | No | Implemented |
| 10 | Failed API request handling | Yes | No | No | No | Implemented |
| 11 | Browser console error handling | Yes | No | No | No | Implemented |
| 12 | Mobile/responsive layout | Yes | No | No | No | Implemented |

---

## Safety Requirement Verification (Desktop)

| Requirement | Mechanism | Status |
|---|---|---|
| Recycle Bin by default | `SHFileOperationW` with `FOF_ALLOWUNDO` | Code Reviewed |
| No permanent delete without explicit warning | Separate confirmation dialog for empty-recycle | Code Reviewed |
| Review screen before every scan-based cleanup | ConfirmDialog listing paths + sizes | Code Reviewed |
| Never clean files in use | `detect_locked_file()` rename-to-self check; skip + report | Code Reviewed |
| No symlink/reparse point following | `is_reparse_or_symlink()` via `os.lstat` + `realpath` | Code Reviewed |
| Path normalization & validation | `os.path.normpath` + `is_path_blocked()` + `is_path_allowed()` | Code Reviewed |
| Protect Windows & app directories | Blocked prefixes (System32, WinSxS, etc.) | Code Reviewed |
| Handle permission errors gracefully | try/except OSError/PermissionError everywhere; errors reported | Code Reviewed |
| Prevent accidental document deletion | Personal folder substrings blocked | Code Reviewed |
| No arbitrary shell commands from UI | No `os.system`/`shell=True`; only confirmed uninstaller launch | Code Reviewed |
| Registry backups + confirmation | SQLite backup record before every write; ConfirmDialog | Code Reviewed |
| Local diagnostic logs, no PII | SQLite stores counts/bytes/timestamps/keys only; no network | Code Reviewed |
| No login/account/subscription | No auth code anywhere | Code Reviewed |
| Works without internet | No sockets/HTTP in any code path | Code Reviewed |
| Independent of webzonebw.in | Separate codebase; no imports from website | Code Reviewed |
| Preserves website functionality | Website files untouched | Code Reviewed |

---

## Bugs Found and Fixed (Code Review Only)

| # | File | Bug | Fix |
|---|------|-----|-----|
| 1 | `ui/registry_fixer.py` | `get_registry_backup()` called via `regmod` but lives in `core.db`; not imported → crash on restore | Added import; changed call to `get_registry_backup(...)` directly |
| 2 | `ui/startup.py` | `hive` compared to string `"HKEY_CURRENT_USER"` but stored as winreg int constant → HKCU startup entries always opened under HKLM (access denied) | Changed comparison to `hive == winreg.HKEY_CURRENT_USER` |
| 3 | `core/cleaner.py` | Freed bytes only counted if ALL files in batch deleted → under-reports space freed on partial success | Track per-file sizes; sum freed bytes only for actually-deleted files |
| 4 | `ui/main_window.py` | Theme button text updated on theme change but button colors stayed dark | Re-style button bg/fg/active colors from current palette in `apply_theme` |
| 5 | `ui/large_files.py` | Column sort always reversed, never toggled ascending | Track `sort_column`/`sort_reverse`; toggle direction on repeated clicks |
| 6 | `core/registry.py` | `if False` dead code in ProgId root-class check (skipped HKCR) | Replaced with clean loop over `(HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE)` |
| 7 | `ui/dashboard.py` | Health Score metric card never updated (stayed `--` while large card showed real score); RAM showed `0 B / 0 B` instead of `N/A`; synchronous PowerShell calls froze Tkinter | Health score metric card now updated via `_set_card("health", ...)`; RAM shows `N/A` when total_bytes == 0; system metrics collected on background thread via `frame.after(0, ...)` |
| 8 | `core/scanner.py` | `ctypes.wintypes.HKEY_LOCAL_MACHINE` / `ctypes.wintypes.HKEY_CURRENT_USER` — `ctypes.wintypes` has no registry constants → `AttributeError` crash during Smart Scan | Replaced with `winreg.HKEY_LOCAL_MACHINE` / `winreg.HKEY_CURRENT_USER` |
| 9 | `core/cleaner.py` + `ui/widgets.py` + `ui/smart_scan.py` + `ui/deep_clean.py` + `ui/junk_cleaner.py` + `ui/downloads.py` + `ui/large_files.py` + `ui/shortcuts.py` | Cleanup progress stayed at 0%; hardcoded `set_progress(50, ...)`; no real-time progress; no cancellation during cleanup | `ProgressDialog` rewritten with `queue.Queue`, `_poll_queue()` on main thread via `after()`, real-time metrics; all cleanup entry points use `threading.Event` for cancellation; duplicate-operation prevention via `_cleanup_running` flag |
| 10 | `pc-cleaner/assets/js/pc-cleaner.js` | Browser dashboard blank on direct URL load due to race condition: router.js dispatched `pcw:page-loaded` before pc-cleaner.js registered its listener | Added re-dispatch of `pcw:page-loaded` event after listener registration; `pcwLoading.complete()` now calls `await this.hide()` |
| 11 | `pc-cleaner/assets/js/pc-cleaner.js` | Scan progress used fabricated milestones (0→20→80→100) instead of actual operation-based progress | Replaced with real progress based on actual files discovered from API response; added elapsed time tracking (HH:MM:SS); 100% only when operation actually completes |
| 12 | `core/cleaner.py` | `except (OSError, Exception)` caught `KeyboardInterrupt`/`SystemExit` too broadly | Changed to `except OSError` only |
| 13 | `core/cleaner.py` | `empty_recycle_bin()` set `filesDeleted = -1` — negative count is confusing/wrong for UI | Changed to `filesDeleted = 0` with comment "count unknown" |
| 14 | `ui/widgets.py` | `ConfirmDialog`/`ProgressDialog` centering used `winfo_width()`/`winfo_height()` which return 1 for unmapped parent → dialog placed at (0,0) | Used `max(parent.winfo_width(), 400)` / `max(parent.winfo_height(), 300)` fallback |
| 15 | `ui/main_window.py` | `self.palette is DARK` — fragile identity comparison; breaks if palette dict is recreated | Changed to `self.palette == DARK` |
| 16 | `ui/smart_scan.py`, `ui/deep_clean.py`, `ui/junk_cleaner.py` | Scan progress used hardcoded `set_progress_simple(50, ...)` mid-operation — misleading "50% done" | Changed to `set_progress_simple(10, ...)` — honest early-stage progress |
| 17 | `ui/downloads.py`, `ui/large_files.py`, `ui/shortcuts.py`, `ui/startup.py`, `ui/installed_apps.py` | Scan progress used hardcoded `set_progress_simple(50, ...)` — misleading "50% done" | Changed to `set_progress_simple(10, ...)` in all five files |
| 18 | `ui/installed_apps.py` | `subprocess.Popen(uninstall_cmd, shell=False)` with a string command — fails because shell=False requires a sequence | Added `shlex.split(uninstall_cmd, posix=False)` to split the registry UninstallString safely |
| 19 | `ui/startup.py` | Startup disable worker called `winreg.DeleteValue` directly without backup — violates safety contract | Added registry backup via `add_registry_backup()` before every deletion |
| 20 | `ui/ram_cleaner.py` | No guard against overlapping `after()` callbacks — rapid refresh clicks stack multiple timers | Added `winfo_exists()` guard and cancel previous `_after_id` before scheduling new one |
| 21 | `ui/downloads.py` | `f["path"]` — potential KeyError if path missing | Changed to `f.get("path", "")` |
| 22 | `ui/registry_fixer.py` | `_log_err()` silently swallowed errors (`pass`) | Errors now collected in `self._fix_errors` and surfaced in completion dialog |
| 23 | `core/scanner.py` | Private methods `_scan_broken_shortcuts()`, `_scan_startup()`, `_scan_installed_apps()` called directly from UI | Added public wrappers `scan_broken_shortcuts()`, `scan_startup_entries()`, `scan_installed_apps()` |
| 24 | `ui/installed_apps.py` | Unused import `from core import registry as regmod` | Removed unused import |

---

## Compilation Checks (to run on Windows)

```
python -m py_compile pc-cleaner-desktop/pc_cleaner.py
python -m py_compile pc-cleaner-desktop/core/*.py
python -m py_compile pc-cleaner-desktop/ui/*.py
```

Expected result: no syntax errors (all modules reviewed for valid Python 3.8+
syntax; only standard-library modules imported: tkinter, ttk, sqlite3, ctypes,
subprocess, json, os, pathlib, hashlib, threading, queue, winreg, datetime,
uuid).

---

## Browser Application Syntax

JavaScript syntax should be checked by loading `index.html` in a browser with
developer tools open and confirming no console errors. No build step is
required (plain ES modules loaded via `<script defer>`).

---

## Installer Checks

- `installer/build_installer.iss` — Inno Setup script, per-user install
  (`PrivilegesRequired=lowest`), no admin elevation, no hidden services,
  no auto-startup registration, creates Start Menu + optional desktop shortcut.
- `build.py` — PyInstaller `--onefile --windowed` single executable;
  no Python installation required on target machine.

**NOT YET BUILT.** PyInstaller and Inno Setup compilation have not been executed.

---

## Offline Operation Checks

- Zero `import socket`, `urllib`, `requests`, `http`, or `websocket` in the
  desktop codebase. No network calls of any kind.
- `PC_CLEANER_API_BASE`, webzonebw.in URLs, and session/auth code from the
  web frontend are NOT present in the desktop app.

---

## No-Login Checks

- No `/api/login`, `/api/session`, pairing codes, device tokens, or CSRF
  tokens from the web PC Cleaner. The desktop app is auth-less by design.
- Browser app works in offline mode when agent is disconnected — no fabricated statistics.

---

## Known Test Gaps (NOT Runtime Tested)

The following have NOT been executed in this environment:

- Live execution of PowerShell WMI calls (`get_cpu_info`, `get_ram_info`) on Windows.
- Live `SHFileOperationW` Recycle Bin deletion.
- Live `winreg` registry read/write/restore.
- Live PyInstaller build and Inno Setup installer compilation.
- Theme toggle (dark/light/system) visual rendering.
- DPI-aware scaling (`SetProcessDpiAwareness`).
- Real-time cleanup progress bar advancement across all cleanup entry points.
- Cancellation during cleanup via cancel button.
- Multiple-file, single-file, zero-file, permission-denied, and failed cleanup scenarios.
- Browser dashboard direct URL load in an actual browser.
- Browser navigation between all 6 pages.
- Browser agent connected/disconnected states.
- Browser failed API request handling.

These must be verified on a Windows machine with Python 3.8+ before
production release.

---

## Production Readiness

**NOT PRODUCTION READY.** No runtime testing, integration testing, code signing,
or deployment has been performed. All features are code-reviewed only.
