"""
WEBZONEBW PC Cleaner — Shortcut (.lnk) helpers
==============================================
Read-only parsing of Windows shell link files (.lnk) to detect broken
shortcuts and report their targets. Uses the Windows Shell link binary
format parsed with the standard library only (no pywin32 dependency).

Supports:
  - Reading the target path from a .lnk file
  - Detecting whether the target exists (broken shortcut)
  - Safely enumerating shortcuts in common locations (Start Menu, Desktop)
  - Never modifying or deleting without explicit user confirmation
"""

from __future__ import annotations

import os
import struct
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional


@dataclass
class ShortcutInfo:
    path: str            # full path to the .lnk file
    name: str            # display name
    target: Optional[str]  # resolved target path (None if unreadable)
    arguments: Optional[str]
    working_dir: Optional[str]
    broken: bool         # True if target doesn't exist or can't be resolved
    icon_location: Optional[str]


# Shell Link header flags
HAS_LINK_TARGET_ID_LIST = 0x00000001
HAS_LINK_INFO = 0x00000002
HAS_NAME = 0x00000004
HAS_RELATIVE_PATH = 0x00000008
HAS_WORKING_DIR = 0x00000010
HAS_ARGUMENTS = 0x00000020
HAS_ICON_LOCATION = 0x00000040
HAS_EXP_STRING = 0x00000200  # environment variable data block


def _read_string(buffer: bytes, offset: int) -> tuple[Optional[str], int]:
    """Read a null-terminated (or length-prefixed) shell-link string.
    Shell links store strings either as 16-bit length + UTF-16LE chars,
    or as null-terminated UTF-16LE when length is 0xFFFF. Returns (string, new_offset).
    """
    if offset + 2 > len(buffer):
        return None, offset
    (length,) = struct.unpack_from("<H", buffer, offset)
    offset += 2
    if length == 0xFFFF or length == 0:
        # null-terminated
        end = buffer.find(b"\x00\x00", offset)
        if end == -1:
            raw = buffer[offset:]
            return None, len(buffer)
        raw = buffer[offset:end]
        offset = end + 2
    else:
        end = offset + length * 2
        if end > len(buffer):
            end = len(buffer)
        raw = buffer[offset:end]
        offset = end
    try:
        return raw.decode("utf-16-le", errors="replace"), offset
    except Exception:
        return None, offset


def parse_lnk(file_path: str) -> ShortcutInfo:
    """Parse a .lnk shell link file and return a ShortcutInfo."""
    name = os.path.basename(file_path)
    try:
        with open(file_path, "rb") as f:
            buffer = f.read()
    except OSError:
        return ShortcutInfo(
            path=file_path,
            name=name,
            target=None,
            arguments=None,
            working_dir=None,
            broken=True,
            icon_location=None,
        )

    if len(buffer) < 76 or buffer[0:4] != b"L\x00\x00\x00":
        return ShortcutInfo(
            path=file_path,
            name=name,
            target=None,
            arguments=None,
            working_dir=None,
            broken=True,
            icon_location=None,
        )

    try:
        (link_flags,) = struct.unpack_from("<I", buffer, 0x14)
        offset = 0x4C  # end of header (shell link header is 76 bytes)

        # Skip link target ID list if present
        if link_flags & HAS_LINK_TARGET_ID_LIST:
            (id_list_size,) = struct.unpack_from("<H", buffer, offset)
            offset += 2 + id_list_size

        link_info_offset = 0
        if link_flags & HAS_LINK_INFO:
            (link_info_offset,) = struct.unpack_from("<I", buffer, offset)
            offset += 4

        target = None
        arguments = None
        working_dir = None
        icon_location = None

        # Optional string fields appear at fixed offsets after link info
        str_offset = 0x4C
        if link_flags & HAS_LINK_TARGET_ID_LIST:
            (id_list_size,) = struct.unpack_from("<H", buffer, str_offset)
            str_offset += 2 + id_list_size
        if link_flags & HAS_LINK_INFO:
            str_offset += 4  # skip link info size (already read offset)

        # Read name
        if link_flags & HAS_NAME:
            name_s, str_offset = _read_string(buffer, str_offset)
            if name_s:
                name = name_s

        # Relative path
        rel_path = None
        if link_flags & HAS_RELATIVE_PATH:
            rel_path, str_offset = _read_string(buffer, str_offset)

        # Working dir
        if link_flags & HAS_WORKING_DIR:
            working_dir, str_offset = _read_string(buffer, str_offset)

        # Arguments
        if link_flags & HAS_ARGUMENTS:
            arguments, str_offset = _read_string(buffer, str_offset)

        # Icon location
        if link_flags & HAS_ICON_LOCATION:
            icon_location, str_offset = _read_string(buffer, str_offset)

        # Exp string / environment variable target
        exp_target = None
        if link_flags & HAS_EXP_STRING:
            exp_target, _ = _read_string(buffer, str_offset)

        # Determine the primary target path. Prefer LinkInfo LocalBasePath/CommonPath
        # fallback to exp target / relative path.
        if link_info_offset:
            try:
                (li_size,) = struct.unpack_from("<I", buffer, link_info_offset)
                (li_flags,) = struct.unpack_from("<I", buffer, link_info_offset + 4)
                (offset_local_base,) = struct.unpack_from("<I", buffer, link_info_offset + 8)
                (offset_common_path,) = struct.unpack_from("<I", buffer, link_info_offset + 12)
                base = link_info_offset
                if offset_local_base and offset_local_base < li_size:
                    cand, _ = _read_string(buffer, base + offset_local_base)
                    if cand:
                        target = cand
                if not target and offset_common_path and offset_common_path < li_size:
                    cand, _ = _read_string(buffer, base + offset_common_path)
                    if cand:
                        target = cand
            except (struct.error, IndexError):
                pass

        if not target:
            target = exp_target or rel_path

        broken = True
        if target:
            # Expand environment variables
            expanded = os.path.expandvars(target)
            if os.path.exists(expanded):
                broken = False
            elif os.path.exists(target):
                broken = False
        elif exp_target:
            expanded = os.path.expandvars(exp_target)
            if os.path.exists(expanded):
                target = expanded
                broken = False

        return ShortcutInfo(
            path=file_path,
            name=name,
            target=target,
            arguments=arguments,
            working_dir=working_dir,
            broken=broken,
            icon_location=icon_location,
        )
    except (OSError, struct.error, ValueError):
        return ShortcutInfo(
            path=file_path,
            name=name,
            target=None,
            arguments=None,
            working_dir=None,
            broken=True,
            icon_location=None,
        )


def find_shortcuts(search_dirs: List[str]) -> List[ShortcutInfo]:
    """Enumerate .lnk files under the given directories (non-recursive depth-limited)."""
    results: List[ShortcutInfo] = []
    for d in search_dirs:
        if not os.path.isdir(d):
            continue
        try:
            for entry in os.listdir(d):
                full = os.path.join(d, entry)
                if entry.lower().endswith(".lnk") and os.path.isfile(full):
                    results.append(parse_lnk(full))
        except OSError:
            continue
    return results


def default_shortcut_locations() -> List[str]:
    """Common user shortcut locations that are safe to inspect."""
    locs = []
    user_profile = os.environ.get("USERPROFILE", "")
    if user_profile:
        locs.append(os.path.join(user_profile, "Desktop"))
        locs.append(
            os.path.join(
                user_profile,
                "AppData",
                "Roaming",
                "Microsoft",
                "Windows",
                "Start Menu",
                "Programs",
            )
        )
        locs.append(
            os.path.join(
                user_profile,
                "AppData",
                "Roaming",
                "Microsoft",
                "Internet Explorer",
                "Quick Launch",
            )
        )
    # All-users start menu (read-only inspection)
    prog_data = os.environ.get("PROGRAMDATA", r"C:\ProgramData")
    locs.append(
        os.path.join(
            prog_data,
            "Microsoft",
            "Windows",
            "Start Menu",
            "Programs",
        )
    )
    return locs
