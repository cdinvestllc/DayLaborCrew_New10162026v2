"""Unit tests for Facebook token verification and signup/account linking safeguards."""

import asyncio
import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, Response
from starlette.requests import Request

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborcrew_facebook_auth_unit_test")
os.environ.setdefault("JWT_SECRET_KEY", "facebook-auth-unit-test-secret-never-use-in-production-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")
os.environ.setdefault("FACEBOOK_APP_ID", "facebook-test-app-id")
os.environ.setdefault("FACEBOOK_APP_SECRET", "facebook-test-app-secret")
os.environ.setdefault("AI_PROVIDER", "none")
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


def make_request(body):
    encoded = json.dumps(body).encode()

    async def receive():
        return {"type": "http.request", "body": encoded, "more_body": False}

    return Request({
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "method": "POST", "scheme": "https", "path": "/api/auth/facebook/callback",
        "raw_path": b"/api/auth/facebook/callback", "query_string": b"",
        "headers": [(b"content-type", b"application/json")],
        "client": ("127.0.0.1", 12345), "server": ("localhost", 443),
    }, receive)


class FakeHttpResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self.payload = payload

    def json(self):
        return self.payload


def fake_facebook_http_client(monkeypatch, responses):
    from routes import auth_routes

    calls = []

    class FakeClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None):
            calls.append((url, params))
            return responses[len(calls) - 1]

    monkeypatch.setattr(auth_routes.httpx, "AsyncClient", lambda **kwargs: FakeClient())
    return calls


class FakeCursor:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, limit):
        return [dict(doc) for doc in self.docs[:limit]]


class FakeUsers:
    def __init__(self, docs=None):
        self.docs = [dict(doc) for doc in (docs or [])]

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if all(doc.get(key) == value for key, value in query.items()):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        if any(existing.get("email") == doc.get("email") for existing in self.docs):
            from pymongo.errors import DuplicateKeyError
            raise DuplicateKeyError("duplicate email")
        if doc.get("facebook_user_id") and any(
            existing.get("facebook_user_id") == doc["facebook_user_id"] for existing in self.docs
        ):
            from pymongo.errors import DuplicateKeyError
            raise DuplicateKeyError("duplicate Facebook identity")
        self.docs.append(dict(doc))

    async def update_one(self, query, update):
        doc = next((d for d in self.docs if all(d.get(k) == v for k, v in query.items())), None)
        if doc is None:
            return SimpleNamespace(modified_count=0)
        for key, value in update.get("$set", {}).items():
            doc[key] = value
        for key, value in update.get("$inc", {}).items():
            doc[key] = doc.get(key, 0) + value
        return SimpleNamespace(modified_count=1)


class FakeServiceCatalog:
    def __init__(self, docs):
        self.docs = docs

    def find(self, query, projection=None):
        wanted = query.get("id", {}).get("$in", [])
        docs = [d for d in self.docs if d.get("id") in wanted and d.get("is_active", True)]
        return FakeCursor(docs)


class FakeReferrals:
    def __init__(self):
        self.docs = []

    async def insert_one(self, doc):
        self.docs.append(dict(doc))


def setup_signup_db(monkeypatch, existing_users=None):
    from routes import auth_routes

    users = FakeUsers(existing_users)
    referrals = FakeReferrals()
    database = SimpleNamespace(
        users=users,
        service_catalog=FakeServiceCatalog([
            {"id": "service-landscape", "name": "Landscaping", "is_active": True},
            {"id": "service-moving", "name": "Moving Help", "is_active": True},
        ]),
        referrals=referrals,
    )
    monkeypatch.setattr(auth_routes, "db", database)

    async def ensure_catalog():
        return None

    async def send_welcome_email(*args, **kwargs):
        return None

    async def unique_code():
        return "FACEBOOK1"

    monkeypatch.setattr(auth_routes, "ensure_service_catalog", ensure_catalog)
    monkeypatch.setattr(auth_routes, "send_welcome_email", send_welcome_email)
    monkeypatch.setattr(auth_routes, "unique_referral_code", unique_code)
    monkeypatch.setattr(auth_routes, "issue_session", lambda response, user: "test-session-token")
    return auth_routes, users, referrals


def test_facebook_access_token_must_belong_to_configured_meta_app(monkeypatch):
    from routes import auth_routes

    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_ID", "our-app-id")
    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_SECRET", "our-app-secret")
    fake_facebook_http_client(monkeypatch, [
        FakeHttpResponse(200, {"data": {
            "is_valid": True, "app_id": "another-app-id", "type": "USER",
            "user_id": "facebook-user-1", "expires_at": 0,
        }}),
    ])
    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth_routes.fetch_facebook_profile("valid-looking-token-123456", make_request({})))
    assert exc.value.status_code == 401


def test_facebook_access_token_is_checked_against_meta_before_profile_is_trusted(monkeypatch):
    from routes import auth_routes

    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_ID", "our-app-id")
    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_SECRET", "our-app-secret")
    calls = fake_facebook_http_client(monkeypatch, [
        FakeHttpResponse(200, {"data": {
            "is_valid": True, "app_id": "our-app-id", "type": "USER",
            "user_id": "facebook-user-1", "expires_at": 0,
        }}),
        FakeHttpResponse(200, {
            "id": "facebook-user-1", "name": "Test Worker",
            "email": "worker@example.com",
            "picture": {"data": {"url": "https://example.com/facebook-profile.jpg"}},
        }),
    ])
    profile = asyncio.run(auth_routes.fetch_facebook_profile(
        "valid-looking-token-123456", make_request({})
    ))
    assert profile == {
        "facebook_user_id": "facebook-user-1",
        "email": "worker@example.com",
        "name": "Test Worker",
        "picture": "https://example.com/facebook-profile.jpg",
    }
    assert len(calls) == 2
    assert calls[0][1]["access_token"] == "our-app-id|our-app-secret"
    assert calls[1][1]["access_token"] == "valid-looking-token-123456"


def test_facebook_signup_reuses_selected_role_and_service_catalog(monkeypatch):
    routes, users, referrals = setup_signup_db(monkeypatch)
    monkeypatch.setattr(routes, "fetch_facebook_profile", lambda token, request: asyncio.sleep(0, result={
        "facebook_user_id": "facebook-contractor-1",
        "email": "client@example.com",
        "name": "Client One",
        "picture": "https://example.com/client.jpg",
    }))

    result = asyncio.run(routes.facebook_oauth_callback(
        make_request({
            "access_token": "valid-looking-token-123456",
            "mode": "register",
            "role": "contractor",
            "agreed_to_terms": True,
            "company_name": "Client Services",
            "phone": "4045550100",
            "service_ids": ["service-landscape", "service-moving"],
            "primary_service_id": "service-landscape",
        }),
        Response(),
    ))

    user = result["user"]
    assert result["access_token"] == "test-session-token"
    assert user["role"] == "contractor"
    assert user["auth_provider"] == "facebook"
    assert user["email"] == "client@example.com"
    assert user["company_name"] == "Client Services"
    assert user["service_ids"] == ["service-landscape", "service-moving"]
    assert user["primary_service_id"] == "service-landscape"
    assert user["trade"] == "Landscaping"
    assert user["agreed_to_terms"] is True
    assert "facebook_user_id" not in user
    assert users.docs[0]["facebook_user_id"] == "facebook-contractor-1"
    assert referrals.docs == []


def test_facebook_signup_requires_terms_and_service_selection(monkeypatch):
    routes, users, _ = setup_signup_db(monkeypatch)
    monkeypatch.setattr(routes, "fetch_facebook_profile", lambda token, request: asyncio.sleep(0, result={
        "facebook_user_id": "facebook-worker-2",
        "email": "worker2@example.com",
        "name": "Worker Two",
        "picture": None,
    }))
    with pytest.raises(HTTPException) as terms_error:
        asyncio.run(routes.facebook_oauth_callback(
            make_request({
                "access_token": "valid-looking-token-123456", "mode": "register",
                "role": "crew", "agreed_to_terms": False, "service_ids": ["service-landscape"],
            }),
            Response(),
        ))
    assert terms_error.value.status_code == 400
    assert users.docs == []


def test_facebook_email_collision_does_not_silently_link_existing_account(monkeypatch):
    existing = {
        "id": "email-user-1", "email": "existing@example.com",
        "role": "crew", "is_active": True, "auth_provider": "email",
    }
    routes, users, _ = setup_signup_db(monkeypatch, [existing])
    monkeypatch.setattr(routes, "fetch_facebook_profile", lambda token, request: asyncio.sleep(0, result={
        "facebook_user_id": "new-facebook-identity",
        "email": "existing@example.com",
        "name": "Existing Worker",
        "picture": None,
    }))
    with pytest.raises(HTTPException) as exc:
        asyncio.run(routes.facebook_oauth_callback(
            make_request({"access_token": "valid-looking-token-123456", "mode": "register"}),
            Response(),
        ))
    assert exc.value.status_code == 409
    assert "facebook_user_id" not in users.docs[0]
    assert len(users.docs) == 1


def test_facebook_access_token_with_expired_data_access_is_rejected(monkeypatch):
    from routes import auth_routes
    import time

    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_ID", "our-app-id")
    monkeypatch.setattr(auth_routes, "FACEBOOK_APP_SECRET", "our-app-secret")
    fake_facebook_http_client(monkeypatch, [
        FakeHttpResponse(200, {"data": {
            "is_valid": True, "app_id": "our-app-id", "type": "USER",
            "user_id": "facebook-user-1", "expires_at": 0,
            "data_access_expires_at": int(time.time()) - 60,
        }}),
    ])
    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth_routes.fetch_facebook_profile(
            "valid-looking-token-123456", make_request({})
        ))
    assert exc.value.status_code == 401


def test_facebook_link_requires_same_email_and_connects_identity(monkeypatch):
    routes, users, _ = setup_signup_db(monkeypatch, [{
        "id": "existing-worker",
        "email": "worker@example.com",
        "name": "Existing Worker",
        "role": "crew",
        "is_active": True,
    }])
    monkeypatch.setattr(routes, "fetch_facebook_profile", lambda token, request: asyncio.sleep(0, result={
        "facebook_user_id": "facebook-linked-worker",
        "email": "worker@example.com",
        "name": "Existing Worker",
        "picture": None,
    }))

    result = asyncio.run(routes.facebook_link(
        make_request({"access_token": "valid-looking-token-123456"}),
        {"id": "existing-worker", "email": "worker@example.com", "role": "crew"},
    ))

    assert result == {"connected": True}
    assert users.docs[0]["facebook_user_id"] == "facebook-linked-worker"
