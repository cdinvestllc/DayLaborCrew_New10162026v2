"""Wallet primitive and worker application tests using isolated in-memory fakes."""
import asyncio
import os
import sys
import types
import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborers_wallet_unit_test")
os.environ.setdefault("JWT_SECRET_KEY", "unit-test-only-secret-not-for-any-environment-123456")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

class Result:
    def __init__(self, n): self.modified_count = n

class Collection:
    def __init__(self, docs=None): self.docs = list(docs or [])
    async def find_one(self, q, projection=None, session=None):
        for d in self.docs:
            if all(d.get(k) == v for k, v in q.items()):
                return dict(d)
        return None
    async def insert_one(self, d, session=None):
        if any(x.get("idempotency_key") == d.get("idempotency_key") for x in self.docs):
            from pymongo.errors import DuplicateKeyError
            raise DuplicateKeyError("duplicate idempotency key")
        self.docs.append(dict(d))
    async def update_one(self, q, update, upsert=False, session=None):
        d = next((x for x in self.docs if all(x.get(k) == v for k, v in q.items() if not isinstance(v, dict))), None)
        if d is None and upsert:
            d = {"user_id": q["user_id"], "balance_cents": 0}
            self.docs.append(d)
        if d is None: return Result(0)
        if "$gte" in q.get("balance_cents", {}):
            if d.get("balance_cents", 0) < q["balance_cents"]["$gte"]: return Result(0)
        for k, v in update.get("$inc", {}).items(): d[k] = d.get(k, 0) + v
        for k, v in update.get("$set", {}).items(): d[k] = v
        for k, v in update.get("$setOnInsert", {}).items(): d.setdefault(k, v)
        return Result(1)

class FakeSession:
    async def __aenter__(self): return self
    async def __aexit__(self, *args): return False
    async def with_transaction(self, callback): return await callback(self)

class FakeClient:
    async def start_session(self): return FakeSession()

def fake_wallet(monkeypatch, balance):
    from utils import wallet
    accounts = Collection([{"user_id": "worker", "balance_cents": balance}])
    ledger = Collection()
    applications = Collection()
    jobs = Collection()
    refund_audit = Collection()
    monkeypatch.setattr(wallet, "db", types.SimpleNamespace(
        wallet_accounts=accounts, wallet_ledger=ledger, job_applications=applications,
        jobs=jobs, wallet_refund_audit=refund_audit,
    ))
    monkeypatch.setattr(wallet, "client", FakeClient())
    return wallet, accounts, ledger

def test_worker_application_debits_exactly_250_cents(monkeypatch):
    from routes import wallet_routes
    wallet, accounts, ledger = fake_wallet(monkeypatch, 1000)
    jobs = Collection([{"id": "job-1", "status": "open", "contractor_id": "client", "wallet_post_paid": True}])
    applications = Collection()
    notifications = Collection()
    monkeypatch.setattr(wallet_routes, "db", types.SimpleNamespace(
        jobs=jobs, job_applications=applications, notifications=notifications,
    ))
    async def debit(*args, **kwargs):
        return await wallet.debit_wallet(*args, **kwargs)
    monkeypatch.setattr(wallet_routes, "debit_wallet", debit)
    result = asyncio.run(wallet_routes.apply_to_job("job-1", "request-0001", {"id":"worker","role":"crew"}))
    assert result["fee_cents"] == 250
    assert accounts.docs[0]["balance_cents"] == 750
    assert ledger.docs[0]["amount_cents"] == 250
    assert applications.docs[0]["payment_ledger_id"] == ledger.docs[0]["id"]
    assert notifications.docs[0]["type"] == "job_application"
    assert notifications.docs[0]["user_id"] == "client"

def test_insufficient_wallet_balance_declines_without_negative_balance(monkeypatch):
    wallet, accounts, ledger = fake_wallet(monkeypatch, 100)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(wallet.debit_wallet("worker", 250, purpose="job_application",
            reference_id="job-1", idempotency_key="request-0002"))
    assert exc.value.status_code == 402
    assert accounts.docs[0]["balance_cents"] == 100
    assert ledger.docs == []  # transaction abort leaves no half-written pending entry

def test_duplicate_debit_is_idempotent(monkeypatch):
    wallet, accounts, ledger = fake_wallet(monkeypatch, 500)
    first = asyncio.run(wallet.debit_wallet("worker", 250, purpose="job_application",
        reference_id="job-1", idempotency_key="request-0003"))
    second = asyncio.run(wallet.debit_wallet("worker", 250, purpose="job_application",
        reference_id="job-1", idempotency_key="request-0003"))
    assert first["id"] == second["id"]
    assert accounts.docs[0]["balance_cents"] == 250
    assert len(ledger.docs) == 1

def test_wallet_refund_is_idempotent_and_reverses_one_debit(monkeypatch):
    wallet, accounts, ledger = fake_wallet(monkeypatch, 500)
    debit = asyncio.run(wallet.debit_wallet(
        "worker", 250, purpose="job_application", reference_id="job-1",
        idempotency_key="request-refund-1",
    ))
    wallet.db.job_applications.docs.append({
        "job_id": "job-1", "crew_id": "worker", "payment_ledger_id": debit["id"],
        "status": "submitted",
    })
    first = asyncio.run(wallet.refund_wallet_debit(
        debit["id"], reason="Invalid job", idempotency_key="refund-request-1", actor_id="admin",
    ))
    second = asyncio.run(wallet.refund_wallet_debit(
        debit["id"], reason="Invalid job", idempotency_key="refund-request-1",
    ))
    assert first["id"] == second["id"]
    assert accounts.docs[0]["balance_cents"] == 500
    assert len([entry for entry in ledger.docs if entry["entry_type"] == "refund"]) == 1
    assert wallet.db.job_applications.docs[0]["status"] == "refunded"
    assert wallet.db.wallet_refund_audit.docs[0]["actor_id"] == "admin"

def test_worker_application_uses_job_service_fee_snapshot(monkeypatch):
    from routes import wallet_routes

    wallet, accounts, ledger = fake_wallet(monkeypatch, 1000)
    jobs = Collection([{
        "id": "job-service-fee",
        "status": "open",
        "contractor_id": "client",
        "wallet_post_paid": True,
        "application_fee_cents": 425,
    }])
    applications = Collection()
    notifications = Collection()
    monkeypatch.setattr(wallet_routes, "db", types.SimpleNamespace(
        jobs=jobs, job_applications=applications, notifications=notifications,
    ))

    async def debit(*args, **kwargs):
        return await wallet.debit_wallet(*args, **kwargs)

    monkeypatch.setattr(wallet_routes, "debit_wallet", debit)
    result = asyncio.run(wallet_routes.apply_to_job(
        "job-service-fee", "request-service-fee", {"id": "worker", "role": "crew"}
    ))

    assert result["fee_cents"] == 425
    assert applications.docs[0]["fee_cents"] == 425
    assert accounts.docs[0]["balance_cents"] == 575
    assert ledger.docs[0]["amount_cents"] == 425

