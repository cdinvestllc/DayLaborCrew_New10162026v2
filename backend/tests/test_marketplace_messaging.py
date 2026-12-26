"""Security and behavior tests for cross-app marketplace conversations."""
import asyncio
import os
import sys
import types

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborers_messaging_unit_test")
os.environ.setdefault("JWT_SECRET_KEY", "unit-test-only-secret-not-for-any-environment-123456")
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


class FakeCollection:
    def __init__(self, docs=None):
        self.docs = list(docs or [])

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if all(doc.get(key) == value for key, value in query.items() if not isinstance(value, dict)):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def update_one(self, query, update):
        target = next((d for d in self.docs if d.get("thread_id") == query.get("thread_id")), None)
        if target:
            for key, value in update.get("$set", {}).items():
                target[key] = value
            for key, value in update.get("$push", {}).items():
                target.setdefault(key, []).append(value)


def test_marketplace_messaging_is_cross_role_only():
    from fastapi import HTTPException
    from routes.conversation_routes import _profile_pair_allowed, _require_marketplace_role

    assert _profile_pair_allowed("contractor", "crew")
    assert _profile_pair_allowed("crew", "contractor")
    assert not _profile_pair_allowed("crew", "crew")
    assert not _profile_pair_allowed("contractor", "contractor")
    try:
        _require_marketplace_role({"id": "admin-1", "role": "admin"})
    except HTTPException as exc:
        assert exc.status_code == 403
    else:
        raise AssertionError("Admin accounts must not enter either marketplace app inbox")


def test_contractor_can_start_conversation_with_worker(monkeypatch):
    from routes import conversation_routes as routes

    users = FakeCollection([
        {"id": "worker-1", "name": "Worker One", "role": "crew", "is_active": True},
    ])
    conversations = FakeCollection()
    notifications = FakeCollection()
    jobs = FakeCollection([{"id": "job-1", "contractor_id": "client-1", "wallet_post_paid": True}])
    fake_db = types.SimpleNamespace(
        users=users, jobs=jobs, marketplace_conversations=conversations, notifications=notifications,
    )
    monkeypatch.setattr(routes, "db", fake_db)
    async def paid_unlock(viewer, target, job_id):
        return True
    monkeypatch.setattr(routes, "has_paid_job_connection", paid_unlock)
    payload = routes.ConversationStart(
        recipient_id="worker-1", subject="Short shift opportunity",
        body="Are you available for a short landscaping shift?", job_id="job-1",
    )
    result = asyncio.run(routes.start_conversation(
        payload, {"id": "client-1", "name": "Client One", "role": "contractor"},
    ))

    assert result["message"] == "Message sent"
    assert len(conversations.docs) == 1
    doc = conversations.docs[0]
    assert set(doc["participant_ids"]) == {"client-1", "worker-1"}
    assert doc["sender_role"] == "contractor"
    assert doc["read_by"] == ["client-1"]
    assert notifications.docs[0]["user_id"] == "worker-1"
    assert notifications.docs[0]["type"] == "marketplace_message"


def test_marketplace_conversation_is_locked_without_paid_unlock(monkeypatch):
    from fastapi import HTTPException
    from routes import conversation_routes as routes

    users = FakeCollection([
        {"id": "worker-1", "name": "Worker One", "role": "crew", "is_active": True},
    ])
    conversations = FakeCollection()
    fake_db = types.SimpleNamespace(
        users=users, jobs=FakeCollection(), marketplace_conversations=conversations, notifications=FakeCollection(),
    )
    monkeypatch.setattr(routes, "db", fake_db)

    async def no_paid_unlock(viewer, target, job_id):
        return False

    monkeypatch.setattr(routes, "has_paid_job_connection", no_paid_unlock)
    payload = routes.ConversationStart(
        recipient_id="worker-1", subject="Short shift opportunity",
        body="Are you available for a short landscaping shift?",
    )
    try:
        asyncio.run(routes.start_conversation(
            payload, {"id": "client-1", "name": "Client One", "role": "contractor"},
        ))
    except HTTPException as exc:
        assert exc.status_code == 402
    else:
        raise AssertionError("Marketplace messaging must remain locked without paid contact access")
    assert conversations.docs == []


def test_same_role_message_is_rejected_without_creating_conversation(monkeypatch):
    from fastapi import HTTPException
    from routes import conversation_routes as routes

    users = FakeCollection([
        {"id": "client-2", "name": "Another Client", "role": "contractor", "is_active": True},
    ])
    conversations = FakeCollection()
    fake_db = types.SimpleNamespace(
        users=users, marketplace_conversations=conversations, notifications=FakeCollection(),
    )
    monkeypatch.setattr(routes, "db", fake_db)
    payload = routes.ConversationStart(
        recipient_id="client-2", subject="Question", body="Can we discuss a job?",
    )
    try:
        asyncio.run(routes.start_conversation(
            payload, {"id": "client-1", "name": "Client One", "role": "contractor"},
        ))
    except HTTPException as exc:
        assert exc.status_code == 404
    else:
        raise AssertionError("Client app users must not message other client app accounts through worker messaging")
    assert conversations.docs == []


def test_conversation_reply_requires_participant_membership(monkeypatch):
    from fastapi import HTTPException
    from routes import conversation_routes as routes

    fake_db = types.SimpleNamespace(marketplace_conversations=FakeCollection())
    monkeypatch.setattr(routes, "db", fake_db)
    try:
        asyncio.run(routes.reply_conversation(
            "thread-secret", routes.ConversationReply(body="Hello"),
            {"id": "outsider", "role": "crew"},
        ))
    except HTTPException as exc:
        assert exc.status_code == 404
    else:
        raise AssertionError("A non-participant must not read or reply to a conversation")


def test_contractor_profile_fields_are_optional_and_bounded():
    from pydantic import ValidationError
    from models import ProfileUpdate

    payload = ProfileUpdate(
        website="https://example.com", years_in_business=12, employee_count=5,
        pricing_info="Pricing depends on scope.", service_qa="How do you work?\nWe review the project first.",
    )
    assert payload.years_in_business == 12
    assert payload.employee_count == 5
    try:
        ProfileUpdate(years_in_business=101)
    except ValidationError:
        pass
    else:
        raise AssertionError("Business profile years must be bounded")

def test_worker_cannot_write_client_only_business_profile_fields(monkeypatch):
    from fastapi import HTTPException
    from routes import user_routes

    class NoWriteUsers:
        async def update_one(self, *args, **kwargs):
            raise AssertionError("Worker must be rejected before profile persistence")

    monkeypatch.setattr(user_routes, "db", types.SimpleNamespace(users=NoWriteUsers()))
    payload = user_routes.ProfileUpdate(website="https://example.com")
    try:
        asyncio.run(user_routes.update_profile(payload, {"id": "worker-1", "role": "crew"}))
    except HTTPException as exc:
        assert exc.status_code == 403
    else:
        raise AssertionError("Pro accounts must not edit client-only business profile fields")


def test_same_app_public_profiles_are_hidden_from_other_members(monkeypatch):
    from fastapi import HTTPException
    from routes import user_routes

    users = FakeCollection([{"id": "worker-2", "role": "crew", "is_active": True}])
    monkeypatch.setattr(user_routes, "db", types.SimpleNamespace(users=users))
    try:
        asyncio.run(user_routes.get_public_profile(
            "worker-2", {"id": "worker-1", "role": "crew"},
        ))
    except HTTPException as exc:
        assert exc.status_code == 404
    else:
        raise AssertionError("A Pro account must not browse another Pro account through client profile views")

def test_hidden_location_is_not_exposed_in_marketplace_profile(monkeypatch):
    from utils import profile_view

    async def no_contact_access(viewer, target):
        return False

    monkeypatch.setattr(profile_view, "has_contact_access", no_contact_access)
    target = {
        "id": "client-1", "name": "Client One", "role": "contractor",
        "privacy": {"hide_location": True},
        "location": {"city": "Atlanta", "state": "GA", "lat": 33.7, "lng": -84.4},
    }
    result = asyncio.run(profile_view.build_user_view(
        target, {"id": "worker-1", "role": "crew"}, include_coords=True,
    ))
    assert result["location"] == {"city": "", "state": ""}
    assert "lat" not in result["location"]
    assert "lng" not in result["location"]

def test_public_rating_breakdown_counts_only_visible_valid_ratings(monkeypatch):
    from utils import profile_view

    class Cursor:
        async def to_list(self, limit):
            return [{"stars": 5}, {"stars": 5}, {"stars": 4}, {"stars": 0}, {"stars": "bad"}]

    class Ratings:
        def find(self, query, projection):
            assert query["hidden"] == {"$ne": True}
            return Cursor()

    monkeypatch.setattr(profile_view, "db", types.SimpleNamespace(ratings=Ratings()))
    result = asyncio.run(profile_view.rating_breakdown("worker-1"))
    assert result["total"] == 3
    assert result["counts"] == {"1": 0, "2": 0, "3": 0, "4": 1, "5": 2}
    assert result["percentages"]["5"] == 67

def test_paid_job_connection_requires_both_wallet_payments_for_same_job(monkeypatch):
    from utils import profile_view

    jobs = FakeCollection([{
        "id": "job-1", "contractor_id": "client-1", "wallet_post_paid": True,
        "post_payment_ledger_id": "client-ledger-1",
    }])
    applications = FakeCollection([{
        "job_id": "job-1", "contractor_id": "client-1", "crew_id": "worker-1",
        "status": "submitted", "payment_ledger_id": "worker-ledger-1",
    }])
    monkeypatch.setattr(profile_view, "db", types.SimpleNamespace(jobs=jobs, job_applications=applications))
    client = {"id": "client-1", "role": "contractor"}
    worker = {"id": "worker-1", "role": "crew"}
    assert asyncio.run(profile_view.has_paid_job_connection(client, worker, "job-1"))
    assert not asyncio.run(profile_view.has_paid_job_connection(client, worker, "job-2"))
    applications.docs[0]["status"] = "refunded"
    assert not asyncio.run(profile_view.has_paid_job_connection(client, worker, "job-1"))


def test_message_alert_preference_does_not_disable_inbox_conversation(monkeypatch):
    from routes import conversation_routes as routes

    users = FakeCollection([{
        "id": "worker-1", "name": "Worker One", "role": "crew", "is_active": True,
        "preferences": {"notify": {"marketplaceMessages": False}},
    }])
    conversations = FakeCollection()
    notifications = FakeCollection()
    jobs = FakeCollection([{"id": "job-1", "contractor_id": "client-1", "wallet_post_paid": True}])
    fake_db = types.SimpleNamespace(
        users=users, jobs=jobs, marketplace_conversations=conversations, notifications=notifications,
    )
    monkeypatch.setattr(routes, "db", fake_db)

    async def paid_unlock(viewer, target, job_id):
        return True

    monkeypatch.setattr(routes, "has_paid_job_connection", paid_unlock)
    payload = routes.ConversationStart(
        recipient_id="worker-1", subject="Short shift opportunity",
        body="Are you available for a short landscaping shift?", job_id="job-1",
    )
    result = asyncio.run(routes.start_conversation(
        payload, {"id": "client-1", "name": "Client One", "role": "contractor"},
    ))

    assert result["message"] == "Message sent"
    assert len(conversations.docs) == 1
    assert notifications.docs == []


def test_message_alerts_default_to_enabled_for_existing_users():
    from routes.conversation_routes import _marketplace_message_notifications_enabled

    users = FakeCollection([{"id": "worker-1", "role": "crew"}])
    monkeypatch = types.SimpleNamespace()
    from routes import conversation_routes as routes
    routes.db = types.SimpleNamespace(users=users)
    assert asyncio.run(_marketplace_message_notifications_enabled("worker-1")) is True
