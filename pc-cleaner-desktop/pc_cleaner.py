#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Desktop Application Entry Point
=======================================================
Standalone Windows PC Cleaner.
- No login, registration, signup, subscription or account.
- Works locally without internet access.
- Does not depend on webzonebw.in being online.
- Keeps settings and history locally in SQLite.
- No arbitrary command execution.
- Preserves existing website functionality (separate codebase).

Run:  python pc_cleaner.py
Or build a single-file exe with:  pyinstaller --onefile --windowed --icon=resources/icon.ico pc_cleaner.py
"""

from __future__ import annotations

import sys
import os

# Ensure package imports work whether run as script or frozen
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from core.db import init_db
from ui.main_window import PCCleanerApp, main


def run():
    # Initialize the local SQLite database (settings, history, registry backups)
    init_db()

    # Launch the GUI
    main()


if __name__ == "__main__":
    run()
