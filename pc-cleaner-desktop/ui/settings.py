"""
WEBZONEBW PC Cleaner — Desktop UI: Settings
============================================
Theme (dark/light/system), DPI awareness, preferences. Searchable.
Stored locally in SQLite.
"""

from __future__ import annotations

import tkinter as tk
from tkinter import ttk

from core.db import get_all_settings, set_setting
from ui.widgets import themed_button


class SettingsView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self._build()
        self._load_settings()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Settings", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Configure theme, DPI and cleanup preferences. All settings stored locally.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        # Search
        search_frame = tk.Frame(self.frame, bg=self.palette["bg"])
        search_frame.pack(fill="x", padx=24, pady=(10, 0))
        tk.Label(search_frame, text="Search settings:", bg=self.palette["bg"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 10)).pack(side="left")
        self.search_var = tk.StringVar()
        self.search_var.trace("w", lambda *a: self._render())
        search_entry = tk.Entry(search_frame, textvariable=self.search_var, width=30,
                                bg=self.palette["surface"], fg=self.palette["text"],
                                insertbackground=self.palette["text"], relief="flat", bd=1)
        search_entry.pack(side="left", padx=(8, 0))

        self.scroll = tk.Frame(self.frame, bg=self.palette["bg"])
        self.scroll.pack(fill="both", expand=True, padx=24, pady=(14, 0))

        self._render()

    def _render(self):
        for w in self.scroll.winfo_children():
            w.destroy()
        q = self.search_var.get().lower()
        settings = get_all_settings()
        # Order settings
        order = ["theme", "dpi_aware", "recycle_bin_default", "skip_locked_files",
                 "exclude_system_dirs", "large_file_min_size_mb",
                 "deep_clean_temp", "deep_clean_logs", "deep_clean_cache",
                 "deep_clean_error_reports", "deep_clean_memory_dumps"]
        ordered = {}
        for k in order:
            if k in settings:
                ordered[k] = settings.pop(k)
        ordered.update(settings)

        row = 0
        for key, value in ordered.items():
            if q and q not in key.lower() and q not in value.lower():
                continue
            card = tk.Frame(self.scroll, bg=self.palette["surface"], bd=1,
                            highlightbackground=self.palette["border"], highlightthickness=0)
            card.pack(fill="x", pady=3)
            inner = tk.Frame(card, bg=self.palette["surface"], padx=14, pady=10)
            inner.pack(fill="x")
            tk.Label(inner, text=key.replace("_", " ").title(), bg=self.palette["surface"],
                     fg=self.palette["text"], font=("Segoe UI", 10, "bold")).pack(anchor="w")
            tk.Label(inner, text=value, bg=self.palette["surface"],
                     fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(anchor="w", pady=(2, 0))

            # Editable controls for key settings
            ctrl = tk.Frame(inner, bg=self.palette["surface"])
            ctrl.pack(anchor="e", pady=(6, 0))

            if key == "theme":
                self.theme_var = tk.StringVar(value=value)
                for t, label in [("system", "System"), ("dark", "Dark"), ("light", "Light")]:
                    rb = tk.Radiobutton(ctrl, text=label, variable=self.theme_var, value=t,
                                        bg=self.palette["surface"], fg=self.palette["text"],
                                        selectcolor=self.palette["surface"],
                                        activebackground=self.palette["surface"],
                                        command=self._on_theme_change, font=("Segoe UI", 9))
                    rb.pack(side="left", padx=(0, 8))
            elif key in ("recycle_bin_default", "skip_locked_files", "exclude_system_dirs", "dpi_aware"):
                var = tk.BooleanVar(value=value.lower() == "true")
                cb = tk.Checkbutton(ctrl, text="Enabled", variable=var,
                                    bg=self.palette["surface"], fg=self.palette["text"],
                                    selectcolor=self.palette["surface"],
                                    activebackground=self.palette["surface"],
                                    command=lambda k=key, v=var: self._on_bool(k, v),
                                    font=("Segoe UI", 9))
                cb.pack(side="left")
            elif key == "large_file_min_size_mb":
                tk.Label(ctrl, text="MB:", bg=self.palette["surface"],
                         fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(side="left", padx=(0, 4))
                ent = tk.Entry(ctrl, width=6)
                ent.insert(0, value)
                ent.pack(side="left")
                ent.bind("<FocusOut>", lambda e, k=key, w=ent: self._on_int(k, w))
            row += 1

        if row == 0:
            tk.Label(self.scroll, text="No matching settings.", bg=self.palette["bg"],
                     fg=self.palette["text_muted"], font=("Segoe UI", 10)).pack(anchor="w", pady=20)

        # Info about local storage
        info = tk.Frame(self.frame, bg=self.palette["bg"])
        info.pack(fill="x", padx=24, pady=(20, 0))
        tk.Label(info, text="All settings and history are stored locally in SQLite at:",
                 bg=self.palette["bg"], fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(anchor="w")
        tk.Label(info, text="%LOCALAPPDATA%\\WebZoneBW\\PC Cleaner\\pc_cleaner.db",
                 bg=self.palette["bg"], fg=self.palette["accent"], font=("Segoe UI", 9, "bold")).pack(anchor="w")

    def _on_theme_change(self):
        val = self.theme_var.get()
        set_setting("theme", val)
        self.app.apply_theme(val)

    def _on_bool(self, key, var):
        set_setting(key, "true" if var.get() else "false")

    def _on_int(self, key, widget):
        try:
            int(widget.get())
            set_setting(key, widget.get())
        except ValueError:
            pass

    def _load_settings(self):
        # Ensure theme reflects saved value
        theme = get_all_settings().get("theme", "system")
        self.app.apply_theme(theme)

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
        self.scroll.configure(bg=palette["bg"])
        self._render()
