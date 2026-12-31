"""
WEBZONEBW PC Cleaner — Desktop UI: Bad Shortcuts Remover
========================================================
Detect broken shortcuts, display targets, confirm before removal.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
import threading

from core import scanner as scanmod
from core import cleaner as cleanmod
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class ShortcutsView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.shortcuts = []
        self.selected = set()
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Bad Shortcuts Remover", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Detect broken shortcuts and remove them after your confirmation.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        self.scan_btn = themed_button(ctrl, "Scan for Broken Shortcuts", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")
        delete_label = ("Remove Selected Shortcuts" if cleanmod.CLEANUP_ENABLED else
                        "Removal disabled pending Windows safety verification")
        self.del_btn = themed_button(ctrl, delete_label, self._delete_selected,
                                     style="outline", palette=self.palette)
        self.del_btn.pack(side="left", padx=(10, 0))
        self.del_btn.configure(state="disabled")

        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("select", "name", "target", "path")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        self.tree.heading("select", text="✓")
        self.tree.heading("name", text="Name")
        self.tree.heading("target", text="Target")
        self.tree.heading("path", text="Shortcut Location")
        self.tree.column("select", width=40, anchor="center")
        self.tree.column("name", width=200)
        self.tree.column("target", width=340)
        self.tree.column("path", width=340)
        self.tree.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(table_frame, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscroll=scroll.set)
        scroll.pack(side="right", fill="y")
        self.tree.bind("<Button-1>", self._on_click)

        self.status_lbl = tk.Label(self.frame, text="", bg=self.palette["bg"],
                                   fg=self.palette["text_muted"], font=("Segoe UI", 9))
        self.status_lbl.pack(anchor="w", padx=24, pady=(0, 10))

    def _start_scan(self):
        self.scan_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.shortcuts = []
        self.selected = set()
        self.del_btn.configure(state="disabled")
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning shortcuts...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                items = engine.scan_broken_shortcuts()
                self.frame.after(0, lambda: self._done(items, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        threading.Thread(target=worker, daemon=True).start()

    def _done(self, items, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.shortcuts = items
        self._populate(items)
        self.status_lbl.configure(text=f"{len(items)} broken shortcut(s) found.")

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _populate(self, items):
        for it in items:
            tags = ("selected",) if it["path"] in self.selected else ()
            self.tree.insert("", "end", iid=it["path"], values=(
                "✓" if it["path"] in self.selected else "",
                it.get("name", ""),
                it.get("target", "(unknown)"),
                it.get("path", ""),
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
        if col == "#1":
            if item in self.selected:
                self.selected.discard(item)
            else:
                self.selected.add(item)
            self.tree.item(item, values=self.tree.item(item, "values"),
                           tags=("selected",) if item in self.selected else ())
            self.del_btn.configure(state="normal" if self.selected and cleanmod.CLEANUP_ENABLED else "disabled")

    def _delete_selected(self):
        if not cleanmod.CLEANUP_ENABLED:
            ResultDialog(self.frame.winfo_toplevel(), "Removal Disabled",
                         "Destructive cleanup is disabled until native Windows safety behavior is verified.",
                         palette=self.palette)
            return
        if not self.selected:
            return
        items = [it for it in self.shortcuts if it["path"] in self.selected]
        detail = "\n".join(f"• {it.get('name', '')} → {it.get('target', '')}" for it in items[:10])
        if len(items) > 10:
            detail += f"\n... and {len(items)-10} more"
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Removal",
            f"Remove {len(items)} broken shortcut(s)? The shortcut files will be moved to the Recycle Bin.",
            detail=detail,
            confirm_text="Remove Shortcuts", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        dlg2 = ProgressDialog(self.frame.winfo_toplevel(), "Removing shortcuts...", palette=self.palette)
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
                result = engine.cleanup_broken_shortcuts(
                    [{**it, "selected": True} for it in items]
                )
                self.frame.after(0, lambda: self._done_del(result, dlg2))
            except Exception as e:
                self.frame.after(0, lambda: self._err_del(str(e), dlg2))

        threading.Thread(target=worker, daemon=True).start()

    def _done_del(self, result, dlg):
        dlg.close()
        for p in list(self.selected):
            if self.tree.exists(p):
                self.tree.delete(p)
        self.selected = set()
        self.del_btn.configure(state="disabled")
        msg = (f"Removed {result.get('filesDeleted', 0)} shortcut(s) to Recycle Bin.")
        if result.get("errors"):
            msg += f"\n{len(result['errors'])} item(s) could not be removed."
        ResultDialog(self.frame.winfo_toplevel(), "Removal Complete", msg, palette=self.palette)

    def _err_del(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Removal Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
