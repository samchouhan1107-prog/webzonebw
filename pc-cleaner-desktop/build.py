#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Build Script
===================================
Builds a single-file, windowed Windows executable using PyInstaller.
Build-time dependency only: pyinstaller (see requirements.txt).
The resulting .exe requires no Python installation and no internet.

Usage:
    python build.py
"""

from __future__ import annotations

import os
import sys
import subprocess

BASE = os.path.dirname(os.path.abspath(__file__))
ENTRY = os.path.join(BASE, "pc_cleaner.py")
ICON = os.path.join(BASE, "resources", "icon.ico")


def main():
    # Ensure pyinstaller is available
    try:
        import PyInstaller  # noqa: F401
    except ImportError:
        print("PyInstaller is not installed. Install build dependencies first:")
        print("  pip install -r requirements.txt")
        sys.exit(1)

    output_dir = os.path.join(BASE, "dist", "candidate-1.0.7")
    work_dir = os.path.join(BASE, "build", "candidate-1.0.7")
    spec_dir = os.path.join(BASE, "build", "candidate-1.0.7-spec")
    args = [
        sys.executable, "-m", "PyInstaller",
        "--onefile",
        "--windowed",
        "--name", "WEBZONEBW PC Cleaner",
        "--distpath", output_dir,
        "--workpath", work_dir,
        "--specpath", spec_dir,
        "--clean",
        "--noconfirm",
        "--noconsole",
    ]
    if os.path.exists(ICON):
        args += ["--icon", ICON]
    args.append(ENTRY)

    print("Building WEBZONEBW PC Cleaner standalone executable...")
    print(" ".join(args))
    subprocess.check_call(args)
    print("\nBuild complete. Executable at:")
    print(os.path.join(output_dir, "WEBZONEBW PC Cleaner.exe"))


if __name__ == "__main__":
    main()
