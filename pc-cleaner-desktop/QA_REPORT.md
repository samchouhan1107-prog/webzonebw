# Desktop QA report

## Automated checks executed

Command: `python -B -m unittest discover -s tests -v`

Result: 18 tests passed on Windows Python 3.14.11. Coverage includes path containment, approved temp and browser cache roots, duplicate scanning without deletion, measured scan progress and cancellation, cleanup target rejection and byte accounting, process-local cleanup serialization, unknown health metrics, cleanup and diagnostic history, diagnostic command allowlisting, and registry backup ordering / unsupported subtree removal.

All Python source files were parsed with `ast.parse` after the latest changes. This checks syntax, not imports or UI behavior.

## Not yet runtime verified

- Tkinter app launch and navigation in a desktop session.
- Real Windows Recycle Bin behavior and restore workflow.
- Live CPU/RAM sampling under supported Windows versions.
- Running SFC, DISM, CHKDSK or network diagnostic tools.
- Registry scans, value backup/restore, and startup/app management against a real profile.
- PyInstaller candidate executable launch and Inno Setup installer build/install.

Automated tests use temporary fixtures and mocks; they do not delete user files, modify the real registry or invoke system repair commands. The current result is a tested source candidate, not a release certification.
