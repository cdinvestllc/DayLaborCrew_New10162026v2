"""Transactional wallet ledger primitives. Amounts are integer cents.

MongoDB replica-set transactions are required. The wallet fails closed if transactions
are unavailable; it never falls back to multi-document, non-atomic balance mutations.
"""
import uuid
from datetime import datetime, timezone
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from database import db, client


def utc_now():
    return datetime.now(timezone.utc).isoformat()


async def ensure_wallet_indexes():
    await db.wallet_accounts.create_index("user_id", unique=True)
    await db.wallet_ledger.create_index("idempotency_key", unique=True)
    await db.wallet_ledger.create_index([("user_id", 1), ("created_at", -1)])
    await db.wallet_ledger.create_index("reverses_entry_id", unique=True, sparse=True)


async def _transaction(callback):
    """Run all balance and ledger writes in one MongoDB transaction."""
    try:
        async with await client.start_session() as session:
            return await session.with_transaction(callback)
    except HTTPException:
        raise
    except DuplicateKeyError:
        raise
    except Exception as exc:
        # Standalone MongoDB and unsupported deployments must not silently use unsafe writes.
        raise HTTPException(
            status_code=503,
            detail="Wallet operations are temporarily unavailable because atomic database transactions are unavailable",
        ) from exc


async def wallet_balance(user_id: str) -> int:
    account = await db.wallet_accounts.find_one(
        {"user_id": user_id}, {"_id": 0, "balance_cents": 1}
    )
    return int((account or {}).get("balance_cents", 0))


async def credit_wallet(user_id: str, amount_cents: int, *, source: str,
                        reference_id: str, idempotency_key: str,
                        purchased: bool = True) -> dict:
    """Trusted server-only credit after independently verified provider settlement."""
    if amount_cents <= 0 or not idempotency_key or not reference_id:
        raise ValueError("A positive amount, reference, and idempotency key are required")

    async def apply(session):
        existing = await db.wallet_ledger.find_one(
            {"idempotency_key": idempotency_key}, {"_id": 0}, session=session
        )
        if existing:
            if (existing.get("user_id") != user_id or
                existing.get("amount_cents") != amount_cents or
                existing.get("entry_type") != "credit"):
                raise HTTPException(status_code=409, detail="Wallet idempotency key was already used")
            if existing.get("status") != "posted":
                raise HTTPException(status_code=409, detail="Wallet credit is not in a posted state")
            return existing
        now = utc_now()
        entry = {
            "id": str(uuid.uuid4()), "user_id": user_id, "entry_type": "credit",
            "amount_cents": amount_cents, "source": source, "reference_id": reference_id,
            "idempotency_key": idempotency_key,
            "credit_type": "purchased" if purchased else "promotional",
            "status": "posted", "created_at": now,
        }
        await db.wallet_accounts.update_one(
            {"user_id": user_id},
            {"$setOnInsert": {"user_id": user_id, "balance_cents": 0, "created_at": now}},
            upsert=True, session=session,
        )
        await db.wallet_ledger.insert_one(entry, session=session)
        await db.wallet_accounts.update_one(
            {"user_id": user_id}, {"$inc": {"balance_cents": amount_cents}}, session=session
        )
        return entry

    try:
        return await _transaction(apply)
    except DuplicateKeyError:
        existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
        if existing and existing.get("user_id") == user_id and existing.get("amount_cents") == amount_cents and existing.get("entry_type") == "credit" and existing.get("status") == "posted":
            return existing
        raise HTTPException(status_code=409, detail="Wallet idempotency key was already used")


async def debit_wallet(user_id: str, amount_cents: int, *, purpose: str,
                       reference_id: str, idempotency_key: str) -> dict:
    if amount_cents <= 0 or not idempotency_key or not reference_id:
        raise ValueError("A positive amount, reference, and idempotency key are required")

    async def apply(session):
        existing = await db.wallet_ledger.find_one(
            {"idempotency_key": idempotency_key}, {"_id": 0}, session=session
        )
        if existing:
            if (existing.get("user_id") != user_id or
                existing.get("amount_cents") != amount_cents or
                existing.get("entry_type") != "debit" or
                existing.get("reference_id") != reference_id):
                raise HTTPException(status_code=409, detail="Wallet idempotency key was already used")
            if existing.get("status") == "declined":
                raise HTTPException(status_code=402, detail="Insufficient wallet balance. Add funds and retry with a new request key.")
            if existing.get("status") != "posted":
                raise HTTPException(status_code=409, detail="Wallet payment is not in a posted state")
            return existing

        now = utc_now()
        await db.wallet_accounts.update_one(
            {"user_id": user_id},
            {"$setOnInsert": {"user_id": user_id, "balance_cents": 0, "created_at": now}},
            upsert=True, session=session,
        )
        entry = {
            "id": str(uuid.uuid4()), "user_id": user_id, "entry_type": "debit",
            "amount_cents": amount_cents, "purpose": purpose, "reference_id": reference_id,
            "idempotency_key": idempotency_key, "status": "posted", "created_at": now,
        }
        result = await db.wallet_accounts.update_one(
            {"user_id": user_id, "balance_cents": {"$gte": amount_cents}},
            {"$inc": {"balance_cents": -amount_cents}}, session=session,
        )
        if result.modified_count != 1:
            raise HTTPException(status_code=402, detail="Insufficient wallet balance. Add funds to apply.")
        await db.wallet_ledger.insert_one(entry, session=session)
        return entry

    try:
        return await _transaction(apply)
    except DuplicateKeyError:
        existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
        if existing and existing.get("user_id") == user_id and existing.get("amount_cents") == amount_cents and existing.get("entry_type") == "debit" and existing.get("status") == "posted":
            return existing
        raise HTTPException(status_code=409, detail="Wallet request is already being processed")


async def refund_wallet_debit(ledger_entry_id: str, *, reason: str,
                              idempotency_key: str, actor_id: str | None = None) -> dict:
    if not idempotency_key:
        raise ValueError("A refund idempotency key is required")

    async def apply(session):
        existing = await db.wallet_ledger.find_one(
            {"idempotency_key": idempotency_key}, {"_id": 0}, session=session
        )
        if existing:
            if existing.get("entry_type") != "refund" or existing.get("reverses_entry_id") != ledger_entry_id:
                raise HTTPException(status_code=409, detail="Refund idempotency key was already used")
            return existing

        original = await db.wallet_ledger.find_one(
            {"id": ledger_entry_id, "entry_type": "debit", "status": "posted"},
            {"_id": 0}, session=session,
        )
        if not original:
            raise HTTPException(status_code=404, detail="Posted wallet debit not found or already refunded")
        refund = {
            "id": str(uuid.uuid4()), "user_id": original["user_id"], "entry_type": "refund",
            "amount_cents": original["amount_cents"], "reference_id": original["reference_id"],
            "reverses_entry_id": original["id"], "reason": reason[:300],
            "idempotency_key": idempotency_key, "status": "posted", "created_at": utc_now(),
        }
        await db.wallet_ledger.insert_one(refund, session=session)
        await db.wallet_accounts.update_one(
            {"user_id": original["user_id"]},
            {"$inc": {"balance_cents": original["amount_cents"]}}, session=session,
        )
        changed = await db.wallet_ledger.update_one(
            {"id": original["id"], "status": "posted"},
            {"$set": {"status": "refunded", "refunded_at": utc_now()}}, session=session,
        )
        if changed.modified_count != 1:
            raise HTTPException(status_code=409, detail="Wallet debit was already reversed")

        # Revoke the matching paid connection atomically with the wallet refund.
        if original.get("purpose") == "job_application":
            applications = getattr(db, "job_applications", None)
            if applications is not None:
                await applications.update_one(
                    {"job_id": original["reference_id"], "crew_id": original["user_id"],
                     "payment_ledger_id": original["id"], "status": "submitted"},
                    {"$set": {"status": "refunded", "refunded_at": utc_now()}}, session=session,
                )
        elif original.get("purpose") == "job_post":
            jobs = getattr(db, "jobs", None)
            if jobs is not None:
                await jobs.update_one(
                    {"id": original["reference_id"], "post_payment_ledger_id": original["id"]},
                    {"$set": {"wallet_post_paid": False, "status": "suspended",
                              "payment_refunded_at": utc_now()}}, session=session,
                )
        elif original.get("purpose") == "profile_boost":
            boost_requests = getattr(db, "wallet_profile_boost_requests", None)
            users = getattr(db, "users", None)
            if boost_requests is not None:
                await boost_requests.update_one(
                    {"payment_ledger_id": original["id"], "status": "complete"},
                    {"$set": {"status": "refunded", "refunded_at": utc_now()}},
                    session=session,
                )
                remaining = await boost_requests.find(
                    {"user_id": original["user_id"], "status": "complete"},
                    {"_id": 0, "boost_expires_at": 1},
                ).sort("boost_expires_at", -1).to_list(1, session=session)
                if users is not None:
                    if remaining and remaining[0].get("boost_expires_at"):
                        await users.update_one(
                            {"id": original["user_id"]},
                            {"$set": {"profile_boost_expires_at": remaining[0]["boost_expires_at"]}},
                            session=session,
                        )
                    else:
                        await users.update_one(
                            {"id": original["user_id"]},
                            {"$unset": {"profile_boost_expires_at": "", "profile_boost_payment_ledger_id": ""}},
                            session=session,
                        )
        audit = getattr(db, "wallet_refund_audit", None)
        if audit is not None:
            await audit.insert_one({
                "id": str(uuid.uuid4()), "ledger_entry_id": original["id"],
                "refund_ledger_id": refund["id"], "actor_id": actor_id or "system",
                "reason": reason[:300], "created_at": utc_now(),
            }, session=session)
        return refund

    try:
        return await _transaction(apply)
    except DuplicateKeyError:
        existing = await db.wallet_ledger.find_one({"idempotency_key": idempotency_key}, {"_id": 0})
        if existing and existing.get("entry_type") == "refund" and existing.get("reverses_entry_id") == ledger_entry_id:
            return existing
        raise HTTPException(status_code=409, detail="Wallet debit has already been refunded")
