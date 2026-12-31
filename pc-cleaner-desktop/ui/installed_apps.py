"""
WEBZONEBW PC Cleaner — Desktop UI: Installed Apps Manager
=========================================================
List installed applications. Search and filter. Display details.
Safe uninstall launching through Windows (never silent uninstall).
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
import subprocess
import threading

from core import scanner as scanmod
from ui.widgets import ResultDialog, ProgressDialog, themed_button


class InstalledAppsView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.apps = []
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Installed Apps Manager", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="List installed applications. Uninstall launches the Windows uninstaller (never silent).",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        tk.Label(ctrl, text="Search:", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10)).pack(side="left")
        self.search_var = tk.StringVar()
        self.search_var.trace("w", lambda *a: self._filter())
        entry = tk.Entry(ctrl, textvariable=self.search_var, width=30,
                         bg=self.palette["surface"], fg=self.palette["text"],
                         insertbackground=self.palette["text"], relief="flat", bd=1)
        entry.pack(side="left", padx=(6, 12))
        self.scan_btn = themed_button(ctrl, "Refresh List", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")

        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("name", "version", "publisher")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=14)
        self.tree.heading("name", text="Application")
        self.tree.heading("version", text="Version")
        self.tree.heading("publisher", text="Publisher")
        self.tree.column("name", width=260)
        self.tree.column("version", width=100)
        self.tree.column("publisher", width=220)
        self.tree.pack(side="left", fill="both", expand=True)
        scroll = ttk.Scrollbar(table_frame, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscroll=scroll.set)
        scroll.pack(side="right", fill="y")
        self.tree.bind("<Double-1>", self._on_double_click)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)

        act = tk.Frame(self.frame, bg=self.palette["bg"])
        act.pack(fill="x", padx=24, pady=(12, 20))
        self.uninstall_btn = themed_button(act, "Uninstall Selected", self._uninstall_selected,
                                           style="outline", palette=self.palette)
        self.uninstall_btn.pack(side="left")
        self.uninstall_btn.configure(state="disabled")

        self.detail_lbl = tk.Label(self.frame, text="", bg=self.palette["bg"],
                                   fg=self.palette["text_secondary"], font=("Segoe UI", 9),
                                   wraplength=900, justify="left")
        self.detail_lbl.pack(anchor="w", padx=24, pady=(0, 10))

    def _start_scan(self):
        self.scan_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.apps = []
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning installed apps...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                apps = engine.scan_installed_apps()
                self.frame.after(0, lambda: self._done(apps, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        threading.Thread(target=worker, daemon=True).start()

    def _done(self, apps, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.apps = apps
        self._filter()

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _filter(self):
        q = self.search_var.get().lower()
        for k in self.tree.get_children(""):
            self.tree.delete(k)
        shown = 0
        for app in self.apps:
            name = app.get("name", "")
            if q in name.lower():
                self.tree.insert("", "end", iid=name, values=(
                    name,
                    app.get("version", "") or "",
                    app.get("publisher", "") or "",
                ))
                shown += 1
        self.detail_lbl.configure(text=f"{shown} application(s) matching filter.")

    def _on_select(self, _event):
        sel = self.tree.selection()
        if sel:
            name = sel[0]
            app = next((a for a in self.apps if a.get("name") == name), None)
            if app:
                self.detail_lbl.configure(
                    text=f"Version: {app.get('version') or '—'}   ·   Publisher: {app.get('publisher') or '—'}   ·   "
                         f"Install Date: {app.get('install_date') or '—'}")
            self.uninstall_btn.configure(state="normal")
        else:
            self.uninstall_btn.configure(state="disabled")

    def _on_double_click(self, _event):
        self._uninstall_selected()

    def _uninstall_selected(self):
        sel = self.tree.selection()
        if not sel:
            return
        name = sel[0]
        app = next((a for a in self.apps if a.get("name") == name), None)
        if not app:
            return
        # Launch Windows uninstaller via the UninstallString (never silent)
        uninstall_cmd = ""
        # Try to locate the UninstallString from registry roots
        for hive, subkey in [
            ("HKEY_LOCAL_MACHINE", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            ("HKEY_CURRENT_USER", r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
            ("HKEY_LOCAL_MACHINE", r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        ]:
            try:
                import winreg
                hkey = winreg.HKEY_LOCAL_MACHINE if hive.startswith("HKEY_LOCAL") else winreg.HKEY_CURRENT_USER
                with winreg.OpenKey(hkey, subkey, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as key:
                    for i in range(winreg.QueryInfoKey(key)[0]):
                        try:
                            sn = winreg.EnumKey(key, i)
                            with winreg.OpenKey(key, sn, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as sub:
                                try:
                                    dn = winreg.QueryValueEx(sub, "DisplayName")[0]
                                except (OSError, FileNotFoundError):
                                    continue
                                if dn == name:
                                    try:
                                        uninstall_cmd = winreg.QueryValueEx(sub, "UninstallString")[0]
                                    except (OSError, FileNotFoundError):
                                        uninstall_cmd = ""
                                    break
                        except (OSError, PermissionError):
                            continue
                    if uninstall_cmd:
                        break
            except (OSError, PermissionError):
                continue
        if not uninstall_cmd:
            ResultDialog(self.frame.winfo_toplevel(), "Cannot Uninstall",
                         f"No uninstall command found for {name}.",
                         palette=self.palette)
            return
        # Confirmation — never silent uninstall
        from ui.widgets import ConfirmDialog
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Uninstall",
            f"Uninstall {name}? This launches the Windows uninstaller. You must complete the uninstallation yourself.",
            detail=uninstall_cmd,
            confirm_text="Launch Uninstaller", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        try:
            # Launch uninstaller (not silent, not hidden).
            # UninstallString from registry is a quoted command line; split it
            # safely for shell=False execution.
            from core.uninstaller import prepare_interactive_command
            cmd_parts = prepare_interactive_command(uninstall_cmd)
            subprocess.Popen(cmd_parts, shell=False)
            ResultDialog(self.frame.winfo_toplevel(), "Uninstaller Launched",
                         f"The Windows uninstaller for {name} has been launched. Complete the uninstallation in the wizard.",
                         palette=self.palette)
        except Exception as e:
            ResultDialog(self.frame.winfo_toplevel(), "Uninstall Failed", str(e), palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
