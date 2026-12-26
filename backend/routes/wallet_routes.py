"""Provider-neutral DayLaborCrew wallet and provider administration.

Wallet balances are internal marketplace credits only. This module intentionally
keeps live funding closed until Stripe, PayPal, and Square each pass their
approval, sandbox, webhook, and live-approval gates.
"""
import os
import uuid
import logging
import base64
import hashlib
import hmac
import json
import httpx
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
WALLET_PACKAGES = {
    "starter": {"credit_cents": 2000, "charge_cents": 2000},
    "growth": {"credit_cents": 5000, "charge_cents": 4500},
    "business": {"credit_cents": 10000, "charge_cents": 8500},
}
WALLET_ADAPTER_READY = {"stripe": False, "paypal": False, "square": True}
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
            "adapter_ready": WALLET_ADAPTER_READY[provider],
            "available_for_wallet_topups": bool(
                all_gates_passed and WALLET_ADAPTER_READY[provider] and configured and controls.get(provider, {}).get("enabled", False)
            ),
        }
    return {
        "providers": providers,
        "all_provider_gates_passed": all_gates_passed,
        "all_wallet_adapters_ready": all(WALLET_ADAPTER_READY.values()),
        "wallet_funding_enabled": all_gates_passed and all(WALLET_ADAPTER_READY.values()) and any(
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
    if data.enabled and (not all(gates.values()) or not WALLET_ADAPTER_READY[provider] or not state["providers"][provider]["configured"]):
        raise HTTPException(
            status_code=409,
            detail="Provider cannot be enabled until its adapter and credentials are ready and its written approval, sandbox, webhook, and live-approval gates pass.",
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
    raise HTTPException(status_code=503, detail="Select a configured, approved payment provider to fund your wallet.")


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


class SquareWalletTopup(BaseModel):
    package_id: Literal["starter", "growth", "business"]
    source_id: str = Field(..., min_length=10, max_length=500)


def _square_base_url() -> str:
    environment = os.getenv("SQUARE_ENVIRONMENT", "sandbox").strip().lower()
    if environment == "sandbox":
        return "https://connect.squareupsandbox.com"
    if environment == "production":
        return "https://connect.squareup.com"
    raise HTTPException(status_code=503, detail="SQUARE_ENVIRONMENT must be sandbox or production")


def verify_square_webhook_signature(raw_body: bytes, signature: str) -> bool:
    signature_key = os.getenv("SQUARE_WEBHOOK_SIGNATURE_KEY", "")
    notification_url = os.getenv("SQUARE_WEBHOOK_NOTIFICATION_URL", "")
    if not signature_key or not notification_url or not signature:
        return False
    digest = hmac.new(signature_key.encode("utf-8"),
                      notification_url.encode("utf-8") + raw_body,
                      hashlib.sha256).digest()
    expected = base64.b64encode(digest).decode("ascii")
    return hmac.compare_digest(expected, signature)


async def _square_credit_completed(payment: dict, tx: dict):
    package = WALLET_PACKAGES.get(tx.get("package_id"))
    if not package:
        raise HTTPException(status_code=409, detail="Wallet package is invalid")
    money = payment.get("amount_money") or {}
    if money.get("amount") != package["charge_cents"] or money.get("currency") != "USD":
        raise HTTPException(status_code=409, detail="Square payment amount or currency does not match")
    if payment.get("status") != "COMPLETED" or payment.get("reference_id") != tx.get("id"):
        raise HTTPException(status_code=409, detail="Square payment status or reference does not match")
    await post_wallet_credit(tx["user_id"], package["credit_cents"], "purchased",
                             "square_wallet_topup", "square-payment-" + payment["id"])
    await db.payment_transactions.update_one(
        {"id": tx["id"], "payment_status": {"$ne": "paid"}},
        {"$set": {"payment_status": "paid", "provider_payment_id": payment["id"], "updated_at": _now()}},
    )


@router.post("/topups/square")
async def create_square_wallet_topup(data: SquareWalletTopup, user: dict = Depends(get_current_user)):
    state = await provider_state()
    if not state["providers"]["square"]["available_for_wallet_topups"] or not state["wallet_funding_enabled"]:
        raise HTTPException(status_code=503, detail="Square wallet top-ups are not enabled or the required release gates are incomplete.")
    access_token = os.getenv("SQUARE_ACCESS_TOKEN", "")
    location_id = os.getenv("SQUARE_LOCATION_ID", "")
    if not access_token or not location_id:
        raise HTTPException(status_code=503, detail="Square is not fully configured")
    package = WALLET_PACKAGES[data.package_id]
    tx_id = str(uuid.uuid4())
    idempotency_key = str(uuid.uuid4())
    tx = {
        "id": tx_id, "session_id": "square:" + tx_id, "user_id": user["id"],
        "provider": "square", "payment_method": "square", "plan": "wallet_topup",
        "package_id": data.package_id, "amount": package["charge_cents"] / 100,
        "credit_amount_cents": package["credit_cents"], "currency": "usd",
        "payment_status": "pending", "idempotency_key": idempotency_key, "created_at": _now(),
    }
    await db.payment_transactions.insert_one(tx)
    payload = {
        "source_id": data.source_id, "idempotency_key": idempotency_key,
        "amount_money": {"amount": package["charge_cents"], "currency": "USD"},
        "location_id": location_id, "reference_id": tx_id, "autocomplete": True,
        "note": "DayLaborCrew wallet credit purchase",
    }
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            response = await client.post(
                _square_base_url() + "/v2/payments",
                headers={"Authorization": "Bearer " + access_token, "Content-Type": "application/json",
                         "Square-Version": os.getenv("SQUARE_API_VERSION", "2026-12-16")},
                json=payload,
            )
            response.raise_for_status()
            result = response.json()
    except httpx.HTTPError:
        await db.payment_transactions.update_one(
            {"id": tx_id, "payment_status": "pending"},
            {"$set": {"payment_status": "provider_error", "updated_at": _now()}},
        )
        logger.exception("Square wallet payment request failed")
        raise HTTPException(status_code=502, detail="Square payment could not be completed")
    payment = result.get("payment") or {}
    if payment.get("status") == "COMPLETED":
        await _square_credit_completed(payment, tx)
    elif payment.get("status") not in ("APPROVED", "PENDING"):
        await db.payment_transactions.update_one(
            {"id": tx_id, "payment_status": "pending"},
            {"$set": {"payment_status": "failed", "updated_at": _now()}},
        )
        raise HTTPException(status_code=402, detail="Square declined the wallet payment")
    else:
        await db.payment_transactions.update_one(
            {"id": tx_id},
            {"$set": {"provider_payment_id": payment.get("id"), "provider_status": payment.get("status")}},
        )
    return {"status": "complete" if payment.get("status") == "COMPLETED" else "pending",
            "payment_id": payment.get("id"), "credit_amount_cents": package["credit_cents"]}


@router.post("/square/webhook")
async def square_wallet_webhook(request: Request):
    raw_body = await request.body()
    signature = request.headers.get("x-square-hmacsha256-signature", "")
    if not verify_square_webhook_signature(raw_body, signature):
        raise HTTPException(status_code=401, detail="Invalid Square webhook signature")
    try:
        event = json.loads(raw_body)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="Invalid webhook payload")
    if event.get("type") not in ("payment.completed", "payment.updated"):
        return {"received": True}
    payment_id = (event.get("data") or {}).get("id")
    if not payment_id:
        return {"received": True}
    token = os.getenv("SQUARE_ACCESS_TOKEN", "")
    if not token:
        raise HTTPException(status_code=503, detail="Square webhook reconciliation is not configured")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                _square_base_url() + "/v2/payments/" + payment_id,
                headers={"Authorization": "Bearer " + token,
                         "Square-Version": os.getenv("SQUARE_API_VERSION", "2026-12-16")},
            )
            response.raise_for_status()
            payment = response.json().get("payment") or {}
    except httpx.HTTPError:
        logger.exception("Square webhook payment reconciliation failed")
        raise HTTPException(status_code=502, detail="Square payment reconciliation failed")
    tx = await db.payment_transactions.find_one(
        {"provider": "square", "id": payment.get("reference_id"),
         "payment_status": {"$in": ["pending", "provider_error"]}}, {"_id": 0},
    )
    if tx and payment.get("status") == "COMPLETED":
        await _square_credit_completed(payment, tx)
    return {"received": True}
