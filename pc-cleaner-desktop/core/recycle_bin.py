"""Read-only aggregate Recycle Bin measurements via the Windows Shell API."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import os
from typing import Any, Callable, Optional


class SHQUERYRBINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", ctypes.wintypes.DWORD),
        ("i64Size", ctypes.c_longlong),
        ("i64NumItems", ctypes.c_longlong),
    ]


def query_recycle_bin(shell_query: Optional[Callable[..., int]] = None) -> dict[str, Any]:
    """Return aggregate item count and bytes across local volumes.

    This API only reports totals. It does not enumerate, move, or delete items.
    ``shell_query`` is injectable so tests never call the real Windows Shell.
    """
    if shell_query is None:
        if os.name != "nt":
            return {"status": "unavailable", "items": None, "sizeBytes": None,
                    "error": "Recycle Bin analysis is available only on Windows."}
        try:
            shell_query = ctypes.windll.shell32.SHQueryRecycleBinW
        except (AttributeError, OSError) as exc:
            return {"status": "unavailable", "items": None, "sizeBytes": None,
                    "error": f"Windows Shell query is unavailable: {exc}"}

    info = SHQUERYRBINFO()
    info.cbSize = ctypes.sizeof(SHQUERYRBINFO)
    try:
        result = int(shell_query(None, ctypes.byref(info)))
    except (OSError, TypeError, ValueError) as exc:
        return {"status": "error", "items": None, "sizeBytes": None,
                "error": f"Could not read Recycle Bin totals: {exc}"}

    if result != 0:
        return {"status": "error", "items": None, "sizeBytes": None,
                "error": f"Windows Shell returned error 0x{result & 0xFFFFFFFF:08X}."}

    return {
        "status": "available",
        "items": max(0, int(info.i64NumItems)),
        "sizeBytes": max(0, int(info.i64Size)),
        "error": None,
    }
