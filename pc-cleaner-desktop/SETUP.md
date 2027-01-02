# PC Cleaner Windows setup

The Inno Setup project packages the existing Windows x64 candidate executable into a per-user setup wizard. It does not build or modify the application executable.

## Build the application first

From this directory, run:

```bat
build-and-verify.bat
```

That builds `dist\candidate-1.0.7\WEBZONEBW PC Cleaner.exe`. The script runs the desktop unit tests before building.

## Build the setup wizard

Install Inno Setup 6 or 7, then run:

```bat
build-installer.bat
```

If Inno Setup is installed in a custom location, set `ISCC_EXE` to the full path of `ISCC.exe` before running the batch file. The setup output is:

```text
dist\setup-1.0.7\WEBZONEBW-PC-Cleaner-Setup-1.0.7-x64.exe
```

The setup installs under the current user's Local AppData, adds a Start Menu shortcut, and offers an optional desktop shortcut. It does not require administrator access or add a startup task. The app's SQLite history and settings live separately under `%LOCALAPPDATA%\WebZoneBW\PC Cleaner` and are preserved when the application is uninstalled.

The application remains subject to the safety limits documented in `README_DESKTOP.md`; in particular, cleanup is disabled in this candidate. Setup builds are unsigned unless a signing step is added for a release. Do not mark the installer as published or available until it has been built and verified on Windows.
