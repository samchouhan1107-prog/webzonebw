"""
WEBZONEBW PC Cleaner — Desktop Main Window
==========================================
Application shell: sidebar navigation, theme manager (dark/light/system),
DPI-aware scaling, modal stack, and mode switching between feature views.

No network, no login, no server. Everything is local.
"""

from __future__ import annotations

import ctypes
import os
import sys
import tkinter as tk
from tkinter import ttk

from ui.widgets import apply_theme, DARK, LIGHT, themed_button
from ui.dashboard import DashboardView
from ui.smart_scan import SmartScanView
from ui.deep_clean import DeepCleanView
from ui.junk_cleaner import JunkCleanerView
from ui.large_files import LargeFilesView
from ui.downloads import DownloadsView
from ui.shortcuts import ShortcutsView
from ui.startup import StartupView
from ui.ram_cleaner import RamCleanerView
from ui.installed_apps import InstalledAppsView
from ui.registry_fixer import RegistryFixerView
from ui.settings import SettingsView
from ui.duplicates import DuplicatesView
from ui.repair_toolkit import RepairToolkitView
from ui.history import HistoryView
from ui.resolution_center import ResolutionCenterView
from ui.recycle_bin import RecycleBinView


class PCCleanerApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("WEBZONEBW PC Cleaner")
        self.root.geometry("1100x700")
        self.root.minsize(900, 600)

        # DPI awareness (Windows)
        self._set_dpi_awareness()

        # Theme state (loaded from settings later)
        self.theme = "system"
        self.palette = DARK

        # Build UI
        self._build_layout()

        # Apply initial theme
        self.apply_theme(self.theme)

        # Show dashboard
        self.show_view("dashboard")

    # ------------------------------------------------------------------
    # DPI awareness
    # ------------------------------------------------------------------
    def _set_dpi_awareness(self):
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PROCESS_PER_MONITOR_DPI_AWARE
        except (AttributeError, OSError):
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except (AttributeError, OSError):
                pass

    # ------------------------------------------------------------------
    # Layout
    # ------------------------------------------------------------------
    def _build_layout(self):
        # Container
        self.container = tk.Frame(self.root, bg="#000000")
        self.container.pack(fill="both", expand=True)

        # Sidebar
        self.sidebar = tk.Frame(self.container, bg="#050505", width=260)
        self.sidebar.pack(side="left", fill="y")
        self.sidebar.pack_propagate(False)

        # Brand
        brand = tk.Frame(self.sidebar, bg="#050505", padx=18, pady=18)
        brand.pack(fill="x")
        tk.Label(brand, text="WEBZONEBW", bg="#050505", fg="#FFFFFF",
                 font=("Segoe UI", 16, "bold")).pack(anchor="w")
        tk.Label(brand, text="PC CLEANER", bg="#050505", fg="#008CFF",
                 font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(2, 0))

        # Nav buttons
        self.nav_frame = tk.Frame(self.sidebar, bg="#050505")
        self.nav_frame.pack(fill="x", padx=12, pady=(10, 0))

        self.nav_items = []
        nav_defs = [
            ("dashboard", "🏠", "Dashboard"),
            ("smart_scan", "🧹", "Smart Scan"),
            ("deep_clean", "♻️", "Deep Clean"),
            ("recycle_bin", "🗑️", "Recycle Bin Analysis"),
            ("junk_cleaner", "🗑️", "Junk & Cache"),
            ("large_files", "📁", "Large Files"),
            ("duplicates", "🧬", "Duplicate Files"),
            ("downloads", "⬇️", "Downloads"),
            ("shortcuts", "🔗", "Bad Shortcuts"),
            ("startup", "🚀", "Startup"),
            ("ram_cleaner", "🧠", "RAM Cleaner"),
            ("installed_apps", "💾", "Installed Apps"),
            ("registry_fixer", "🔧", "Registry Fixer"),
            ("repair_toolkit", "🩺", "Repair Toolkit"),
            ("history", "🕘", "History"),
            ("resolution_center", "🩺", "Live Resolution"),
            ("settings", "⚙️", "Settings"),
        ]
        for key, icon, label in nav_defs:
            btn = tk.Button(self.nav_frame, text=f"{icon}  {label}",
                            bg="#050505", fg="#A1A1AA", activebackground="#0A0A0A",
                            activeforeground="#FFFFFF", relief="flat", bd=0,
                            padx=14, pady=10, anchor="w", font=("Segoe UI", 10),
                            cursor="hand2", command=lambda k=key: self.show_view(k))
            btn.pack(fill="x", pady=1)
            self.nav_items.append((key, btn))

        # Spacer
        tk.Frame(self.sidebar, bg="#050505").pack(fill="y", expand=True)

        # Theme toggle at bottom of sidebar
        self.theme_frame = tk.Frame(self.sidebar, bg="#0A0A0A", padx=12, pady=12)
        self.theme_frame.pack(side="bottom", fill="x")
        self.theme_var = tk.StringVar(value=self.theme)
        self.theme_btn = themed_button(self.theme_frame, "Theme: System",
                                       self._cycle_theme, style="outline", palette=self.palette)
        self.theme_btn.pack(fill="x")

        # Main content area
        self.content = tk.Frame(self.container, bg="#000000")
        self.content.pack(side="right", fill="both", expand=True)

        self.content_inner = tk.Frame(self.content, bg=self.palette["bg"])
        self.content_inner.pack(fill="both", expand=True, padx=0, pady=0)

        # Header
        self.header = tk.Frame(self.content_inner, bg=self.palette["surface"], height=56)
        self.header.pack(fill="x")
        self.header.pack_propagate(False)
        self.header_title = tk.Label(self.header, text="Dashboard", bg=self.palette["surface"],
                                     fg="#FFFFFF", font=("Segoe UI", 16, "bold"), anchor="w")
        self.header_title.pack(side="left", padx=20, pady=14)
        self.header_sub = tk.Label(self.header, text="System status and quick actions", bg=self.palette["surface"],
                                   fg="#A1A1AA", font=("Segoe UI", 9), anchor="w")
        self.header_sub.pack(side="left", padx=(0, 20), pady=14)

        # Body (views injected here)
        self.body = tk.Frame(self.content_inner, bg=self.palette["bg"])
        self.body.pack(fill="both", expand=True)

        # Instantiate views (lazy, share body container)
        self.views = {}
        self.current_view = None

    # ------------------------------------------------------------------
    # Theme
    # ------------------------------------------------------------------
    def apply_theme(self, theme: str):
        self.theme = theme
        resolved = DARK if theme in ("dark", "system") else LIGHT
        self.palette = resolved
        self.root.configure(bg=resolved["bg"])
        self.container.configure(bg=resolved["bg"])
        self.sidebar.configure(bg="#050505" if resolved is DARK else "#E5E5EA")
        brand_bg = "#050505" if resolved is DARK else "#E5E5EA"
        self.sidebar.configure(bg=brand_bg)
        self.nav_frame.configure(bg=brand_bg)
        self.theme_frame.configure(bg="#0A0A0A" if resolved is DARK else "#D1D1D6")
        self.content.configure(bg=resolved["bg"])
        self.content_inner.configure(bg=resolved["bg"])
        self.header.configure(bg=resolved["surface"])
        self.header_title.configure(bg=resolved["surface"], fg=resolved["text"])
        self.header_sub.configure(bg=resolved["surface"], fg=resolved["text_secondary"])
        self.body.configure(bg=resolved["bg"])

        # Restyle nav buttons
        for key, btn in self.nav_items:
            active = (key == self.current_view)
            btn.configure(
                bg=("#0A0A0A" if active else brand_bg) if resolved is DARK else ("#D1D1D6" if active else "#FFFFFF"),
                fg=("#008CFF" if active else ("#FFFFFF" if resolved is DARK else "#1A1A1A")),
                activebackground=("#0F0F0F" if resolved is DARK else "#F0F0F3"),
            )

        # Theme button label and colors
        labels = {"dark": "Theme: Dark", "light": "Theme: Light", "system": "Theme: System"}
        self.theme_btn.configure(text=labels.get(theme, "Theme: System"))
        # Re-style the theme button with current palette colors
        self.theme_btn.configure(
            bg=resolved["surface"],
            fg=resolved["text"],
            activebackground=resolved["surface_hover"],
            activeforeground=resolved["text"],
        )

        # Refresh current view theme
        if self.current_view and hasattr(self.views[self.current_view], "apply_theme"):
            self.views[self.current_view].apply_theme(resolved)

    def _cycle_theme(self):
        order = ["system", "dark", "light"]
        idx = order.index(self.theme) if self.theme in order else 0
        self.theme = order[(idx + 1) % len(order)]
        self.theme_var.set(self.theme)
        self.apply_theme(self.theme)

    # ------------------------------------------------------------------
    # View switching
    # ------------------------------------------------------------------
    def show_view(self, key: str):
        # Cancel pending auto-refresh callbacks on the current view before
        # switching, so stale after() callbacks cannot fire on hidden widgets.
        if self.current_view and self.current_view in self.views:
            old_view = self.views[self.current_view]
            if hasattr(old_view, "destroy"):
                try:
                    old_view.destroy()  # cancels callbacks + pack_forget
                except Exception:
                    pass
            else:
                # Views without a destroy() method: just hide the frame.
                try:
                    old_view.frame.pack_forget()
                except tk.TclError:
                    pass

        self.header_title.configure(text=self._view_title(key))
        self.header_sub.configure(text=self._view_subtitle(key))

        if key not in self.views:
            self.views[key] = self._create_view(key)
        view = self.views[key]
        view.frame.pack(fill="both", expand=True)
        if hasattr(view, "on_show"):
            view.on_show()
        self.current_view = key

        # Update nav active states
        for k, btn in self.nav_items:
            active = (k == key)
            btn.configure(
                bg=("#0A0A0A" if active else "#050505") if self.palette == DARK else ("#D1D1D6" if active else "#FFFFFF"),
                fg=("#008CFF" if active else ("#FFFFFF" if self.palette == DARK else "#1A1A1A")),
            )

    def _view_title(self, key: str) -> str:
        titles = {
            "dashboard": "PC Health Dashboard",
            "smart_scan": "One-Click Smart Scan",
            "deep_clean": "Deep Clean",
            "recycle_bin": "Recycle Bin Analysis",
            "junk_cleaner": "Junk & Cache Cleaner",
            "large_files": "Large Files Finder",
            "duplicates": "Duplicate Files",
            "downloads": "Downloads Cleaner",
            "shortcuts": "Bad Shortcuts Remover",
            "startup": "Startup Manager",
            "ram_cleaner": "RAM Cleaner",
            "installed_apps": "Installed Apps Manager",
            "registry_fixer": "Registry Fixer",
            "repair_toolkit": "Repair Toolkit",
            "history": "Activity History",
            "resolution_center": "Live Resolution Centre",
            "settings": "Settings",
        }
        return titles.get(key, key.title())

    def _view_subtitle(self, key: str) -> str:
        subs = {
            "dashboard": "Live timestamped CPU, RAM, drive capacity and uptime measurements.",
            "smart_scan": "Scan temp files, caches, junk, shortcuts and startup. Review before cleaning.",
            "deep_clean": "Deep clean temp files, application logs, caches, error reports and memory dumps.",
            "recycle_bin": "Read-only aggregate Recycle Bin item count and size.",
            "junk_cleaner": "Categorized junk and cache cleaning with selectable items.",
            "large_files": "Find large files by minimum size. Never auto-deletes.",
            "duplicates": "Read-only duplicate scan in a folder you choose.",
            "downloads": "Clean your Downloads folder with individual selection.",
            "shortcuts": "Find and remove broken shortcuts.",
            "startup": "Manage startup applications. Enable/disable safely.",
            "ram_cleaner": "Safe memory optimization information.",
            "installed_apps": "List, search and safely uninstall applications.",
            "registry_fixer": "Verified registry issues with backup and restore.",
            "repair_toolkit": "Allowlisted Windows diagnostics and reviewed repair actions.",
            "history": "Local scan, cleanup and diagnostic records.",
            "resolution_center": "Evidence-based Windows diagnosis, approval and verification.",
            "settings": "Theme, DPI and preferences.",
        }
        return subs.get(key, "")

    def _create_view(self, key: str):
        constructors = {
            "dashboard": DashboardView,
            "smart_scan": SmartScanView,
            "deep_clean": DeepCleanView,
            "recycle_bin": RecycleBinView,
            "junk_cleaner": JunkCleanerView,
            "large_files": LargeFilesView,
            "duplicates": DuplicatesView,
            "downloads": DownloadsView,
            "shortcuts": ShortcutsView,
            "startup": StartupView,
            "ram_cleaner": RamCleanerView,
            "installed_apps": InstalledAppsView,
            "registry_fixer": RegistryFixerView,
            "repair_toolkit": RepairToolkitView,
            "history": HistoryView,
            "resolution_center": ResolutionCenterView,
            "settings": SettingsView,
        }
        cls = constructors[key]
        return cls(self.body, self.palette, self)

    def apply_theme_to_views(self, palette):
        for view in self.views.values():
            if hasattr(view, "apply_theme"):
                view.apply_theme(palette)


def main():
    root = tk.Tk()
    app = PCCleanerApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
