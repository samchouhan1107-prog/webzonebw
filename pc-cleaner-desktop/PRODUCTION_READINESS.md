# Desktop release-candidate status

## Static source review

- Cleanup is guarded by `CLEANUP_ENABLED = False`; current desktop cleanup controls are disabled.
- Scanner and cleaner code restrict targets to reviewed roots, reject symlinks/reparse points, and revalidate paths before cleanup.
- Repair Toolkit uses a closed command allowlist, argument arrays, and `shell=False`; system-changing actions require user confirmation. It does not auto-elevate.
- Registry value edits persist restore data first. Whole-subtree uninstall-key removal remains disabled.
- Local SQLite history is unencrypted. See `KNOWN_LIMITATIONS.md` for residual risks.

## Automated checks and build

- `python -B -m unittest discover -s tests -v`: 32 tests passed on Windows Python 3.14.11.
- `python -c "import ast; from pathlib import Path; files=list(Path('.').rglob('*.py')); [ast.parse(p.read_text(encoding='utf-8'), filename=str(p)) for p in files]; print(f'AST parse: {len(files)} Python files passed')"`: 32 Python files parsed successfully.
- `build.py` is the canonical build configuration; PyInstaller generates a candidate `.spec` under the versioned `build\candidate-*-spec` output directory. No duplicate `.spec` was created or moved during this review.
- `python build.py`: PyInstaller build of candidate 1.0.7 succeeded; executable written to `dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe`.
- The build output is a portable EXE, not an installer. Inno Setup Compiler was not available.

## Executable launch and GUI scope

- `run-candidate.bat` launched candidate 1.0.7; after the window was closed, the wrapper reported executable exit code `0`.
- Candidate 1.0.6 exposed a Junk & Cache callback `UnboundLocalError`. Source fixes and a mocked regression test are in candidate 1.0.7, but that page has not been manually retested in the rebuilt GUI.
- Full GUI navigation, repair commands, registry changes, cleanup, Recycle Bin restore, and install/uninstall are not verified.

## Release blockers

- Complete and record GUI checks for candidate 1.0.7 without enabling cleanup.
- Verify Windows Recycle Bin semantics and diagnostic behavior on supported Windows 10/11 systems and standard/admin accounts.
- Test a signed or unsigned installer on a clean disposable Windows environment after ISCC is available.
- Decide how to protect local SQLite history at rest; it currently has no encryption.

No installer verification, release certification, signing, publishing or deployment is claimed.
