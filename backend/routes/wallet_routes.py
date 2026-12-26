"""Wallet read and worker application endpoints. No client-controlled credits."""
import uuid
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
