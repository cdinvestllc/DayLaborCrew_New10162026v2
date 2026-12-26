"""Role-scoped marketplace conversations between DayLaborCrew Pro and client accounts.

This router is separate from the legacy admin-to-user message center so existing
administrative messaging and its data remain unchanged.
"""
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import get_current_user
from database import db
from utils.profile_view import build_user_view, reputation, rating_breakdown, has_paid_job_connection

router = APIRouter()


def _require_marketplace_role(user: dict) -> str:
    role = user.get("role")
    if role not in ("crew", "contractor"):
        raise HTTPException(status_code=403, detail="Marketplace messaging is available only in the Pro and client apps")
    return role


def _profile_pair_allowed(viewer_role: str, target_role: str) -> bool:
    return (viewer_role == "crew" and target_role == "contractor") or (
        viewer_role == "contractor" and target_role == "crew"
    )

async def _marketplace_message_notifications_enabled(user_id: str) -> bool:
    """Respect per-user message-alert preferences without affecting inbox access."""
    user = await db.users.find_one(
        {"id": user_id}, {"_id": 0, "preferences.notify.marketplaceMessages": 1}
    )
    preferences = (user or {}).get("preferences") or {}
    notify = preferences.get("notify") or {}
    return notify.get("marketplaceMessages", True) is not False


async def _conversation_view(doc: dict, viewer: dict, include_profile: bool = False) -> dict:
    other_id = doc.get("recipient_id") if doc.get("sender_id") == viewer["id"] else doc.get("sender_id")
    other = await db.users.find_one({"id": other_id, "is_active": True}, {"_id": 0, "password_hash": 0})
    if not other or not _profile_pair_allowed(viewer.get("role"), other.get("role")):
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not await has_paid_job_connection(viewer, other, doc.get("job_id")):
        raise HTTPException(status_code=402, detail="Messaging is locked until both participants have completed the required paid actions for this job")
    item = {k: v for k, v in doc.items() if k != "_id"}
    item["other_profile"] = await build_user_view(other, viewer, include_coords=False)
    try:
        from routes.ws_routes import manager
        item["other_profile"]["is_online"] = other_id in manager.connections
    except Exception:
        item["other_profile"]["is_online"] = False
    item["unread"] = viewer["id"] not in doc.get("read_by", [])
    messages = [doc, *(doc.get("replies") or [])]
    item["has_inbound_message"] = any(message.get("sender_id") != viewer["id"] for message in messages)
    if include_profile:
        item["other_profile"]["reputation"] = await reputation(other)
        item["other_profile"]["rating_breakdown"] = await rating_breakdown(other_id)
        item["other_profile"]["recent_ratings"] = await db.ratings.find(
            {"rated_id": other_id, "hidden": {"$ne": True}},
            {"_id": 0, "stars": 1, "review": 1, "created_at": 1},
        ).sort("created_at", -1).to_list(10)
    return item


class ConversationStart(BaseModel):
    recipient_id: str = Field(..., min_length=1, max_length=128)
    subject: str = Field(..., min_length=3, max_length=120)
    body: str = Field(..., min_length=1, max_length=4000)
    job_id: Optional[str] = Field(None, max_length=128)


class ConversationReply(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


@router.get("/eligible-jobs/{recipient_id}")
async def eligible_jobs(recipient_id: str, current_user: dict = Depends(get_current_user)):
    role = _require_marketplace_role(current_user)
    target = await db.users.find_one(
        {"id": recipient_id, "is_active": True, "role": "crew" if role == "contractor" else "contractor"},
        {"_id": 0, "id": 1},
    )
    if not target:
        raise HTTPException(status_code=404, detail="Profile not found")
    results = []
    if role == "contractor":
        jobs = await db.jobs.find(
            {"contractor_id": current_user["id"], "wallet_post_paid": True},
            {"_id": 0, "id": 1, "title": 1},
        ).to_list(200)
        for job in jobs:
            application = await db.job_applications.find_one({
                "job_id": job["id"], "contractor_id": current_user["id"],
                "crew_id": recipient_id, "status": "submitted",
                "payment_ledger_id": {"$exists": True},
            }, {"_id": 1})
            if application:
                results.append({"id": job["id"], "title": job.get("title", "Job")})
    else:
        applications = await db.job_applications.find({
            "crew_id": current_user["id"], "contractor_id": recipient_id,
            "status": "submitted", "payment_ledger_id": {"$exists": True},
        }, {"_id": 0, "job_id": 1}).to_list(200)
        for application in applications:
            job = await db.jobs.find_one({
                "id": application["job_id"], "contractor_id": recipient_id,
                "wallet_post_paid": True,
            }, {"_id": 0, "id": 1, "title": 1})
            if job:
                results.append({"id": job["id"], "title": job.get("title", "Job")})
    return results


@router.post("/conversations")
async def start_conversation(data: ConversationStart, current_user: dict = Depends(get_current_user)):
    sender_role = _require_marketplace_role(current_user)
    if not data.subject.strip() or not data.body.strip():
        raise HTTPException(status_code=400, detail="A subject and message are required")
    recipient = await db.users.find_one(
        {"id": data.recipient_id, "is_active": True},
        {"_id": 0, "id": 1, "name": 1, "role": 1},
    )
    if not recipient or not _profile_pair_allowed(sender_role, recipient.get("role")):
        raise HTTPException(status_code=404, detail="This profile is not available in your app")
    if recipient["id"] == current_user["id"]:
        raise HTTPException(status_code=400, detail="You cannot message your own profile")
    if not await has_paid_job_connection(current_user, recipient, data.job_id):
        raise HTTPException(status_code=402, detail="Messaging unlock requires both the paid client job post and worker application for this same job")

    contractor_id = current_user["id"] if sender_role == "contractor" else recipient["id"]
    if not data.job_id:
        raise HTTPException(status_code=400, detail="Select the job associated with this conversation")
    job = await db.jobs.find_one(
        {"id": data.job_id, "contractor_id": contractor_id, "wallet_post_paid": True},
        {"_id": 0, "id": 1},
    )
    if not job:
        raise HTTPException(status_code=404, detail="Paid job conversation not found")

    now = datetime.now(timezone.utc).isoformat()
    participant_ids = sorted([current_user["id"], recipient["id"]])
    query = {"participant_ids": participant_ids, "job_id": data.job_id, "status": {"$ne": "archived"}}
    existing = await db.marketplace_conversations.find_one(query, {"_id": 0})
    if existing:
        reply = {
            "id": str(uuid.uuid4()), "sender_id": current_user["id"],
            "sender_name": current_user.get("name", "User"), "sender_role": sender_role,
            "body": data.body, "created_at": now,
        }
        read_by = list(set(existing.get("read_by", []) + [current_user["id"]]) - {recipient["id"]})
        await db.marketplace_conversations.update_one(
            {"thread_id": existing["thread_id"]},
            {"$push": {"replies": reply}, "$set": {"updated_at": now, "read_by": read_by}},
        )
        thread_id = existing["thread_id"]
    else:
        thread_id = str(uuid.uuid4())
        doc = {
            "id": str(uuid.uuid4()), "thread_id": thread_id,
            "sender_id": current_user["id"], "sender_name": current_user.get("name", "User"),
            "sender_role": sender_role, "recipient_id": recipient["id"],
            "recipient_name": recipient.get("name", "User"), "subject": data.subject.strip(),
            "body": data.body.strip(), "job_id": data.job_id, "participant_ids": participant_ids,
            "read_by": [current_user["id"]], "replies": [], "status": "active",
            "created_at": now, "updated_at": now,
        }
        await db.marketplace_conversations.insert_one(doc)

    if await _marketplace_message_notifications_enabled(recipient["id"]):
        await db.notifications.insert_one({
            "id": str(uuid.uuid4()), "user_id": recipient["id"], "type": "marketplace_message",
            "category": "marketplaceMessages",
            "title": f"New message: {data.subject.strip()}", "message": data.body.strip()[:100],
            "thread_id": thread_id, "read": False, "created_at": now,
        })
    try:
        from routes.ws_routes import manager
        await manager.send_to_user(recipient["id"], {"type": "marketplace_message", "thread_id": thread_id, "subject": data.subject.strip()})
    except Exception:
        pass
    return {"thread_id": thread_id, "message": "Message sent"}


@router.get("/conversations")
async def list_conversations(current_user: dict = Depends(get_current_user)):
    _require_marketplace_role(current_user)
    docs = await db.marketplace_conversations.find(
        {"participant_ids": current_user["id"], "status": {"$ne": "archived"}}, {"_id": 0}
    ).sort("updated_at", -1).limit(100).to_list(100)
    results = []
    for doc in docs:
        try:
            results.append(await _conversation_view(doc, current_user))
        except HTTPException as exc:
            if exc.status_code != 402:
                continue
            other_id = doc.get("recipient_id") if doc.get("sender_id") == current_user["id"] else doc.get("sender_id")
            other = await db.users.find_one(
                {"id": other_id, "is_active": True}, {"_id": 0, "password_hash": 0}
            )
            if not other or not _profile_pair_allowed(current_user.get("role"), other.get("role")):
                continue
            messages = [doc, *(doc.get("replies") or [])]
            results.append({
                "id": doc.get("id"), "thread_id": doc.get("thread_id"),
                "sender_id": doc.get("sender_id"), "sender_name": doc.get("sender_name"),
                "subject": doc.get("subject", "Message"), "job_id": doc.get("job_id"),
                "created_at": doc.get("created_at"), "updated_at": doc.get("updated_at"),
                "status": doc.get("status"), "locked": True,
                "unread": current_user["id"] not in doc.get("read_by", []),
                "has_inbound_message": any(message.get("sender_id") != current_user["id"] for message in messages),
                "other_profile": await build_user_view(other, current_user, include_coords=False),
                "body": "", "replies": [],
            })
    return results


@router.get("/conversations/{thread_id}")
async def get_conversation(thread_id: str, current_user: dict = Depends(get_current_user)):
    _require_marketplace_role(current_user)
    doc = await db.marketplace_conversations.find_one(
        {"thread_id": thread_id, "participant_ids": current_user["id"]}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Conversation not found")
    await db.marketplace_conversations.update_one(
        {"thread_id": thread_id}, {"$addToSet": {"read_by": current_user["id"]}}
    )
    await db.notifications.update_many(
        {"user_id": current_user["id"], "thread_id": thread_id, "type": "marketplace_message"},
        {"$set": {"read": True}},
    )
    doc["read_by"] = list(set(doc.get("read_by", []) + [current_user["id"]]))
    return await _conversation_view(doc, current_user, include_profile=True)


@router.post("/conversations/{thread_id}/reply")
async def reply_conversation(thread_id: str, data: ConversationReply, current_user: dict = Depends(get_current_user)):
    role = _require_marketplace_role(current_user)
    if not data.body.strip():
        raise HTTPException(status_code=400, detail="Reply body required")
    doc = await db.marketplace_conversations.find_one(
        {"thread_id": thread_id, "participant_ids": current_user["id"], "status": "active"}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Conversation not found")
    other_id = doc["recipient_id"] if doc["sender_id"] == current_user["id"] else doc["sender_id"]
    other = await db.users.find_one({"id": other_id, "is_active": True}, {"_id": 0, "id": 1, "role": 1})
    if not other or not _profile_pair_allowed(role, other.get("role")):
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not await has_paid_job_connection(current_user, other, doc.get("job_id")):
        raise HTTPException(status_code=402, detail="Messaging unlock for this job is no longer active")

    now = datetime.now(timezone.utc).isoformat()
    reply = {
        "id": str(uuid.uuid4()), "sender_id": current_user["id"],
        "sender_name": current_user.get("name", "User"), "sender_role": role,
        "body": data.body.strip(), "created_at": now,
    }
    read_by = list(set(doc.get("read_by", []) + [current_user["id"]]) - {other_id})
    await db.marketplace_conversations.update_one(
        {"thread_id": thread_id},
        {"$push": {"replies": reply}, "$set": {"updated_at": now, "read_by": read_by}},
    )
    if await _marketplace_message_notifications_enabled(other_id):
        await db.notifications.insert_one({
            "id": str(uuid.uuid4()), "user_id": other_id, "type": "marketplace_message",
            "category": "marketplaceMessages",
            "title": f"Reply: {doc.get('subject', 'Message')}", "message": data.body.strip()[:100],
            "thread_id": thread_id, "read": False, "created_at": now,
        })
    try:
        from routes.ws_routes import manager
        await manager.send_to_user(other_id, {"type": "marketplace_message", "thread_id": thread_id, "subject": doc.get("subject", "Message")})
    except Exception:
        pass
    return {"message": "Reply sent"}
