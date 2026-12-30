"""Read-only local scan, cleanup and diagnostic history."""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk, messagebox

from core import db


class HistoryView:
    def __init__(self, parent, palette, app):
        self.palette = palette
        self.frame = tk.Frame(parent, bg=palette["bg"])
        top = tk.Frame(self.frame, bg=palette["bg"], padx=24, pady=18)
        top.pack(fill="x")
        tk.Label(top, text="Local Activity History", bg=palette["bg"], fg=palette["text"],
                 font=("Segoe UI", 18, "bold")).pack(side="left")
        tk.Button(top, text="Refresh", command=self.refresh, padx=12).pack(side="right")
        tk.Label(self.frame, text="Scan, cleanup and diagnostic records stored on this Windows account.",
                 bg=palette["bg"], fg=palette["text_secondary"]).pack(anchor="w", padx=24, pady=(0, 12))
        columns = ("time", "type", "status", "items", "bytes", "detail")
        self.tree = ttk.Treeview(self.frame, columns=columns, show="headings", height=18)
        for col, label, width in (("time", "Time (UTC)", 180), ("type", "Activity", 145),
                                  ("status", "Status", 120), ("items", "Items", 85),
                                  ("bytes", "Bytes", 120), ("detail", "Details", 380)):
            self.tree.heading(col, text=label)
            self.tree.column(col, width=width, anchor="w")
        self.tree.pack(fill="both", expand=True, padx=24, pady=(0, 24))
        self.refresh()

    def refresh(self):
        try:
            records = []
            for row in db.get_scan_history(100):
                records.append((row.get("completed_at") or row.get("started_at", ""), "Scan",
                                row.get("status", "unknown"), row.get("files_found", 0),
                                row.get("space_recoverable_bytes", 0), row.get("scan_type", "")))
            for row in db.get_cleanup_history(100):
                records.append((row.get("completed_at") or row.get("started_at", ""), "Cleanup",
                                row.get("status", "unknown"), row.get("files_deleted", 0),
                                row.get("space_moved_to_recycle_bin_bytes", 0),
                                f"{row.get('operation_type', '')}; bytes moved to Recycle Bin"))
            for row in db.get_diagnostic_history(100):
                records.append((row.get("completed_at", ""), "Diagnostic", row.get("status", "unknown"),
                                row.get("return_code", "—"), 0,
                                row.get("command") or row.get("action_id", "")))
        except Exception as exc:
            messagebox.showerror("Activity history", f"Could not load local history: {exc}", parent=self.frame)
            return
        for item in self.tree.get_children(""):
            self.tree.delete(item)
        for record in sorted(records, key=lambda item: item[0], reverse=True):
            self.tree.insert("", "end", values=record)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])

    def destroy(self):
        self.frame.pack_forget()
