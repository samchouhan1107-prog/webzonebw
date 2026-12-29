# WEBZONEBW PC Cleaner — Security Audit

## Scope

Standalone Windows desktop application (Python/tkinter), version 1.0.0.
All code paths are local; no network, no cloud, no server dependency.

## Audit Basis

**This audit is based on static code review only.** No runtime penetration testing,
fuzzing, or live execution has been performed. All mitigations listed below
describe the code's intended design; they have not been verified against a live
Windows system.

## Threat model & mitigations

### 1. Arbitrary command execution
**Risk:** UI could be tricked into running shell commands.
**Mitigation:** No `os.system`, `subprocess.run(shell=True)`, or `exec`/`eval`
of user input anywhere. `subprocess.Popen` is used only to launch a Windows
uninstaller command string read from the registry (user-initiated, confirmed).
The registry module does not execute values; it only reads/writes registry
keys via `winreg`.

### 2. Accidental deletion of user data
**Risk:** Cleaner removes documents or personal files.
**Mitigation:**
- All deletions go to the Windows Recycle Bin (`SHFileOperationW` with
  `FOF_ALLOWUNDO`) by default.
- Permanent deletion (empty Recycle Bin) requires explicit confirmation.
- Every scan-based cleanup has a review screen listing exactly what will be
  deleted.
- Personal folders (Documents, Desktop, Pictures, Downloads except via the
  dedicated Downloads Cleaner) are blocked.
- System directories (System32, SysWOW64, WinSxS, Boot, WinRE) are blocked.

### 3. Symlink / reparse point attacks
**Risk:** Malicious symlinks point deletion at sensitive files.
**Mitigation:** `is_reparse_or_symlink()` checks `FILE_ATTRIBUTE_REPARSE_POINT`
via `os.lstat` and `os.path.realpath`. Symlinks and junctions are skipped and
reported, never followed.

### 4. Path traversal / injection
**Risk:** Unsafe paths escape intended directories.
**Mitigation:** Every path is normalized with `os.path.normpath` and validated
against `is_path_blocked()` (blocked prefixes + personal folder substrings)
and `is_path_allowed()` (must be under a safe temp/cache directory). Only
pre-approved safe temp/cache directories are scannable by the general scanner.

### 5. Locked / in-use files
**Risk:** Forcing deletion of open files corrupts applications.
**Mitigation:** `detect_locked_file()` attempts a rename-to-self; if it fails,
the file is skipped and reported as an error. Never claims success on failure.

### 6. Registry damage
**Risk:** Indiscriminent registry cleaning breaks Windows.
**Mitigation:**
- Only explicitly supported, verified issue categories are scanned
  (orphaned uninstall entries, broken startup Run values pointing to missing
  files, invalid file-association UserChoice values).
- Protected areas (`HKLM\SYSTEM`, `HKLM\Software\Microsoft\Windows NT\*`,
  `HKLM\Software\Classes\CLSID`, `HKCU\Software\Microsoft\Windows NT\*`) are
  never touched.
- A local backup (key path, value name, previous value, type, timestamp) is
  created in SQLite **before every modification**.
- Restore functionality is provided; each backup can be individually restored.
- User confirmation is required before any fix is applied.

### 7. Authentication / authorization
**Risk:** Unauthorized access to cleaning functions.
**Mitigation:** No authentication model — the app is single-user, local-only,
with no network surface. There are no remote APIs, no tokens, no accounts.

### 8. Data collection / privacy
**Risk:** Personal information is collected or transmitted.
**Mitigation:** No network code exists. No telemetry, no crash reporting to
a server, no cloud sync. The local SQLite DB stores only scan metadata
(file counts, byte sizes, timestamps, registry keys/values) — no document
contents and no personal identifiers beyond what is already on the local PC.

### 9. Installer security
**Risk:** Installer requires admin or modifies system broadly.
**Mitigation:** Inno Setup script uses `PrivilegesRequired=lowest` (per-user
install, no elevation). No hidden background services, no startup registration
by the installer, no unnecessary files.

### 10. Denial of service / runaway scans
**Risk:** A scan hangs or consumes excessive resources.
**Mitigation:** Each scan runs in a background thread with a cancel button.
Cancellation sets a threading.Event checked at every directory/file step.
Progress dialog shows current operation and supports cancel.

## Residual risks (known limitations)

- **Recycle Bin not guaranteed on all drives:** Some drives (e.g. removable
  media without a Recycle Bin configured) may not support `FOF_ALLOWUNDO`;
  deletion may be permanent on those volumes. The app reports errors but
  cannot force Recycle Bin usage everywhere.
- **File size reporting after batch deletion:** When a batch deletion
  partially succeeds, freed-byte accounting is approximate (sum of pre-deletion
  sizes of files believed deleted). Individual file errors are listed.
- **No code signing:** The standalone exe is not code-signed by default.
  Users should verify the download source. Code signing can be added to the
  build/packaging step.
- **tkinter UI:** The GUI is tkinter-based; while functional and themed, it is
  not a native WinUI/XAML application. Accessibility (screen reader) support
  is limited to standard tkinter behavior.

## Verification checklist

- [x] All deletions use `SHFileOperationW` `FOF_ALLOWUNDO`
- [x] Every cleanup path has a review/confirmation step
- [x] Symlink/reparse-point detection and skipping
- [x] Path normalization + blocked-directory validation
- [x] Locked-file detection and graceful skipping
- [x] Registry backup before every write + restore path
- [x] Protected registry areas excluded
- [x] No network sockets or HTTP client code
- [x] No login/session/token code
- [x] Local SQLite only, no personal data collection
- [x] Installer: per-user, no admin, no background services, no auto-startup
