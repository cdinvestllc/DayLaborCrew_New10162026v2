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
from utils.profile_view import build_user_view, reputation, rating_breakdown, has_contact_access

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


async def _conversation_view(doc: dict, viewer: dict, include_profile: bool = False) -> dict:
    other_id = doc.get("recipient_id") if doc.get("sender_id") == viewer["id"] else doc.get("sender_id")
    other = await db.users.find_one({"id": other_id, "is_active": True}, {"_id": 0, "password_hash": 0})
    if not other or not _profile_pair_allowed(viewer.get("role"), other.get("role")):
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not await has_contact_access(viewer, other):
        raise HTTPException(status_code=402, detail="Messaging is locked until the required paid contact or job connection is unlocked")
    item = {k: v for k, v in doc.items() if k != "_id"}
    item["other_profile"] = await build_user_view(other, viewer, include_coords=False)
    try:
        from routes.ws_routes import manager
        item["other_profile"]["is_online"] = other_id in manager.connections
    except Exception:
        item["other_profile"]["is_online"] = False
    item["unread"] = viewer["id"] not in doc.get("read_by", [])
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
    if not await has_contact_access(current_user, recipient):
        raise HTTPException(status_code=402, detail="Messaging is locked. Complete the required paid application/contact unlock or eligible job connection first.")

    contractor_id = current_user["id"] if sender_role == "contractor" else recipient["id"]
    crew_id = current_user["id"] if sender_role == "crew" else recipient["id"]
    if data.job_id:
        job = await db.jobs.find_one({"id": data.job_id}, {"_id": 0, "contractor_id": 1, "crew_accepted": 1, "invited_crew": 1})
        if not job or job.get("contractor_id") != contractor_id:
            raise HTTPException(status_code=404, detail="Job conversation not found")
        if crew_id not in (job.get("crew_accepted") or []) and crew_id not in (job.get("invited_crew") or []):
            raise HTTPException(status_code=403, detail="This job is not associated with your conversation")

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

    await db.notifications.insert_one({
        "id": str(uuid.uuid4()), "user_id": recipient["id"], "type": "marketplace_message",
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
        except HTTPException:
            continue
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
    if not await has_contact_access(current_user, other):
        raise HTTPException(status_code=402, detail="Messaging is locked until the required paid contact or job connection is unlocked")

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
    await db.notifications.insert_one({
        "id": str(uuid.uuid4()), "user_id": other_id, "type": "marketplace_message",
        "title": f"Reply: {doc.get('subject', 'Message')}", "message": data.body.strip()[:100],
        "thread_id": thread_id, "read": False, "created_at": now,
    })
    try:
        from routes.ws_routes import manager
        await manager.send_to_user(other_id, {"type": "marketplace_message", "thread_id": thread_id, "subject": doc.get("subject", "Message")})
    except Exception:
        pass
    return {"message": "Reply sent"}
