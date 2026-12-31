"""WEBZONEBW PC Cleaner — Desktop UI shared widgets (tkinter/ttk)."""

from __future__ import annotations

import queue
import threading
import tkinter as tk
from tkinter import ttk, messagebox
from typing import Callable, Optional


# ---------------------------------------------------------------------------
# Theme palette
# ---------------------------------------------------------------------------

DARK = {
    "bg": "#000000",
    "surface": "#0A0A0A",
    "surface_hover": "#0F0F0F",
    "border": "#202020",
    "border_hover": "#3A3A3A",
    "text": "#FFFFFF",
    "text_secondary": "#A1A1AA",
    "text_muted": "#71717A",
    "accent": "#008CFF",
    "accent_hover": "#007BE0",
    "success": "#22C55E",
    "warning": "#F59E0B",
    "error": "#EF4444",
}

LIGHT = {
    "bg": "#F5F5F7",
    "surface": "#FFFFFF",
    "surface_hover": "#F0F0F3",
    "border": "#D1D1D6",
    "border_hover": "#B8B8C0",
    "text": "#1A1A1A",
    "text_secondary": "#6E6E73",
    "text_muted": "#8E8E93",
    "accent": "#008CFF",
    "accent_hover": "#007BE0",
    "success": "#22C55E",
    "warning": "#F59E0B",
    "error": "#EF4444",
}


def apply_theme(root: tk.Tk, theme: str) -> dict:
    """Apply a theme (dark | light | system) to the root window.
    Returns the resolved palette dict. 'system' resolves to dark on Windows
    by default (tkinter has no native dark-mode detection without ctypes)."""
    palette = DARK if theme in ("dark", "system") else LIGHT
    root.configure(bg=palette["bg"])
    style = ttk.Style(root)
    try:
        style.theme_use("clam")
    except Exception:
        pass
    # Configure common ttk widgets
    style.configure("TFrame", background=palette["surface"], bordercolor=palette["border"])
    style.configure("TLabel", background=palette["surface"], foreground=palette["text"])
    style.configure("TButton",
                    background=palette["surface"],
                    foreground=palette["text"],
                    bordercolor=palette["border"],
                    focuscolor=palette["accent"])
    style.map("TButton",
              background=[("active", palette["surface_hover"])],
              foreground=[("active", palette["text"])])
    return palette


# ---------------------------------------------------------------------------
# Themed button helper
# ---------------------------------------------------------------------------

def themed_button(parent, text, command, style="accent", **kwargs):
    """Create a themed tk.Button (ttk buttons don't support custom fg/bg well)."""
    palette = DARK  # default; caller can override via kwargs 'palette'
    palette = kwargs.pop("palette", palette)
    bg_map = {
        "accent": palette["accent"],
        "outline": palette["surface"],
        "danger": palette["surface"],
        "success": palette["success"],
    }
    fg_map = {
        "accent": "#FFFFFF",
        "outline": palette["text"],
        "danger": palette["error"],
        "success": "#FFFFFF",
    }
    active_map = {
        "accent": palette["accent_hover"],
        "outline": palette["surface_hover"],
        "danger": palette["error"],
        "success": palette["success"],
    }
    btn = tk.Button(
        parent,
        text=text,
        command=command,
        bg=bg_map.get(style, palette["accent"]),
        fg=fg_map.get(style, palette["text"]),
        activebackground=active_map.get(style, palette["accent_hover"]),
        activeforeground=fg_map.get(style, palette["text"]),
        relief="flat",
        bd=0,
        padx=16,
        pady=8,
        font=("Segoe UI", 10),
        cursor="hand2",
        **kwargs,
    )
    # Hover effects
    def _enter(e):
        btn.configure(bg=active_map.get(style, palette["accent_hover"]))
    def _leave(e):
        btn.configure(bg=bg_map.get(style, palette["accent"]))
    btn.bind("<Enter>", _enter)
    btn.bind("<Leave>", _leave)
    return btn


def _fmt_bytes(b) -> str:
    try:
        b = int(b)
    except (TypeError, ValueError):
        return "0 B"
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if b < 1024:
            return f"{b:.0f} {unit}" if unit == "B" else f"{b:.2f} {unit}"
        b /= 1024
    return f"{b:.2f} PB"


def _fmt_time(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


# ---------------------------------------------------------------------------
# Modal dialogs
# ---------------------------------------------------------------------------

class ConfirmDialog:
    """Modal confirmation dialog. Returns True if user confirms."""

    def __init__(self, parent, title: str, message: str, detail: str = "",
                 confirm_text: str = "Proceed", cancel_text: str = "Cancel",
                 palette: Optional[dict] = None, destructive: bool = False):
        self.result = False
        self.palette = palette or DARK

        self.top = tk.Toplevel(parent)
        self.top.title(title)
        self.top.configure(bg=self.palette["bg"])
        self.top.resizable(False, False)
        self.top.transient(parent)
        self.top.grab_set()

        # Center on parent
        self.top.update_idletasks()
        pw = max(parent.winfo_width(), 400); ph = max(parent.winfo_height(), 300)
        px = parent.winfo_rootx(); py = parent.winfo_rooty()
        w = 460; h = 240
        x = px + (pw - w) // 2
        y = py + (ph - h) // 2
        self.top.geometry(f"{w}x{h}+{x}+{y}")

        frame = tk.Frame(self.top, bg=self.palette["surface"], padx=24, pady=20)
        frame.pack(fill="both", expand=True)

        tk.Label(frame, text=title, bg=self.palette["surface"],
                 fg=self.palette["text"], font=("Segoe UI", 12, "bold")).pack(anchor="w")
        tk.Label(frame, text=message, bg=self.palette["surface"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10),
                 wraplength=400, justify="left").pack(anchor="w", pady=(8, 4))
        if detail:
            tk.Label(frame, text=detail, bg=self.palette["surface"],
                     fg=self.palette["text_muted"], font=("Segoe UI", 9),
                     wraplength=400, justify="left").pack(anchor="w", pady=(0, 4))

        btn_frame = tk.Frame(frame, bg=self.palette["surface"])
        btn_frame.pack(anchor="e", pady=(16, 0))

        style_btn = "danger" if destructive else "accent"
        themed_button(btn_frame, cancel_text, self._cancel, style="outline", palette=self.palette).pack(side="right", padx=(8, 0))
        themed_button(btn_frame, confirm_text, self._confirm, style=style_btn, palette=self.palette).pack(side="right")

        self.top.wait_window(self.top)

    def _confirm(self):
        self.result = True
        self.top.destroy()

    def _cancel(self):
        self.result = False
        self.top.destroy()


class ProgressDialog:
    """Non-blocking progress modal with cancel support and real-time updates.

    Uses a thread-safe queue.Queue to receive progress dicts from background
    worker threads. The Tkinter main thread polls the queue via after() and
    updates all widgets — never touches Tk widgets from a worker thread.
    """

    def __init__(self, parent, title: str = "Operation in Progress",
                 palette: Optional[dict] = None):
        self.palette = palette or DARK
        self.cancelled = False
        self.cancel_cb: Optional[Callable] = None
        self.cancel_event: Optional[threading.Event] = None
        self._queue: "queue.Queue[dict]" = queue.Queue()
        self._closed = False
        self._bar_indeterminate = True

        self.top = tk.Toplevel(parent)
        self.top.title(title)
        self.top.configure(bg=self.palette["bg"])
        self.top.resizable(False, False)
        self.top.transient(parent)
        self.top.grab_set()

        self.top.update_idletasks()
        pw = max(parent.winfo_width(), 400); ph = max(parent.winfo_height(), 300)
        px = parent.winfo_rootx(); py = parent.winfo_rooty()
        w = 460; h = 300
        x = px + (pw - w) // 2
        y = py + (ph - h) // 2
        self.top.geometry(f"{w}x{h}+{x}+{y}")

        frame = tk.Frame(self.top, bg=self.palette["surface"], padx=24, pady=20)
        frame.pack(fill="both", expand=True)

        self.title_lbl = tk.Label(frame, text=title, bg=self.palette["surface"],
                                  fg=self.palette["text"], font=("Segoe UI", 12, "bold"))
        self.title_lbl.pack(anchor="w")
        self.msg_lbl = tk.Label(frame, text="Preparing...", bg=self.palette["surface"],
                                fg=self.palette["text_secondary"], font=("Segoe UI", 10))
        self.msg_lbl.pack(anchor="w", pady=(8, 4))

        # Progress bar
        self.pct_var = tk.StringVar(value="Measuring work…")
        self.bar = ttk.Progressbar(frame, length=400, mode="indeterminate")
        self.bar.pack(anchor="w", pady=(10, 2))
        self.bar.start(12)
        self.pct_lbl = tk.Label(frame, textvariable=self.pct_var, bg=self.palette["surface"],
                                fg=self.palette["text"], font=("Segoe UI", 18, "bold"))
        self.pct_lbl.pack(anchor="w")

        # Detailed metrics row
        metrics = tk.Frame(frame, bg=self.palette["surface"])
        metrics.pack(fill="x", pady=(10, 0))

        self.files_lbl = tk.Label(metrics, text="Work completed: waiting for measured total", bg=self.palette["surface"],
                                  fg=self.palette["text_secondary"], font=("Segoe UI", 9))
        self.files_lbl.pack(anchor="w")
        self.deleted_lbl = tk.Label(metrics, text="Moved to Recycle Bin: 0", bg=self.palette["surface"],
                                    fg=self.palette["text_secondary"], font=("Segoe UI", 9))
        self.deleted_lbl.pack(anchor="w")
        self.space_lbl = tk.Label(metrics, text="Moved to Recycle Bin: 0 B", bg=self.palette["surface"],
                                  fg=self.palette["text_secondary"], font=("Segoe UI", 9))
        self.space_lbl.pack(anchor="w")
        self.elapsed_lbl = tk.Label(metrics, text="Elapsed: 00:00:00", bg=self.palette["surface"],
                                    fg=self.palette["text_secondary"], font=("Segoe UI", 9))
        self.elapsed_lbl.pack(anchor="w")

        self.current_file_lbl = tk.Label(metrics, text="Current: —", bg=self.palette["surface"],
                                         fg=self.palette["text_muted"], font=("Segoe UI", 8),
                                         wraplength=400, justify="left")
        self.current_file_lbl.pack(anchor="w", pady=(4, 0))

        self.log_lbl = tk.Label(frame, text="", bg=self.palette["surface"],
                                fg=self.palette["text_muted"], font=("Segoe UI", 8),
                                wraplength=400, justify="left")
        self.log_lbl.pack(anchor="w", pady=(8, 0))

        btn_frame = tk.Frame(frame, bg=self.palette["surface"])
        btn_frame.pack(anchor="e", pady=(14, 0))
        self.cancel_btn = themed_button(btn_frame, "Cancel", self._do_cancel, style="outline",
                                        palette=self.palette)
        self.cancel_btn.pack(side="right")

        self.top.protocol("WM_DELETE_WINDOW", self._do_cancel)

        # Start polling the queue for progress updates (main thread only)
        self._poll_queue()

        self.top.wait_window(self.top)

    # ------------------------------------------------------------------
    # Queue polling — runs on Tkinter main thread via after()
    # ------------------------------------------------------------------
    def _poll_queue(self):
        if self._closed:
            return
        try:
            while True:
                info = self._queue.get_nowait()
                self._update_from_info(info)
        except queue.Empty:
            pass
        except Exception:
            pass
        try:
            if not self._closed and self.top.winfo_exists():
                self.top.after(100, self._poll_queue)
        except tk.TclError:
            self._closed = True

    def _update_from_info(self, info: dict):
        """Update all progress widgets from a progress info dict."""
        try:
            status = info.get("status", "")
            percent = info.get("percent", 0)
            indeterminate = info.get("indeterminate", percent is None)
            if indeterminate:
                if not self._bar_indeterminate:
                    self.bar.configure(mode="indeterminate")
                    self.bar.start(12)
                    self._bar_indeterminate = True
                self.pct_var.set("Measuring work…")
            else:
                if self._bar_indeterminate:
                    self.bar.stop()
                    self.bar.configure(mode="determinate")
                    self._bar_indeterminate = False
                percent = max(0, min(100, int(percent or 0)))
                self.bar["value"] = percent
                self.pct_var.set(f"{percent}%")

            message = info.get("message", "")
            if message:
                self.msg_lbl.configure(text=message)

            current = info.get("current", 0)
            total = info.get("total", 0)
            work_label = info.get("work_label", "Work completed")
            if total:
                self.files_lbl.configure(text=f"{work_label}: {current} / {total}")
            else:
                self.files_lbl.configure(text=f"{work_label}: {current}")

            deleted = info.get("files_deleted", 0)
            moved = info.get("items_moved", deleted)
            skipped = info.get("items_skipped", 0)
            self.deleted_lbl.configure(text=f"Moved to Recycle Bin: {moved} · Skipped: {skipped}")

            moved_bytes = info.get("space_moved_to_recycle_bin_bytes", 0)
            reclaimed = info.get("disk_space_reclaimed_bytes", 0)
            self.space_lbl.configure(
                text=f"Moved to Recycle Bin: {_fmt_bytes(moved_bytes)} · Disk reclaimed: {_fmt_bytes(reclaimed)}"
            )

            elapsed = info.get("elapsed_seconds", 0)
            self.elapsed_lbl.configure(text=f"Elapsed: {_fmt_time(elapsed)}")

            cur_file = info.get("current_file", "")
            if cur_file:
                self.current_file_lbl.configure(text=f"Current: {cur_file}")
            else:
                self.current_file_lbl.configure(text="Current: —")

            log = info.get("log", "")
            if log:
                self.log_lbl.configure(text=log)

            # Change message color based on status
            if status in ("done", "completed"):
                self.msg_lbl.configure(fg=self.palette["success"])
            elif status in ("completed-with-errors", "error"):
                self.msg_lbl.configure(fg=self.palette["warning"])
            elif status == "cancelled":
                self.msg_lbl.configure(fg=self.palette["error"])
        except tk.TclError:
            self._closed = True

    # ------------------------------------------------------------------
    # Thread-safe progress entry point — called from worker thread
    # ------------------------------------------------------------------
    def set_progress(self, info: dict):
        """Called from a background worker thread. Puts progress into the queue.

        The Tkinter main thread picks it up via _poll_queue() and updates
        widgets safely on the main thread.
        """
        try:
            self._queue.put(info)
        except Exception:
            pass

    # Backward-compatible wrapper: old callers passed (percent, message, log)
    def set_progress_simple(self, percent: int, message: str, log: str = ""):
        self.set_progress({
            "status": "cleaning",
            "current": percent,
            "total": 100,
            "percent": percent,
            "current_file": "",
            "files_deleted": 0,
            "space_freed_bytes": 0,
            "elapsed_seconds": 0,
            "message": message,
            "log": log,
        })

    def set_cancel_handler(self, cb: Callable):
        self.cancel_cb = cb

    def _do_cancel(self):
        self.cancelled = True
        if self.cancel_cb:
            try:
                self.cancel_cb()
            except Exception:
                pass
            try:
                self.cancel_btn.configure(state="disabled", text="Cancelling…")
                self.msg_lbl.configure(text="Finishing the current safe step and cancelling…",
                                       fg=self.palette["warning"])
                return
            except tk.TclError:
                self._closed = True
        try:
            self.top.destroy()
        except tk.TclError:
            pass

    def close(self):
        self._closed = True
        try:
            if self._bar_indeterminate:
                self.bar.stop()
            self.top.destroy()
        except tk.TclError:
            pass


class ResultDialog:
    """Result/info modal."""

    def __init__(self, parent, title: str, html_like_text: str,
                 palette: Optional[dict] = None, ok_text: str = "Close"):
        self.palette = palette or DARK
        self.top = tk.Toplevel(parent)
        self.top.title(title)
        self.top.configure(bg=self.palette["bg"])
        self.top.resizable(True, True)
        self.top.transient(parent)
        self.top.grab_set()

        self.top.update_idletasks()
        pw = parent.winfo_width(); ph = parent.winfo_height()
        px = parent.winfo_rootx(); py = parent.winfo_rooty()
        w = 560; h = 420
        x = px + (pw - w) // 2
        y = py + (ph - h) // 2
        self.top.geometry(f"{w}x{h}+{x}+{y}")

        frame = tk.Frame(self.top, bg=self.palette["surface"], padx=20, pady=16)
        frame.pack(fill="both", expand=True)

        txt = tk.Text(frame, bg=self.palette["surface"], fg=self.palette["text"],
                      font=("Consolas", 9), wrap="word", relief="flat", padx=8, pady=8)
        txt.pack(fill="both", expand=True)
        txt.insert("1.0", html_like_text)
        txt.configure(state="disabled")

        btn_frame = tk.Frame(frame, bg=self.palette["surface"])
        btn_frame.pack(anchor="e", pady=(12, 0))
        themed_button(btn_frame, ok_text, self.top.destroy, style="accent", palette=self.palette).pack(side="right")

        self.top.wait_window(self.top)
