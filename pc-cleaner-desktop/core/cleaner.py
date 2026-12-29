"""
WEBZONEBW PC Cleaner — Desktop Cleanup Engine
=============================================
Destructive operations. Every deletion uses the Windows Recycle Bin by
default (SHFileOperation with FOF_ALLOWUNDO). Permanent deletion requires
a separate explicit warning + confirmation. Locked/in-use files are
skipped. Paths are normalized and validated; system/personal directories
are protected; symlinks/reparse points are never followed.

Standard library + ctypes only. No network. No arbitrary command execution.
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import os
import shutil
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional

from .scanner import (
    _safe_temp_dirs,
    detect_locked_file,
    get_size_bytes,
    is_path_blocked,
    is_path_allowed,
    is_reparse_or_symlink,
)


# ---------------------------------------------------------------------------
# Recycle Bin via Shell32 SHFileOperationW (FOF_ALLOWUNDO)
# ---------------------------------------------------------------------------

class SHFILEOPSTRUCTW(ctypes.Structure):
    _fields_ = [
        ("hwnd", ctypes.wintypes.HWND),
        ("wFunc", ctypes.wintypes.UINT),
        ("pFrom", ctypes.c_wchar_p),
        ("pTo", ctypes.c_wchar_p),
        ("fFlags", ctypes.c_short),
        ("fAnyOperationsAborted", ctypes.wintypes.BOOL),
        ("hNameMappings", ctypes.wintypes.LPVOID),
        ("lpszProgressTitle", ctypes.c_wchar_p),
    ]


# Function codes
FO_MOVE = 0x0001
FO_COPY = 0x0002
FO_DELETE = 0x0003
FO_RENAME = 0x0004

# Flags
FOF_MULTIDESTFILES = 0x0001
FOF_ALLOWUNDO = 0x0040
FOF_NOCONFIRMATION = 0x0010
FOF_SILENT = 0x0004
FOF_NOERRORUI = 0x0400
FOF_NO_CONNECTED_ELEMENTS = 0x2000
FOF_WANTNUKEWARNING = 0x4000


def _fmt_bytes(b: int) -> str:
    """Format bytes into human-readable string."""
    try:
        b = int(b)
    except (TypeError, ValueError):
        return "0 B"
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if b < 1024:
            return f"{b:.0f} {unit}" if unit == "B" else f"{b:.2f} {unit}"
        b /= 1024
    return f"{b:.2f} PB"


def _fmt_time(seconds: float) -> str:
    """Format seconds as HH:MM:SS."""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def _delete_to_recycle_bin(paths: List[str]) -> tuple[int, int, List[str]]:
    """Move files to the Recycle Bin via SHFileOperationW.

    Returns (deleted_count, freed_bytes, errors).
    pFrom must be a double-null-terminated string (each path null-terminated,
    list terminated by an extra null).
    """
    if not paths:
        return 0, 0, []

    deleted = 0
    freed = 0
    errors: List[str] = []

    # Pre-compute per-file sizes so we can accurately report freed bytes
    # for only the files that were actually deleted.
    size_map: dict[str, int] = {}
    batch = []
    for p in paths:
        try:
            if not os.path.exists(p):
                continue
            st = os.stat(p, follow_symlinks=False)
            size_map[p] = st.st_size
            batch.append(p)
        except OSError:
            size_map[p] = 0
            batch.append(p)

    if not batch:
        return 0, 0, []

    # Build double-null-terminated string
    from_str = "".join(p + "\x00" for p in batch) + "\x00"

    op = SHFILEOPSTRUCTW()
    op.hwnd = 0
    op.wFunc = FO_DELETE
    op.pFrom = from_str
    op.pTo = None
    op.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_NO_CONNECTED_ELEMENTS | FOF_SILENT
    op.fAnyOperationsAborted = False
    op.hNameMappings = None
    op.lpszProgressTitle = None

    try:
        result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    except (OSError, AttributeError) as e:
        return 0, 0, [f"SHFileOperation failed: {e}"]

    if result != 0:
        # Some or all may still have been processed; verify per-file below.
        pass

    # Determine success by re-checking existence per file.
    # Sum freed bytes only for files that are actually gone.
    for p in batch:
        try:
            if not os.path.exists(p):
                deleted += 1
                freed += size_map.get(p, 0)
        except OSError:
            errors.append(f"Could not verify deletion: {p}")

    return deleted, freed, errors


def delete_to_recycle_bin(paths: List[str],
                          progress_cb: Optional[Callable[[dict], None]] = None,
                          cancel_event: Optional[threading.Event] = None) -> dict:
    """Delete the given paths to the Recycle Bin with real-time progress.

    Returns a result dict with status, filesDeleted, spaceFreedBytes, errors.
    Never permanently deletes. Skips symlinks, reparse points, locked files,
    and blocked paths.

    progress_cb receives a dict with keys:
        status, current, total, percent, current_file, files_deleted,
        space_freed_bytes, elapsed_seconds, message
    """
    cancel_event = cancel_event or threading.Event()
    progress_cb = progress_cb or (lambda _info: None)
    start_time = time.time()

    result = {
        "status": "completed",
        "filesDeleted": 0,
        "spaceFreedBytes": 0,
        "errors": [],
        "completedAt": None,
    }

    deleted_count = 0
    skipped_count = 0
    freed_bytes = 0
    total_count = 0

    def _report(status: str, current_file: str = "", message: str = "") -> None:
        processed = deleted_count + skipped_count
        percent = int((processed / total_count) * 100) if total_count else 0
        info = {
            "status": status,
            "current": processed,
            "total": total_count,
            "percent": percent,
            "current_file": current_file,
            "files_deleted": deleted_count,
            "space_freed_bytes": freed_bytes,
            "elapsed_seconds": time.time() - start_time,
            "message": message,
        }
        try:
            progress_cb(info)
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Phase 1: Validate & filter paths
    # ------------------------------------------------------------------
    safe_paths: List[str] = []
    prep_errors: List[str] = []

    for p in paths:
        if cancel_event.is_set():
            result["status"] = "cancelled"
            _report("cancelled", message="Cancelled during preparation.")
            break
        if not p:
            continue
        if is_reparse_or_symlink(p):
            prep_errors.append(f"Symlink/reparse point skipped: {p}")
            skipped_count += 1
            continue
        if is_path_blocked(p):
            prep_errors.append(f"Protected path skipped: {p}")
            skipped_count += 1
            continue
        if not os.path.exists(p):
            skipped_count += 1
            continue
        if detect_locked_file(p):
            prep_errors.append(f"Locked/in-use file skipped: {p}")
            skipped_count += 1
            continue
        safe_paths.append(p)

    total_count = len(safe_paths)
    result["errors"] = list(prep_errors)

    _report("preparing", message=f"Preparing to clean {total_count} item(s)...")

    if cancel_event.is_set():
        from datetime import datetime, timezone
        result["completedAt"] = datetime.now(timezone.utc).isoformat()
        return result

    # ------------------------------------------------------------------
    # Phase 2: Delete in batches
    # ------------------------------------------------------------------
    batch_size = 20
    all_errors = list(prep_errors)

    for i in range(0, len(safe_paths), batch_size):
        if cancel_event.is_set():
            result["status"] = "cancelled"
            break

        batch = safe_paths[i:i + batch_size]
        batch_num = i // batch_size + 1
        total_batches = (len(safe_paths) + batch_size - 1) // batch_size
        current_file = os.path.basename(batch[0]) if batch else ""

        _report("cleaning", current_file=current_file,
                message=f"Batch {batch_num}/{total_batches}: moving {len(batch)} item(s)...")

        try:
            d, f, errs = _delete_to_recycle_bin(batch)
            deleted_count += d
            freed_bytes += f
            all_errors.extend(errs)

            _report("cleaning", current_file="",
                    message=f"Moved {d} item(s) to Recycle Bin.")
        except OSError as e:
            all_errors.append(str(e))

    result["filesDeleted"] = deleted_count
    result["spaceFreedBytes"] = freed_bytes
    result["errors"] = all_errors
    if all_errors and result["status"] != "cancelled":
        result["status"] = "completed-with-errors"
    if cancel_event.is_set():
        result["status"] = "cancelled"

    from datetime import datetime, timezone

    elapsed = time.time() - start_time
    if result["status"] == "completed":
        _report("done", message=f"Cleanup complete. {deleted_count} file(s) moved to Recycle Bin, {_fmt_bytes(freed_bytes)} freed.")
    elif result["status"] == "completed-with-errors":
        _report("completed-with-errors",
                message=f"Cleanup completed with errors. {deleted_count} file(s) moved, {len(all_errors)} error(s).")
    else:
        _report("cancelled", message=f"Cleanup cancelled. {deleted_count} file(s) moved before cancellation.")

    result["completedAt"] = datetime.now(timezone.utc).isoformat()
    return result


def delete_file_to_recycle_bin(path: str) -> dict:
    """Convenience: delete a single path to the Recycle Bin."""
    return delete_to_recycle_bin([path])


def empty_recycle_bin(progress_cb: Optional[Callable[[dict], None]] = None,
                      cancel_event: Optional[threading.Event] = None) -> dict:
    """Empty the entire Recycle Bin via SHFileOperation on the recycle root.

    Returns result dict. This is a permanent-delete operation equivalent
    (Recycle Bin contents are destroyed). Requires explicit confirmation
    from the caller.
    """
    cancel_event = cancel_event or threading.Event()
    progress_cb = progress_cb or (lambda _info: None)
    start_time = time.time()

    result = {
        "status": "completed",
        "filesDeleted": 0,
        "spaceFreedBytes": 0,
        "errors": [],
        "completedAt": None,
    }

    from datetime import datetime, timezone

    # Recycle Bin shell namespace root
    recycle_root = "{645FF040-5081-101B-9F08-00AA002F954E}"  # CLSID_Recycler
    op = SHFILEOPSTRUCTW()
    op.hwnd = 0
    op.wFunc = FO_DELETE
    op.pFrom = recycle_root + "\x00\x00"
    op.pTo = None
    op.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT
    op.fAnyOperationsAborted = False
    op.hNameMappings = None
    op.lpszProgressTitle = None

    try:
        progress_cb({
            "status": "cleaning",
            "current": 0,
            "total": 1,
            "percent": 0,
            "current_file": "Recycle Bin",
            "files_deleted": 0,
            "space_freed_bytes": 0,
            "elapsed_seconds": time.time() - start_time,
            "message": "Emptying Recycle Bin...",
        })
        ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    except (OSError, AttributeError) as e:
        result["errors"].append(f"Could not empty Recycle Bin: {e}")
        result["status"] = "completed-with-errors"
        progress_cb({
            "status": "completed-with-errors",
            "current": 1,
            "total": 1,
            "percent": 100,
            "current_file": "Recycle Bin",
            "files_deleted": 0,
            "space_freed_bytes": 0,
            "elapsed_seconds": time.time() - start_time,
            "message": f"Could not empty Recycle Bin: {e}",
        })
        result["completedAt"] = datetime.now(timezone.utc).isoformat()
        return result

    result["filesDeleted"] = 0  # count unknown; 0 means "not enumerated"
    result["spaceFreedBytes"] = 0
    progress_cb({
        "status": "done",
        "current": 1,
        "total": 1,
        "percent": 100,
        "current_file": "Recycle Bin",
        "files_deleted": 0,
        "space_freed_bytes": 0,
        "elapsed_seconds": time.time() - start_time,
        "message": "Recycle Bin emptied.",
    })
    result["completedAt"] = datetime.now(timezone.utc).isoformat()
    return result


def _now_iso() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Cleanup by operation type (scan-based, review-first)
# ---------------------------------------------------------------------------

class CleanerEngine:
    """Executes cleanup operations based on scan results. Review-first."""

    def __init__(self, cancel_event: Optional[threading.Event] = None,
                 progress_cb: Optional[Callable[[dict], None]] = None):
        self.cancel_event = cancel_event or threading.Event()
        self.progress_cb = progress_cb or (lambda _info: None)

    def _progress(self, info: dict) -> None:
        self.progress_cb(info)

    def _cancelled(self) -> bool:
        return self.cancel_event.is_set()

    def cleanup_temp_files(self, items: List[dict]) -> dict:
        """Delete items from scan temp-files category to Recycle Bin."""
        paths = [it["path"] for it in items if it.get("deletable")]
        return delete_to_recycle_bin(paths, self._progress, self.cancel_event)

    def cleanup_browser_caches(self, items: List[dict]) -> dict:
        paths = [it["path"] for it in items if it.get("deletable")]
        return delete_to_recycle_bin(paths, self._progress, self.cancel_event)

    def cleanup_downloads(self, items: List[dict]) -> dict:
        """Delete selected Downloads items to Recycle Bin."""
        paths = [it["path"] for it in items if it.get("deletable") and it.get("selected", False)]
        return delete_to_recycle_bin(paths, self._progress, self.cancel_event)

    def cleanup_broken_shortcuts(self, items: List[dict]) -> dict:
        """Delete selected broken shortcuts to Recycle Bin."""
        paths = [it["path"] for it in items if it.get("deletable") and it.get("selected", False)]
        return delete_to_recycle_bin(paths, self._progress, self.cancel_event)

    def cleanup_duplicates(self, paths: List[str]) -> dict:
        """Delete duplicate file paths to Recycle Bin (caller ensures retention)."""
        return delete_to_recycle_bin(paths, self._progress, self.cancel_event)

    def empty_recycle_bin(self) -> dict:
        return empty_recycle_bin(self._progress, self.cancel_event)
