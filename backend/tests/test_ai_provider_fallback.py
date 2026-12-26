"""Tests for optional Groq/Emergent AI providers and rules-based fallback."""

import asyncio
import builtins
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

# This test module may import application routers, which intentionally validate
# security configuration at import time. Keep these values isolated and test-only.
os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborcrew_ai_provider_unit_test")
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "daylaborcrew-ai-provider-tests-only-strong-secret-not-for-any-environment",
)
os.environ.setdefault("JWT_EXPIRE_HOURS", "1")
os.environ.setdefault("TRUSTED_PROXY_HOPS", "0")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")
os.environ.setdefault("AI_PROVIDER", "none")

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from utils import ai_utils  # noqa: E402
from utils.ai_provider import (  # noqa: E402
    AIProviderUnavailable,
    complete_chat,
    resolve_ai_provider,
)


def test_auto_provider_prefers_groq_then_uses_emergent():
    assert resolve_ai_provider({
        "AI_PROVIDER": "auto",
        "GROQ_API_KEY": "groq-test-key",
        "EMERGENT_LLM_KEY": "emergent-test-key",
    }) == "groq"
    assert resolve_ai_provider({
        "AI_PROVIDER": "auto",
        "GROQ_API_KEY": "",
        "EMERGENT_LLM_KEY": "emergent-test-key",
    }) == "emergent"
    assert resolve_ai_provider({
        "AI_PROVIDER": "auto",
        "GROQ_API_KEY": "",
        "EMERGENT_LLM_KEY": "",
    }) is None


def test_explicit_provider_selection_fails_closed():
    assert resolve_ai_provider({"AI_PROVIDER": "none", "GROQ_API_KEY": "key"}) is None
    assert resolve_ai_provider({"AI_PROVIDER": "groq", "GROQ_API_KEY": "key"}) == "groq"
    with pytest.raises(AIProviderUnavailable):
        resolve_ai_provider({"AI_PROVIDER": "groq", "GROQ_API_KEY": ""})
    with pytest.raises(AIProviderUnavailable):
        resolve_ai_provider({"AI_PROVIDER": "unrecognized", "GROQ_API_KEY": "key"})


def test_groq_uses_existing_async_openai_client_and_official_endpoint(monkeypatch):
    import openai

    monkeypatch.setenv("AI_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")
    monkeypatch.setenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    captured = {}

    class FakeClient:
        def __init__(self, **kwargs):
            captured["client"] = kwargs
            self.chat = self
            self.completions = self

        async def create(self, **kwargs):
            captured["request"] = kwargs
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="  Groq response  "))]
            )

        async def close(self):
            captured["closed"] = True

    monkeypatch.setattr(openai, "AsyncOpenAI", FakeClient)
    answer = asyncio.run(complete_chat("system prompt", "user prompt", timeout=9))

    assert answer == "Groq response"
    assert captured["client"]["api_key"] == "test-groq-key"
    assert str(captured["client"]["base_url"]).rstrip("/") == "https://api.groq.com/openai/v1"
    assert captured["client"]["timeout"] == 9
    assert captured["request"]["model"] == "llama-3.3-70b-versatile"
    assert captured["request"]["messages"] == [
        {"role": "system", "content": "system prompt"},
        {"role": "user", "content": "user prompt"},
    ]
    assert captured["closed"] is True


def test_no_provider_keeps_job_matching_rules_available(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "none")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("EMERGENT_LLM_KEY", raising=False)
    monkeypatch.setattr(
        ai_utils,
        "score_match",
        lambda job, crew: (0.75 if job.get("id") == "job-b" else 0.4, "deterministic fit", None),
    )

    crew = {"id": "crew-1", "availability": True, "is_active": True}
    matches = asyncio.run(ai_utils.ai_match_crew_for_job(
        {"id": "job-1", "crew_needed": 1}, [crew]
    ))
    assert len(matches) == 1
    assert matches[0]["crew_id"] == "crew-1"
    assert matches[0]["source"] == "rules"
    assert matches[0]["score"] == 0.4

    jobs = [
        {"id": "job-a", "title": "A"},
        {"id": "job-b", "title": "B"},
    ]
    ranked = asyncio.run(ai_utils.generate_smart_job_matches(jobs, crew))
    assert [job["id"] for job in ranked] == ["job-b", "job-a"]
    assert all("match_score" in job for job in ranked)


def test_backend_imports_without_ai_keys_or_private_sdk():
    """Backend module import must not require provider credentials or Emergent SDK."""
    script = r"""
import importlib.abc
import sys

class BlockEmergentSdk(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname == "emergentintegrations" or fullname.startswith("emergentintegrations."):
            raise ModuleNotFoundError("Emergent SDK intentionally unavailable")
        return None

sys.meta_path.insert(0, BlockEmergentSdk())
import server
from routes import job_routes, payment_routes
assert server.app is not None
assert job_routes.router is not None
assert payment_routes.router is not None
"""
    env = os.environ.copy()
    for key in ("EMERGENT_LLM_KEY", "GROQ_API_KEY"):
        env.pop(key, None)
    env["AI_PROVIDER"] = "none"
    env["MONGO_URL"] = "mongodb://127.0.0.1:27017"
    env["DB_NAME"] = "daylaborcrew_import_test_only"
    env["JWT_SECRET_KEY"] = "unit-test-only-secret-not-for-any-environment-123456"
    env["JWT_EXPIRE_HOURS"] = "1"
    env["CORS_ORIGINS"] = "http://localhost:3000"
    env["TRUSTED_PROXY_HOPS"] = "0"

    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(BACKEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_stripe_sdk_is_loaded_lazily_and_fails_closed_when_missing(monkeypatch):
    from fastapi import HTTPException
    from routes import payment_routes

    original_import = builtins.__import__

    def block_private_stripe(name, *args, **kwargs):
        if name == "emergentintegrations.payments.stripe.checkout":
            raise ImportError("Private Stripe SDK intentionally unavailable")
        return original_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", block_private_stripe)
    with pytest.raises(HTTPException) as exc:
        payment_routes._load_stripe_checkout_sdk()
    assert exc.value.status_code == 503
    assert exc.value.detail == "Stripe checkout is unavailable in this environment"


def test_service_catalog_and_profile_attributes_improve_worker_match_score():
    near = {"lat": 33.750, "lng": -84.390}
    job = {
        "id": "job-landscape",
        "title": "Lawn cleanup",
        "trade": "Landscaping",
        "service_id": "service-landscaping",
        "description": "Mow lawn, trim hedges, and remove yard debris.",
        "matching_radius_miles": 20,
        "location": near,
    }
    qualified = {
        "id": "pro-qualified",
        "role": "crew",
        "is_active": True,
        "availability": True,
        "service_ids": ["service-landscaping"],
        "trade": "Landscaping",
        "skills": ["Lawn mowing", "Hedge trimming", "Yard cleanup"],
        "rating": 4.9,
        "jobs_completed": 18,
        "transportation": "Truck",
        "certifications": [{"name": "Landscape Safety"}],
        "is_verified_worker": True,
        "location": near,
    }
    less_relevant = {
        "id": "pro-general",
        "role": "crew",
        "is_active": True,
        "availability": True,
        "service_ids": ["service-moving"],
        "trade": "General Labor",
        "skills": ["Moving", "Packing"],
        "rating": 4.0,
        "jobs_completed": 2,
        "location": near,
    }

    preferred_score, preferred_reason, preferred_distance = ai_utils.score_match(job, qualified)
    other_score, _, _ = ai_utils.score_match(job, less_relevant)

    assert preferred_score > other_score
    assert "Service Catalog match" in preferred_reason
    assert "relevant skills" in preferred_reason
    assert preferred_distance == 0


def test_eligible_crew_honors_availability_and_configured_radius():
    job = {
        "id": "job-nearby",
        "location": {"lat": 33.750, "lng": -84.390},
        "matching_radius_miles": 5,
        "crew_accepted": [],
    }
    candidates = [
        {"id": "near-available", "availability": True, "is_active": True,
         "location": {"lat": 33.755, "lng": -84.395}},
        {"id": "far-available", "availability": True, "is_active": True,
         "location": {"lat": 34.050, "lng": -84.390}},
        {"id": "near-unavailable", "availability": False, "is_active": True,
         "location": {"lat": 33.751, "lng": -84.391}},
    ]

    eligible = ai_utils.eligible_crew(job, candidates)

    assert [item["id"] for item in eligible] == ["near-available"]
