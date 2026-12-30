"""
WEBZONEBW PC Cleaner — Desktop UI: Downloads Cleaner
====================================================
Scan Downloads folder. Display file names, sizes and dates.
Individual selection. Recycle Bin deletion by default.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
from datetime import datetime
import threading

from core import scanner as scanmod
from ui.widgets import ResultDialog, ProgressDialog, themed_button


class DownloadsView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.files = []
        self.selected = set()
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Downloads Cleaner", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Inspect Downloads sizes and dates. Personal files are scan-only and will not be deleted.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        self.scan_btn = themed_button(ctrl, "Scan Downloads", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")
        self.del_btn = themed_button(ctrl, "Downloads are scan-only", self._delete_selected,
                                     style="outline", palette=self.palette)
        self.del_btn.pack(side="left", padx=(10, 0))
        self.del_btn.configure(state="disabled")

        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("select", "name", "size", "date")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        self.tree.heading("select", text="✓")
        self.tree.heading("name", text="Name")
        self.tree.heading("size", text="Size")
        self.tree.heading("date", text="Date Modified")
        self.tree.column("select", width=40, anchor="center")
        self.tree.column("name", width=260)
        self.tree.column("size", width=100)
        self.tree.column("date", width=160)
        self.tree.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(table_frame, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscroll=scroll.set)
        scroll.pack(side="right", fill="y")
        self.tree.bind("<Button-1>", self._on_click)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)

        self.status_lbl = tk.Label(self.frame, text="", bg=self.palette["bg"],
                                   fg=self.palette["text_muted"], font=("Segoe UI", 9))
        self.status_lbl.pack(anchor="w", padx=24, pady=(0, 10))

    def _start_scan(self):
        self.scan_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.files = []
        self.selected = set()
        self.del_btn.configure(state="disabled")
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning Downloads...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                files = engine.scan_downloads()
                self.frame.after(0, lambda: self._done(files, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        import threading
        threading.Thread(target=worker, daemon=True).start()

    def _done(self, files, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.files = files
        self._populate(files)
        self.status_lbl.configure(text=f"{len(files)} item(s) in Downloads.")

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _populate(self, files):
        for f in files:
            fpath = f.get("path", "")
            date = datetime.fromtimestamp(f.get("modified", 0)).strftime("%Y-%m-%d %H:%M") if f.get("modified") else ""
            tags = ("selected",) if fpath in self.selected else ()
            self.tree.insert("", "end", iid=fpath, values=(
                "✓" if fpath in self.selected else "",
                f.get("name", ""),
                self._fmt_bytes(f.get("size", 0)),
                date,
            ), tags=tags)
        self.tree.tag_configure("selected", background=self.palette["surface_hover"])

    def _on_click(self, event):
        region = self.tree.identify_region(event.x, event.y)
        if region != "cell":
            return
        col = self.tree.identify_column(event.x)
        item = self.tree.identify_row(event.y)
        if not item:
            return
        if col == "#1":  # select column
            if item in self.selected:
                self.selected.discard(item)
            else:
                self.selected.add(item)
            self._refresh_row(item)
            self._update_del_btn()
            return

    def _on_select(self, _event):
        self._update_del_btn()

    def _refresh_row(self, item):
        vals = self.tree.item(item, "values")
        tags = ("selected",) if item in self.selected else ()
        self.tree.item(item, values=vals, tags=tags)

    def _update_del_btn(self):
        self.del_btn.configure(state="disabled")

    def _fmt_bytes(self, b):
        try:
            b = int(b)
        except (TypeError, ValueError):
            return "0 B"
        for unit in ["B", "KB", "MB", "GB", "TB"]:
            if b < 1024:
                return f"{b:.0f} {unit}" if unit == "B" else f"{b:.2f} {unit}"
            b /= 1024
        return f"{b:.2f} PB"

    def _delete_selected(self):
        ResultDialog(
            self.frame.winfo_toplevel(), "Downloads are scan-only",
            "PC Cleaner reports file names, dates, and sizes here. It will not delete personal Downloads files.",
            palette=self.palette,
        )

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
