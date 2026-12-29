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
from core import cleaner as cleanmod
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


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
        tk.Label(top, text="Scan your Downloads folder. Select individual files to move to the Recycle Bin.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        self.scan_btn = themed_button(ctrl, "Scan Downloads", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")
        self.del_btn = themed_button(ctrl, "Move Selected to Recycle Bin", self._delete_selected,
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

        def worker():
            try:
                engine = scanmod.ScanEngine(progress_cb=lambda m: dlg.set_progress_simple(10, m, ""))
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
        self.del_btn.configure(state="normal" if self.selected else "disabled")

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
        if not self.selected:
            return
        total = sum(f.get("size", 0) for f in self.files if f.get("path") in self.selected)
        paths = list(self.selected)
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Deletion",
            f"Move {len(paths)} selected item(s) ({self._fmt_bytes(total)}) to the Recycle Bin?",
            detail="\n".join(paths[:10]) + (f"\n... and {len(paths)-10} more" if len(paths) > 10 else ""),
            confirm_text="Move to Recycle Bin", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        dlg2 = ProgressDialog(self.frame.winfo_toplevel(), "Moving to Recycle Bin...", palette=self.palette)
        cancel_event = threading.Event()

        def on_cancel():
            cancel_event.set()

        dlg2.set_cancel_handler(on_cancel)

        def worker():
            try:
                engine = cleanmod.CleanerEngine(
                    progress_cb=lambda info: dlg2.set_progress(info),
                    cancel_event=cancel_event,
                )
                result = engine.cleanup_downloads(
                    [{"path": p, "deletable": True, "selected": True} for p in paths]
                )
                self.frame.after(0, lambda: self._del_done(result, dlg2))
            except Exception as e:
                self.frame.after(0, lambda: self._del_error(str(e), dlg2))

        threading.Thread(target=worker, daemon=True).start()

    def _del_done(self, result, dlg):
        dlg.close()
        # Remove deleted items from tree
        for p in list(self.selected):
            if self.tree.exists(p):
                self.tree.delete(p)
        self.selected = set()
        self.del_btn.configure(state="disabled")
        msg = (f"Moved {result.get('filesDeleted', 0)} item(s) to Recycle Bin.\n"
               f"Space freed: {self._fmt_bytes(result.get('spaceFreedBytes', 0))}")
        if result.get("errors"):
            msg += f"\n{len(result['errors'])} item(s) could not be deleted (locked/protected)."
        ResultDialog(self.frame.winfo_toplevel(), "Deletion Complete", msg, palette=self.palette)

    def _del_error(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Deletion Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
