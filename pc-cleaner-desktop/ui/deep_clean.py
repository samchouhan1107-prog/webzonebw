"""
WEBZONEBW PC Cleaner — Desktop UI: Deep Clean
=============================================
Deep clean temp files, application logs, safe cache directories, Windows
error reports, memory dumps. Skips active, locked and protected files.
Review-before-clean.
"""

from __future__ import annotations

import tkinter as tk
import threading

from core import scanner as scanmod
from core import cleaner as cleanmod
from core.db import record_cleanup
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class DeepCleanView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.categories = {}
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Deep Clean", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Cleans temp files, app logs, caches, error reports and memory dumps. "
                           "Locked and protected files are skipped.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        btn_row = tk.Frame(self.frame, bg=self.palette["bg"])
        btn_row.pack(fill="x", padx=24, pady=(16, 0))
        self.scan_btn = themed_button(btn_row, "Scan for Deep Clean Items", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(anchor="w")
        clean_label = ("Clean Selected Categories" if cleanmod.CLEANUP_ENABLED else
                       "Cleanup disabled pending Windows safety verification")
        self.clean_btn = themed_button(btn_row, clean_label, self._start_cleanup,
                                       style="outline", palette=self.palette)
        self.clean_btn.pack(anchor="w", pady=(8, 0))
        self.clean_btn.configure(state="disabled")

        self.results_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        self.results_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        self.empty_lbl = tk.Label(self.results_frame, text="No deep clean results yet.",
                                  bg=self.palette["bg"], fg=self.palette["text_muted"],
                                  font=("Segoe UI", 11))
        self.empty_lbl.pack(anchor="w", pady=40)

    def _start_scan(self):
        self.scan_btn.configure(state="disabled")
        self.clean_btn.configure(state="disabled")
        self._clear_results()

        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Deep clean scan...", palette=self.palette)
        cancel_event = threading.Event()
        dlg.set_cancel_handler(cancel_event.set)

        def worker():
            try:
                engine = scanmod.ScanEngine(cancel_event=cancel_event, progress_cb=dlg.set_progress)
                # Full scan includes temp + browser caches
                result = engine.scan_full(min_size_mb=100.0)
                self.frame.after(0, lambda: self._scan_done(result, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._scan_error(str(e), dlg))

        threading.Thread(target=worker, daemon=True).start()

    def _scan_done(self, result, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.scan_result = result
        self.clean_btn.configure(state="normal" if cleanmod.CLEANUP_ENABLED else "disabled")
        self._render(result)

    def _scan_error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _clear_results(self):
        for w in self.results_frame.winfo_children():
            w.destroy()
        self.empty_lbl = tk.Label(self.results_frame, text="No deep clean results yet.",
                                  bg=self.palette["bg"], fg=self.palette["text_muted"],
                                  font=("Segoe UI", 11))
        self.empty_lbl.pack(anchor="w", pady=40)

    def _render(self, result):
        self.empty_lbl.pack_forget()
        cats = result.categories
        grid = tk.Frame(self.results_frame, bg=self.palette["bg"])
        grid.pack(fill="both", expand=True)

        def block(title, key, row, col, byte_key="bytes", file_key="files"):
            items = cats.get(key, [])
            b = tk.Frame(grid, bg=self.palette["surface"], bd=1,
                         highlightbackground=self.palette["border"], highlightthickness=0)
            b.grid(row=row, column=col, sticky="nsew", padx=(0, 8), pady=(0, 8))
            grid.grid_columnconfigure(col, weight=1)
            head = tk.Frame(b, bg=self.palette["surface_hover"])
            head.pack(fill="x")
            tk.Label(head, text=title, bg=self.palette["surface_hover"],
                     fg=self.palette["text"], font=("Segoe UI", 10, "bold")).pack(anchor="w", padx=10, pady=8)
            body = tk.Frame(b, bg=self.palette["surface"])
            body.pack(fill="both", expand=True, padx=10, pady=(0, 10))
            total_bytes = sum(it.get(byte_key, 0) for it in items)
            total_files = sum(it.get(file_key, 0) for it in items)
            tk.Label(body, text=f"{total_files} items · {self._fmt_bytes(total_bytes)}",
                     bg=self.palette["surface"], fg=self.palette["text_secondary"],
                     font=("Segoe UI", 9)).pack(anchor="w")
            for it in items[:5]:
                line = tk.Frame(body, bg=self.palette["surface"])
                line.pack(fill="x", pady=1)
                tk.Label(line, text=it.get("path", it.get("browser", it.get("name", ""))),
                         bg=self.palette["surface"], fg=self.palette["text"], font=("Segoe UI", 8),
                         wraplength=240, justify="left").pack(anchor="w")
                tk.Label(line, text=self._fmt_bytes(it.get(byte_key, 0)),
                         bg=self.palette["surface"], fg=self.palette["text_muted"], font=("Segoe UI", 8)).pack(anchor="e")
            if len(items) > 5:
                tk.Label(body, text=f"... and {len(items)-5} more",
                         bg=self.palette["surface"], fg=self.palette["text_muted"],
                         font=("Segoe UI", 8, "italic")).pack(anchor="w")
            self.categories[key] = items

        block("Temporary Files", "tempFiles", 0, 0)
        block("Browser Caches", "browserCaches", 0, 1)
        block("Broken Shortcuts", "brokenShortcuts", 1, 0, byte_key="bytes", file_key="files")
        block("Startup Entries", "startupEntries", 1, 1)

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

    def _start_cleanup(self):
        if not cleanmod.CLEANUP_ENABLED:
            ResultDialog(self.frame.winfo_toplevel(), "Cleanup Disabled",
                         "Destructive cleanup is disabled until native Windows safety behavior is verified.",
                         palette=self.palette)
            return
        if not hasattr(self, "scan_result"):
            return
        # Build a flat list of deletable paths from all categories
        items = []
        for key in ("tempFiles", "browserCaches"):
            for it in self.scan_result.categories.get(key, []):
                if it.get("deletable"):
                    items.append(it)
        if not items:
            ResultDialog(self.frame.winfo_toplevel(), "Nothing to clean",
                         "No deep clean items found.", palette=self.palette)
            return
        total = sum(it.get("bytes", 0) for it in items)
        detail = "\n".join(f"• {it.get('path', '')} ({self._fmt_bytes(it.get('bytes', 0))})" for it in items[:10])
        if len(items) > 10:
            detail += f"\n... and {len(items) - 10} more"
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Deep Clean",
            f"This will move {len(items)} item(s) ({self._fmt_bytes(total)}) to the Recycle Bin. "
            "Locked and protected files are skipped.",
            detail=detail,
            confirm_text="Move to Recycle Bin", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        self._do_cleanup(items)

    def _do_cleanup(self, items):
        # Prevent duplicate cleanup operations
        if getattr(self, "_cleanup_running", False):
            return
        self._cleanup_running = True

        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Cleaning...", palette=self.palette)
        cancel_event = threading.Event()

        def on_cancel():
            cancel_event.set()

        dlg.set_cancel_handler(on_cancel)

        def worker():
            try:
                engine = cleanmod.CleanerEngine(
                    progress_cb=lambda info: dlg.set_progress(info),
                    cancel_event=cancel_event,
                )
                result = engine.cleanup_temp_files(items)
                self.frame.after(0, lambda: self._done(result, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._error(str(e), dlg))
            finally:
                self._cleanup_running = False

        threading.Thread(target=worker, daemon=True).start()

    def _done(self, result, dlg):
        dlg.close()
        msg = (f"Deep clean complete.\n"
               f"Files moved to Recycle Bin: {result.get('filesDeleted', 0)}\n"
               f"Bytes moved to Recycle Bin: {self._fmt_bytes(result.get('spaceMovedToRecycleBinBytes', 0))}\n"
               "Disk space reclaimed: not measured (items remain in Recycle Bin).")
        if result.get("errors"):
            msg += f"\n\n{len(result['errors'])} item(s) could not be cleaned (locked or protected)."
        try:
            record_cleanup(
                cleanup_id=f"DCLEAN-{result.get('completedAt', '')}",
                operation_type="deep-clean",
                status=result.get("status", "completed"),
                files_deleted=result.get("filesDeleted", 0),
                space_freed_bytes=result.get("diskSpaceReclaimedBytes", 0),
                errors_count=len(result.get("errors", [])),
                details=result,
                space_moved_bytes=result.get("spaceMovedToRecycleBinBytes", 0),
            )
        except Exception:
            pass
        ResultDialog(self.frame.winfo_toplevel(), "Deep Clean Complete", msg, palette=self.palette)

    def _error(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Cleanup Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
