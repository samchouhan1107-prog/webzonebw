"""
WEBZONEBW PC Cleaner — Desktop Local Database (SQLite)
======================================================
Local-only storage for:
  - user settings (theme, DPI, preferences)
  - scan history
  - cleanup history
  - registry backups (key, previous value, timestamp) for restore

No cloud, no network, no personal information beyond what is already
on the local machine. All data stays on the user's PC.
"""

from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# Database location: %LOCALAPPDATA%\WebZoneBW\PC Cleaner\pc_cleaner.db
# ---------------------------------------------------------------------------


def _app_data_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home())
    d = Path(base) / "WebZoneBW" / "PC Cleaner"
    d.mkdir(parents=True, exist_ok=True)
    return d


DB_PATH = _app_data_dir() / "pc_cleaner.db"

_SETTINGS_DEFAULTS: Dict[str, Any] = {
    "theme": "system",          # dark | light | system
    "dpi_aware": "true",        # true | false
    "recycle_bin_default": "true",
    "skip_locked_files": "true",
    "exclude_system_dirs": "true",
    "large_file_min_size_mb": "100",
    "deep_clean_temp": "true",
    "deep_clean_logs": "true",
    "deep_clean_cache": "true",
    "deep_clean_error_reports": "true",
    "deep_clean_memory_dumps": "true",
}


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    """Create all tables if they don't exist. Safe to call repeatedly."""
    conn = _connect()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scan_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id TEXT NOT NULL UNIQUE,
                scan_type TEXT NOT NULL,
                status TEXT NOT NULL,
                files_found INTEGER DEFAULT 0,
                space_recoverable_bytes INTEGER DEFAULT 0,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                categories TEXT  -- JSON
            );

            CREATE TABLE IF NOT EXISTS cleanup_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cleanup_id TEXT NOT NULL UNIQUE,
                operation_type TEXT NOT NULL,
                status TEXT NOT NULL,
                files_deleted INTEGER DEFAULT 0,
                space_freed_bytes INTEGER DEFAULT 0,
                space_moved_to_recycle_bin_bytes INTEGER DEFAULT 0,
                errors_count INTEGER DEFAULT 0,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                details TEXT  -- JSON
            );

            CREATE TABLE IF NOT EXISTS registry_backups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                backup_id TEXT NOT NULL UNIQUE,
                hive TEXT NOT NULL,
                key_path TEXT NOT NULL,
                value_name TEXT,
                previous_value TEXT,
                value_type TEXT,
                backed_up_at TEXT NOT NULL,
                restored_at TEXT
            );

            CREATE TABLE IF NOT EXISTS diagnostic_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action_id TEXT NOT NULL,
                status TEXT NOT NULL,
                command TEXT,
                return_code INTEGER,
                requires_admin INTEGER DEFAULT 0,
                started_at TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                result_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS resolution_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                diagnostic_id TEXT NOT NULL,
                issue_status TEXT NOT NULL,
                occurred_at TEXT NOT NULL,
                record_json TEXT NOT NULL
            );
            """
        )
        # Upgrade databases created by earlier app builds without discarding
        # local cleanup history.
        columns = {row[1] for row in conn.execute("PRAGMA table_info(cleanup_history)")}
        if "space_moved_to_recycle_bin_bytes" not in columns:
            conn.execute(
                "ALTER TABLE cleanup_history ADD COLUMN space_moved_to_recycle_bin_bytes INTEGER DEFAULT 0"
            )
        # Insert default settings (idempotent)
        now = _now_iso()
        for key, default_value in _SETTINGS_DEFAULTS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, str(default_value), now),
            )
        conn.commit()
    finally:
        conn.close()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------


def get_setting(key: str, default: Optional[str] = None) -> Optional[str]:
    conn = _connect()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return row["value"] if row else default
    finally:
        conn.close()


def set_setting(key: str, value: str) -> None:
    conn = _connect()
    try:
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            (key, value, _now_iso()),
        )
        conn.commit()
    finally:
        conn.close()


def get_all_settings() -> Dict[str, str]:
    conn = _connect()
    try:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        return {row["key"]: row["value"] for row in rows}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Scan history
# ---------------------------------------------------------------------------


def record_scan(
    scan_id: str,
    scan_type: str,
    status: str,
    files_found: int,
    space_recoverable_bytes: int,
    categories: Optional[Dict[str, Any]] = None,
) -> None:
    conn = _connect()
    try:
        conn.execute(
            "INSERT INTO scan_history "
            "(scan_id, scan_type, status, files_found, space_recoverable_bytes, started_at, completed_at, categories) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                scan_id,
                scan_type,
                status,
                files_found,
                space_recoverable_bytes,
                _now_iso(),
                _now_iso(),
                json.dumps(categories or {}),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_scan_history(limit: int = 50) -> List[Dict[str, Any]]:
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM scan_history ORDER BY started_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Cleanup history
# ---------------------------------------------------------------------------


def record_cleanup(
    cleanup_id: str,
    operation_type: str,
    status: str,
    files_deleted: int,
    space_freed_bytes: int,
    errors_count: int,
    details: Optional[Dict[str, Any]] = None,
    space_moved_bytes: int = 0,
) -> None:
    conn = _connect()
    try:
        conn.execute(
            "INSERT INTO cleanup_history "
            "(cleanup_id, operation_type, status, files_deleted, space_freed_bytes, "
            "space_moved_to_recycle_bin_bytes, errors_count, started_at, completed_at, details) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                cleanup_id,
                operation_type,
                status,
                files_deleted,
                space_freed_bytes,
                space_moved_bytes,
                errors_count,
                _now_iso(),
                _now_iso(),
                json.dumps(details or {}),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_cleanup_history(limit: int = 50) -> List[Dict[str, Any]]:
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM cleanup_history ORDER BY started_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def record_diagnostic(action_id: str, result: Dict[str, Any]) -> None:
    conn = _connect()
    try:
        now = _now_iso()
        conn.execute(
            "INSERT INTO diagnostic_history "
            "(action_id, status, command, return_code, requires_admin, started_at, completed_at, result_json) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (action_id, result.get("status", "unknown"), result.get("command", ""),
             result.get("returnCode"), int(bool(result.get("requiresAdmin"))), now, now,
             json.dumps(result)),
        )
        conn.commit()
    finally:
        conn.close()


def get_diagnostic_history(limit: int = 50) -> List[Dict[str, Any]]:
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM diagnostic_history ORDER BY started_at DESC LIMIT ?", (limit,)
        ).fetchall()
        result = []
        for row in rows:
            item = dict(row)
            try:
                item["result"] = json.loads(item.pop("result_json"))
            except (TypeError, json.JSONDecodeError):
                item["result"] = {}
            result.append(item)
        return result
    finally:
        conn.close()


def record_resolution(record: Dict[str, Any]) -> None:
    """Persist a diagnosis or repair event with its evidence as local JSON."""
    diagnostic_id = str(record.get("diagnostic_id") or record.get("diagnosticId") or "")
    if not diagnostic_id:
        raise ValueError("Resolution history requires a diagnostic ID")
    status = str(record.get("issue_status") or record.get("issueStatus") or "INCONCLUSIVE")
    conn = _connect()
    try:
        conn.execute(
            "INSERT INTO resolution_history (diagnostic_id, issue_status, occurred_at, record_json) VALUES (?, ?, ?, ?)",
            (diagnostic_id, status, _now_iso(), json.dumps(record, ensure_ascii=False)),
        )
        conn.commit()
    finally:
        conn.close()


def get_resolution_history(limit: int = 100) -> List[Dict[str, Any]]:
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM resolution_history ORDER BY occurred_at DESC LIMIT ?", (limit,)
        ).fetchall()
        result = []
        for row in rows:
            item = dict(row)
            try:
                item["record"] = json.loads(item.pop("record_json"))
            except (TypeError, json.JSONDecodeError):
                item["record"] = {}
            result.append(item)
        return result
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Registry backups
# ---------------------------------------------------------------------------


def add_registry_backup(
    backup_id: str,
    hive: str,
    key_path: str,
    value_name: Optional[str],
    previous_value: Optional[str],
    value_type: Optional[str],
) -> None:
    conn = _connect()
    try:
        conn.execute(
            "INSERT INTO registry_backups "
            "(backup_id, hive, key_path, value_name, previous_value, value_type, backed_up_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                backup_id,
                hive,
                key_path,
                value_name,
                previous_value,
                value_type,
                _now_iso(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_registry_backups() -> List[Dict[str, Any]]:
    conn = _connect()
    try:
        rows = conn.execute(
            "SELECT * FROM registry_backups WHERE restored_at IS NULL ORDER BY backed_up_at DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def mark_registry_restored(backup_id: str) -> None:
    conn = _connect()
    try:
        conn.execute(
            "UPDATE registry_backups SET restored_at = ? WHERE backup_id = ?",
            (_now_iso(), backup_id),
        )
        conn.commit()
    finally:
        conn.close()


def get_registry_backup(backup_id: str) -> Optional[Dict[str, Any]]:
    conn = _connect()
    try:
        row = conn.execute(
            "SELECT * FROM registry_backups WHERE backup_id = ?", (backup_id,)
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()
