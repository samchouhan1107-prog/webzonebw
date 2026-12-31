"""Evidence-first live diagnosis and approved resolution workflows."""

from __future__ import annotations

import json
import threading
import tkinter as tk
from tkinter import messagebox, ttk

from core import db, diagnostic_engine, diagnostics, repair_execution
from ui.widgets import ProgressDialog, themed_button


class ResolutionCenterView:
    def __init__(self, parent, palette, app):
        self.parent, self.palette, self.app = parent, palette, app
        self.frame = tk.Frame(parent, bg=palette["bg"])
        self.results = []
        self.cancel_event = None
        self._busy = False
        self._timer = None
        self._build()

    def _build(self):
        p = self.palette
        top = tk.Frame(self.frame, bg=p["bg"], padx=22, pady=14)
        top.pack(fill="x")
        tk.Label(top, text="Live Resolution Centre", bg=p["bg"], fg=p["text"],
                 font=("Segoe UI", 18, "bold")).pack(anchor="w")
        tk.Label(top, text="Measured evidence only. Findings can be suspected; recommendations require your approval.",
                 bg=p["bg"], fg=p["text_secondary"], wraplength=900, justify="left").pack(anchor="w", pady=(4, 10))
        controls = tk.Frame(top, bg=p["bg"])
        controls.pack(fill="x")
        self.workflow_labels = {
            "slow_computer": "Slow computer", "low_storage": "Low storage",
            "windows_errors": "Windows errors", "network_problems": "Network problems",
            "startup_problems": "Startup problems", "disk_problems": "Disk problems",
            "battery_problems": "Battery problems", "hardware_monitor": "Hardware monitor",
        }
        self.workflow_var = tk.StringVar(value="Slow computer")
        self.workflow_combo = ttk.Combobox(controls, state="readonly", width=23,
                                           values=list(self.workflow_labels.values()), textvariable=self.workflow_var)
        self.workflow_combo.pack(side="left")
        self.workflow_by_label = {label: key for key, label in self.workflow_labels.items()}
        self.check_btn = themed_button(controls, "Collect evidence", self.run_check, palette=p)
        self.check_btn.pack(side="left", padx=8)
        self.monitor_var = tk.BooleanVar(value=False)
        tk.Checkbutton(controls, text="Monitor every 30 seconds", variable=self.monitor_var,
                       bg=p["bg"], fg=p["text"], selectcolor=p["surface"],
                       command=self._monitor_changed).pack(side="left", padx=8)
        self.approve_btn = themed_button(controls, "Approve recommended action", self.approve_action,
                                         style="outline", palette=p)
        self.approve_btn.configure(state="disabled")
        self.approve_btn.pack(side="right")

        body = tk.PanedWindow(self.frame, orient="vertical", bg=p["bg"], sashwidth=5,
                              bd=0, relief="flat")
        body.pack(fill="both", expand=True, padx=22, pady=(0, 18))
        upper = tk.Frame(body, bg=p["surface"])
        lower = tk.Frame(body, bg=p["surface"])
        body.add(upper, minsize=190)
        body.add(lower, minsize=190)
        cols = ("issue", "result", "status", "measurement", "timestamp", "source")
        self.tree = ttk.Treeview(upper, columns=cols, show="headings", selectmode="browse")
        for col, title, width in (("issue", "Check", 190), ("result", "Evidence state", 130),
                                  ("status", "Issue status", 150), ("measurement", "Measured value", 230),
                                  ("timestamp", "Measured at (UTC)", 210), ("source", "Source", 260)):
            self.tree.heading(col, text=title)
            self.tree.column(col, width=width, anchor="w")
        self.tree.pack(fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", self._selected)
        self.details = tk.Text(lower, bg=p["surface"], fg=p["text"], insertbackground=p["text"],
                               wrap="word", state="disabled", relief="flat", padx=12, pady=12)
        self.details.pack(fill="both", expand=True)
        self.status_lbl = tk.Label(self.frame, text="No check has run yet.", bg=p["bg"],
                                   fg=p["text_secondary"], anchor="w")
        self.status_lbl.pack(fill="x", padx=22, pady=(0, 10))

    def _workflow(self):
        return self.workflow_by_label[self.workflow_var.get()]

    def run_check(self):
        if self._busy:
            return
        self._busy = True
        self.check_btn.configure(state="disabled")
        self.approve_btn.configure(state="disabled")
        self.cancel_event = threading.Event()
        dlg = ProgressDialog(self.frame, "Collecting system evidence", palette=self.palette)
        dlg.set_cancel_handler(self.cancel_event.set)
        dlg.set_progress({"percent": None, "message": "Collecting live measurements…"})
        workflow = self._workflow()

        def worker():
            evidence = diagnostic_engine.collect_evidence(workflow, cancel_event=self.cancel_event)
            results = diagnostic_engine.diagnose(workflow, evidence=evidence)
            self.frame.after(0, lambda: self._check_done(dlg, results))
        threading.Thread(target=worker, daemon=True).start()

    def _check_done(self, dlg, results):
        dlg.close()
        self._busy = False
        self.check_btn.configure(state="normal")
        self.results = results
        for iid in self.tree.get_children(""):
            self.tree.delete(iid)
        for index, finding in enumerate(results):
            value = finding.actual_value
            if isinstance(value, (dict, list)):
                display = json.dumps(value, ensure_ascii=False)
            else:
                display = "Unavailable" if value is None else str(value)
            self.tree.insert("", "end", iid=str(index), values=(
                finding.check_name, finding.result_status, finding.issue_status,
                display[:220], finding.measurement_timestamp, finding.evidence_source,
            ))
            try:
                db.record_resolution(finding.to_dict())
            except Exception as exc:
                self.status_lbl.configure(text=f"Evidence collected; local history write failed: {exc}")
        self.status_lbl.configure(text=f"Collected {len(results)} check result(s). Measurements have individual timestamps and sources.")
        if results:
            self.tree.selection_set("0")
            self.tree.focus("0")
            self._selected()
        self._schedule_monitor()

    def _selected(self, _event=None):
        selected = self.tree.selection()
        if not selected:
            return
        finding = self.results[int(selected[0])]
        blocks = [
            f"Diagnostic ID: {finding.diagnostic_id}",
            f"Device: {finding.device.get('device_name')} ({finding.platform})",
            f"Check: {finding.check_name}", f"Evidence state: {finding.result_status}",
            f"Issue status: {finding.issue_status}", f"Measured value: {finding.actual_value!r}",
            f"Measured at: {finding.measurement_timestamp}", f"Evidence source: {finding.evidence_source}",
            f"Confidence: {finding.confidence if finding.confidence is not None else 'Not applicable'}",
            "Limitations: " + ("; ".join(finding.limitations) or "None reported by this collector."),
            f"Recommended next action: {finding.recommended_next_action}",
        ]
        for evidence in finding.evidence:
            if evidence.error_code is not None or evidence.error_message:
                blocks.extend([f"Error code: {evidence.error_code or 'Unavailable'}",
                               f"Error details: {evidence.error_message or 'No detail reported.'}"])
        actionable = False
        for rec in finding.recommendations:
            blocks.extend(["", "RECOMMENDATION", f"Detected: {rec.detected}",
                           f"Possible cause: {'; '.join(rec.possible_causes)}",
                           f"Why it matters: {rec.why_it_matters}", f"Action: {rec.action}",
                           f"Risk: {rec.risk_level}", f"Permissions: {rec.required_permissions}",
                           f"Expected result: {rec.expected_result}", f"Side effects: {rec.possible_side_effects}",
                           f"Verification: {rec.verification}", f"Alternative: {rec.alternative_if_failed}"])
            actionable = actionable or bool(rec.action_id)
        self.details.configure(state="normal")
        self.details.delete("1.0", "end")
        self.details.insert("end", "\n".join(blocks))
        self.details.configure(state="disabled")
        self.approve_btn.configure(state="normal" if actionable else "disabled")

    def approve_action(self):
        selected = self.tree.selection()
        if not selected:
            return
        finding = self.results[int(selected[0])]
        rec = next((item for item in finding.recommendations if item.action_id), None)
        if rec is None:
            return
        action = next(item for item in diagnostics.list_actions() if item.action_id == rec.action_id)
        exact = diagnostics.command_preview(action)
        confirmed = messagebox.askyesno(
            "Approve Windows action",
            f"Detected: {rec.detected}\n\nEvidence: {finding.actual_value!r}\nSource: {finding.evidence_source}\n\n"
            f"Action: {rec.action}\nCommand: {exact}\nRisk: {rec.risk_level}\n"
            f"Permissions: {rec.required_permissions}\nSide effects: {rec.possible_side_effects}\n\n"
            "Run this approved action and collect a new DNS measurement?",
            parent=self.frame,
        )
        approval = repair_execution.approve(finding, rec, confirmed)
        if not confirmed:
            try:
                db.record_resolution({
                    "diagnostic_id": finding.diagnostic_id,
                    "recommendation_id": rec.recommendation_id,
                    "action_id": rec.action_id,
                    "approved": False,
                    "approval_time": approval.approved_at,
                    "issue_status": "RECOMMENDED",
                    "operation_status": "SKIPPED",
                    "reason": "User declined the proposed action.",
                })
            except Exception as exc:
                self.status_lbl.configure(text=f"Action declined; saving that decision failed: {exc}")
            return
        self.approve_btn.configure(state="disabled")
        self.cancel_event = threading.Event()
        dlg = ProgressDialog(self.frame, "Approved operation", palette=self.palette)
        dlg.set_cancel_handler(self.cancel_event.set)
        dlg.set_progress({"percent": None, "message": "Running the approved Windows operation…"})

        def worker():
            after = None
            if rec.action_id == "dns_flush":
                after = lambda: diagnostic_engine.collect_check("network_dns")
            record = repair_execution.execute_approved_action(
                finding, rec, approval, self.cancel_event, verifier=after,
            )
            self.frame.after(0, lambda: self._operation_done(dlg, record))
        threading.Thread(target=worker, daemon=True).start()

    def _operation_done(self, dlg, record):
        dlg.close()
        try:
            db.record_resolution(record)
        except Exception as exc:
            record["history_error"] = str(exc)
        verification = record.get("verification_status", "not run")
        self.status_lbl.configure(text=f"Operation {record.get('status')}; verification: {verification}; issue state: {record.get('issue_status')}")
        selected = self.tree.selection()
        if selected:
            finding = self.results[int(selected[0])]
            if record.get("after_evidence"):
                after = record["after_evidence"]
                self.details.configure(state="normal")
                self.details.insert("end", "\n\nBEFORE / AFTER VERIFICATION\n"
                                    f"Before: {record['before_evidence'][0].get('value')}\n"
                                    f"After: {after.get('value')}\n"
                                    f"Verification: {verification}\n"
                                    f"Issue remains pending user review: {record.get('issue_status')}")
                self.details.configure(state="disabled")
            if record.get("resolution_candidate") == "RESOLVED" and messagebox.askyesno(
                    "Confirm outcome", "The follow-up measurement changed and is available. Do you confirm the original issue is resolved?",
                    parent=self.frame):
                record["issue_status"] = "RESOLVED"
                record["user_confirmed_resolved"] = True
                try:
                    db.record_resolution(record)
                except Exception as exc:
                    self.status_lbl.configure(text=f"Outcome confirmed, but history save failed: {exc}")
                else:
                    self.status_lbl.configure(text="Issue marked RESOLVED after fresh measurement and user confirmation.")

    def _monitor_changed(self):
        if self.monitor_var.get():
            self.run_check()
        elif self._timer:
            try:
                self.frame.after_cancel(self._timer)
            except tk.TclError:
                pass
            self._timer = None

    def _schedule_monitor(self):
        if self.monitor_var.get() and self.frame.winfo_exists():
            self._timer = self.frame.after(30000, self.run_check)

    def on_show(self):
        self._schedule_monitor()

    def apply_theme(self, palette):
        self.palette = palette
        self.frame.configure(bg=palette["bg"])

    def destroy(self):
        if self.cancel_event:
            self.cancel_event.set()
        if self._timer:
            try:
                self.frame.after_cancel(self._timer)
            except tk.TclError:
                pass
            self._timer = None
        self.frame.pack_forget()
