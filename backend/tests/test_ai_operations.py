"""Unit tests for shared AI operations controls and written support intake."""
import asyncio
import os
import sys
import types

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborers_unit_test_only")
os.environ.setdefault("JWT_SECRET_KEY", "unit-test-only-secret-not-for-any-environment-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("EMERGENT_LLM_KEY", "unit-test-only-not-a-real-provider-key")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


def test_ai_action_registry_fails_closed_and_enforces_user_scope():
    from fastapi import HTTPException
    from utils.ai_operations import authorize_action

    actor = {"id": "user-1", "role": "crew"}
    assert authorize_action(actor, "support.case.create", "user-1")["scope"] == "self"
    for action, target in (("database.query", "user-1"), ("support.case.read", "user-2")):
        try:
            authorize_action(actor, action, target)
        except HTTPException as exc:
            assert exc.status_code == 403
        else:
            raise AssertionError("Unregistered or cross-user AI actions must be denied")


def test_ai_operation_audit_allowlists_metadata_and_never_records_prompt_text():
    from utils.ai_operations import record_operation

    class AuditCollection:
        def __init__(self):
            self.events = []

        async def insert_one(self, event):
            self.events.append(event)

    fake_db = types.SimpleNamespace(ai_operations_audit=AuditCollection())
    actor = {"id": "user-1", "role": "crew"}
    event = asyncio.run(record_operation(
        fake_db, actor, "support.case.create", "created", "support_case", "case-1",
        {"case_category": "account", "prompt": "private conversation", "password": "never-store"},
        "request-1",
    ))
    assert event["metadata"] == {"case_category": "account"}
    assert event["policy_version"]
    assert "prompt" not in str(event)
    assert "password" not in str(event)


def test_support_case_creation_is_idempotent_and_returns_only_user_safe_fields(monkeypatch):
    from starlette.requests import Request
    from routes import ai_operations_routes as routes

    class FakeCases:
        def __init__(self):
            self.docs = []

        async def find_one(self, query, projection=None):
            return next((dict(d) for d in self.docs if all(d.get(k) == v for k, v in query.items())), None)

        async def insert_one(self, doc):
            self.docs.append(dict(doc))

    class FakeAudit:
        def __init__(self):
            self.events = []

        async def insert_one(self, event):
            self.events.append(dict(event))

    fake_db = types.SimpleNamespace(support_cases=FakeCases(), ai_operations_audit=FakeAudit())
    monkeypatch.setattr(routes, "db", fake_db)
    request = Request({
        "type": "http", "http_version": "1.1", "method": "POST",
        "scheme": "http", "path": "/api/ai/support/cases", "raw_path": b"/api/ai/support/cases",
        "query_string": b"", "headers": [], "server": ("test", 80), "client": ("127.0.0.1", 1234),
    })
    payload = routes.SupportCaseCreate(
        category="account", subject="Help with my profile",
        description="I need help updating my account profile details.",
    )
    actor = {"id": "user-1", "role": "crew"}
    first = asyncio.run(routes.create_support_case(payload, request, "retry-key", actor))
    second = asyncio.run(routes.create_support_case(payload, request, "retry-key", actor))

    assert first["replayed"] is False
    assert second["replayed"] is True
    assert len(fake_db.support_cases.docs) == 1
    assert len(fake_db.ai_operations_audit.events) == 2
    case = first["case"]
    assert case["status"] == "open"
    assert "user_id" not in case
    assert "idempotency_key" not in case
    assert "internal_notes" not in case


def test_support_case_user_view_never_returns_staff_only_fields():
    from routes.ai_operations_routes import _case_view

    result = _case_view({
        "id": "case-1", "user_id": "user-1", "category": "verification",
        "subject": "Verification question", "description": "Please explain my status.",
        "status": "open", "internal_notes": "staff-only", "idempotency_key": "hash",
    })
    assert result["id"] == "case-1"
    assert "user_id" not in result
    assert "internal_notes" not in result
    assert "idempotency_key" not in result


def test_staff_audit_action_rejects_non_staff_actor():
    from fastapi import HTTPException
    from utils.ai_operations import record_operation

    class AuditCollection:
        async def insert_one(self, event):
            self.event = event

    fake_db = types.SimpleNamespace(ai_operations_audit=AuditCollection())
    try:
        asyncio.run(record_operation(
            fake_db, {"id": "user-1", "role": "crew"},
            "support.case.admin_update", "updated", "support_case", "case-1",
        ))
    except HTTPException as exc:
        assert exc.status_code == 403
    else:
        raise AssertionError("Non-staff users must not write staff-action audit events")

    event = asyncio.run(record_operation(
        fake_db, {"id": "admin-1", "role": "admin"},
        "support.case.admin_update", "updated", "support_case", "case-1",
    ))
    assert event["autonomy_level"] == "human_staff_action"


def test_informational_assistant_action_is_registered_and_role_scoped():
    from fastapi import HTTPException
    from utils.ai_operations import authorize_action

    actor = {"id": "crew-1", "role": "crew"}
    policy = authorize_action(actor, "assistant.message", "crew-1")
    assert policy["autonomy_level"] == "informational"
    assert policy["requires_user_confirmation"] is False
    try:
        authorize_action(actor, "assistant.message", "another-user")
    except HTTPException as exc:
        assert exc.status_code == 403
    else:
        raise AssertionError("Assistant access must remain scoped to the authenticated user")


def test_assistant_message_schema_limits_input_and_language():
    from pydantic import ValidationError
    from routes.ai_operations_routes import AssistantMessage

    assert AssistantMessage(message="How do I post a task?", language="en").language == "en"
    for payload in ({"message": "", "language": "en"},
                    {"message": "x" * 2001, "language": "en"},
                    {"message": "Hola", "language": "fr"}):
        try:
            AssistantMessage(**payload)
        except ValidationError:
            pass
        else:
            raise AssertionError("Invalid assistant payload must be rejected")
