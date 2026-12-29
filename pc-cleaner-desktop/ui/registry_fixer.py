"""
WEBZONEBW PC Cleaner — Desktop UI: Registry Fixer
=================================================
Detects only explicitly supported, verified registry issues.
Creates a local registry backup before EVERY modification.
Records key and previous value. Provides restore functionality.
Requires user confirmation. Never modifies protected areas.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk

from core import registry as regmod
from core.db import add_registry_backup, get_registry_backups, get_registry_backup, mark_registry_restored
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class RegistryFixerView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.issues = []
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Registry Fixer", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Verified registry issues only. Every change is backed up locally before modification.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        ctrl = tk.Frame(self.frame, bg=self.palette["bg"])
        ctrl.pack(fill="x", padx=24, pady=(12, 0))
        self.scan_btn = themed_button(ctrl, "Scan for Registry Issues", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(side="left")
        self.fix_btn = themed_button(ctrl, "Fix Selected", self._fix_selected,
                                     style="outline", palette=self.palette)
        self.fix_btn.pack(side="left", padx=(10, 0))
        self.fix_btn.configure(state="disabled")
        self.restore_btn = themed_button(ctrl, "Restore Backups", self._restore_ui,
                                         style="outline", palette=self.palette)
        self.restore_btn.pack(side="left", padx=(10, 0))

        table_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        table_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        columns = ("select", "category", "issue", "hive_key", "safe")
        self.tree = ttk.Treeview(table_frame, columns=columns, show="headings", height=12)
        self.tree.heading("select", text="✓")
        self.tree.heading("category", text="Category")
        self.tree.heading("issue", text="Issue")
        self.tree.heading("hive_key", text="Registry Key")
        self.tree.heading("safe", text="Safe")
        self.tree.column("select", width=40, anchor="center")
        self.tree.column("category", width=130)
        self.tree.column("issue", width=340)
        self.tree.column("hive_key", width=300)
        self.tree.column("safe", width=50, anchor="center")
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
        self.fix_btn.configure(state="disabled")
        self.tree.delete(*self.tree.get_children())
        self.issues = []
        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning registry...", palette=self.palette)

        def worker():
            try:
                issues = regmod.detect_issues()
                self.frame.after(0, lambda: self._done(issues, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))

        import threading
        threading.Thread(target=worker, daemon=True).start()

    def _done(self, issues, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.issues = issues
        self._populate(issues)
        self.status_lbl.configure(text=f"{len(issues)} verified registry issue(s) found.")

    def _error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _populate(self, issues):
        for it in issues:
            safe = "Yes" if it.safe else "No"
            tags = ("unsafe",) if not it.safe else ()
            self.tree.insert("", "end", iid=it.id, values=(
                "",
                it.category,
                it.issue,
                f"{it.hive}\\{it.key_path}",
                safe,
            ), tags=tags)
        self.tree.tag_configure("unsafe", foreground=self.palette["text_muted"])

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
            self.fix_btn.configure(state="normal" if any(
                self.tree.item(k, "values")[0] == "✓" for k in self.tree.get_children("")) else "disabled")

    def _fix_selected(self):
        selected = []
        for k in self.tree.get_children(""):
            vals = self.tree.item(k, "values")
            if vals[0] == "✓":
                iid = k
                issue = next((it for it in self.issues if it.id == iid), None)
                if issue:
                    selected.append(issue)
        if not selected:
            return
        # Filter out unsafe
        safe_issues = [it for it in selected if it.safe]
        unsafe = [it for it in selected if not it.safe]
        if not safe_issues:
            ResultDialog(self.frame.winfo_toplevel(), "Cannot Fix",
                         "Selected issues are not safe to fix.", palette=self.palette)
            return
        detail = "\n".join(f"• {it.category}: {it.issue}\n   Key: {it.hive}\\{it.key_path}" for it in safe_issues[:5])
        if len(safe_issues) > 5:
            detail += f"\n... and {len(safe_issues)-5} more"
        if unsafe:
            detail += f"\\n\n{len(unsafe)} unsafe item(s) skipped."
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Registry Fix",
            f"Fix {len(safe_issues)} registry issue(s)? A backup is created locally before every change.",
            detail=detail,
            confirm_text="Fix", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        dlg2 = ProgressDialog(self.frame.winfo_toplevel(), "Fixing registry...", palette=self.palette)

        def worker():
            fixed = 0
            errors = 0
            for it in safe_issues:
                try:
                    backup = regmod.backup_value(it.hive, it.key_path, it.value_name)
                    result = regmod.apply_fix(it, backup)
                    if result.get("success"):
                        fixed += 1
                    else:
                        errors += 1
                        self.frame.after(0, lambda m=result.get("error"): self._log_err(m))
                except Exception as e:
                    errors += 1
            self.frame.after(0, lambda: self._done_fix(fixed, errors, dlg2))

        import threading
        threading.Thread(target=worker, daemon=True).start()

    def _log_err(self, msg):
        # Collect errors to surface in the completion dialog
        self._fix_errors = getattr(self, "_fix_errors", [])
        self._fix_errors.append(msg)

    def _done_fix(self, fixed, errors, dlg):
        dlg.close()
        self._start_scan()  # refresh
        msg = f"Fixed {fixed} registry issue(s)."
        if errors:
            msg += f"\n{errors} issue(s) could not be fixed (access denied or protected)."
        errs = getattr(self, "_fix_errors", [])
        if errs:
            msg += "\n\nDetails:\n" + "\n".join(f"• {e}" for e in errs[:10])
        ResultDialog(self.frame.winfo_toplevel(), "Registry Fix Complete", msg, palette=self.palette)

    def _restore_ui(self):
        backups = get_registry_backups()
        if not backups:
            ResultDialog(self.frame.winfo_toplevel(), "No Backups",
                         "No registry backups available to restore.", palette=self.palette)
            return
        # Build a simple list dialog
        dlg = tk.Toplevel(self.frame.winfo_toplevel())
        dlg.title("Restore Registry Backups")
        dlg.configure(bg=self.palette["bg"])
        dlg.transient(self.frame.winfo_toplevel())
        dlg.grab_set()
        dlg.geometry("700x400")
        tk.Label(dlg, text="Available Registry Backups", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 12, "bold")).pack(anchor="w", padx=16, pady=(12, 0))
        list_frame = tk.Frame(dlg, bg=self.palette["surface"], bd=1,
                              highlightbackground=self.palette["border"], highlightthickness=0)
        list_frame.pack(fill="both", expand=True, padx=16, pady=10)
        lb = tk.Listbox(list_frame, bg=self.palette["surface"], fg=self.palette["text"],
                        selectbackground=self.palette["accent"], selectforeground="#FFFFFF",
                        font=("Consolas", 9), borderwidth=0, highlightthickness=0)
        lb.pack(fill="both", expand=True, padx=8, pady=8)
        for b in backups:
            lb.insert("end", f"{b['backed_up_at']}  |  {b['hive']}\\{b['key_path']}  |  {b.get('value_name') or '(default)'}")
        btn_frame = tk.Frame(dlg, bg=self.palette["bg"])
        btn_frame.pack(fill="x", padx=16, pady=(0, 12))
        def do_restore():
            sel = lb.curselection()
            if not sel:
                return
            b = backups[sel[0]]
            confirm = ConfirmDialog(
                dlg, "Confirm Restore",
                f"Restore registry value '{b.get('value_name') or '(default)'}' at {b['hive']}\\{b['key_path']}?",
                detail=f"Previous value: {b.get('previous_value') or '(none)'}",
                confirm_text="Restore", cancel_text="Cancel", palette=self.palette,
            )
            if not confirm.result:
                return
            from core import registry as regmod
            rec = get_registry_backup(b["backup_id"])
            if not rec:
                ResultDialog(dlg, "Restore Failed", "Backup record not found.", palette=self.palette)
                return
            result = regmod.restore_backup(rec)
            if result.get("success"):
                ResultDialog(dlg, "Restored", "Registry value restored successfully.", palette=self.palette)
                dlg.destroy()
            else:
                ResultDialog(dlg, "Restore Failed", result.get("error", "Unknown error"), palette=self.palette)
        themed_button(btn_frame, "Restore Selected", do_restore, style="accent", palette=self.palette).pack(side="left")
        themed_button(btn_frame, "Close", dlg.destroy, style="outline", palette=self.palette).pack(side="left", padx=(8, 0))

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
