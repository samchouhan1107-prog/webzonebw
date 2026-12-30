"""Read-only duplicate file finder for a user-selected folder."""

from __future__ import annotations

import threading
import tkinter as tk
from tkinter import ttk, filedialog

from core import scanner as scanmod
from core.db import record_scan
from ui.widgets import ProgressDialog, ResultDialog, themed_button


class DuplicatesView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.root_path = ""
        self.result = None
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Duplicate Files", bg=self.palette["bg"], fg=self.palette["text"],
                 font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Read-only scan of a folder you choose. Nothing is deleted.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        controls = tk.Frame(self.frame, bg=self.palette["bg"])
        controls.pack(fill="x", padx=24, pady=(12, 0))
        self.choose_btn = themed_button(controls, "Choose Folder", self._choose_folder,
                                        style="outline", palette=self.palette)
        self.choose_btn.pack(side="left")
        self.scan_btn = themed_button(controls, "Scan for Duplicates", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left", padx=(8, 0))
        self.scan_btn.configure(state="disabled")
        self.path_lbl = tk.Label(controls, text="No folder selected", bg=self.palette["bg"],
                                 fg=self.palette["text_muted"], font=("Segoe UI", 9),
                                 wraplength=600, justify="left")
        self.path_lbl.pack(side="left", padx=12)

        self.summary_lbl = tk.Label(self.frame, text="", bg=self.palette["bg"],
                                    fg=self.palette["text_secondary"], font=("Segoe UI", 10))
        self.summary_lbl.pack(anchor="w", padx=24, pady=(12, 4))
        table = tk.Frame(self.frame, bg=self.palette["bg"])
        table.pack(fill="both", expand=True, padx=24, pady=(4, 16))
        self.tree = ttk.Treeview(table, columns=("count", "size", "recoverable", "keep", "duplicates"),
                                 show="headings")
        for key, label, width in (
            ("count", "Copies", 70), ("size", "Each Size", 110),
            ("recoverable", "Duplicate Bytes", 130), ("keep", "Keep This Copy", 280),
            ("duplicates", "Duplicate Copies", 280),
        ):
            self.tree.heading(key, text=label)
            self.tree.column(key, width=width, anchor="w")
        self.tree.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(table, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=scroll.set)
        scroll.pack(side="right", fill="y")

    def _choose_folder(self):
        selected = filedialog.askdirectory(parent=self.frame.winfo_toplevel(), mustexist=True,
                                           title="Choose a folder for duplicate scan")
        if selected:
            self.root_path = selected
            self.path_lbl.configure(text=selected)
            self.scan_btn.configure(state="normal")

    def _start_scan(self):
        if not self.root_path:
            return
        self.scan_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.summary_lbl.configure(text="")
        cancel_event = threading.Event()
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Finding duplicate files...", palette=self.palette)
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                result = engine.find_duplicate_files(self.root_path)
                self.frame.after(0, lambda: self._done(result, dlg))
            except Exception as exc:
                self.frame.after(0, lambda: self._error(str(exc), dlg))

        threading.Thread(target=worker, daemon=True).start()

    def _done(self, result, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.result = result
        groups = result.get("groups", [])
        for index, group in enumerate(groups):
            duplicates = group.get("duplicatePaths", [])
            self.tree.insert("", "end", iid=str(index), values=(
                group.get("fileCount", 0), self._fmt_bytes(group.get("fileSize", 0)),
                self._fmt_bytes(group.get("bytesRecoverable", 0)), group.get("keepPath", ""),
                "\n".join(duplicates),
            ))
        self.summary_lbl.configure(
            text=f"Scanned {result.get('filesScanned', 0)} files · {len(groups)} duplicate group(s) · "
                 f"{self._fmt_bytes(result.get('bytesRecoverable', 0))} duplicate data found (read-only)."
        )
        try:
            record_scan(
                scan_id=f"DUP-{__import__('uuid').uuid4().hex[:12]}",
                scan_type="duplicates", status=result.get("status", "completed"),
                files_found=result.get("filesScanned", 0),
                space_recoverable_bytes=result.get("bytesRecoverable", 0),
                categories={"groups": groups, "errors": result.get("errors", [])},
            )
        except Exception as exc:
            self.summary_lbl.configure(text=self.summary_lbl.cget("text") + f" History save failed: {exc}")
        if result.get("errors"):
            ResultDialog(self.frame.winfo_toplevel(), "Some Files Were Skipped",
                         f"{len(result['errors'])} folders or files could not be read. Other results are listed.",
                         palette=self.palette)

    def _error(self, message, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Duplicate Scan Failed", message, palette=self.palette)

    @staticmethod
    def _fmt_bytes(value):
        size = max(0, int(value or 0))
        for unit in ("B", "KB", "MB", "GB", "TB"):
            if size < 1024:
                return f"{size} B" if unit == "B" else f"{size:.2f} {unit}"
            size /= 1024
        return f"{size:.2f} PB"

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
