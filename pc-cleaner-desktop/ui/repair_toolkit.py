"""User-reviewed Windows diagnostics and repair actions."""

from __future__ import annotations

import threading
import tkinter as tk
from tkinter import messagebox, ttk

from core import db, diagnostics
from ui.widgets import ProgressDialog, themed_button


class RepairToolkitView:
    def __init__(self, parent, palette, app):
        self.parent, self.palette, self.app = parent, palette, app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.cancel_event = None
        self._build()

    def _build(self):
        p = self.palette
        wrap = tk.Frame(self.frame, bg=p["bg"], padx=24, pady=18)
        wrap.pack(fill="both", expand=True)
        tk.Label(wrap, text="Windows Repair Toolkit", bg=p["bg"], fg=p["text"],
                 font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(wrap, text="Choose a fixed diagnostic. Commands are shown before they run; system changes require confirmation.",
                 bg=p["bg"], fg=p["text_secondary"], wraplength=850, justify="left").pack(anchor="w", pady=(5, 14))

        row = tk.Frame(wrap, bg=p["bg"])
        row.pack(fill="x")
        self.actions = diagnostics.list_actions()
        self.by_name = {a.name: a for a in self.actions}
        self.action_var = tk.StringVar(value=self.actions[0].name)
        self.combo = ttk.Combobox(row, textvariable=self.action_var,
                                  values=list(self.by_name), state="readonly", width=38)
        self.combo.pack(side="left")
        self.combo.bind("<<ComboboxSelected>>", lambda _e: self._refresh_preview())
        self.drive_var = tk.StringVar(value="C:")
        tk.Label(row, text="Drive", bg=p["bg"], fg=p["text"]).pack(side="left", padx=(16, 6))
        self.drive = ttk.Combobox(row, textvariable=self.drive_var, values=[f"{chr(c)}:" for c in range(67, 91)],
                                  state="readonly", width=5)
        self.drive.pack(side="left")
        self.run_btn = themed_button(row, "Run diagnostic", self._run, palette=p)
        self.run_btn.pack(side="left", padx=14)
        themed_button(row, "View history", self._show_history, palette=p).pack(side="left")

        self.preview = tk.Label(wrap, text="", bg=p["surface"], fg=p["text"], justify="left", anchor="w",
                                padx=12, pady=10, wraplength=850, font=("Consolas", 9))
        self.preview.pack(fill="x", pady=14)
        self.output = tk.Text(wrap, bg=p["surface"], fg=p["text"], insertbackground=p["text"],
                              height=14, wrap="word", state="disabled", relief="flat")
        self.output.pack(fill="both", expand=True)
        self._refresh_preview()

    def _selected(self):
        action = self.by_name.get(self.action_var.get())
        if action and action.action_id == "disk_scan":
            return diagnostics.get_action(action.action_id, self.drive_var.get())
        return action

    def _refresh_preview(self):
        action = self._selected()
        if not action:
            self.preview.configure(text="Invalid selection.")
            return
        text = f"{action.description}\nCommand: {diagnostics.command_preview(action)}"
        if action.requires_admin:
            text += "\nRequires administrator rights. The app will not elevate itself."
        if action.warning:
            text += f"\nReview: {action.warning}"
        self.preview.configure(text=text)

    def _run(self):
        action = self._selected()
        if not action:
            messagebox.showerror("Repair Toolkit", "Choose a supported action and drive.", parent=self.frame)
            return
        if action.changes_system:
            messagebox.showinfo(
                "Use Live Resolution Centre",
                "System-changing actions must be tied to a measured finding, approved there, and followed by a fresh verification. "
                "Run the evidence check first; this toolkit will not launch an unlinked repair.",
                parent=self.frame,
            )
            return
        if not action.executable:
            result = diagnostics.run_action(action.action_id, self.drive_var.get())
            self._show_result(result)
            db.record_diagnostic(action.action_id, result)
            return

        self.run_btn.configure(state="disabled")
        self.cancel_event = threading.Event()
        dlg = ProgressDialog(self.frame, "Running diagnostic", palette=self.palette)
        dlg.set_cancel_handler(self.cancel_event.set)
        dlg.set_progress({"percent": None, "message": "Waiting for Windows tool…"})
        def worker():
            result = diagnostics.run_action(action.action_id, self.drive_var.get(), self.cancel_event)
            self.frame.after(0, lambda: self._finished(dlg, action.action_id, result))
        threading.Thread(target=worker, daemon=True).start()

    def _finished(self, dlg, action_id, result):
        try:
            db.record_diagnostic(action_id, result)
        except Exception as exc:
            result["historyError"] = str(exc)
        dlg.close()
        self.run_btn.configure(state="normal")
        self._show_result(result)

    def _show_result(self, result):
        self.output.configure(state="normal")
        self.output.delete("1.0", "end")
        self.output.insert("end", f"Status: {result.get('status', 'unknown')}\n")
        if result.get("command"):
            self.output.insert("end", f"Command: {result['command']}\n")
        if result.get("returnCode") is not None:
            self.output.insert("end", f"Exit code: {result['returnCode']}\n")
        if result.get("error"):
            self.output.insert("end", f"Error: {result['error']}\n")
        if result.get("historyError"):
            self.output.insert("end", f"History could not be saved: {result['historyError']}\n")
        self.output.insert("end", "\n" + (result.get("stdout", "") or "") + (result.get("stderr", "") or ""))
        self.output.configure(state="disabled")

    def _show_history(self):
        try:
            rows = db.get_diagnostic_history(30)
        except Exception as exc:
            messagebox.showerror("Diagnostic history", f"Could not read local history: {exc}", parent=self.frame)
            return
        if not rows:
            messagebox.showinfo("Diagnostic history", "No diagnostic runs have been recorded.", parent=self.frame)
            return
        lines = []
        for row in rows:
            result = row.get("result", {})
            lines.append(f"{row['completed_at']} | {row['action_id']} | {row['status']} | exit {row.get('return_code')}")
            if result.get("command"):
                lines.append(f"  {result['command']}")
        self.output.configure(state="normal")
        self.output.delete("1.0", "end")
        self.output.insert("end", "\n".join(lines))
        self.output.configure(state="disabled")

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])

    def destroy(self):
        if self.cancel_event:
            self.cancel_event.set()
        self.frame.pack_forget()
