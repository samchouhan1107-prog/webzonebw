# Desktop QA report

## Static source review

This was a source review, not a penetration test. Reviewed cleanup gating and path checks, reparse-point handling, repair command allowlisting, registry backup behavior, and local history persistence.

- `CLEANUP_ENABLED = False`; desktop cleanup is not enabled in this candidate.
- Scanner/cleaner targets are restricted to reviewed locations, revalidated before cleanup, and reject symlink/reparse-point paths.
- Repair actions are selected from a fixed allowlist and started with argument arrays and `shell=False`; no automatic elevation is used.
- Downloads and large-file views are read-only; duplicate hashing does not delete files. Cleanup serialization is process-local only.
- Registry value changes save restore data first. Registry subtree deletion remains disabled because whole-subtree backup is unsupported.
- SQLite history is local and unencrypted. Desktop history is not cloud-uploaded; explicit network diagnostics do perform DNS/connectivity probes. Vendor uninstallers are external programs whose behavior the app cannot verify.
- Windows Recycle Bin behavior depends on Windows and volume; live move/restore verification is still outstanding.

## Automated tests

Command: `python -B -m unittest discover -s tests -v`

Result: 32 tests passed on Windows Python 3.14.11. Tests use temporary files and mocks; they do not perform destructive operations on real user data, change the real registry, or invoke system repair commands. The suite covers path restrictions, disabled cleanup, scan progress/cancellation, duplicate detection, diagnostics, approval handling, failure states, history, registry backup order, and the Junk & Cache callback regression.

## Static syntax check

Command:

```text
python -c "import ast; from pathlib import Path; files=list(Path('.').rglob('*.py')); [ast.parse(p.read_text(encoding='utf-8'), filename=str(p)) for p in files]; print(f'AST parse: {len(files)} Python files passed')"
```

Result: 32 Python files parsed successfully. This does not exercise UI behavior.

## Build

Command: `python build.py`

Result: PyInstaller build succeeded and wrote `dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe`. This is a portable executable build, not an installer build. The build log reported a resource-update warning on its first attempt and then completed successfully.

## Executable launch

Command: `run-candidate.bat`

Result: the wrapper launched candidate 1.0.7; after the window closed, it reported process exit code `0`. This verifies launch and process exit only. It does not verify all pages or features.

Candidate 1.0.6 produced a Tkinter callback exception on the Junk & Cache page: `UnboundLocalError` for a local `threading` import. The source fix is present in candidate 1.0.7, and the 32-test suite includes a mocked callback-start regression. The callback has not been manually retested in candidate 1.0.7.

## GUI and installer verification

- Full candidate 1.0.7 navigation, repair operations, registry interactions, and cleanup workflows: not verified.
- Real Windows Recycle Bin move and restore: not verified.
- Installer compilation, installation, and uninstall: not verified. Inno Setup Compiler (`ISCC`) is not installed in this environment.
- No signing, release certification, publication, or deployment is claimed.

The user's candidate-1.0.1 Terminal `\\` dialog remains unreproduced by the path-checking launcher. A direct start attempt against candidate 1.0.6 returned `Access is denied`; launch through the project wrapper succeeded. No Windows security control was bypassed.

## Read-only evidence smoke collection

CPU, RAM, drive capacity, temporary/cache inventory, Windows version, startup entries, and battery status returned measured values. Per-process working-set collection returned `FAILED`, exit code `1`, `ERROR: Access denied` in this environment. Event-log collection returned `FAILED` with the PowerShell host initialization error `The type initializer for 'System.Net.ServicePointManager' threw an exception.` Disk activity, system-file checks, filesystem checks, large/duplicate aggregate inventory, packet loss, and battery capacity remain unavailable/not tested as documented in `KNOWN_LIMITATIONS.md`.
