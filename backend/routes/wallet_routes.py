"""Provider-neutral DayLaborCrew wallet and provider administration.

Wallet balances are internal marketplace credits only. This module intentionally
keeps live funding closed until Stripe, PayPal, and Square each pass their
approval, sandbox, webhook, and live-approval gates.
"""
import os
import uuid
import logging
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

from auth import get_current_user
from database import db

router = APIRouter()
logger = logging.getLogger(__name__)
PROVIDERS = ("stripe", "paypal", "square")
STAFF = {"admin", "super_admin"}
BUCKETS = {"purchased", "promotional"}


def _now():
    return datetime.now(timezone.utc).isoformat()


def _gate(provider: str) -> dict:
    prefix = f"WALLET_{provider.upper()}_"
    return {
        "approval": os.getenv(prefix + "WRITTEN_APPROVAL", "").lower() == "true",
        "sandbox_verified": os.getenv(prefix + "SANDBOX_VERIFIED", "").lower() == "true",
        "webhook_verified": os.getenv(prefix + "WEBHOOK_VERIFIED", "").lower() == "true",
        "live_approved": os.getenv(prefix + "LIVE_APPROVED", "").lower() == "true",
    }


async def provider_state() -> dict:
    settings = await db.settings.find_one({}, {"_id": 0}) or {}
    controls = settings.get("wallet_provider_controls", {})
    gates = {p: _gate(p) for p in PROVIDERS}
    all_gates_passed = all(all(g.values()) for g in gates.values())
    providers = {}
    for provider in PROVIDERS:
        configured = bool(
            os.getenv({"stripe": "STRIPE_API_KEY", "paypal": "PAYPAL_CLIENT_ID",
                       "square": "SQUARE_ACCESS_TOKEN"}.get(provider, ""))
        )
        providers[provider] = {
            "enabled": bool(controls.get(provider, {}).get("enabled", False)),
            "configured": configured,
            "gates": gates[provider],
            "available_for_wallet_topups": bool(
                all_gates_passed and configured and controls.get(provider, {}).get("enabled", False)
            ),
        }
    return {
        "providers": providers,
        "all_provider_gates_passed": all_gates_passed,
        "wallet_funding_enabled": all_gates_passed and any(
            item["available_for_wallet_topups"] for item in providers.values()
        ),
        "funding_locked_reason": None if all_gates_passed else
            "Wallet funding is locked until Stripe, PayPal, and Square each pass all approval and verification gates.",
    }


async def require_staff(user: dict):
    if user.get("role") not in STAFF:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


class ProviderToggle(BaseModel):
    enabled: bool
    reason: str = Field(..., min_length=5, max_length=500)


class WalletCredit(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=100)
    amount_cents: int = Field(..., gt=0, le=1000000)
    bucket: Literal["purchased", "promotional"]
    source: str = Field(..., min_length=3, max_length=80)
    idempotency_key: str = Field(..., min_length=12, max_length=160)


@router.get("/providers")
async def get_wallet_providers():
    state = await provider_state()
    return {
        "providers": [
            {"id": key, "enabled": value["available_for_wallet_topups"]}
            for key, value in state["providers"].items()
            if value["available_for_wallet_topups"]
        ],
        "funding_enabled": state["wallet_funding_enabled"],
    }


@router.get("")
async def get_wallet(user: dict = Depends(get_current_user)):
    record = await db.users.find_one(
        {"id": user["id"]},
        {"_id": 0, "wallet.purchased_balance_cents": 1,
         "wallet.promotional_balance_cents": 1},
    ) or {}
    wallet = record.get("wallet", {})
    purchased = int(wallet.get("purchased_balance_cents", 0))
    promotional = int(wallet.get("promotional_balance_cents", 0))
    return {
        "purchased_balance_cents": purchased,
        "promotional_balance_cents": promotional,
        "total_balance_cents": purchased + promotional,
        "currency": "usd",
        "transferable": False,
        "cash_withdrawal_allowed": False,
    }


@router.get("/ledger")
async def get_wallet_ledger(limit: int = 50, user: dict = Depends(get_current_user)):
    limit = max(1, min(limit, 100))
    entries = await db.wallet_ledger.find(
        {"user_id": user["id"], "status": "posted"}, {"_id": 0}
    ).sort("created_at", -1).limit(limit).to_list(limit)
    return {"transactions": entries}


@router.get("/admin/providers")
async def admin_get_provider_controls(user: dict = Depends(get_current_user)):
    await require_staff(user)
    return await provider_state()


@router.put("/admin/providers/{provider}")
async def admin_set_provider(
    provider: str, data: ProviderToggle, request: Request,
    user: dict = Depends(get_current_user),
):
    await require_staff(user)
    provider = provider.lower()
    if provider not in PROVIDERS:
        raise HTTPException(status_code=404, detail="Unknown payment provider")
    state = await provider_state()
    gates = state["providers"][provider]["gates"]
    if data.enabled and not all(gates.values()):
        raise HTTPException(
            status_code=409,
            detail="Provider cannot be enabled for wallet funding until its written approval, sandbox, webhook, and live-approval gates pass.",
        )
    settings = await db.settings.find_one({}, {"_id": 1}) or {}
    before = bool((await db.settings.find_one({}, {"wallet_provider_controls": 1}) or {}).get(
        "wallet_provider_controls", {}).get(provider, {}).get("enabled", False))
    await db.settings.update_one(
        {"_id": settings["_id"]},
        {"$set": {f"wallet_provider_controls.{provider}.enabled": data.enabled,
                  f"wallet_provider_controls.{provider}.updated_at": _now()}},
        upsert=not bool(settings),
    )
    await db.admin_activity_log.insert_one({
        "id": str(uuid.uuid4()), "admin_id": user["id"],
        "admin_name": user.get("name", "Admin"), "admin_role": user.get("role"),
        "action": "wallet_provider_toggled", "target_type": "payment_provider",
        "target_id": provider, "details": {
            "previous_enabled": before, "enabled": data.enabled, "reason": data.reason,
            "credentials_or_webhooks_changed": False,
        }, "timestamp": _now(),
        "ip_address": request.client.host if request.client else "unknown",
    })
    return await provider_state()


@router.post("/topups")
async def create_wallet_topup(user: dict = Depends(get_current_user)):
    state = await provider_state()
    if not state["wallet_funding_enabled"]:
        raise HTTPException(status_code=503, detail=state["funding_locked_reason"] or "Wallet funding is unavailable.")
    # Provider adapters are deliberately not exposed until each integration has
    # been implemented and independently sandbox-tested.
    raise HTTPException(status_code=503, detail="Wallet payment adapters are not yet enabled.")


async def post_wallet_credit(
    user_id: str, amount_cents: int, bucket: str, source: str, idempotency_key: str
) -> bool:
    """Post an internal, verified credit exactly once; never call from a client route."""
    if bucket not in BUCKETS or amount_cents <= 0 or amount_cents > 1000000:
        raise ValueError("Invalid wallet credit")
    entry = {
        "id": str(uuid.uuid4()), "user_id": user_id, "type": "credit",
        "bucket": bucket, "amount_cents": amount_cents, "source": source,
        "idempotency_key": idempotency_key, "status": "pending", "created_at": _now(),
    }
    try:
        await db.wallet_ledger.insert_one(entry)
    except Exception:
        existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key})
        if existing:
            return False
        raise
    field = f"wallet.{bucket}_balance_cents"
    result = await db.users.update_one({"id": user_id}, {"$inc": {field: amount_cents}})
    if not result.modified_count:
        await db.wallet_ledger.update_one({"id": entry["id"]}, {"$set": {"status": "failed"}})
        raise ValueError("Wallet owner not found")
    await db.wallet_ledger.update_one({"id": entry["id"]}, {"$set": {"status": "posted"}})
    return True


async def debit_wallet(
    user_id: str, amount_cents: int, reference: str, idempotency_key: str
) -> bool:
    """Atomically debit purchased credits first, then promotional credits."""
    if amount_cents <= 0 or amount_cents > 1000000:
        raise ValueError("Invalid wallet debit")
    entry = {
        "id": str(uuid.uuid4()), "user_id": user_id, "type": "debit",
        "amount_cents": amount_cents, "reference": reference,
        "idempotency_key": idempotency_key, "status": "pending", "created_at": _now(),
    }
    try:
        await db.wallet_ledger.insert_one(entry)
    except Exception:
        existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key})
        if existing:
            return False
        raise
    user = await db.users.find_one_and_update(
        {"id": user_id, "$expr": {"$gte": [
            {"$add": [
                {"$ifNull": ["$wallet.purchased_balance_cents", 0]},
                {"$ifNull": ["$wallet.promotional_balance_cents", 0]},
            ]}, amount_cents,
        ]}},
        [{"$set": {
            "wallet.purchased_balance_cents": {"$subtract": [
                {"$ifNull": ["$wallet.purchased_balance_cents", 0]},
                {"$min": [{"$ifNull": ["$wallet.purchased_balance_cents", 0]}, amount_cents]},
            ]},
            "wallet.promotional_balance_cents": {"$subtract": [
                {"$ifNull": ["$wallet.promotional_balance_cents", 0]},
                {"$max": [0, {"$subtract": [
                    amount_cents, {"$ifNull": ["$wallet.purchased_balance_cents", 0]}
                ]}]},
            ]},
        }}],
        return_document=ReturnDocument.AFTER,
    )
    if not user:
        await db.wallet_ledger.update_one({"id": entry["id"]}, {"$set": {"status": "rejected"}})
        raise ValueError("Insufficient wallet balance")
    await db.wallet_ledger.update_one({"id": entry["id"]}, {"$set": {"status": "posted"}})
    return True
