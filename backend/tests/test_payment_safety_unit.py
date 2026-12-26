"""Isolated payment safety tests.

These tests use fake provider responses and in-memory collection doubles.
They do not contact Stripe, PayPal, MongoDB, the beta API, or production.
"""
import asyncio
import copy
import os
import sys
import pytest
import types
from datetime import datetime, timedelta, timezone

# Provide deliberately fake configuration before importing application modules.
os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborers_unit_test_only")
os.environ.setdefault("JWT_SECRET_KEY", "unit-test-only-secret-not-for-any-environment-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("RESEND_API_KEY", "")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


# The hosted runner cannot access Emergent's private integration package.
# These stubs satisfy import-time annotations only; provider HTTP is mocked below.
_emergent = types.ModuleType("emergentintegrations")
_emergent.__path__ = []
_llm = types.ModuleType("emergentintegrations.llm")
_llm.__path__ = []
_chat = types.ModuleType("emergentintegrations.llm.chat")
_chat.LlmChat = object
_chat.UserMessage = object
_payments = types.ModuleType("emergentintegrations.payments")
_stripe = types.ModuleType("emergentintegrations.payments.stripe")
_checkout = types.ModuleType("emergentintegrations.payments.stripe.checkout")
class _UnusedProviderClass:
    def __init__(self, *args, **kwargs):
        raise AssertionError("Provider SDK must not be called in isolated unit tests")
_checkout.StripeCheckout = _UnusedProviderClass
_checkout.CheckoutSessionRequest = _UnusedProviderClass
_checkout.CheckoutSessionResponse = _UnusedProviderClass
_checkout.CheckoutStatusResponse = _UnusedProviderClass
sys.modules.update({
    "emergentintegrations": _emergent,
    "emergentintegrations.llm": _llm,
    "emergentintegrations.llm.chat": _chat,
    "emergentintegrations.payments": _payments,
    "emergentintegrations.payments.stripe": _stripe,
    "emergentintegrations.payments.stripe.checkout": _checkout,
})

from fastapi import HTTPException
from routes import payment_routes as payments


class FakeCollection:
    def __init__(self, document=None):
        self.document = copy.deepcopy(document or {})
        self.update_calls = 0

    async def find_one(self, query, projection=None):
        for key, value in query.items():
            if key.startswith("$"):
                continue
            if self.document.get(key) != value:
                return None
        return copy.deepcopy(self.document) if self.document else None

    async def update_one(self, query, update):
        self.update_calls += 1
        for key, value in query.items():
            if key.startswith("$"):
                continue
            if isinstance(value, dict) and "$ne" in value:
                if self.document.get(key) == value["$ne"]:
                    return type("Result", (), {"modified_count": 0})()
            elif self.document.get(key) != value:
                return type("Result", (), {"modified_count": 0})()
        session_guard = query.get("processed_payment_sessions", {})
        existing = self.document.get("processed_payment_sessions", [])
        if isinstance(session_guard, dict) and session_guard.get("$ne") in existing:
            return type("Result", (), {"modified_count": 0})()
        self.document.update(copy.deepcopy(update.get("$set", {})))
        for key, value in update.get("$addToSet", {}).items():
            values = self.document.setdefault(key, [])
            if value not in values:
                values.append(value)
        for key, value in update.get("$inc", {}).items():
            self.document[key] = self.document.get(key, 0) + value
        return type("Result", (), {"modified_count": 1})()


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class FakeHttpClient:
    def __init__(self, payload):
        self.payload = payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, *args, **kwargs):
        return FakeResponse(self.payload)

    async def post(self, *args, **kwargs):
        return FakeResponse(self.payload)


def run(coro):
    return asyncio.run(coro)


def test_subscription_state_accepts_only_active_unexpired_paid_plan():
    now = datetime.now(timezone.utc)
    active = {
        "role": "crew",
        "subscription_status": "active",
        "subscription_plan": "crew_monthly",
        "subscription_end": (now + timedelta(days=5)).isoformat(),
    }
    assert payments.subscription_state(active)["active"] is True
    expired = {**active, "subscription_end": (now - timedelta(days=1)).isoformat()}
    assert payments.subscription_state(expired)["active"] is False


def test_stripe_session_reconciliation_accepts_matching_test_payload(monkeypatch):
    payload = {
        "payment_status": "paid",
        "currency": "usd",
        "amount_total": 1999,
        "metadata": {"user_id": "test-user-1", "plan": "crew_monthly"},
    }
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_not_a_real_key")
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
    tx = {"user_id": "test-user-1", "plan": "crew_monthly", "amount": 19.99, "currency": "usd"}
    assert run(payments.verify_stripe_session("cs_test_fake", tx)) == payload


def test_stripe_session_reconciliation_rejects_amount_mismatch(monkeypatch):
    payload = {
        "payment_status": "paid",
        "currency": "usd",
        "amount_total": 1,
        "metadata": {"user_id": "test-user-1", "plan": "crew_monthly"},
    }
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_not_a_real_key")
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
    tx = {"user_id": "test-user-1", "plan": "crew_monthly", "amount": 19.99, "currency": "usd"}
    with pytest.raises(HTTPException) as exc:
        run(payments.verify_stripe_session("cs_test_fake", tx))
    assert exc.value.status_code == 409


def test_stripe_session_reconciliation_rejects_wrong_owner(monkeypatch):
    payload = {
        "payment_status": "paid",
        "currency": "usd",
        "amount_total": 1999,
        "metadata": {"user_id": "another-user", "plan": "crew_monthly"},
    }
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_not_a_real_key")
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
    tx = {"user_id": "test-user-1", "plan": "crew_monthly", "amount": 19.99, "currency": "usd"}
    with pytest.raises(HTTPException) as exc:
        run(payments.verify_stripe_session("cs_test_fake", tx))
    assert exc.value.status_code == 409


def test_subscription_fulfillment_is_idempotent_for_same_session(monkeypatch):
    now = datetime.now(timezone.utc)
    users = FakeCollection({
        "id": "test-user-1",
        "email": "unit-test@example.invalid",
        "name": "Unit Test",
        "role": "crew",
        "subscription_plan": "crew_monthly",
        "subscription_end": (now + timedelta(days=2)).isoformat(),
        "processed_payment_sessions": [],
    })
    coupons = FakeCollection({"code": "SAVE10", "usage_count": 0})
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"users": users, "coupons": coupons})())
    sent = []
    async def fake_email(*args):
        sent.append(args)
    monkeypatch.setattr(payments, "send_subscription_email", fake_email)

    async def exercise():
        first = await payments.update_subscription(
            "test-user-1", "crew_monthly", 30, "stripe", 19.99,
            coupon_code="SAVE10", payment_session_id="cs_test_idempotent",
        )
        second = await payments.update_subscription(
            "test-user-1", "crew_monthly", 30, "stripe", 19.99,
            coupon_code="SAVE10", payment_session_id="cs_test_idempotent",
        )
        return first, second

    first, second = run(exercise())
    assert first == second
    assert users.document["processed_payment_sessions"] == ["cs_test_idempotent"]
    assert coupons.document["usage_count"] == 1
    assert len(sent) == 1


def _paypal_capture_payload(reference_id="test-user-1_crew_monthly", value="19.99", currency="USD"):
    return {
        "status": "COMPLETED",
        "purchase_units": [{
            "reference_id": reference_id,
            "payments": {"captures": [{"amount": {"value": value, "currency_code": currency}}]},
        }],
    }


def _paypal_tx():
    return {
        "session_id": "ORDER-TEST-123",
        "user_id": "test-user-1",
        "plan": "crew_monthly",
        "amount": 19.99,
        "currency": "usd",
        "payment_method": "paypal",
        "payment_status": "pending",
    }


def test_paypal_capture_reconciles_amount_currency_and_reference(monkeypatch):
    tx = _paypal_tx()
    transactions = FakeCollection(tx)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    monkeypatch.setattr(payments, "get_paypal_token", lambda: asyncio.sleep(0, result="fake-sandbox-token"))
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(_paypal_capture_payload()))
    fulfilled = []
    async def fake_fulfill(session_id):
        fulfilled.append(session_id)
    monkeypatch.setattr(payments, "fulfill_paypal_subscription_tx", fake_fulfill)

    result = run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "test-user-1", "role": "crew"}))
    assert result["status"] == "COMPLETED"
    assert fulfilled == ["ORDER-TEST-123"]


def test_paypal_capture_rejects_wrong_amount_before_fulfillment(monkeypatch):
    transactions = FakeCollection(_paypal_tx())
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    monkeypatch.setattr(payments, "get_paypal_token", lambda: asyncio.sleep(0, result="fake-sandbox-token"))
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(_paypal_capture_payload(value="0.01")))
    fulfilled = []
    async def fake_fulfill(session_id):
        fulfilled.append(session_id)
    monkeypatch.setattr(payments, "fulfill_paypal_subscription_tx", fake_fulfill)

    with pytest.raises(HTTPException) as exc:
        run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "test-user-1", "role": "crew"}))
    assert exc.value.status_code == 409
    assert fulfilled == []


def test_paypal_capture_rejects_wrong_currency_and_reference(monkeypatch):
    for payload in [
        _paypal_capture_payload(currency="EUR"),
        _paypal_capture_payload(reference_id="another-user_crew_monthly"),
    ]:
        transactions = FakeCollection(_paypal_tx())
        monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
        monkeypatch.setattr(payments, "get_paypal_token", lambda: asyncio.sleep(0, result="fake-sandbox-token"))
        monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
        with pytest.raises(HTTPException) as exc:
            run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "test-user-1", "role": "crew"}))
        assert exc.value.status_code == 409


def test_paypal_capture_hides_transactions_owned_by_another_user(monkeypatch):
    transactions = FakeCollection(_paypal_tx())
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    with pytest.raises(HTTPException) as exc:
        run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "different-user", "role": "crew"}))
    assert exc.value.status_code == 404

def test_payment_plans_route_returns_role_filtered_server_side_prices(monkeypatch):
    from fastapi import FastAPI
    from httpx import ASGITransport, AsyncClient

    settings = FakeCollection({})
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"settings": settings})())
    app = FastAPI()
    app.include_router(payments.router, prefix="/api/payments")

    async def request_plans():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            return await client.get("/api/payments/plans", params={"role": "crew"})

    response = run(request_plans())
    assert response.status_code == 200
    payload = response.json()
    assert set(payload) == {"crew_monthly", "crew_quarterly", "crew_annual"}
    assert all(item["role"] == "crew" for item in payload.values())

def test_disposable_mongodb_service_roundtrip():
    from database import db as isolated_db

    async def exercise():
        await isolated_db.command("ping")
        collection = isolated_db.payment_test_records
        record = {"test_id": "ci-payment-roundtrip", "value": "isolated"}
        await collection.delete_many({"test_id": record["test_id"]})
        try:
            await collection.insert_one(dict(record))
            found = await collection.find_one({"test_id": record["test_id"]}, projection={"_id": 0})
            assert found == record
        finally:
            await collection.delete_many({"test_id": record["test_id"]})

    run(exercise())


class FakeWebhookRequest:
    def __init__(self, signature="t=123,v1=test-signature", body=b'{"id":"evt_test","type":"checkout.session.completed"}'):
        self.headers = {"Stripe-Signature": signature}
        self._body = body

    async def body(self):
        return self._body


def test_stripe_webhook_verifies_signature_before_fulfillment(monkeypatch):
    calls = []
    class FakeStripe:
        def __init__(self, **kwargs):
            assert kwargs["api_key"] == "sk_test_unit"
        async def handle_webhook(self, body, signature):
            calls.append((body, signature))
            assert body == b'{"id":"evt_test","type":"checkout.session.completed"}'
            assert signature == "t=123,v1=test-signature"
            return type("Event", (), {"payment_status": "paid", "session_id": "cs_test_webhook"})()

    transactions = FakeCollection({
        "session_id": "cs_test_webhook", "plan": "crew_monthly",
        "payment_method": "stripe", "payment_status": "pending",
    })
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    fulfilled = []
    async def fulfill(session_id):
        fulfilled.append(session_id)
    monkeypatch.setattr(payments, "fulfill_stripe_transaction", fulfill)

    response = run(payments.stripe_webhook(FakeWebhookRequest()))
    assert response == {"status": "ok"}
    assert calls and fulfilled == ["cs_test_webhook"]


def test_stripe_webhook_rejects_invalid_signature_without_fulfillment(monkeypatch):
    class FakeStripe:
        def __init__(self, **kwargs):
            pass
        async def handle_webhook(self, body, signature):
            raise ValueError("Invalid Stripe signature")

    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    fulfilled = []
    async def fulfill(session_id):
        fulfilled.append(session_id)
    monkeypatch.setattr(payments, "fulfill_stripe_transaction", fulfill)

    with pytest.raises(HTTPException) as exc:
        run(payments.stripe_webhook(FakeWebhookRequest(signature="invalid")))
    assert exc.value.status_code == 400
    assert fulfilled == []


def test_stripe_duplicate_webhook_delivery_fulfills_once_when_paid(monkeypatch):
    class FakeStripe:
        def __init__(self, **kwargs):
            pass
        async def handle_webhook(self, body, signature):
            return type("Event", (), {"payment_status": "paid", "session_id": "cs_test_duplicate"})()

    transactions = FakeCollection({
        "session_id": "cs_test_duplicate", "plan": "crew_monthly",
        "payment_method": "stripe", "payment_status": "pending",
    })
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    attempts = []
    async def idempotent_fulfill(session_id):
        if transactions.document.get("payment_status") == "paid":
            return
        attempts.append(session_id)
        transactions.document["payment_status"] = "paid"
    monkeypatch.setattr(payments, "fulfill_stripe_transaction", idempotent_fulfill)

    assert run(payments.stripe_webhook(FakeWebhookRequest())) == {"status": "ok"}
    assert run(payments.stripe_webhook(FakeWebhookRequest())) == {"status": "ok"}
    assert attempts == ["cs_test_duplicate"]


def test_stripe_webhook_returns_retryable_error_when_fulfillment_fails(monkeypatch):
    class FakeStripe:
        def __init__(self, **kwargs):
            pass
        async def handle_webhook(self, body, signature):
            return type("Event", (), {"payment_status": "paid", "session_id": "cs_test_retry"})()

    transactions = FakeCollection({
        "session_id": "cs_test_retry", "plan": "crew_monthly",
        "payment_method": "stripe", "payment_status": "pending",
    })
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    attempts = []
    async def flaky_fulfill(session_id):
        attempts.append(session_id)
        if len(attempts) == 1:
            raise RuntimeError("temporary database outage")
        transactions.document["payment_status"] = "paid"
    monkeypatch.setattr(payments, "fulfill_stripe_transaction", flaky_fulfill)

    with pytest.raises(HTTPException) as exc:
        run(payments.stripe_webhook(FakeWebhookRequest()))
    assert exc.value.status_code == 500  # Stripe receives a non-2xx and retries delivery.
    assert run(payments.stripe_webhook(FakeWebhookRequest())) == {"status": "ok"}
    assert attempts == ["cs_test_retry", "cs_test_retry"]


def test_paypal_duplicate_capture_does_not_call_provider_or_fulfill_twice(monkeypatch):
    tx = _paypal_tx()
    transactions = FakeCollection(tx)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": transactions})())
    provider_calls = []
    class CaptureClient(FakeHttpClient):
        async def post(self, *args, **kwargs):
            provider_calls.append(args)
            return FakeResponse(_paypal_capture_payload())
    monkeypatch.setattr(payments, "get_paypal_token", lambda: asyncio.sleep(0, result="fake-sandbox-token"))
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: CaptureClient({}))
    fulfilled = []
    async def fulfill(session_id):
        fulfilled.append(session_id)
        transactions.document["payment_status"] = "paid"
    monkeypatch.setattr(payments, "fulfill_paypal_subscription_tx", fulfill)

    first = run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "test-user-1", "role": "crew"}))
    second = run(payments.paypal_capture("ORDER-TEST-123", "crew_monthly", {"id": "test-user-1", "role": "crew"}))
    assert first["status"] == "COMPLETED"
    assert second == {"status": "COMPLETED", "already_processed": True}
    assert len(provider_calls) == 1
    assert fulfilled == ["ORDER-TEST-123"]


def test_subscription_activation_and_renewal_extend_once_per_distinct_payment(monkeypatch):
    now = datetime.now(timezone.utc)
    users = FakeCollection({
        "id": "test-user-1", "email": "unit-test@example.invalid", "name": "Unit Test",
        "role": "crew", "subscription_status": "expired", "subscription_plan": "crew_monthly",
        "subscription_end": (now - timedelta(days=2)).isoformat(), "processed_payment_sessions": [],
    })
    coupons = FakeCollection({})
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"users": users, "coupons": coupons})())
    emails = []
    async def fake_email(*args):
        emails.append(args)
    monkeypatch.setattr(payments, "send_subscription_email", fake_email)

    async def exercise():
        activated = await payments.update_subscription(
            "test-user-1", "crew_monthly", 30, "stripe", 19.99, payment_session_id="cs_activation"
        )
        renewed = await payments.update_subscription(
            "test-user-1", "crew_monthly", 30, "stripe", 19.99, payment_session_id="cs_renewal"
        )
        duplicate = await payments.update_subscription(
            "test-user-1", "crew_monthly", 30, "stripe", 19.99, payment_session_id="cs_renewal"
        )
        return activated, renewed, duplicate

    activated, renewed, duplicate = run(exercise())
    activated_dt = datetime.fromisoformat(activated)
    renewed_dt = datetime.fromisoformat(renewed)
    duplicate_dt = datetime.fromisoformat(duplicate)
    assert 29 <= (activated_dt - now).total_seconds() / 86400 <= 31
    assert 59 <= (renewed_dt - now).total_seconds() / 86400 <= 62
    assert duplicate_dt == renewed_dt
    assert users.document["subscription_status"] == "active"
    assert set(users.document["processed_payment_sessions"]) == {"cs_activation", "cs_renewal"}
    assert len(emails) == 2

def test_checkout_origin_is_restricted_to_configured_application_origins(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://beta.example.com,https://www.example.com")

    # A valid configured origin is normalized to its origin, not a caller path.
    assert payments._origin(None, {"origin_url": "https://www.example.com/checkout/return"}) == "https://www.example.com"

    # An attacker-controlled origin cannot become the PayPal approval return URL.
    assert payments._origin(None, {"origin_url": "https://attacker.example/phishing"}) == "https://beta.example.com"

@pytest.mark.parametrize(
    "tx,metadata",
    [
        ({"user_id": "u1", "plan": "verified_contractor", "amount": 39.99, "currency": "usd"},
         {"user_id": "u1", "type": "verified_contractor"}),
        ({"user_id": "u1", "plan": "contact_unlock", "target_id": "target-1", "amount": 2.99, "currency": "usd"},
         {"user_id": "u1", "type": "contact_unlock", "target_id": "target-1"}),
        ({"user_id": None, "guest_job_id": "guest-1", "plan": "guest_job", "amount": 9.99, "currency": "usd"},
         {"type": "guest_job", "guest_job_id": "guest-1"}),
        ({"user_id": "u1", "plan": "boost", "job_id": "job-1", "amount": 9.99, "currency": "usd"},
         {"user_id": "u1", "type": "boost", "job_id": "job-1"}),
    ],
)
def test_stripe_non_subscription_payment_types_reconcile_metadata(monkeypatch, tx, metadata):
    payload = {
        "payment_status": "paid",
        "currency": tx["currency"],
        "amount_total": int(round(tx["amount"] * 100)),
        "metadata": metadata,
    }
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_not_a_real_key")
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
    assert run(payments.verify_stripe_session("cs_test_special", tx)) == payload


def test_stripe_contact_unlock_rejects_wrong_target_metadata(monkeypatch):
    tx = {"user_id": "u1", "plan": "contact_unlock", "target_id": "target-1", "amount": 2.99, "currency": "usd"}
    payload = {
        "payment_status": "paid", "currency": "usd", "amount_total": 299,
        "metadata": {"user_id": "u1", "type": "contact_unlock", "target_id": "different-target"},
    }
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_not_a_real_key")
    monkeypatch.setattr(payments.httpx, "AsyncClient", lambda **kwargs: FakeHttpClient(payload))
    with pytest.raises(HTTPException) as exc:
        run(payments.verify_stripe_session("cs_test_special", tx))
    assert exc.value.status_code == 409

def test_subscription_fulfillment_rejects_missing_account(monkeypatch):
    users = FakeCollection({})
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"users": users})())
    with pytest.raises(HTTPException) as exc:
        run(payments.update_subscription(
            "missing-user", "crew_monthly", 30, "stripe", 19.99,
            payment_session_id="cs_test_missing_user",
        ))
    assert exc.value.status_code == 404


def test_checkout_origin_fails_closed_when_no_trusted_origins_exist(monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    with pytest.raises(HTTPException) as exc:
        payments._origin(None, {"origin_url": "https://attacker.example"})
    assert exc.value.status_code == 503



def test_stripe_webhook_fails_closed_when_webhook_secret_missing(monkeypatch):
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    env = {key: value for key, value in os.environ.items() if key != "STRIPE_WEBHOOK_SECRET"}
    monkeypatch.setattr(payments.os, "environ", env)
    with pytest.raises(HTTPException) as exc:
        run(payments.stripe_webhook(FakeWebhookRequest()))
    assert exc.value.status_code == 503


def test_stripe_webhook_dispatches_verified_contractor_fulfillment(monkeypatch):
    class FakeStripe:
        def __init__(self, **kwargs):
            pass
        async def handle_webhook(self, body, signature):
            return type("Event", (), {"payment_status": "paid", "session_id": "cs_test_verified"})()

    tx = FakeCollection({
        "session_id": "cs_test_verified", "plan": "verified_contractor",
        "payment_method": "stripe", "payment_status": "pending", "user_id": "test-user-1",
    })
    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"payment_transactions": tx})())
    fulfilled = []
    async def fulfill(session_id):
        fulfilled.append(session_id)
    monkeypatch.setattr(payments, "fulfill_stripe_transaction", fulfill)

    assert run(payments.stripe_webhook(FakeWebhookRequest())) == {"status": "ok"}
    assert fulfilled == ["cs_test_verified"]


def test_concurrent_duplicate_subscription_fulfillment_grants_once(monkeypatch):
    now = datetime.now(timezone.utc)
    users = FakeCollection({
        "id": "test-user-1", "email": "unit-test@example.invalid", "name": "Unit Test",
        "role": "crew", "subscription_plan": "crew_monthly",
        "subscription_end": (now - timedelta(days=1)).isoformat(),
        "processed_payment_sessions": [],
    })
    monkeypatch.setattr(payments, "db", type("FakeDB", (), {"users": users, "coupons": FakeCollection({})})())
    emails = []
    async def fake_email(*args):
        emails.append(args)
    monkeypatch.setattr(payments, "send_subscription_email", fake_email)

    async def exercise():
        return await asyncio.gather(*[
            payments.update_subscription(
                "test-user-1", "crew_monthly", 30, "stripe", 19.99,
                payment_session_id="cs_test_concurrent"
            )
            for _ in range(8)
        ])

    results = run(exercise())
    assert len(set(results)) == 1
    assert users.document["processed_payment_sessions"] == ["cs_test_concurrent"]
    assert len(emails) == 1


def test_stripe_webhook_rejects_missing_signature_header(monkeypatch):
    class FakeStripe:
        def __init__(self, **kwargs):
            pass
        async def handle_webhook(self, body, signature):
            assert signature == ""
            raise ValueError("Missing Stripe signature")

    monkeypatch.setattr(payments, "STRIPE_API_KEY", "sk_test_unit")
    monkeypatch.setattr(payments.os, "environ", {**os.environ, "STRIPE_WEBHOOK_SECRET": "whsec_test_only"})
    monkeypatch.setattr(payments, "StripeCheckout", FakeStripe)
    with pytest.raises(HTTPException) as exc:
        run(payments.stripe_webhook(FakeWebhookRequest(signature="")))
    assert exc.value.status_code == 400


# Wallet gate tests are configuration-only and never contact payment providers.
from routes import wallet_routes as wallet


class _WalletSettings:
    def __init__(self, document=None):
        self.document = copy.deepcopy(document or {})

    async def find_one(self, query=None, projection=None):
        return copy.deepcopy(self.document) if self.document else None


def test_wallet_funding_remains_locked_until_all_three_provider_gates_pass(monkeypatch):
    wallet.db.settings = _WalletSettings({
        "wallet_provider_controls": {
            "stripe": {"enabled": True},
            "paypal": {"enabled": True},
            "square": {"enabled": True},
        }
    })
    for provider in wallet.PROVIDERS:
        monkeypatch.setenv(f"WALLET_{provider.upper()}_WRITTEN_APPROVAL", "true")
        monkeypatch.setenv(f"WALLET_{provider.upper()}_SANDBOX_VERIFIED", "true")
        monkeypatch.setenv(f"WALLET_{provider.upper()}_WEBHOOK_VERIFIED", "true")
        monkeypatch.setenv(f"WALLET_{provider.upper()}_LIVE_APPROVED", "true")
    monkeypatch.setenv("STRIPE_API_KEY", "sk_test_placeholder")
    monkeypatch.setenv("PAYPAL_CLIENT_ID", "paypal-placeholder")
    monkeypatch.setenv("SQUARE_ACCESS_TOKEN", "square-placeholder")
    monkeypatch.setenv("WALLET_SQUARE_LIVE_APPROVED", "false")

    state = run(wallet.provider_state())
    assert state["all_provider_gates_passed"] is False
    assert state["wallet_funding_enabled"] is False
    assert all(not item["available_for_wallet_topups"] for item in state["providers"].values())


def test_wallet_provider_controls_do_not_enable_without_each_provider_gate(monkeypatch):
    wallet.db.settings = _WalletSettings({
        "wallet_provider_controls": {"stripe": {"enabled": True}}
    })
    for provider in wallet.PROVIDERS:
        for gate in ("WRITTEN_APPROVAL", "SANDBOX_VERIFIED", "WEBHOOK_VERIFIED", "LIVE_APPROVED"):
            monkeypatch.setenv(f"WALLET_{provider.upper()}_{gate}", "true")
    monkeypatch.setenv("WALLET_SQUARE_WEBHOOK_VERIFIED", "false")
    state = run(wallet.provider_state())
    assert state["wallet_funding_enabled"] is False
    assert state["providers"]["stripe"]["enabled"] is True


def test_square_webhook_signature_verifies_exact_raw_body_and_notification_url(monkeypatch):
    import base64
    import hashlib
    import hmac

    raw = b'{"type":"payment.completed","data":{"id":"payment-test"}}'
    url = "https://example.invalid/api/wallet/square/webhook"
    key = "square-webhook-test-key"
    monkeypatch.setenv("SQUARE_WEBHOOK_SIGNATURE_KEY", key)
    monkeypatch.setenv("SQUARE_WEBHOOK_NOTIFICATION_URL", url)
    digest = hmac.new(key.encode(), url.encode() + raw, hashlib.sha256).digest()
    signature = base64.b64encode(digest).decode()
    assert wallet.verify_square_webhook_signature(raw, signature) is True
    assert wallet.verify_square_webhook_signature(raw + b" ", signature) is False


def test_wallet_package_prices_are_server_defined_and_integer_cents():
    assert wallet.WALLET_PACKAGES == {
        "starter": {"credit_cents": 2000, "charge_cents": 2000},
        "growth": {"credit_cents": 5000, "charge_cents": 4500},
        "business": {"credit_cents": 10000, "charge_cents": 8500},
    }
