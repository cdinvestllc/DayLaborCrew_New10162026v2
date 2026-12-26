"""Wallet read and worker application endpoints. No client-controlled credits."""
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Header, HTTPException
from auth import get_current_user
from database import db
from utils.wallet import wallet_balance, debit_wallet

router = APIRouter()

@router.get("/balance")
async def get_wallet_balance(user: dict = Depends(get_current_user)):
    return {"balance_cents": await wallet_balance(user["id"]), "currency": "USD"}

@router.post("/applications/{job_id}", status_code=201)
async def apply_to_job(job_id: str, idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=8, max_length=128),
                       user: dict = Depends(get_current_user)):
    if user.get("role") != "crew":
        raise HTTPException(status_code=403, detail="Only worker accounts can apply to jobs")
    job = await db.jobs.find_one({"id": job_id, "status": "open"},
        {"_id": 0, "id": 1, "contractor_id": 1, "title": 1})
    if not job:
        raise HTTPException(status_code=404, detail="Open job not found")
    existing = await db.job_applications.find_one({"job_id": job_id, "crew_id": user["id"]}, {"_id": 0})
    if existing:
        return {"application_id": existing["id"], "status": existing["status"], "already_applied": True}
    entry = await debit_wallet(user["id"], 250, purpose="job_application",
        reference_id=job_id, idempotency_key="job-application:" + idempotency_key)
    app = {"id": str(uuid.uuid4()), "job_id": job_id, "crew_id": user["id"],
           "contractor_id": job["contractor_id"], "payment_ledger_id": entry["id"],
           "fee_cents": 250, "status": "submitted",
           "created_at": datetime.now(timezone.utc).isoformat()}
    await db.job_applications.insert_one(app)
    return {"application_id": app["id"], "status": app["status"], "fee_cents": 250,
            "job_id": job_id, "message": "Application submitted"}
