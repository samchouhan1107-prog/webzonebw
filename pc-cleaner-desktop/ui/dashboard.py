"""
WEBZONEBW PC Cleaner — Desktop UI: PC Health Dashboard
======================================================
Live timestamped CPU, RAM, disk usage and uptime measurements.
Read-only only.

System metrics are collected on a background thread so PowerShell/WMI calls
never freeze the Tkinter main loop. Unavailable metrics display "N/A" instead
of fabricated zero readings.
"""

from __future__ import annotations

import tkinter as tk
import threading
from tkinter import ttk
from typing import Optional, Dict, Any

from core import system as sysmod


class DashboardView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self._after_id = None
        self._refresh_lock = threading.Lock()
        self._refreshing = False
        self._build()

    # ------------------------------------------------------------------
    # UI construction
    # ------------------------------------------------------------------
    def _build(self):
        # Title area
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="PC Health Dashboard", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Live system monitoring — read-only, no changes made.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        # Metric cards row (scrollable horizontally if needed)
        self.metric_row = tk.Frame(self.frame, bg=self.palette["bg"])
        self.metric_row.pack(fill="x", padx=24, pady=(14, 0))

        self.cards = {}
        for key, label, color_key in [
            ("cpu", "CPU Usage", "text"),
            ("ram", "RAM Usage", "text"),
            ("disk", "Disk Usage", "text"),
            ("uptime", "System Uptime", "text"),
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

        # Disks table with scrolling to prevent bottom clipping
        disk_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        disk_frame.pack(fill="both", expand=True, padx=24, pady=(20, 0))
        tk.Label(disk_frame, text="Drives", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 11, "bold")).pack(anchor="w")

        # Canvas + scrollbar for disk list
        self.disk_canvas = tk.Canvas(disk_frame, bg=self.palette["bg"],
                                     highlightthickness=0, height=180)
        self.disk_scrollbar = ttk.Scrollbar(disk_frame, orient="vertical",
                                            command=self.disk_canvas.yview)
        self.disk_canvas.configure(yscrollcommand=self.disk_scrollbar.set)
        self.disk_scrollbar.pack(side="right", fill="y")
        self.disk_canvas.pack(side="left", fill="both", expand=True)

        self.disk_list = tk.Frame(self.disk_canvas, bg=self.palette["bg"])
        self.disk_canvas.create_window((0, 0), window=self.disk_list, anchor="nw")
        self.disk_list.bind("<Configure>",
                            lambda e: self.disk_canvas.configure(
                                scrollregion=self.disk_canvas.bbox("all")))

        # Refresh button + status at bottom
        btn_row = tk.Frame(self.frame, bg=self.palette["bg"])
        btn_row.pack(fill="x", padx=24, pady=(14, 20))
        from ui.widgets import themed_button
        self.refresh_btn = themed_button(btn_row, "Refresh", self.refresh, style="accent",
                                         palette=self.palette)
        self.refresh_btn.pack(side="left")
        self.status_lbl = tk.Label(btn_row, text="Ready", bg=self.palette["bg"],
                                   fg=self.palette["text_muted"], font=("Segoe UI", 9))
        self.status_lbl.pack(side="right")

        # Initial refresh (kicks off background monitoring)
        self.refresh()

    # ------------------------------------------------------------------
    # Refresh — runs system snapshot on background thread
    # ------------------------------------------------------------------
    def refresh(self):
        """Trigger a system snapshot refresh.

        Collects metrics on a background thread so PowerShell/WMI calls
        never block the Tkinter main loop. Widget updates happen on the
        main thread via after().
        """
        # Guard against destroyed widgets
        try:
            if not self.frame.winfo_exists():
                return
        except tk.TclError:
            return

        # Prevent overlapping refreshes
        with self._refresh_lock:
            if self._refreshing:
                return
            self._refreshing = True

        self._set_status("Refreshing…")
        self._set_refresh_btn_state(False)

        def worker():
            try:
                snap = sysmod.get_system_snapshot()
            except Exception as e:
                snap = {"generated_at": None, "cpu": {"usage_percent": None, "available": False},
                        "ram": {"percent_used": None, "total_bytes": None},
                        "disks": [], "uptime_seconds": None,
                        "collection_error": f"{type(e).__name__}: {e}"}
            # Marshal UI update onto the main thread
            self.frame.after(0, lambda: self._apply_snapshot(snap))

        threading.Thread(target=worker, daemon=True).start()

    def _apply_snapshot(self, snap: Dict[str, Any]):
        """Apply snapshot data to widgets (runs on Tkinter main thread)."""
        # Guard against destroyed widgets
        try:
            if not self.frame.winfo_exists():
                return
        except tk.TclError:
            return

        cpu_data = snap.get("cpu", {})
        cpu = cpu_data.get("usage_percent")
        ram_data = snap.get("ram", {})
        ram_pct = ram_data.get("percent_used")
        ram_total = ram_data.get("total_bytes")
        ram_used = ram_data.get("used_bytes")
        disks = [drive for drive in snap.get("disks", [])
                 if isinstance(drive.get("total_bytes"), (int, float)) and drive["total_bytes"] > 0
                 and isinstance(drive.get("free_bytes"), (int, float))]

        # Determine if data is available (not all zeros from a failed read)
        ram_available = (isinstance(ram_total, (int, float)) and ram_total > 0
                         and isinstance(ram_used, (int, float)) and isinstance(ram_pct, (int, float)))
        cpu_available = bool(cpu_data.get("available", cpu is not None)) and cpu is not None

        # CPU card
        cpu_text = f"{cpu}%" if cpu_available else "N/A"
        cpu_sub = f"{cpu}% system-wide" if cpu_available else "CPU metrics unavailable"
        self._set_card("cpu", cpu_text, cpu_sub)

        # RAM card — show N/A when unavailable instead of "0 B / 0 B"
        if ram_available:
            ram_text = f"{ram_pct:.0f}%"
            ram_sub = f"{self._fmt_bytes(ram_used)} / {self._fmt_bytes(ram_total)}"
        else:
            ram_text = "N/A"
            ram_sub = "RAM metrics unavailable"
        self._set_card("ram", ram_text, ram_sub)

        # Disk card (worst)
        if disks:
            worst = max(disks, key=lambda d: d.get("percent_used") if d.get("percent_used") is not None else -1)
            pct_value = worst.get("percent_used")
            disk_value = f"{pct_value}%" if pct_value is not None else "N/A"
            self._set_card("disk", disk_value,
                           f"{worst.get('drive', '')} — {self._fmt_bytes(worst.get('free_bytes', 0))} free")
        else:
            self._set_card("disk", "N/A", "No drive info")

        uptime = snap.get("uptime_seconds")
        if isinstance(uptime, (int, float)) and uptime >= 0:
            days, rem = divmod(int(uptime), 86400)
            hours, rem = divmod(rem, 3600)
            minutes = rem // 60
            self._set_card("uptime", f"{days}d {hours}h", f"{minutes} min")
        else:
            self._set_card("uptime", "N/A", "Uptime reading unavailable")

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
            valid = isinstance(d.get("total_bytes"), (int, float)) and d["total_bytes"] > 0 \
                and isinstance(d.get("free_bytes"), (int, float))
            pct = d.get("percent_used") if valid else None
            usage = f"{pct}% used" if pct is not None else "Usage unavailable"
            tk.Label(row, text=usage, bg=self.palette["surface"],
                     fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(side="left", padx=10, pady=6)
            capacity = (f"{self._fmt_bytes(d.get('free_bytes', 0))} free of {self._fmt_bytes(d.get('total_bytes', 0))}"
                        if valid else "Capacity unavailable")
            tk.Label(row, text=capacity,
                     bg=self.palette["surface"], fg=self.palette["text_muted"], font=("Segoe UI", 9)).pack(side="right", padx=10, pady=6)

        # Update scroll region
        self.disk_list.update_idletasks()
        self.disk_canvas.configure(scrollregion=self.disk_canvas.bbox("all"))

        # Status
        collection_error = snap.get("collection_error")
        if collection_error:
            self._set_status(f"System metric collection failed: {collection_error}")
            self._set_refresh_btn_state(True)
            with self._refresh_lock:
                self._refreshing = False
            self._schedule_refresh()
            return
        generated = snap.get("generated_at")
        stamp = generated[11:19] if isinstance(generated, str) and len(generated) >= 19 else "timestamp unavailable"
        self._set_status(f"Last updated {stamp} UTC — {len(disks)} drive(s) monitored")
        self._set_refresh_btn_state(True)

        # Re-enable refreshing flag
        with self._refresh_lock:
            self._refreshing = False

        # Auto-refresh every 10 seconds
        self._schedule_refresh()

    def _set_status(self, message: str):
        try:
            self.status_lbl.configure(text=message)
        except tk.TclError:
            pass

    def _set_refresh_btn_state(self, enabled: bool):
        try:
            self.refresh_btn.configure(state="normal" if enabled else "disabled")
        except tk.TclError:
            pass

    def _set_card(self, key, value, sub):
        try:
            val, sub_lbl = self.cards[key]
            val.configure(text=value)
            sub_lbl.configure(text=sub)
        except (KeyError, tk.TclError):
            pass

    def _fmt_bytes(self, b):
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

    def _schedule_refresh(self):
        # Guard against destroyed widgets
        try:
            if not self.frame.winfo_exists():
                return
        except tk.TclError:
            return
        # Cancel any previous scheduled refresh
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
        """Cancel any pending auto-refresh callback and hide the frame.

        Does NOT destroy the frame — it can be repacked later when the view
        is shown again. This prevents errors when switching back to a
        previously-viewed view.
        """
        after_id = getattr(self, '_after_id', None)
        if after_id:
            try:
                self.frame.after_cancel(after_id)
            except tk.TclError:
                pass
            self._after_id = None
        try:
            self.frame.pack_forget()
        except tk.TclError:
            pass

    def on_show(self):
        self.refresh()

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
        self.metric_row.configure(bg=palette["bg"])
        # Re-apply the measured metrics in the selected palette.
        self.refresh()
