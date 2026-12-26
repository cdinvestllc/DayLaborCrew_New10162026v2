"""Wallet read and worker application endpoints. No client-controlled credits."""
import uuid
import os
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
from auth import get_current_user
from database import db
from utils.wallet import wallet_balance, debit_wallet, refund_wallet_debit

router = APIRouter()


async def _notify_client_of_application(job: dict, worker: dict):
    now = datetime.now(timezone.utc).isoformat()
    await db.notifications.update_one(
        {"user_id": job["contractor_id"], "type": "job_application",
         "job_id": job["id"], "applicant_id": worker["id"]},
        {"$setOnInsert": {
            "id": str(uuid.uuid4()), "user_id": job["contractor_id"],
            "type": "job_application", "title": "New paid job application",
            "message": f"A worker applied to {job.get('title') or 'your job'}.",
            "job_id": job["id"], "applicant_id": worker["id"],
            "read": False, "created_at": now,
        }},
        upsert=True,
    )


@router.get("/balance")
async def get_wallet_balance(user: dict = Depends(get_current_user)):
    return {"balance_cents": await wallet_balance(user["id"]), "currency": "USD"}


@router.post("/applications/{job_id}", status_code=201)
async def apply_to_job(
    job_id: str,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=8, max_length=128),
    user: dict = Depends(get_current_user),
):
    if user.get("role") != "crew":
        raise HTTPException(status_code=403, detail="Only worker accounts can apply to jobs")
    job = await db.jobs.find_one(
        {"id": job_id, "status": "open"},
        {"_id": 0, "id": 1, "contractor_id": 1, "title": 1, "wallet_post_paid": 1,
         "application_fee_cents": 1, "service_id": 1},
    )
    if not job or not job.get("wallet_post_paid"):
        raise HTTPException(status_code=404, detail="This job is not available for paid applications")

    existing = await db.job_applications.find_one(
        {"job_id": job_id, "crew_id": user["id"]}, {"_id": 0}
    )
    fee_cents = int(job.get("application_fee_cents", 250))
    now = datetime.now(timezone.utc).isoformat()
    if existing:
        if existing.get("status") == "submitted":
            await _notify_client_of_application(job, user)
            return {"application_id": existing["id"], "status": "submitted", "already_applied": True}
        if existing.get("status") == "payment_pending" and existing.get("idempotency_key") != idempotency_key:
            raise HTTPException(status_code=409, detail="An application payment is already processing")
        if existing.get("status") == "payment_failed":
            # A declined attempt can be retried after the wallet is funded, using a fresh request key.
            await db.job_applications.update_one(
                {"id": existing["id"], "status": "payment_failed"},
                {"$set": {"status": "payment_pending", "idempotency_key": idempotency_key}},
            )
            existing["idempotency_key"] = idempotency_key
            existing["status"] = "payment_pending"
        app = existing
    else:
        app = {
            "id": str(uuid.uuid4()), "job_id": job_id, "crew_id": user["id"],
            "contractor_id": job["contractor_id"], "idempotency_key": idempotency_key,
            "fee_cents": fee_cents, "status": "payment_pending", "created_at": now,
        }
        try:
            await db.job_applications.insert_one(app)
        except DuplicateKeyError:
            existing = await db.job_applications.find_one(
                {"job_id": job_id, "crew_id": user["id"]}, {"_id": 0}
            )
            if existing and existing.get("status") == "submitted":
                return {"application_id": existing["id"], "status": "submitted", "already_applied": True}
            raise HTTPException(status_code=409, detail="An application for this job is already being processed")

    # A retry after a process interruption reuses the same ledger key. If the debit
    # committed, debit_wallet returns the posted entry; if it did not, it performs it.
    try:
        fee_cents = int(app.get("fee_cents", fee_cents))
        entry = await debit_wallet(
            user["id"], fee_cents, purpose="job_application", reference_id=job_id,
            idempotency_key="job-application:" + idempotency_key,
        )
    except HTTPException as exc:
        if exc.status_code == 402:
            await db.job_applications.update_one(
                {"id": app["id"], "status": "payment_pending"},
                {"$set": {"status": "payment_failed", "payment_error": "insufficient_funds"}},
            )
        # Other failures remain pending and can be safely retried with the same key.
        raise

    await db.job_applications.update_one(
        {"id": app["id"], "status": "payment_pending"},
        {"$set": {
            "payment_ledger_id": entry["id"], "status": "submitted",
            "paid_at": now, "updated_at": now,
        }},
    )
    await _notify_client_of_application(job, user)
    return {
        "application_id": app["id"], "status": "submitted", "fee_cents": fee_cents,
        "job_id": job_id, "message": "Application submitted",
    }

async def _profile_boost_config():
    settings = await db.settings.find_one({}, {"_id": 0, "profile_boost_price_cents": 1, "profile_boost_duration_days": 1}) or {}
    try:
        env_price_cents = int(round(float(os.environ.get("PROFILE_BOOST_PRICE", "9.99")) * 100))
    except (TypeError, ValueError):
        env_price_cents = 999
    try:
        env_days = int(os.environ.get("PROFILE_BOOST_DURATION_DAYS", "7"))
    except (TypeError, ValueError):
        env_days = 7
    price_cents = int(settings.get("profile_boost_price_cents") or env_price_cents)
    duration_days = int(settings.get("profile_boost_duration_days") or env_days)
    return max(100, min(price_cents, 50000)), max(1, min(duration_days, 30))


@router.get("/profile-boost/options")
async def get_profile_boost_options(user: dict = Depends(get_current_user)):
    if user.get("role") != "crew":
        raise HTTPException(status_code=403, detail="Profile boosts are available to Pro accounts.")
    price_cents, duration_days = await _profile_boost_config()
    expires_at = user.get("profile_boost_expires_at")
    now = datetime.now(timezone.utc)
    active = False
    if expires_at:
        try:
            parsed = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
            parsed = parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
            active = parsed > now
        except (TypeError, ValueError):
            active = False
    return {
        "price_cents": price_cents,
        "duration_days": duration_days,
        "balance_cents": await wallet_balance(user["id"]),
        "is_active": active,
        "expires_at": expires_at,
    }


@router.post("/profile-boost")
async def boost_crew_profile(
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=8, max_length=128),
    user: dict = Depends(get_current_user),
):
    """Wallet-funded, retry-safe profile promotion. It never changes eligibility or match score."""
    if user.get("role") != "crew":
        raise HTTPException(status_code=403, detail="Only Pro accounts can boost a profile.")
    price_cents, duration_days = await _profile_boost_config()
    existing = await db.wallet_profile_boost_requests.find_one(
        {"idempotency_key": idempotency_key}, {"_id": 0}
    )
    if existing and existing.get("user_id") != user["id"]:
        raise HTTPException(status_code=409, detail="This profile boost request key is already in use.")
    if existing and existing.get("status") == "complete":
        fresh_user = await db.users.find_one({"id": user["id"]}, {"_id": 0, "profile_boost_expires_at": 1})
        return {
            "status": "active",
            "expires_at": (fresh_user or {}).get("profile_boost_expires_at"),
            "already_processed": True,
            "fee_cents": existing.get("fee_cents", price_cents),
        }
    if not existing:
        existing = {
            "id": str(uuid.uuid4()), "user_id": user["id"],
            "idempotency_key": idempotency_key, "fee_cents": price_cents,
            "duration_days": duration_days, "status": "payment_pending",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            await db.wallet_profile_boost_requests.insert_one(existing)
        except DuplicateKeyError:
            existing = await db.wallet_profile_boost_requests.find_one(
                {"idempotency_key": idempotency_key}, {"_id": 0}
            )
            if not existing or existing.get("user_id") != user["id"]:
                raise HTTPException(status_code=409, detail="Profile boost request is already being processed.")

    fee_cents = int(existing.get("fee_cents", price_cents))
    duration_days = int(existing.get("duration_days", duration_days))
    try:
        entry = await debit_wallet(
            user["id"], fee_cents, purpose="profile_boost", reference_id=user["id"],
            idempotency_key="profile-boost:" + idempotency_key,
        )
    except HTTPException as exc:
        if exc.status_code == 402:
            await db.wallet_profile_boost_requests.update_one(
                {"id": existing["id"], "status": "payment_pending"},
                {"$set": {"last_payment_error": "insufficient_funds", "updated_at": datetime.now(timezone.utc).isoformat()}},
            )
        raise

    now = datetime.now(timezone.utc)
    expires_at = existing.get("boost_expires_at")
    if not expires_at:
        current_user = await db.users.find_one(
            {"id": user["id"]}, {"_id": 0, "profile_boost_expires_at": 1}
        ) or {}
        prior = current_user.get("profile_boost_expires_at")
        try:
            prior_dt = datetime.fromisoformat(str(prior).replace("Z", "+00:00")) if prior else now
            prior_dt = prior_dt if prior_dt.tzinfo else prior_dt.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            prior_dt = now
        expires_at = (max(now, prior_dt) + timedelta(days=duration_days)).isoformat()
        await db.wallet_profile_boost_requests.update_one(
            {"id": existing["id"], "status": "payment_pending"},
            {"$set": {"boost_expires_at": expires_at, "payment_ledger_id": entry["id"]}},
        )

    await db.users.update_one(
        {"id": user["id"]},
        {"$max": {"profile_boost_expires_at": expires_at},
         "$set": {"profile_boost_payment_ledger_id": entry["id"]}},
    )
    await db.wallet_profile_boost_requests.update_one(
        {"id": existing["id"]},
        {"$set": {"status": "complete", "payment_ledger_id": entry["id"],
                  "boost_expires_at": expires_at, "completed_at": now.isoformat()}},
    )
    fresh_user = await db.users.find_one({"id": user["id"]}, {"_id": 0, "profile_boost_expires_at": 1})
    return {
        "status": "active",
        "expires_at": (fresh_user or {}).get("profile_boost_expires_at", expires_at),
        "fee_cents": fee_cents,
        "duration_days": duration_days,
        "wallet_balance_cents": await wallet_balance(user["id"]),
        "message": "Your profile boost is active.",
    }


class WalletRefundRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=300)
    idempotency_key: str = Field(..., min_length=8, max_length=128)


@router.post("/admin/refunds/{ledger_entry_id}")
async def refund_wallet_charge(
    ledger_entry_id: str,
    data: WalletRefundRequest,
    user: dict = Depends(get_current_user),
):
    """Staff-only compensating refund; paid-job access is revoked."""
    if user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Administrator authorization required")
    original = await db.wallet_ledger.find_one(
        {"id": ledger_entry_id, "entry_type": "debit", "status": "posted"}, {"_id": 0}
    )
    if not original:
        prior = await db.wallet_ledger.find_one(
            {"idempotency_key": "admin-refund:" + data.idempotency_key, "entry_type": "refund"}, {"_id": 0}
        )
        if prior and prior.get("reverses_entry_id") == ledger_entry_id:
            return {"status": "refunded", "refund_ledger_id": prior["id"]}
        raise HTTPException(status_code=404, detail="Posted wallet charge not found")
    refund = await refund_wallet_debit(
        ledger_entry_id, reason=data.reason,
        idempotency_key="admin-refund:" + data.idempotency_key,
        actor_id=user["id"],
    )
    return {"status": "refunded", "refund_ledger_id": refund["id"], "job_id": original.get("reference_id")}
