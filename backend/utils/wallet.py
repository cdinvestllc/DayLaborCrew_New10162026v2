"""Wallet ledger primitives. All amounts are integer cents; provider settlement credits
must call credit_wallet only after verified server-side payment confirmation.
"""
import uuid
from datetime import datetime, timezone
from fastapi import HTTPException
from database import db

def utc_now():
    return datetime.now(timezone.utc).isoformat()

async def ensure_wallet_indexes():
    await db.wallet_accounts.create_index("user_id", unique=True)
    await db.wallet_ledger.create_index("idempotency_key", unique=True)
    await db.wallet_ledger.create_index([("user_id", 1), ("created_at", -1)])
    await db.wallet_ledger.create_index("reverses_entry_id", unique=True, sparse=True)

async def wallet_balance(user_id: str) -> int:
    account = await db.wallet_accounts.find_one({"user_id": user_id}, {"_id": 0, "balance_cents": 1})
    return int((account or {}).get("balance_cents", 0))

async def credit_wallet(user_id: str, amount_cents: int, *, source: str, reference_id: str,
                       idempotency_key: str, purchased: bool = True) -> dict:
    """Trusted server-only credit after a verified provider settlement."""
    if amount_cents <= 0 or not idempotency_key or not reference_id:
        raise ValueError("A positive amount, reference, and idempotency key are required")
    existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
    if existing:
        if existing.get("user_id") != user_id or existing.get("amount_cents") != amount_cents or existing.get("entry_type") != "credit":
            raise HTTPException(status_code=409, detail="Wallet idempotency key was already used")
        return existing
    await db.wallet_accounts.update_one({"user_id": user_id},
        {"$setOnInsert": {"user_id": user_id, "balance_cents": 0, "created_at": utc_now()}}, upsert=True)
    entry = {"id": str(uuid.uuid4()), "user_id": user_id, "entry_type": "credit",
             "amount_cents": amount_cents, "source": source, "reference_id": reference_id,
             "idempotency_key": idempotency_key, "credit_type": "purchased" if purchased else "promotional",
             "status": "pending", "created_at": utc_now()}
    await db.wallet_ledger.insert_one(entry)
    await db.wallet_accounts.update_one({"user_id": user_id}, {"$inc": {"balance_cents": amount_cents}})
    await db.wallet_ledger.update_one({"idempotency_key": idempotency_key}, {"$set": {"status": "posted"}})
    return entry

async def debit_wallet(user_id: str, amount_cents: int, *, purpose: str, reference_id: str,
                       idempotency_key: str) -> dict:
    if amount_cents <= 0 or not idempotency_key or not reference_id:
        raise ValueError("A positive amount, reference, and idempotency key are required")
    existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
    if existing:
        if existing.get("user_id") != user_id or existing.get("amount_cents") != amount_cents or existing.get("entry_type") != "debit":
            raise HTTPException(status_code=409, detail="Wallet idempotency key was already used")
        if existing.get("status") != "posted":
            raise HTTPException(status_code=409, detail="Wallet payment is still processing")
        return existing
    await db.wallet_accounts.update_one({"user_id": user_id},
        {"$setOnInsert": {"user_id": user_id, "balance_cents": 0, "created_at": utc_now()}}, upsert=True)
    entry = {"id": str(uuid.uuid4()), "user_id": user_id, "entry_type": "debit",
             "amount_cents": amount_cents, "purpose": purpose, "reference_id": reference_id,
             "idempotency_key": idempotency_key, "status": "pending", "created_at": utc_now()}
    await db.wallet_ledger.insert_one(entry)
    result = await db.wallet_accounts.update_one(
        {"user_id": user_id, "balance_cents": {"$gte": amount_cents}},
        {"$inc": {"balance_cents": -amount_cents}})
    if result.modified_count != 1:
        await db.wallet_ledger.update_one({"idempotency_key": idempotency_key, "status": "pending"},
            {"$set": {"status": "declined", "decline_reason": "insufficient_funds"}})
        raise HTTPException(status_code=402, detail="Insufficient wallet balance. Add funds to apply.")
    await db.wallet_ledger.update_one({"idempotency_key": idempotency_key, "status": "pending"},
        {"$set": {"status": "posted"}})
    return entry

async def refund_wallet_debit(ledger_entry_id: str, *, reason: str, idempotency_key: str) -> dict:
    original = await db.wallet_ledger.find_one(
        {"id": ledger_entry_id, "entry_type": "debit", "status": "posted"}, {"_id": 0})
    if not original:
        raise HTTPException(status_code=404, detail="Posted wallet debit not found")
    existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
    if existing:
        return existing
    refund = {"id": str(uuid.uuid4()), "user_id": original["user_id"], "entry_type": "refund",
              "amount_cents": original["amount_cents"], "reference_id": original["reference_id"],
              "reverses_entry_id": original["id"], "reason": reason[:300],
              "idempotency_key": idempotency_key, "status": "pending", "created_at": utc_now()}
    await db.wallet_ledger.insert_one(refund)
    await db.wallet_accounts.update_one({"user_id": original["user_id"]},
        {"$inc": {"balance_cents": original["amount_cents"]}})
    await db.wallet_ledger.update_one({"idempotency_key": idempotency_key}, {"$set": {"status": "posted"}})
    await db.wallet_ledger.update_one({"id": original["id"], "status": "posted"}, {"$set": {"status": "refunded"}})
    return refund
