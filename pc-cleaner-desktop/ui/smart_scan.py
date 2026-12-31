"""
WEBZONEBW PC Cleaner — Desktop UI: One-Click Smart Scan
=======================================================
Scan temp files, browser caches, disk, RAM, CPU. Review results before
applying any cleanup. Review screen is mandatory.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk
import threading

from core import scanner as scanmod
from core import cleaner as cleanmod
from core.db import record_scan, record_cleanup
from ui.widgets import ConfirmDialog, ResultDialog, ProgressDialog, themed_button


class SmartScanView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.scan_result = None
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="One-Click Smart Scan", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Scans temp files, browser caches, disk, RAM and CPU. Review results before cleaning.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        # Scan button row
        btn_row = tk.Frame(self.frame, bg=self.palette["bg"])
        btn_row.pack(fill="x", padx=24, pady=(16, 0))
        self.scan_btn = themed_button(btn_row, "Start Smart Scan", self._start_scan,
                                      style="accent", palette=self.palette)
        self.scan_btn.pack(anchor="w")
        clean_label = ("Clean Selected Items" if cleanmod.CLEANUP_ENABLED else
                       "Cleanup disabled pending Windows safety verification")
        self.clean_btn = themed_button(btn_row, clean_label, self._start_cleanup,
                                       style="outline", palette=self.palette)
        self.clean_btn.pack(anchor="w", pady=(8, 0))
        self.clean_btn.configure(state="disabled")

        # Results area
        self.results_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        self.results_frame.pack(fill="both", expand=True, padx=24, pady=(16, 0))
        self.empty_lbl = tk.Label(self.results_frame, text="No scan results yet. Click Start Smart Scan.",
                                  bg=self.palette["bg"], fg=self.palette["text_muted"],
                                  font=("Segoe UI", 11))
        self.empty_lbl.pack(anchor="w", pady=40)

    def _start_scan(self):
        self.scan_btn.configure(state="disabled")
        self.clean_btn.configure(state="disabled")
        self._clear_results()

        dlg = ProgressDialog(self.frame.winfo_toplevel(), "Scanning...", palette=self.palette)
        cancel_event = threading.Event()

        def on_cancel():
            cancel_event.set()

        dlg.set_cancel_handler(on_cancel)

        def worker():
            try:
                engine = scanmod.ScanEngine(
                    cancel_event=cancel_event,
                    progress_cb=dlg.set_progress,
                )
                result = engine.scan_quick()
                self.frame.after(0, lambda: self._scan_done(result, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._scan_error(str(e), dlg))

        t = threading.Thread(target=worker, daemon=True)
        t.start()

        # Wait for dialog (modal) — worker runs in background; dialog closes itself via worker callback
        # We don't block here; worker calls _scan_done which closes dlg.

    def _scan_done(self, result, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        self.scan_result = result
        self.clean_btn.configure(state="normal" if cleanmod.CLEANUP_ENABLED else "disabled")
        self._render_results(result)
        try:
            record_scan(
                scan_id=result.scan_id,
                scan_type=result.scan_type,
                status=result.status,
                files_found=result.files_found,
                space_recoverable_bytes=result.space_recoverable_bytes,
                categories=result.categories,
            )
        except Exception:
            pass

    def _scan_error(self, msg, dlg):
        dlg.close()
        self.scan_btn.configure(state="normal")
        ResultDialog(self.frame.winfo_toplevel(), "Scan Error", msg, palette=self.palette)

    def _clear_results(self):
        for w in self.results_frame.winfo_children():
            w.destroy()
        self.empty_lbl = tk.Label(self.results_frame, text="No scan results yet. Click Start Smart Scan.",
                                  bg=self.palette["bg"], fg=self.palette["text_muted"],
                                  font=("Segoe UI", 11))
        self.empty_lbl.pack(anchor="w", pady=40)

    def _render_results(self, result):
        self.empty_lbl.pack_forget()
        # Summary cards
        summary = tk.Frame(self.results_frame, bg=self.palette["bg"])
        summary.pack(fill="x", pady=(0, 12))

        def card(label, value, color_key="text"):
            c = tk.Frame(summary, bg=self.palette["surface"], bd=1,
                         highlightbackground=self.palette["border"], highlightthickness=0)
            c.pack(side="left", fill="x", expand=True, padx=(0, 8))
            tk.Label(c, text=label, bg=self.palette["surface"],
                     fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(anchor="w", padx=12, pady=(10, 2))
            tk.Label(c, text=value, bg=self.palette["surface"],
                     fg=self.palette[color_key], font=("Segoe UI", 20, "bold")).pack(anchor="w", padx=12, pady=(0, 10))

        card("Files Found", str(result.files_found), "text")
        card("Recoverable", self._fmt_bytes(result.space_recoverable_bytes), "accent")

        # Categories
        cats = result.categories
        row = 0
        grid = tk.Frame(self.results_frame, bg=self.palette["bg"])
        grid.pack(fill="both", expand=True)

        # Temp files
        temp_items = cats.get("tempFiles", [])
        if temp_items:
            self._category_block(grid, "Temporary Files", temp_items, row, 0)
            row += 1

        # Disk
        disks = cats.get("disks", [])
        if disks:
            self._disk_block(grid, disks, row, 0)
            row += 1

        # RAM / CPU
        mem = cats.get("ram", [{}])[0] if cats.get("ram") else {}
        cpu = cats.get("cpu", [{}])[0] if cats.get("cpu") else {}
        sys_row = tk.Frame(grid, bg=self.palette["bg"])
        sys_row.grid(row=row, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        mem_pct = mem.get("percentUsed")
        cpu_pct = cpu.get("usagePercent")
        mem_text = f"{mem_pct}% used" if isinstance(mem_pct, (int, float)) else "unavailable"
        cpu_text = f"{cpu_pct}% used" if isinstance(cpu_pct, (int, float)) else "unavailable"
        tk.Label(sys_row, text=f"RAM: {mem_text}   |   CPU: {cpu_text}",
                 bg=self.palette["bg"], fg=self.palette["text_secondary"],
                 font=("Segoe UI", 10)).pack(anchor="w")

    def _category_block(self, parent, title, items, row, col):
        block = tk.Frame(parent, bg=self.palette["surface"], bd=1,
                         highlightbackground=self.palette["border"], highlightthickness=0)
        block.grid(row=row, column=col, sticky="nsew", padx=(0, 8), pady=(0, 8))
        parent.grid_columnconfigure(col, weight=1)
        head = tk.Frame(block, bg=self.palette["surface_hover"])
        head.pack(fill="x")
        tk.Label(head, text=title, bg=self.palette["surface_hover"],
                 fg=self.palette["text"], font=("Segoe UI", 10, "bold")).pack(anchor="w", padx=10, pady=8)
        body = tk.Frame(block, bg=self.palette["surface"])
        body.pack(fill="both", expand=True, padx=10, pady=(0, 10))
        byte_values = [it.get("bytes") for it in items
                       if isinstance(it.get("bytes"), (int, float)) and it.get("bytes") >= 0]
        file_values = [it.get("files") for it in items
                       if isinstance(it.get("files"), int) and it.get("files") >= 0]
        total_bytes = sum(byte_values) if byte_values else None
        total_files = sum(file_values) if file_values else None
        count_text = f"{total_files} files" if total_files is not None else "File count unavailable"
        tk.Label(body, text=f"{count_text} · {self._fmt_bytes(total_bytes)}",
                 bg=self.palette["surface"], fg=self.palette["text_secondary"],
                 font=("Segoe UI", 9)).pack(anchor="w")
        for it in items[:6]:
            line = tk.Frame(body, bg=self.palette["surface"])
            line.pack(fill="x", pady=1)
            tk.Label(line, text=it.get("path", ""), bg=self.palette["surface"],
                     fg=self.palette["text"], font=("Segoe UI", 8),
                     wraplength=240, justify="left").pack(anchor="w")
            tk.Label(line, text=self._fmt_bytes(it.get("bytes", 0)),
                     bg=self.palette["surface"], fg=self.palette["text_muted"],
                     font=("Segoe UI", 8)).pack(anchor="e")
        if len(items) > 6:
            tk.Label(body, text=f"... and {len(items) - 6} more",
                     bg=self.palette["surface"], fg=self.palette["text_muted"],
                     font=("Segoe UI", 8, "italic")).pack(anchor="w")

    def _disk_block(self, parent, disks, row, col):
        block = tk.Frame(parent, bg=self.palette["surface"], bd=1,
                         highlightbackground=self.palette["border"], highlightthickness=0)
        block.grid(row=row, column=col, sticky="nsew", padx=(0, 8), pady=(0, 8))
        parent.grid_columnconfigure(col, weight=1)
        head = tk.Frame(block, bg=self.palette["surface_hover"])
        head.pack(fill="x")
        tk.Label(head, text="Drives", bg=self.palette["surface_hover"],
                 fg=self.palette["text"], font=("Segoe UI", 10, "bold")).pack(anchor="w", padx=10, pady=8)
        body = tk.Frame(block, bg=self.palette["surface"])
        body.pack(fill="x", padx=10, pady=(0, 10))
        for d in disks:
            line = tk.Frame(body, bg=self.palette["surface"])
            line.pack(fill="x", pady=1)
            tk.Label(line, text=d.get("drive", ""), bg=self.palette["surface"],
                     fg=self.palette["text"], font=("Segoe UI", 9)).pack(anchor="w")
            percent = d.get("percentUsed")
            usage = f"{percent}% used" if isinstance(percent, (int, float)) else "Usage unavailable"
            tk.Label(line, text=f"{usage} · {self._fmt_bytes(d.get('freeBytes'))} free",
                     bg=self.palette["surface"], fg=self.palette["text_secondary"],
                     font=("Segoe UI", 8)).pack(anchor="e")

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

    def _start_cleanup(self):
        if not cleanmod.CLEANUP_ENABLED:
            ResultDialog(self.frame.winfo_toplevel(), "Cleanup Disabled",
                         "Destructive cleanup is disabled until native Windows safety behavior is verified.",
                         palette=self.palette)
            return
        if not self.scan_result:
            return
        # Review: show what will be cleaned
        temp_items = self.scan_result.categories.get("tempFiles", [])
        if not temp_items:
            ResultDialog(self.frame.winfo_toplevel(), "Nothing to clean",
                         "No temporary files found to clean.", palette=self.palette)
            return
        total = sum(it.get("bytes", 0) for it in temp_items)
        detail = "\n".join(f"• {it.get('path', '')} ({self._fmt_bytes(it.get('bytes', 0))})" for it in temp_items[:10])
        if len(temp_items) > 10:
            detail += f"\n... and {len(temp_items) - 10} more"
        dlg = ConfirmDialog(
            self.frame.winfo_toplevel(), "Confirm Smart Cleanup",
            f"This will move {len(temp_items)} temporary item(s) ({self._fmt_bytes(total)}) to the Recycle Bin.",
            detail=detail,
            confirm_text="Move to Recycle Bin", cancel_text="Cancel",
            palette=self.palette,
        )
        if not dlg.result:
            return
        self._do_cleanup(temp_items)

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
                self.frame.after(0, lambda: self._cleanup_done(result, dlg))
            except Exception as e:
                self.frame.after(0, lambda: self._cleanup_error(str(e), dlg))
            finally:
                self._cleanup_running = False

        threading.Thread(target=worker, daemon=True).start()

    def _cleanup_done(self, result, dlg):
        dlg.close()
        msg = (f"Cleanup complete.\n"
               f"Files moved to Recycle Bin: {result.get('filesDeleted', 0)}\n"
               f"Bytes moved to Recycle Bin: {self._fmt_bytes(result.get('spaceMovedToRecycleBinBytes', 0))}\n"
               "Disk space reclaimed: not measured (items remain in Recycle Bin).")
        if result.get("errors"):
            msg += f"\n\n{len(result['errors'])} item(s) could not be cleaned (locked or protected)."
        try:
            record_cleanup(
                cleanup_id=f"CLEAN-{result.get('completedAt', '')}",
                operation_type="temp-files",
                status=result.get("status", "completed"),
                files_deleted=result.get("filesDeleted", 0),
                space_freed_bytes=result.get("diskSpaceReclaimedBytes", 0),
                errors_count=len(result.get("errors", [])),
                details=result,
                space_moved_bytes=result.get("spaceMovedToRecycleBinBytes", 0),
            )
        except Exception:
            pass
        ResultDialog(self.frame.winfo_toplevel(), "Cleanup Complete", msg, palette=self.palette)
        # Refresh scan state
        self.clean_btn.configure(state="disabled")

    def _cleanup_error(self, msg, dlg):
        dlg.close()
        ResultDialog(self.frame.winfo_toplevel(), "Cleanup Failed", msg, palette=self.palette)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
