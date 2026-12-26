"""AI-first written support workflow and human-exception case tracking."""
import hashlib
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from auth import get_current_user
from database import db
from utils.ai_operations import authorize_action, record_operation

router = APIRouter()
ADMIN_ROLES = {"admin", "super_admin"}
CASE_CATEGORIES = {"account", "job", "matching", "verification", "verification_appeal",
                   "wallet_payment", "refund_dispute", "safety_security", "privacy", "other"}
CASE_STATUSES = {"open", "in_progress", "waiting_on_user", "resolved", "closed"}


class SupportCaseCreate(BaseModel):
    category: Literal["account", "job", "matching", "verification", "verification_appeal",
                      "wallet_payment", "refund_dispute", "safety_security", "privacy", "other"]
    subject: str = Field(..., min_length=3, max_length=120)
    description: str = Field(..., min_length=10, max_length=4000)
    request_human_review: bool = False


class SupportCaseUpdate(BaseModel):
    status: Literal["open", "in_progress", "waiting_on_user", "resolved", "closed"]
    resolution_summary: Optional[str] = Field(None, max_length=2000)


def _case_view(case: dict) -> dict:
    """Explicit user-safe projection; internal staff notes and database fields stay private."""
    keys = ("id", "category", "subject", "description", "status", "review_requested",
            "review_requested_at", "resolution_summary", "created_at", "updated_at")
    return {key: case[key] for key in keys if key in case}


@router.post("/support/cases")
async def create_support_case(
    data: SupportCaseCreate,
    request: Request,
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key", max_length=128),
    actor: dict = Depends(get_current_user),
):
    authorize_action(actor, "support.case.create", actor["id"])
    key_hash = hashlib.sha256(idempotency_key.encode()).hexdigest() if idempotency_key else None
    query = {"user_id": actor["id"], "idempotency_key": key_hash} if key_hash else None

    if query:
        existing = await db.support_cases.find_one(query, {"_id": 0})
        if existing:
            await record_operation(db, actor, "support.case.create", "replayed",
                                   "support_case", existing["id"],
                                   {"case_category": data.category, "idempotent_replay": True},
                                   request.headers.get("x-request-id"))
            return {"case": _case_view(existing), "replayed": True}

    now = datetime.now(timezone.utc).isoformat()
    case = {
        "id": str(uuid.uuid4()),
        "user_id": actor["id"],
        "user_role": actor["role"],
        "category": data.category,
        "subject": data.subject.strip(),
        "description": data.description.strip(),
        "status": "open",
        "review_requested": data.request_human_review,
        "review_requested_at": now if data.request_human_review else None,
        "idempotency_key": key_hash,
        "created_at": now,
        "updated_at": now,
    }
    if not key_hash:
        case.pop("idempotency_key")
    try:
        await db.support_cases.insert_one(case)
    except DuplicateKeyError:
        if not query:
            raise
        existing = await db.support_cases.find_one(query, {"_id": 0})
        if not existing:
            raise HTTPException(status_code=503, detail="Support request could not be confirmed; please retry")
        await record_operation(db, actor, "support.case.create", "replayed",
                               "support_case", existing["id"],
                               {"case_category": data.category, "idempotent_replay": True},
                               request.headers.get("x-request-id"))
        return {"case": _case_view(existing), "replayed": True}

    await record_operation(
        db, actor, "support.case.create", "created", "support_case", case["id"],
        {"case_category": data.category, "case_status": "open"},
        request.headers.get("x-request-id"),
    )
    if data.request_human_review:
        await record_operation(
            db, actor, "support.case.request_review", "requested", "support_case", case["id"],
            {"case_category": data.category, "case_status": "open"},
            request.headers.get("x-request-id"),
        )
    return {"case": _case_view(case), "replayed": False}


@router.get("/support/cases")
async def list_my_support_cases(
    limit: int = Query(50, ge=1, le=100),
    actor: dict = Depends(get_current_user),
):
    authorize_action(actor, "support.case.read", actor["id"])
    cursor = db.support_cases.find({"user_id": actor["id"]}, {"_id": 0}).sort("created_at", -1).limit(limit)
    cases = await cursor.to_list(length=limit)
    return {"cases": [_case_view(case) for case in cases]}


@router.get("/support/cases/{case_id}")
async def get_my_support_case(case_id: str, actor: dict = Depends(get_current_user)):
    authorize_action(actor, "support.case.read", actor["id"])
    case = await db.support_cases.find_one({"id": case_id, "user_id": actor["id"]}, {"_id": 0})
    if not case:
        raise HTTPException(status_code=404, detail="Support case not found")
    return {"case": _case_view(case)}


@router.get("/support/admin/cases")
async def list_support_cases_for_staff(
    status: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=200),
    actor: dict = Depends(get_current_user),
):
    if actor.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin access required")
    query = {}
    if status:
        if status not in CASE_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid support case status")
        query["status"] = status
    cursor = db.support_cases.find(query, {"_id": 0}).sort("created_at", 1).limit(limit)
    cases = await cursor.to_list(length=limit)
    # Staff queue includes account identifiers for case handling; never expose this route to users.
    return {"cases": cases}


@router.patch("/support/admin/cases/{case_id}")
async def update_support_case(
    case_id: str,
    data: SupportCaseUpdate,
    request: Request,
    actor: dict = Depends(get_current_user),
):
    if actor.get("role") not in ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Admin access required")
    case = await db.support_cases.find_one({"id": case_id}, {"_id": 0})
    if not case:
        raise HTTPException(status_code=404, detail="Support case not found")
    now = datetime.now(timezone.utc).isoformat()
    update = {"status": data.status, "updated_at": now}
    if data.resolution_summary is not None:
        update["resolution_summary"] = data.resolution_summary.strip()
    if data.status in {"resolved", "closed"}:
        update["resolved_at"] = now
        update["resolved_by"] = actor["id"]
    await db.support_cases.update_one({"id": case_id}, {"$set": update})
    await record_operation(
        db, actor, "support.case.admin_update", "updated", "support_case", case_id,
        {"case_category": case.get("category"), "case_status": data.status},
        request.headers.get("x-request-id"),
    )
    refreshed = await db.support_cases.find_one({"id": case_id}, {"_id": 0})
    return {"case": _case_view(refreshed)}
