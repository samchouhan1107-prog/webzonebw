# WEBZONEBW PC Cleaner — Known Limitations

## 1. Recycle Bin availability
`SHFileOperationW` with `FOF_ALLOWUNDO` sends items to the Recycle Bin only on
volumes that have one configured. Some removable drives and network locations
do not support Recycle Bin; deletion on those volumes may be permanent. The
app reports per-item errors but cannot force Recycle Bin usage everywhere.

## 2. Freed-byte accounting accuracy
When a batch deletion partially succeeds (some files locked/skipped), the
reported `spaceFreedBytes` is an approximation based on pre-deletion file sizes
of files believed deleted. Individual successes/errors are listed separately.

## 3. No code signing
The PyInstaller-built `.exe` is not code-signed by default. Windows SmartScreen
may flag an unsigned executable. Add code signing (SignTool + a code-signing
certificate) to the build/packaging step for production distribution.

## 4. tkinter UI limitations
The GUI is tkinter-based (standard library). It is functional and themed but is
not a modern WinUI/XAML/WPF application. Screen-reader accessibility and
high-fidelity animations are limited compared to a native Windows UI framework.

## 5. PowerShell dependency for system metrics
CPU/RAM readings use PowerShell `Get-CimInstance`. If PowerShell is disabled
or restricted by Group Policy, metrics fall back to zeros/unknowns and the
health score reflects that. This is read-only and safe.

## 6. winreg availability
Registry features require the `winreg` module (standard on Windows Python).
On non-Windows platforms the app exits early (Windows-only by design).

## 7. No live testing performed
The shell environment in this workspace is unavailable, so features could not
be executed on a live Windows machine. Compilation (`py_compile`) and runtime
verification must be performed on a Windows host with Python 3.8+ before
production release (see QA_REPORT.md).

## 8. Large-files scan scope
By default, the Large Files Finder excludes Windows system directories and
scans the user profile + temp directories. A full drive scan (option available
in code) can be slow on large drives; cancellation is supported.

## 9. Installed apps uninstall
The uninstaller launch reads `UninstallString` from the registry and runs it
via `subprocess.Popen`. Some uninstallers require admin elevation or return
immediately; the app does not wait for or verify uninstall completion.

## 10. Data location
All local data is stored in
`%LOCALAPPDATA%\WebZoneBW\PC Cleaner\pc_cleaner.db`. If the user roams their
profile, this file roams with it. No encryption at rest (SQLite plain file) —
consistent with a local-only, no-account tool.
