"""Focused MVP privacy regression tests; no live services or user data are used."""
import asyncio
import json
import os
import sys
import types

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborers_unit_test_only")
os.environ.setdefault("JWT_SECRET_KEY", "unit-test-only-secret-not-for-any-environment-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("RESEND_API_KEY", "")
os.environ.setdefault("EMERGENT_LLM_KEY", "unit-test-only-not-a-real-provider-key")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# The private Emergent LLM package is not installed in the public CI runner.
# The tested privacy helpers do not call it; these stubs satisfy import-time names.
_emergent = types.ModuleType("emergentintegrations")
_emergent.__path__ = []
_llm = types.ModuleType("emergentintegrations.llm")
_llm.__path__ = []
_chat = types.ModuleType("emergentintegrations.llm.chat")
_chat.LlmChat = object
_chat.UserMessage = object
sys.modules.update({
    "emergentintegrations": _emergent,
    "emergentintegrations.llm": _llm,
    "emergentintegrations.llm.chat": _chat,
})


def test_job_view_hides_exact_location_until_crew_is_accepted():
    from routes.job_routes import _job_view_for_user

    job = {
        "id": "job-1",
        "_id": "internal",
        "contractor_id": "contractor-1",
        "crew_accepted": [],
        "location": {"address": "123 Private Street", "lat": 33.7491, "lng": -84.3880, "city": "Atlanta", "state": "GA"},
    }
    preview = _job_view_for_user(job, {"id": "crew-1", "role": "crew"})
    assert "address" not in preview["location"]
    assert preview["location"]["lat"] == 33.75
    assert preview["location"]["lng"] == -84.39
    assert "_id" not in preview

    accepted = _job_view_for_user({**job, "crew_accepted": ["crew-1"]}, {"id": "crew-1", "role": "crew"})
    assert accepted["location"]["address"] == "123 Private Street"
    assert accepted["location"]["lat"] == 33.7491

    owner = _job_view_for_user(job, {"id": "contractor-1", "role": "contractor"})
    assert owner["location"]["address"] == "123 Private Street"


def test_websocket_new_job_broadcast_uses_a_safe_field_allowlist(monkeypatch):
    from routes import ws_routes

    class FakeSocket:
        def __init__(self):
            self.messages = []

        async def send_text(self, message):
            self.messages.append(message)

    class FakeUsers:
        async def find_one(self, query, projection):
            assert query == {"id": "crew-1", "role": "crew", "is_active": True}
            return {"id": "crew-1"}

    monkeypatch.setattr(ws_routes, "db", types.SimpleNamespace(users=FakeUsers()))
    manager = ws_routes.ConnectionManager()
    socket = FakeSocket()
    manager.connections["crew-1"] = socket
    job = {
        "id": "job-1",
        "title": "Landscaping",
        "description": "Mow and trim",
        "trade": "landscaping",
        "crew_needed": 2,
        "pay_rate": 25,
        "status": "open",
        "contractor_id": "private-contractor-id",
        "crew_accepted": ["private-crew-id"],
        "invited_crew": ["private-invite-id"],
        "guest_job_id": "private-guest-id",
        "secret_notes": "internal only",
        "location": {"address": "123 Private Street", "city": "Atlanta", "state": "GA", "lat": 33.7491, "lng": -84.3880},
    }

    asyncio.run(manager.broadcast_new_job(job))
    assert len(socket.messages) == 1
    message = json.loads(socket.messages[0])
    preview = message["job"]
    assert preview["id"] == "job-1"
    assert preview["location"] == {"city": "Atlanta", "state": "GA", "lat": 33.75, "lng": -84.39}
    for private_key in ("contractor_id", "crew_accepted", "invited_crew", "guest_job_id", "secret_notes"):
        assert private_key not in preview

def test_public_settings_endpoint_returns_only_explicit_branding_fields(monkeypatch):
    from routes import public_routes

    class FakeSettings:
        async def find_one(self, query, projection=None):
            return {
                "site_name": "TheDayLaborers",
                "site_tagline": "A Blue Collar ME Company",
                "login_message": "Welcome",
                "footer_text": "© TheDayLaborers",
                "stripe_secret_key": "must-never-be-public",
                "paypal_secret": "must-never-be-public",
                "verified_contractor_fee": 39.99,
                "admin_internal_note": "private",
            }

    monkeypatch.setattr(public_routes, "db", types.SimpleNamespace(settings=FakeSettings()))
    settings = asyncio.run(public_routes.get_public_settings())
    assert settings == {
        "site_name": "TheDayLaborers",
        "site_tagline": "A Blue Collar ME Company",
        "login_message": "Welcome",
        "footer_text": "© TheDayLaborers",
    }
    assert "stripe_secret_key" not in settings
    assert "paypal_secret" not in settings

def test_public_cms_does_not_expose_unpublished_drafts(monkeypatch):
    from routes import public_routes

    class FakeCMS:
        async def find_one(self, query, projection=None):
            if query.get("published") is True:
                return None
            return {"page": "privacy", "published": False, "content": "DRAFT INTERNAL CONTENT"}

    monkeypatch.setattr(public_routes, "db", types.SimpleNamespace(cms=FakeCMS()))
    result = asyncio.run(public_routes.get_public_cms("privacy"))
    assert result["content"] == "This content is being prepared. Check back soon."
    assert result["content"] != "DRAFT INTERNAL CONTENT"

def test_pyjwt_session_tokens_round_trip_and_require_claims():
    import jwt
    import auth

    token = auth.create_token({"sub": "test-user", "role": "crew"})
    payload = auth.decode_token(token)
    assert payload["sub"] == "test-user"
    assert payload["role"] == "crew"
    assert payload["iss"] == auth.ISSUER
    assert payload["aud"] == auth.AUDIENCE

    incomplete = jwt.decode(token, options={"verify_signature": False}, algorithms=[auth.ALGORITHM])
    incomplete.pop("jti")
    incomplete_token = jwt.encode(incomplete, auth.SECRET_KEY, algorithm=auth.ALGORITHM)
    assert auth.decode_token(incomplete_token) is None

def test_only_contractors_and_staff_can_search_or_view_crew_details():
    import pytest
    from fastapi import HTTPException
    from routes import user_routes

    for role in ("crew", "advertiser"):
        viewer = {"id": f"{role}-1", "role": role}
        with pytest.raises(HTTPException) as search_error:
            asyncio.run(user_routes.search_crew(current_user=viewer))
        assert search_error.value.status_code == 403

        with pytest.raises(HTTPException) as detail_error:
            asyncio.run(user_routes.get_crew_member("target-crew", current_user=viewer))
        assert detail_error.value.status_code == 403


def test_public_profile_view_masks_contacts_and_coarsens_location(monkeypatch):
    from utils import profile_view

    class EmptyCollection:
        async def find_one(self, query, projection=None):
            return None

    monkeypatch.setattr(
        profile_view,
        "db",
        types.SimpleNamespace(jobs=EmptyCollection(), contact_unlocks=EmptyCollection()),
    )
    target = {
        "id": "crew-1",
        "name": "Test Crew",
        "role": "crew",
        "email": "crew@example.invalid",
        "phone": "+1-404-555-0199",
        "address": "123 Private Street",
        "location": {
            "city": "Atlanta", "state": "GA", "address": "123 Private Street",
            "lat": 33.74911, "lng": -84.38801,
        },
        "password_hash": "never-return",
        "token_version": 9,
        "internal_admin_note": "never-return",
    }

    view = asyncio.run(profile_view.build_user_view(target, None, include_coords=True))
    assert view["contact_access"] is False
    assert view["phone_masked"] == "•••-•••-0199"
    assert view["email_masked"] == "c•••@example.invalid"
    assert "phone" not in view and "email" not in view and "address" not in view
    assert view["location"] == {"city": "Atlanta", "state": "GA", "lat": 33.75, "lng": -84.39}
    for private_field in ("password_hash", "token_version", "internal_admin_note"):
        assert private_field not in view


def test_shared_job_contact_access_reveals_details_but_respects_privacy_flags(monkeypatch):
    from utils import profile_view

    class SharedJobCollection:
        async def find_one(self, query, projection=None):
            return {"_id": "shared-job"} if "$or" in query else None

    class EmptyCollection:
        async def find_one(self, query, projection=None):
            return None

    monkeypatch.setattr(
        profile_view,
        "db",
        types.SimpleNamespace(jobs=SharedJobCollection(), contact_unlocks=EmptyCollection()),
    )
    viewer = {"id": "contractor-1", "role": "contractor"}
    target = {
        "id": "crew-1", "name": "Test Crew", "role": "crew",
        "email": "crew@example.invalid", "phone": "+1-404-555-0199",
        "address": "123 Private Street",
        "location": {"city": "Atlanta", "state": "GA", "address": "123 Private Street",
                     "lat": 33.74911, "lng": -84.38801},
    }

    visible = asyncio.run(profile_view.build_user_view(target, viewer, include_coords=True))
    assert visible["contact_access"] is True
    assert visible["phone"] == target["phone"]
    assert visible["email"] == target["email"]
    assert visible["address"] == target["address"]
    assert visible["location"]["lat"] == 33.74911
    assert visible["location"]["lng"] == -84.38801

    target["privacy"] = {"hide_phone": True, "hide_email": True, "hide_location": True}
    hidden = asyncio.run(profile_view.build_user_view(target, viewer, include_coords=True))
    assert hidden["contact_access"] is True
    assert hidden["phone"] is None and hidden["email"] is None
    assert "address" not in hidden
    assert hidden["location"] == {"city": "Atlanta", "state": "GA"}


def test_non_owner_cannot_modify_another_contractors_job(monkeypatch):
    import pytest
    from fastapi import HTTPException
    from routes import job_routes

    job = {"id": "job-1", "contractor_id": "contractor-owner", "status": "open", "crew_accepted": []}

    class FakeJobs:
        async def find_one(self, query):
            return dict(job)

        async def update_one(self, query, update):
            raise AssertionError("unauthorized request must not write")

    monkeypatch.setattr(job_routes, "db", types.SimpleNamespace(jobs=FakeJobs()))
    payload = types.SimpleNamespace(model_dump=lambda: {"title": "unauthorized change", "status": "cancelled"})
    with pytest.raises(HTTPException) as error:
        asyncio.run(job_routes.update_job(
            "job-1", payload, {"id": "crew-1", "role": "crew"}
        ))
    assert error.value.status_code == 403


def test_staff_role_guard_rejects_non_staff_users():
    import pytest
    from fastapi import HTTPException, Request
    import auth

    scope = {
        "type": "http", "method": "POST", "path": "/admin/private",
        "headers": [], "query_string": b"", "server": ("test", 80),
        "client": ("127.0.0.1", 12345),
    }
    request = Request(scope)
    staff_only = auth.require_role("admin", "super_admin")

    with pytest.raises(HTTPException) as error:
        asyncio.run(staff_only(request, {"id": "crew-1", "role": "crew"}))
    assert error.value.status_code == 403


def test_authentication_rejects_stale_role_and_token_version(monkeypatch):
    import pytest
    from fastapi import HTTPException
    import auth

    token = auth.create_token({"sub": "crew-1", "role": "crew"}, token_version=0)

    class EmptyRevocations:
        async def find_one(self, query):
            return None

    class UserCollection:
        def __init__(self, user):
            self.user = user

        async def find_one(self, query, projection=None):
            return dict(self.user)

    base_user = {"id": "crew-1", "role": "crew", "is_active": True, "token_version": 0}
    for user, expected_status in (
        ({**base_user, "token_version": 1}, 401),
        ({**base_user, "role": "contractor"}, 401),
        ({**base_user, "is_active": False}, 403),
    ):
        monkeypatch.setattr(
            auth, "db",
            types.SimpleNamespace(revoked_tokens=EmptyRevocations(), users=UserCollection(user)),
        )
        with pytest.raises(HTTPException) as error:
            asyncio.run(auth.authenticate_token(token))
        assert error.value.status_code == expected_status

