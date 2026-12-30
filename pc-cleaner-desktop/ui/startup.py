"""
WEBZONEBW PC Cleaner — Desktop UI: Startup Manager
==================================================
Display startup applications. Enable/disable supported startup entries.
Show publisher and startup location where available.
Never disable essential Windows components automatically.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk

from core import scanner as scanmod
from core import cleaner as cleanmod
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class StartupView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.entries = []
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Startup Manager", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Manage startup applications. Essential Windows components are never disabled automatically.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        self.scan_btn = themed_button(ctrl, "Scan Startup Entries", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")
        self.del_btn = themed_button(ctrl, "Disable Selected", self._disable_selected,
                                     style="outline", palette=self.palette)
        self.del_btn.pack(side="left", padx=(10, 0))
        self.del_btn.configure(state="disabled")

        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("select", "name", "command", "location", "essential")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        self.tree.heading("select", text="✓")
        self.tree.heading("name", text="Name")
        self.tree.heading("command", text="Command")
        self.tree.heading("location", text="Location")
        self.tree.heading("essential", text="Essential")
        self.tree.column("select", width=40, anchor="center")
        self.tree.column("name", width=180)
        self.tree.column("command", width=340)
        self.tree.column("location", width=200)
        self.tree.column("essential", width=80, anchor="center")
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
        self.entries = []
        self.del_btn.configure(state="disabled")
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning startup entries...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                items = engine.scan_startup_entries()
                self.frame.after(0, lambda: self._done(items, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        import threading
        threading.Thread(target=worker, daemon=True).start()

    def _done(self, items, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.entries = items
        self._populate(items)
        self.status_lbl.configure(text=f"{len(items)} startup entry(ies) found.")

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _populate(self, items):
        for it in items:
            essential = it.get("essential", False)
            tags = ("essential",) if essential else ()
            self.tree.insert("", "end", iid=it.get("name", "") + "|" + str(id(it)), values=(
                "",
                it.get("name", ""),
                it.get("command", ""),
                it.get("hive", "") + "\\" + it.get("subkey", ""),
                "Yes" if essential else "No",
            ), tags=tags)
        self.tree.tag_configure("essential", foreground=self.palette["text_muted"])

    def _on_click(self, event):
        region = self.tree.identify_region(event.x, event.y)
        if region != "cell":
            return
        col = self.tree.identify_column(event.x)
        item = self.tree.identify_row(event.y)
        if not item:
            return
        if col == "#1":
            vals = list(self.tree.item(item, "values"))
            vals[0] = "✓" if vals[0] != "✓" else ""
            self.tree.item(item, values=vals)
            self.del_btn.configure(state="normal" if any(
                self.tree.item(k, "values")[0] == "✓" for k in self.tree.get_children("")) else "disabled")

    def _disable_selected(self):
        selected = []
        for k in self.tree.get_children(""):
            vals = self.tree.item(k, "values")
            if vals[0] == "✓":
                # Find matching entry
                name = vals[1]
                for it in self.entries:
                    if it.get("name") == name:
                        selected.append(it)
                        break
        if not selected:
            return
        # Filter out essential entries
        essential_names = [it.get("name", "") for it in selected if it.get("essential")]
        removable = [it for it in selected if not it.get("essential")]
        if not removable:
            ResultDialog(self.frame.winfo_toplevel(), "Cannot Disable",
                         "Selected entries are essential Windows components and cannot be disabled.",
                         palette=self.palette)
            return
        if essential_names:
            ResultDialog(self.frame.winfo_toplevel(), "Skipped Essential Entries",
                         f"The following essential entries were not disabled:\n" +
                         "\n".join(f"• {n}" for n in essential_names),
                         palette=self.palette)
        detail = "\n".join(f"• {it.get('name', '')} ({it.get('hive', '')}\\{it.get('subkey', '')})" for it in removable[:10])
        if len(removable) > 10:
            detail += f"\n... and {len(removable)-10} more"
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Disable",
            f"Disable {len(removable)} startup entry(ies)? This removes the registry value (reversible via the app that created it).",
            detail=detail,
            confirm_text="Disable", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        dlg2 = ProgressDialog(self.frame.winfo_toplevel(), "Disabling startup entries...", palette=self.palette)

        def worker():
            try:
                import winreg
                from core import registry as regmod
                from core.db import add_registry_backup
                from datetime import datetime, timezone
                import uuid

                removed = 0
                errors = 0
                for it in removable:
                    try:
                        hive = it.get("hive")
                        subkey = it.get("subkey")
                        name = it.get("name")
                        if hive and subkey and name:
                            hkey = winreg.HKEY_CURRENT_USER if hive == winreg.HKEY_CURRENT_USER else winreg.HKEY_LOCAL_MACHINE
                            # Backup before modification (safety contract)
                            backup_id = f"RBK-{uuid.uuid4().hex[:12]}"
                            try:
                                with winreg.OpenKey(hkey, subkey, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as key:
                                    prev_val, prev_type = winreg.QueryValueEx(key, name)
                            except (OSError, PermissionError, FileNotFoundError):
                                prev_val, prev_type = None, None
                            add_registry_backup(
                                backup_id,
                                "HKEY_CURRENT_USER" if hive == winreg.HKEY_CURRENT_USER else "HKEY_LOCAL_MACHINE",
                                subkey,
                                name,
                                str(prev_val) if prev_val is not None else None,
                                str(prev_type) if prev_type is not None else None,
                            )
                            # Delete the value
                            with winreg.OpenKey(hkey, subkey, 0, winreg.KEY_SET_VALUE | winreg.KEY_WOW64_64KEY) as key:
                                winreg.DeleteValue(key, name)
                            removed += 1
                    except (OSError, PermissionError, FileNotFoundError):
                        errors += 1
                self.frame.after(0, lambda: self._done_disable(removed, errors, dlg2))
            except Exception as e:
                self.frame.after(0, lambda: self._err_disable(str(e), dlg2))

        import threading
        threading.Thread(target=worker, daemon=True).start()

    def _done_disable(self, removed, errors, dlg):
        dlg.close()
        self._start_scan()  # refresh
        msg = f"Disabled {removed} startup entry(ies)."
        if errors:
            msg += f"\n{errors} entry(ies) could not be disabled (access denied)."
        ResultDialog(self.frame.winfo_toplevel(), "Startup Manager", msg, palette=self.palette)

    def _err_disable(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Disable Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
