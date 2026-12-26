"""Wallet profile boost tests using isolated fake Mongo collections."""

import asyncio
import os
import sys
import types
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborcrew_profile_boost_unit_test")
os.environ.setdefault("JWT_SECRET_KEY", "profile-boost-unit-test-secret-not-for-production-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = [dict(item) for item in (docs or [])]

    async def find_one(self, query, projection=None):
        item = next((doc for doc in self.docs if all(doc.get(k) == v for k, v in query.items())), None)
        return dict(item) if item else None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))
        return types.SimpleNamespace(inserted_id=doc.get("id"))

    async def update_one(self, query, update, upsert=False):
        item = next((doc for doc in self.docs if all(doc.get(k) == v for k, v in query.items())), None)
        if item is None:
            if not upsert:
                return types.SimpleNamespace(modified_count=0)
            item = {"id": query.get("id"), "user_id": query.get("user_id")}
            self.docs.append(item)
        for key, value in update.get("$set", {}).items():
            item[key] = value
        for key, value in update.get("$max", {}).items():
            if item.get(key) is None or value > item[key]:
                item[key] = value
        for key, value in update.get("$unset", {}).items():
            item.pop(key, None)
        return types.SimpleNamespace(modified_count=1)


def prepare_boost(monkeypatch, settings=None, balance=5000):
    from routes import wallet_routes

    user = {
        "id": "pro-user-1",
        "role": "crew",
        "name": "Pro Worker",
        "is_active": True,
    }
    users = FakeCollection([user])
    requests = FakeCollection()
    db = types.SimpleNamespace(
        settings=FakeCollection([settings or {}]),
        users=users,
        wallet_profile_boost_requests=requests,
    )
    monkeypatch.setattr(wallet_routes, "db", db)
    balance_value = {"cents": balance}
    monkeypatch.setattr(
        wallet_routes, "wallet_balance",
        lambda user_id: asyncio.sleep(0, result=balance_value["cents"]),
    )
    return wallet_routes, user, users, requests, balance_value


def test_profile_boost_uses_admin_price_and_duration(monkeypatch):
    routes, user, users, requests, balance = prepare_boost(
        monkeypatch,
        {"profile_boost_price_cents": 2500, "profile_boost_duration_days": 10},
        balance=3000,
    )
    options = asyncio.run(routes.get_profile_boost_options(user))
    assert options["price_cents"] == 2500
    assert options["duration_days"] == 10
    assert options["balance_cents"] == 3000
    assert options["is_active"] is False


def test_profile_boost_debits_wallet_and_same_key_retry_is_idempotent(monkeypatch):
    routes, user, users, requests, balance = prepare_boost(
        monkeypatch, {"profile_boost_price_cents": 999, "profile_boost_duration_days": 7}
    )
    calls = []

    async def fake_debit(user_id, amount_cents, **kwargs):
        calls.append((user_id, amount_cents, kwargs))
        return {"id": "ledger-profile-boost-1"}

    monkeypatch.setattr(routes, "debit_wallet", fake_debit)
    first = asyncio.run(routes.boost_crew_profile(
        idempotency_key="profile-boost-request-0001", user=user
    ))
    second = asyncio.run(routes.boost_crew_profile(
        idempotency_key="profile-boost-request-0001", user=user
    ))

    assert first["status"] == "active"
    assert first["fee_cents"] == 999
    assert first["duration_days"] == 7
    assert second["already_processed"] is True
    assert len(calls) == 1
    assert calls[0][1] == 999
    assert calls[0][2]["purpose"] == "profile_boost"
    assert users.docs[0]["profile_boost_payment_ledger_id"] == "ledger-profile-boost-1"
    assert requests.docs[0]["status"] == "complete"
    assert users.docs[0]["profile_boost_expires_at"] == first["expires_at"]


def test_profile_boost_keeps_request_retryable_when_wallet_is_insufficient(monkeypatch):
    routes, user, users, requests, balance = prepare_boost(monkeypatch, balance=10)

    async def insufficient(*args, **kwargs):
        raise HTTPException(status_code=402, detail="Insufficient wallet balance")

    monkeypatch.setattr(routes, "debit_wallet", insufficient)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(routes.boost_crew_profile(
            idempotency_key="profile-boost-request-0002", user=user
        ))

    assert exc.value.status_code == 402
    assert requests.docs[0]["status"] == "payment_pending"
    assert requests.docs[0]["last_payment_error"] == "insufficient_funds"
    assert "profile_boost_expires_at" not in users.docs[0]
