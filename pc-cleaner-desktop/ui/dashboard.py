"""
WEBZONEBW PC Cleaner — Desktop UI: PC Health Dashboard
======================================================
Live CPU, RAM, disk usage and overall PC health score.
Read-only only.
"""

from __future__ import annotations

import tkinter as tk
from typing import Optional

from core import system as sysmod


class DashboardView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self._after_id = None
        self._build()

    def _build(self):
        # Title area
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="PC Health Dashboard", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Live system monitoring — read-only, no changes made.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        # Metric cards row
        self.metric_row = tk.Frame(self.frame, bg=self.palette["bg"])
        self.metric_row.pack(fill="x", padx=24, pady=(14, 0))

        self.cards = {}
        for key, label, color_key in [
            ("cpu", "CPU Usage", "text"),
            ("ram", "RAM Usage", "text"),
            ("disk", "Disk Usage", "text"),
            ("health", "Health Score", "accent"),
        ]:
            card = tk.Frame(self.metric_row, bg=self.palette["surface"],
                            bd=1, relief="solid", highlightbackground=self.palette["border"],
                            highlightthickness=0)
            card.pack(side="left", fill="x", expand=True, padx=(0, 10))
            tk.Label(card, text=label, bg=self.palette["surface"],
                     fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(anchor="w", padx=14, pady=(14, 2))
            val = tk.Label(card, text="--", bg=self.palette["surface"],
                           fg=self.palette[color_key], font=("Segoe UI", 26, "bold"))
            val.pack(anchor="w", padx=14, pady=(0, 2))
            sub = tk.Label(card, text="--", bg=self.palette["surface"],
                           fg=self.palette["text_muted"], font=("Segoe UI", 9))
            sub.pack(anchor="w", padx=14, pady=(0, 14))
            self.cards[key] = (val, sub)

        # Health score card (bigger)
        self.health_card = tk.Frame(self.frame, bg=self.palette["surface"],
                                    bd=1, relief="solid", highlightbackground=self.palette["border"],
                                    highlightthickness=0)
        self.health_card.pack(fill="x", padx=24, pady=(20, 0))
        hc_inner = tk.Frame(self.health_card, bg=self.palette["surface"], padx=20, pady=16)
        hc_inner.pack(fill="x")
        tk.Label(hc_inner, text="Overall PC Health Score", bg=self.palette["surface"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10)).pack(anchor="w")
        self.health_score_lbl = tk.Label(hc_inner, text="-- / 100", bg=self.palette["surface"],
                                         fg=self.palette["accent"], font=("Segoe UI", 40, "bold"))
        self.health_score_lbl.pack(anchor="w", pady=(4, 2))
        self.health_level_lbl = tk.Label(hc_inner, text="--", bg=self.palette["surface"],
                                         fg=self.palette["text_secondary"], font=("Segoe UI", 11, "bold"))
        self.health_level_lbl.pack(anchor="w", pady=(0, 10))
        self.health_factors_lbl = tk.Label(hc_inner, text="--", bg=self.palette["surface"],
                                           fg=self.palette["text_muted"], font=("Segoe UI", 9),
                                           wraplength=900, justify="left")
        self.health_factors_lbl.pack(anchor="w", pady=(0, 10))

        # Disks table
        disk_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        disk_frame.pack(fill="both", expand=True, padx=24, pady=(20, 20))
        tk.Label(disk_frame, text="Drives", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 11, "bold")).pack(anchor="w")
        self.disk_list = tk.Frame(disk_frame, bg=self.palette["bg"])
        self.disk_list.pack(fill="x", pady=(6, 0))

        # Refresh button
        btn_row = tk.Frame(self.frame, bg=self.palette["bg"])
        btn_row.pack(fill="x", padx=24, pady=(0, 20))
        from ui.widgets import themed_button
        themed_button(btn_row, "Refresh", self.refresh, style="accent", palette=self.palette).pack(anchor="w")

        self.refresh()

    def refresh(self):
        # When called as a scheduled after() callback, the scheduled event has
        # already fired, so clear the stale after-id reference.
        self._after_id = None

        # Guard against destroyed widgets: if the frame is gone, do nothing.
        try:
            if not self.frame.winfo_exists():
                return
        except tk.TclError:
            return

        try:
            snap = sysmod.get_system_snapshot()
        except Exception as e:
            snap = {"cpu": {"usage_percent": 0}, "ram": {"percent_used": 0},
                    "disks": [], "health": {"score": 0, "level": "unknown", "factors": [str(e)]}}

        cpu = snap.get("cpu", {}).get("usage_percent", 0)
        ram = snap.get("ram", {}).get("percent_used", 0)
        disks = snap.get("disks", [])
        health = snap.get("health", {})

        # CPU card
        self._set_card("cpu", f"{cpu}%", f"{cpu}% of processor")
        # RAM card
        ram_total = snap.get("ram", {}).get("total_bytes", 0)
        ram_used = snap.get("ram", {}).get("used_bytes", 0)
        self._set_card("ram", f"{ram:.0f}%",
                       f"{self._fmt_bytes(ram_used)} / {self._fmt_bytes(ram_total)}")
        # Disk card (worst)
        if disks:
            worst = max(disks, key=lambda d: d.get("percent_used", 0))
            self._set_card("disk", f"{worst.get('percent_used', 0)}%",
                           f"{worst.get('drive', '')} — {self._fmt_bytes(worst.get('free_bytes', 0))} free")
        else:
            self._set_card("disk", "--", "No drive info")

        # Health score
        score = health.get("score", 0)
        level = health.get("level", "unknown")
        factors = health.get("factors", [])
        self.health_score_lbl.configure(text=f"{score} / 100")
        self.health_level_lbl.configure(text=level.title())
        color = self._health_color(score)
        self.health_score_lbl.configure(fg=color)
        self.health_factors_lbl.configure(text=" • ".join(factors) if factors else "No factors")

        # Disk rows
        for w in self.disk_list.winfo_children():
            w.destroy()
        for d in disks:
            row = tk.Frame(self.disk_list, bg=self.palette["surface"],
                           bd=1, relief="solid", highlightbackground=self.palette["border"],
                           highlightthickness=0)
            row.pack(fill="x", pady=2)
            tk.Label(row, text=d.get("drive", ""), bg=self.palette["surface"],
                     fg=self.palette["text"], font=("Segoe UI", 9, "bold")).pack(side="left", padx=10, pady=6)
            pct = d.get("percent_used", 0)
            tk.Label(row, text=f"{pct}% used", bg=self.palette["surface"],
                     fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(side="left", padx=10, pady=6)
            tk.Label(row, text=f"{self._fmt_bytes(d.get('free_bytes', 0))} free of {self._fmt_bytes(d.get('total_bytes', 0))}",
                     bg=self.palette["surface"], fg=self.palette["text_muted"], font=("Segoe UI", 9)).pack(side="right", padx=10, pady=6)

        # Auto-refresh every 10 seconds
        self._schedule_refresh()

    def _set_card(self, key, value, sub):
        val, sub_lbl = self.cards[key]
        val.configure(text=value)
        sub_lbl.configure(text=sub)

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

    def _health_color(self, score):
        if score >= 85:
            return self.palette["success"]
        if score >= 70:
            return "#7DD3FC"
        if score >= 50:
            return self.palette["warning"]
        return self.palette["error"]

    def _schedule_refresh(self):
        # Guard against destroyed widgets: if the frame is gone, do not reschedule.
        try:
            if not self.frame.winfo_exists():
                return
        except tk.TclError:
            return
        # Use getattr so a missing _after_id (edge case) never raises AttributeError.
        after_id = getattr(self, '_after_id', None)
        if after_id:
            try:
                self.frame.after_cancel(after_id)
            except tk.TclError:
                pass
        try:
            self._after_id = self.frame.after(10000, self.refresh)
        except tk.TclError:
            self._after_id = None

    def destroy(self):
        """Cancel any pending auto-refresh callback and destroy the frame.

        Called by the main window when switching views to prevent stale
        after() callbacks from firing on a destroyed widget.
        """
        after_id = getattr(self, '_after_id', None)
        if after_id:
            try:
                self.frame.after_cancel(after_id)
            except tk.TclError:
                pass
            self._after_id = None
        try:
            if self.frame.winfo_exists():
                self.frame.destroy()
        except tk.TclError:
            pass

    def on_show(self):
        self.refresh()

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
        # Re-apply to children is complex; call refresh which recolors labels
        self.refresh()
