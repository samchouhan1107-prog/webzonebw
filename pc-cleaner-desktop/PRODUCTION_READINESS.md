# Desktop build status

## Verified in this workspace

- 18 automated unit tests pass on Windows Python 3.14 (see `QA_REPORT.md`).
- Python sources parse successfully; app logic, cache path policy, cancellation, progress, cleanup reporting, diagnostics allowlisting and history have synthetic tests.
- Candidate packaging is configured to write under `dist\candidate` and separate build/spec work under `build\candidate*`.
- Existing `dist\WEBZONEBW PC Cleaner.exe` is not an output target of the candidate build.

## Still required before release

- Launch the desktop UI and exercise it on a Windows desktop session.
- Verify actual `SHFileOperationW` behavior, Recycle Bin recovery and Windows-specific scanner results on supported Windows versions.
- Verify diagnostics permissions and output with standard and administrator accounts.
- Build candidate executable and confirm it starts on a clean machine.
- Compile and install the Inno Setup candidate. ISCC is not available in the current environment.
- Add code signing and review the installer on a clean Windows test machine.

No release, signing, installer build or deployment is claimed by this workspace report.
