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


def test_job_task_type_is_optional_backward_compatible_and_validated():
    from pydantic import ValidationError
    from models import JobCreate

    base = {
        "title": "Garage cleanout help",
        "description": "Help move boxes and clear out a residential garage.",
        "trade": "general labor",
        "crew_needed": 1,
        "start_time": "2026-12-26T09:00",
        "pay_rate": 20,
        "address": "123 Example Street, Atlanta, GA",
    }
    assert JobCreate(**base).task_type == "short_shift"
    for task_type in ("one_time_task", "short_shift", "temporary_crew_assistance"):
        assert JobCreate(**base, task_type=task_type).task_type == task_type
    try:
        JobCreate(**base, task_type="unrecognized")
    except ValidationError:
        pass
    else:
        raise AssertionError("Unsupported task type must be rejected")

def test_profile_update_accepts_blank_optional_username_without_blocking_other_fields():
    from models import ProfileUpdate

    profile = ProfileUpdate(username="", name="Profile Save Test", phone="4045550100")
    assert profile.username is None
    assert profile.name == "Profile Save Test"
    assert profile.phone == "4045550100"

