"""Read-only Recycle Bin summary screen."""

from __future__ import annotations

import tkinter as tk

from core.recycle_bin import query_recycle_bin
from ui.widgets import themed_button


class RecycleBinView:
    def __init__(self, parent, palette, app):
        self.parent = parent
        self.palette = palette
        self.app = app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self._build()

    def _build(self):
        top = tk.Frame(self.frame, bg=self.palette["bg"])
        top.pack(fill="x", padx=24, pady=(20, 10))
        tk.Label(top, text="Recycle Bin Analysis", bg=self.palette["bg"],
                 fg=self.palette["text"], font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Read-only totals across available Windows volumes. No items are changed.",
                 bg=self.palette["bg"], fg=self.palette["text_muted"],
                 font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))

        self.refresh_btn = themed_button(top, "Refresh Analysis", self.refresh,
                                         style="accent", palette=self.palette)
        self.refresh_btn.pack(anchor="w", pady=(12, 0))

        cards = tk.Frame(self.frame, bg=self.palette["bg"])
        cards.pack(fill="x", padx=24, pady=(16, 0))
        self.items_value = self._metric_card(cards, "Items in Recycle Bin", 0)
        self.size_value = self._metric_card(cards, "Stored size", 1)

        self.status = tk.Label(self.frame, text="", bg=self.palette["bg"],
                               fg=self.palette["text_secondary"], font=("Segoe UI", 10),
                               justify="left", anchor="w", wraplength=780)
        self.status.pack(fill="x", padx=24, pady=(16, 0))

        note = ("This view reports aggregate totals only. Cleanup remains unavailable until "
                "native Windows safety verification is complete.")
        tk.Label(self.frame, text=note, bg=self.palette["surface"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 9),
                 justify="left", anchor="w", wraplength=780, padx=14, pady=12).pack(
                     fill="x", padx=24, pady=(18, 0))

    def _metric_card(self, parent, title, column):
        card = tk.Frame(parent, bg=self.palette["surface"], padx=16, pady=14)
        card.grid(row=0, column=column, sticky="ew", padx=(0 if column == 0 else 8, 8 if column == 0 else 0))
        parent.columnconfigure(column, weight=1)
        tk.Label(card, text=title, bg=self.palette["surface"],
                 fg=self.palette["text_secondary"], font=("Segoe UI", 9)).pack(anchor="w")
        value = tk.Label(card, text="—", bg=self.palette["surface"],
                         fg=self.palette["text"], font=("Segoe UI", 20, "bold"))
        value.pack(anchor="w", pady=(6, 0))
        return value

    def refresh(self):
        self.refresh_btn.configure(state="disabled")
        self.status.configure(text="Reading aggregate Recycle Bin totals…")
        self.frame.update_idletasks()
        result = query_recycle_bin()
        self.refresh_btn.configure(state="normal")

        if result.get("status") != "available":
            self.items_value.configure(text="Unavailable")
            self.size_value.configure(text="Unavailable")
            self.status.configure(text=result.get("error") or "Recycle Bin totals are unavailable.")
            return

        self.items_value.configure(text=f"{result['items']:,}")
        self.size_value.configure(text=self._format_bytes(result["sizeBytes"]))
        self.status.configure(text="Analysis complete. No Recycle Bin items were opened or changed.")

    @staticmethod
    def _format_bytes(value):
        amount = float(value)
        for unit in ("B", "KB", "MB", "GB", "TB"):
            if amount < 1024 or unit == "TB":
                return f"{amount:.0f} {unit}" if unit == "B" else f"{amount:.2f} {unit}"
            amount /= 1024

    def on_show(self):
        self.refresh()

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])
        for child in self.frame.winfo_children():
            child.destroy()
        self._build()
        self.refresh()
