"""Shared, fail-closed primitives for AI-assisted platform operations.

AI may request only registered actions. This module records auditable events but
does not grant models direct database, payment, or administrative access.
"""
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException

POLICY_VERSION = "2026-12-26.1"
ALLOWED_ROLES = {"crew", "contractor", "advertiser", "admin", "super_admin"}

# Only actions explicitly listed here may be exposed to an AI orchestrator.
# New actions must define role scope, autonomy level, and confirmation boundary.
ACTION_POLICIES = {
    "assistant.message": {
        "roles": ALLOWED_ROLES,
        "autonomy_level": "informational",
        "scope": "self",
        "requires_user_confirmation": False,
    },
    "support.case.create": {
        "roles": ALLOWED_ROLES,
        "autonomy_level": "routine_reversible",
        "scope": "self",
        "requires_user_confirmation": False,
    },
    "support.case.read": {
        "roles": ALLOWED_ROLES,
        "autonomy_level": "informational",
        "scope": "self",
        "requires_user_confirmation": False,
    },
    "support.case.request_review": {
        "roles": ALLOWED_ROLES,
        "autonomy_level": "consequential_user_initiated",
        "scope": "self",
        "requires_user_confirmation": True,
    },
    "support.case.admin_update": {
        "roles": {"admin", "super_admin"},
        "autonomy_level": "human_staff_action",
        "scope": "any",
        "requires_user_confirmation": True,
    },
}


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def authorize_action(actor: dict, action: str, target_user_id: str | None = None) -> dict:
    """Return registered policy or deny unknown, role-ineligible, or cross-user actions."""
    policy = ACTION_POLICIES.get(action)
    if not policy:
        raise HTTPException(status_code=403, detail="This operation is not available to the assistant")
    if actor.get("role") not in policy["roles"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if policy["scope"] == "self" and target_user_id != actor.get("id"):
        raise HTTPException(status_code=403, detail="This operation is limited to your own account")
    return policy


def _safe_metadata(metadata: dict | None) -> dict:
    """Keep audit metadata structured and non-sensitive; never store prompts or secrets."""
    allowed = {"case_category", "case_status", "reason_code", "result_code", "idempotent_replay"}
    safe = {}
    for key, value in (metadata or {}).items():
        if key not in allowed:
            continue
        if isinstance(value, (str, int, float, bool)) or value is None:
            safe[key] = str(value)[:120] if isinstance(value, str) else value
    return safe


async def record_operation(db, actor: dict, operation: str, outcome: str,
                           resource_type: str | None = None, resource_id: str | None = None,
                           metadata: dict | None = None, request_id: str | None = None) -> dict:
    """Append a privacy-minimized audit event. Callers must not swallow write failures."""
    policy = ACTION_POLICIES.get(operation)
    if not policy:
        raise HTTPException(status_code=403, detail="Unregistered operation")
    if actor.get("role") not in policy["roles"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions for this operation")
    event = {
        "id": str(uuid.uuid4()),
        "actor_id": actor.get("id"),
        "actor_role": actor.get("role"),
        "operation": operation,
        "outcome": outcome,
        "autonomy_level": policy["autonomy_level"],
        "policy_version": POLICY_VERSION,
        "resource_type": resource_type,
        "resource_id": resource_id,
        "metadata": _safe_metadata(metadata),
        "request_id": request_id,
        "created_at": utc_now().isoformat(),
    }
    await db.ai_operations_audit.insert_one(event)
    return event
