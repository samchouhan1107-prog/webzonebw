"""
WEBZONEBW PC Cleaner — Desktop UI: Large Files Finder
=====================================================
Configurable minimum file size. Sort by size, name, location.
Excludes Windows system directories. Never auto-deletes discovered files.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
import threading

from core import scanner as scanmod
from core import cleaner as cleanmod
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class LargeFilesView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.files = []
        self._build()
        self.sort_column = None
        self.sort_reverse = False

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Large Files Finder", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Find large files by minimum size. Files are never auto-deleted.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        # Controls
        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        tk.Label(ctrl, text="Minimum size (MB):", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10)).pack(side="left")
        self.size_var = tk.StringVar(value="100")
        size_entry = tk.Entry(ctrl, textvariable=self.size_var, width=8,
                              bg=self.palette["surface"], fg=self.palette["text"],
                              insertbackground=self.palette["text"], relief="flat", bd=1)
        size_entry.pack(side="left", padx=(6, 12))
        self.exclude_var = tk.BooleanVar(value=True)
        cb = tk.Checkbutton(ctrl, text="Exclude Windows system directories",
                            variable=self.exclude_var, bg=self.palette["bg"],
                            fg=self.palette["text_secondary"], selectcolor=self.palette["surface"],
                            activebackground=self.palette["bg"],
                            font=("Segoe UI", 9))
        cb.pack(side="left", padx=(0, 12))
        self.scan_btn = themed_button(ctrl, "Find Large Files", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")

        # Results table
        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("name", "size", "path")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        self.tree.heading("name", text="Name", command=lambda: self._sort("name"))
        self.tree.heading("size", text="Size", command=lambda: self._sort("size"))
        self.tree.heading("path", text="Location", command=lambda: self._sort("path"))
        self.tree.column("name", width=220)
        self.tree.column("size", width=100)
        self.tree.column("path", width=500)
        self.tree.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(table_frame, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscroll=scroll.set)
        scroll.pack(side="right", fill="y")

        # Action buttons
        act = tk.Frame(self.frame, bg=self.palette["bg"])
        act.pack(fill="x", padx=24, pady=(12, 20))
        delete_label = ("Move Selected to Recycle Bin" if cleanmod.CLEANUP_ENABLED else
                        "Removal disabled pending Windows safety verification")
        self.del_btn = themed_button(act, delete_label, self._delete_selected,
                                     style="outline", palette=self.palette)
        self.del_btn.pack(side="left")
        self.del_btn.configure(state="disabled")
        self.tree.bind("<<TreeviewSelect>>", self._on_select)

        self.status_lbl = tk.Label(self.frame, text="", bg=self.palette["bg"],
                                   fg=self.palette["text_muted"], font=("Segoe UI", 9))
        self.status_lbl.pack(anchor="w", padx=24, pady=(0, 10))

    def _start_scan(self):
        try:
            min_mb = float(self.size_var.get())
        except ValueError:
            min_mb = 100.0
        exclude = self.exclude_var.get()
        self.scan_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.files = []
        self.del_btn.configure(state="disabled")
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Finding large files...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                files = engine.find_large_files(min_size_mb=min_mb, exclude_system=exclude)
                self.frame.after(0, lambda: self._done(files, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        threading.Thread(target=worker, daemon=True).start()

    def _done(self, files, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.files = files
        self._populate(files)
        self.status_lbl.configure(text=f"{len(files)} large file(s) found.")

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _populate(self, files):
        for f in files:
            self.tree.insert("", "end", values=(
                f.get("name", ""),
                self._fmt_bytes(f.get("size", 0)),
                f.get("path", ""),
            ))

    def _on_select(self, _event):
        sel = self.tree.selection()
        self.del_btn.configure(state="normal" if sel and cleanmod.CLEANUP_ENABLED else "disabled")

    def _sort(self, col):
        # Toggle sort direction if same column clicked again
        if self.sort_column == col:
            self.sort_reverse = not self.sort_reverse
        else:
            self.sort_column = col
            self.sort_reverse = False
        # Gather items
        data = [(self.tree.set(k, col), k) for k in self.tree.get_children("")]
        # Try numeric sort for size
        if col == "size":
            def keyfn(item):
                txt = item[0]
                try:
                    return float(txt.split()[0])
                except (ValueError, AttributeError):
                    return 0
            data.sort(key=keyfn, reverse=self.sort_reverse)
        else:
            data.sort(key=lambda x: x[0].lower(), reverse=self.sort_reverse)
        for _, k in data:
            self.tree.move(k, "", "end")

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
        if not cleanmod.CLEANUP_ENABLED:
            ResultDialog(self.frame.winfo_toplevel(), "Removal Disabled",
                         "Destructive cleanup is disabled until native Windows safety behavior is verified.",
                         palette=self.palette)
            return
        sel = self.tree.selection()
        if not sel:
            return
        paths = []
        for k in sel:
            vals = self.tree.item(k, "values")
            paths.append(vals[2])
        total = sum(f.get("size", 0) for f in self.files if f.get("path") in paths)
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Deletion",
            f"Move {len(paths)} selected file(s) ({self._fmt_bytes(total)}) to the Recycle Bin?",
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
                result = engine.cleanup_temp_files([{"path": p, "bytes": 0, "deletable": True} for p in paths])
                self.frame.after(0, lambda: self._del_done(result, dlg2))
            except Exception as e:
                self.frame.after(0, lambda: self._del_error(str(e), dlg2))

        threading.Thread(target=worker, daemon=True).start()

    def _del_done(self, result, dlg):
        dlg.close()
        msg = (f"Deleted {result.get('filesDeleted', 0)} file(s) to Recycle Bin.\n"
               f"Bytes moved to Recycle Bin: {self._fmt_bytes(result.get('spaceMovedToRecycleBinBytes', 0))}\n"
               "Disk space reclaimed: not measured (items remain in Recycle Bin).")
        if result.get("errors"):
            msg += f"\n{len(result['errors'])} item(s) could not be deleted (locked/protected)."
        ResultDialog(self.frame.winfo_toplevel(), "Deletion Complete", msg, palette=self.palette)
        # Refresh view
        self._start_scan()

    def _del_error(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Deletion Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
