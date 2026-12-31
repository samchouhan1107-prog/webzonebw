#!/usr/bin/env python3
"""
Build clean, deterministic, launch-ready source & launcher ZIP bundles for
Windows, Android, and iOS / iPadOS.

Excludes build caches, compiled artifacts, databases, and environment secrets.
Never creates fake .exe, .apk, or .ipa binaries.
"""

from __future__ import annotations

import hashlib
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SKIP_DIRS = {
    "__pycache__",
    ".gradle",
    "build",
    "dist",
    ".git",
    "node_modules",
    ".idea",
}
SKIP_EXTS = {".pyc", ".pyo", ".db", ".sqlite", ".sqlite3", ".wal", ".shm", ".env", ".keystore", ".jks"}
SKIP_NAMES = {".DS_Store", "Thumbs.db", "local.properties"}

BUNDLES = [
    (
        "windows",
        os.path.join(ROOT, "pc-cleaner-desktop"),
        "WEBZONEBW-PC-Cleaner-Windows-Source-1.0.7",
        os.path.join(ROOT, "pc-cleaner", "downloads", "windows", "WEBZONEBW-PC-Cleaner-Windows-Source-1.0.7.zip"),
    ),
    (
        "android",
        os.path.join(ROOT, "android-agent"),
        "WEBZONEBW-PC-Cleaner-Android-Source-1.0.0",
        os.path.join(ROOT, "pc-cleaner", "downloads", "android", "WEBZONEBW-PC-Cleaner-Android-Source-1.0.0.zip"),
    ),
    (
        "ios",
        os.path.join(ROOT, "ios-agent"),
        "WEBZONEBW-PC-Cleaner-iOS-Source-1.0.0",
        os.path.join(ROOT, "pc-cleaner", "downloads", "ios", "WEBZONEBW-PC-Cleaner-iOS-Source-1.0.0.zip"),
    ),
]


def build_zip(platform: str, src_dir: str, arc_root: str, out_zip: str) -> None:
    os.makedirs(os.path.dirname(out_zip), exist_ok=True)
    file_count = 0
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for dirpath, dirnames, filenames in os.walk(src_dir):
            dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
            for fname in sorted(filenames):
                if fname in SKIP_NAMES:
                    continue
                _, ext = os.path.splitext(fname)
                if ext.lower() in SKIP_EXTS:
                    continue
                full = os.path.join(dirpath, fname)
                rel = os.path.relpath(full, src_dir)
                arcname = os.path.join(arc_root, rel).replace(os.sep, "/")
                info = zipfile.ZipInfo(arcname, date_time=(2026, 12, 30, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                if fname.endswith(".sh"):
                    info.external_attr = 0o100755 << 16
                else:
                    info.external_attr = 0o100644 << 16
                with open(full, "rb") as fh:
                    zf.writestr(info, fh.read())
                file_count += 1

    with open(out_zip, "rb") as fh:
        data = fh.read()
    digest = hashlib.sha256(data).hexdigest()
    print(f"{platform:8s}  {file_count:3d} files  {len(data):8d} B  {digest}  {os.path.relpath(out_zip, ROOT)}")


def main() -> None:
    for bundle in BUNDLES:
        build_zip(*bundle)


if __name__ == "__main__":
    main()
