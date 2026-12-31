"""
WEBZONEBW PC Cleaner — Desktop UI: RAM Cleaner
==============================================
Display current RAM consumption. Safe memory optimization explanation.
Does NOT use dangerous memory purging techniques.
"""

from __future__ import annotations

import tkinter as tk

from core import system as sysmod
from ui.widgets import ResultDialog, themed_button


class RamCleanerView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self._build()
        self._after_id = None

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="RAM Cleaner", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Safe memory information. Windows manages memory automatically.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        card = tk.Frame(self.frame, bg=self.palette["surface"], bd=1,
                        highlightbackground=self.palette["border"], highlightthickness=0)
        card.pack(fill="x", padx=24, pady=(16, 0))
        ci = tk.Frame(card, bg=self.palette["surface"], padx=20, pady=18)
        ci.pack(fill="x")
        tk.Label(ci, text="Current RAM Usage", bg=self.palette["surface"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10)).pack(anchor="w")
        self.ram_lbl = tk.Label(ci, text="--", bg=self.palette["surface"],
                                fg=self.palette["text"], font=("Segoe UI", 32, "bold"))
        self.ram_lbl.pack(anchor="w", pady=(4, 2))
        self.ram_detail = tk.Label(ci, text="--", bg=self.palette["surface"],
                                   fg=self.palette["text_muted"], font=("Segoe UI", 10))
        self.ram_detail.pack(anchor="w", pady=(0, 14))

        info = tk.Frame(self.frame, bg=self.palette["bg"])
        info.pack(fill="both", expand=True, padx=24, pady=(20, 0))
        tk.Label(info, text="How Windows manages memory", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 11, "bold")).pack(anchor="w")
        notes = [
            "Windows automatically manages RAM and frees memory when applications need it.",
            "This tool does NOT use dangerous memory-purging or 'RAM optimizer' techniques that can "
            "degrade performance by forcing working-set trims.",
            "If an application is using excessive memory, close it or restart it rather than using a RAM cleaner.",
            "High RAM usage is normal — Windows uses available RAM for file caching to speed up your PC.",
        ]
        for n in notes:
            tk.Label(info, text="• " + n, bg=self.palette["bg"],
                     fg=self.palette["text"], font=("Segoe UI", 10),
                     wraplength=900, justify="left").pack(anchor="w", pady=3)

        btn_row = tk.Frame(self.frame, bg=self.palette["bg"])
        btn_row.pack(fill="x", padx=24, pady=(16, 20))
        self.refresh_btn = themed_button(btn_row, "Refresh", self.refresh, style="accent", palette=self.palette)
        self.refresh_btn.pack(anchor="w")

        self.refresh()

    def refresh(self):
        try:
            if not self.frame.winfo_exists():
                return
            snap = sysmod.get_system_snapshot()
            ram = snap.get("ram", {})
            total = ram.get("total_bytes")
            used = ram.get("used_bytes")
            free = ram.get("free_bytes")
            pct = ram.get("percent_used")
        except Exception:
            total = used = free = pct = None

        self.ram_lbl.configure(text=f"{pct:.0f}%" if isinstance(pct, (int, float)) else "N/A")
        self.ram_detail.configure(text=f"{self._fmt(used)} used · {self._fmt(free)} free · {self._fmt(total)} total")

        # Cancel any pending callback before scheduling a new one
        if self._after_id:
            try:
                self.frame.after_cancel(self._after_id)
            except tk.TclError:
                pass
        self._after_id = self.frame.after(5000, self.refresh)

    def _fmt(self, b):
        try:
            if b is None:
                return "Unavailable"
            b = int(b)
        except (TypeError, ValueError, OverflowError):
            return "Unavailable"
        for unit in ["B", "KB", "MB", "GB", "TB"]:
            if b < 1024:
                return f"{b:.0f} {unit}" if unit == "B" else f"{b:.2f} {unit}"
            b /= 1024
        return f"{b:.2f} PB"

    def on_show(self):
        self.refresh()

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
