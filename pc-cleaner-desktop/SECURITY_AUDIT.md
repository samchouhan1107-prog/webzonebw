# Desktop security review

Static review plus automated tests of selected local behavior. This is not a penetration test or a claim of live Windows verification.

## Controls reviewed

- General cleanup is restricted to explicit user temp/cache descendants; browser cookies, credentials, browsing databases, Downloads and personal folders are outside approved roots.
- Paths are checked using containment semantics and reparse-point checks. Cleanup revalidates targets before sending them to the Windows Recycle Bin API.
- Cleanup is serialized within this process. It reports bytes moved separately from disk space reclaimed; it does not empty the Recycle Bin automatically.
- Downloads and large-file views are read-only. Duplicate scan hashes candidate files and does not delete them.
- Repair Toolkit actions come from a fixed command allowlist, use argument arrays with `shell=False`, and do not elevate automatically. System-changing actions require a UI confirmation.
- Registry repair supports individual value changes only after recording the restore data. Deleting orphaned uninstall subkeys is disabled because the current backup format cannot preserve an entire subtree.
- History and settings are stored in per-user SQLite. No network or cloud service is part of this desktop app.

## Residual risks and verification gaps

- Windows Recycle Bin semantics depend on the volume and OS. Actual behavior still needs testing on supported Windows systems.
- Vendor uninstallers are launched from registered uninstall metadata; their behavior is outside this app's control.
- Admin-required diagnostics can fail without suitable privileges. The app displays the resulting status and does not silently elevate.
- Local SQLite history is unencrypted.
- Tkinter desktop runtime, packaged executable and installer have not yet been exercised in a GUI session in this environment.
