# Known limitations

- The installed-app view may launch vendor uninstallers. Completion depends on each vendor's uninstaller and is not verified by this app.
- Recycle Bin support is platform/volume dependent. The app reports move errors and never claims disk bytes reclaimed from a Recycle Bin move.
- Browser cache locations vary by browser version and profile setup; the scanner only handles its explicit known cache paths.
- Duplicate scan hashes same-size files and can take time on large folders. It is read-only and scoped to a folder the user selects.
- Registry subtree backups are not implemented. Orphaned uninstall entries can be identified but are not removed. Supported value repairs persist a value backup first.
- Diagnostic actions that require administrator rights are not automatically elevated. The user must start the app with suitable rights where required.
- Windows Update troubleshooting is guidance-only in this version; it does not launch a Settings page.
- The UI is tkinter based. Screen-reader behavior and visual polish are limited by that framework.
- SQLite history is local and unencrypted in the current user profile.
- The installer has not been compiled in this environment, and the application has not been exercised in a desktop GUI session yet.
