# Known limitations

- The installed-app view may launch vendor uninstallers. Completion depends on each vendor's uninstaller and is not verified by this app.
- Desktop cleanup is disabled by `CLEANUP_ENABLED = False`. Cleanup buttons remain unavailable; do not infer that the current candidate can delete files.
- Cleanup uses reviewed roots, rejects symlink/reparse-point targets, revalidates the path before action, and serializes work only within this process. It does not empty the Recycle Bin. Recycle Bin behavior is Windows/volume dependent; native move/restore behavior has not been verified on supported Windows systems.
- Downloads and large-file views are read-only. Duplicate scanning hashes same-size files in a user-selected folder and does not remove them; it can take time on large folders.
- Browser cache locations vary by browser version and profile setup; the scanner only handles its explicit known cache paths.
- Duplicate scan hashes same-size files and can take time on large folders. It is read-only and scoped to a folder the user selects.
- Registry repair supports selected values after storing restore data. Registry subtree backups are not implemented, so orphaned uninstall subkeys are not removed.
- Repair Toolkit commands are fixed and launched with argument arrays and `shell=False`; administrator-required actions are not elevated automatically and may fail without suitable rights.
- Vendor uninstallers are launched using registered uninstall metadata. Their behavior and success are outside the app's control.
- Windows Update troubleshooting is guidance-only in this version; it does not launch a Settings page.
- Disk activity, per-process CPU use, boot duration, packet loss and battery design/full-charge capacity are not measured. Their corresponding workflows show unavailable/not-tested states.
- Network adapter configuration is captured as raw localized `ipconfig` output; adapter, gateway and DNS fields are not parsed into separate verified values.
- The UI is tkinter based. Screen-reader behavior and visual polish are limited by that framework.
- SQLite history and registry restore records are stored locally in the current user profile and are not encrypted.
- Desktop operation/history data is not uploaded to a cloud service. The network diagnostic workflow does make explicit DNS/connectivity probes when the user runs it.
- Candidate 1.0.6 raised a `threading` callback exception when Junk & Cache was opened. The source was fixed and a mocked regression test was added; candidate 1.0.7 was launched and exited with code 0, but that workflow has not yet been manually retested in the new executable.
- Installer compilation and install/uninstall have not been verified. Inno Setup Compiler is unavailable in this environment.
- Candidate 1.0.7 has not had a complete GUI navigation, repair, registry or cleanup test. A process exit code of 0 only confirms process termination status.
