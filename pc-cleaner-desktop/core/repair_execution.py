"""Approval-gated execution and independent post-operation verification."""

from __future__ import annotations

import threading
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional

from . import diagnostic_engine, diagnostics


@dataclass(frozen=True)
class UserApproval:
    approved: bool
    diagnostic_id: str
    recommendation_id: str
    action_id: str
    approved_at: str


def approve(diagnostic: diagnostic_engine.DiagnosticResult,
            recommendation: diagnostic_engine.Recommendation,
            approved: bool) -> UserApproval:
    """Create a narrow approval tied to one recommendation and exact action."""
    if recommendation.action_id not in {action.action_id for action in diagnostics.list_actions()}:
        raise ValueError("Recommendation does not reference an allowlisted action")
    return UserApproval(bool(approved), diagnostic.diagnostic_id,
                        recommendation.recommendation_id, recommendation.action_id,
                        datetime.now(timezone.utc).isoformat())


def execute_approved_action(diagnostic: diagnostic_engine.DiagnosticResult,
                            recommendation: diagnostic_engine.Recommendation,
                            approval: UserApproval,
                            cancel_event: Optional[threading.Event] = None,
                            runner: Callable[..., Dict[str, Any]] = diagnostics.run_action,
                            verifier: Optional[Callable[[], diagnostic_engine.Evidence]] = None) -> Dict[str, Any]:
    """Run only the action named in a matching user approval and capture fresh evidence."""
    record: Dict[str, Any] = {
        "operation_id": str(uuid.uuid4()), "diagnostic_id": diagnostic.diagnostic_id,
        "recommendation_id": recommendation.recommendation_id,
        "action_id": recommendation.action_id, "approved": approval.approved,
        "approved_at": approval.approved_at, "started_at": datetime.now(timezone.utc).isoformat(),
        "status": "SKIPPED", "before_evidence": [item.__dict__ for item in diagnostic.evidence],
        "command_result": None, "after_evidence": None, "comparison": None,
        "issue_status": "AWAITING APPROVAL",
    }
    if (not approval.approved or approval.diagnostic_id != diagnostic.diagnostic_id
            or approval.recommendation_id != recommendation.recommendation_id
            or approval.action_id != recommendation.action_id):
        record["status"] = "SKIPPED"
        record["error"] = "No matching user approval was provided."
        return record
    if recommendation.action_id is None or recommendation.action_id not in {a.action_id for a in diagnostics.list_actions()}:
        record["status"] = "FAILED"
        record["error"] = "Action is not in the fixed Windows command allowlist."
        record["issue_status"] = "FAILED"
        return record
    if cancel_event and cancel_event.is_set():
        record["status"] = "CANCELLED"
        record["issue_status"] = "CANCELLED"
        return record

    record["issue_status"] = "IN PROGRESS"
    operation_result = runner(recommendation.action_id, cancel_event=cancel_event)
    record["command_result"] = operation_result
    record["completed_at"] = datetime.now(timezone.utc).isoformat()
    if operation_result.get("status") == "cancelled":
        record["status"], record["issue_status"] = "CANCELLED", "CANCELLED"
        return record
    if operation_result.get("status") != "completed":
        record["status"], record["issue_status"] = "FAILED", "FAILED"
        return record

    record["status"] = "COMPLETED"
    record["issue_status"] = "VERIFICATION REQUIRED"
    if verifier is None:
        record["verification_status"] = "INCONCLUSIVE"
        record["verification_limitation"] = "No independent verification collector was provided."
        return record
    try:
        after = verifier()
        record["after_evidence"] = after.__dict__
        before = next((item for item in diagnostic.evidence if item.check_name == after.check_name), None)
        if before is None:
            record["verification_status"] = "INCONCLUSIVE"
            record["verification_limitation"] = "No matching before measurement exists."
            return record
        comparison = diagnostic_engine.compare_measurements(before, after)
        record["comparison"] = comparison
        if after.status == "VERIFIED" and comparison["outcome"] == "VERIFIED":
            record["verification_status"] = "VERIFIED"
            if recommendation.resolves_issue:
                record["issue_status"] = "VERIFICATION REQUIRED"
                record["resolution_candidate"] = "RESOLVED"
            else:
                record["issue_status"] = "UNDER INVESTIGATION"
                record["verification_note"] = "The operation was independently checked; it does not prove the original issue is resolved."
        elif before.status == "FAILED" and after.status == "FAILED":
            record["verification_status"] = "UNRESOLVED"
            record["issue_status"] = "UNRESOLVED"
        elif after.status in ("FAILED", "INCONCLUSIVE", "NOT_TESTED", "STALE"):
            record["verification_status"] = "INCONCLUSIVE"
            record["issue_status"] = "INCONCLUSIVE"
        else:
            record["verification_status"] = "INCONCLUSIVE"
            record["issue_status"] = "INCONCLUSIVE"
    except Exception as exc:
        record["verification_status"] = "FAILED"
        record["verification_error"] = f"{type(exc).__name__}: {exc}"
        record["issue_status"] = "INCONCLUSIVE"
    return record


def to_dict(approval: UserApproval) -> Dict[str, Any]:
    return asdict(approval)
