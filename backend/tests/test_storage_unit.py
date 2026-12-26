"""Image object-storage failure handling and safe configuration errors."""

import asyncio
import io
import os
import sys
from pathlib import Path

import pytest
import requests
from fastapi import HTTPException, UploadFile

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "daylaborcrew_storage_unit_test")
os.environ.setdefault("JWT_SECRET_KEY", "storage-unit-test-secret-never-use-in-production-123456")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def jpeg_upload():
    return UploadFile(filename="profile.jpg", file=io.BytesIO(b"\xff\xd8\xff" + b"test-image-data"))


def test_image_upload_reports_missing_object_storage_config(monkeypatch):
    from utils import storage

    monkeypatch.delenv("EMERGENT_LLM_KEY", raising=False)
    monkeypatch.setattr(storage, "_storage_key", None)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(storage.save_image(jpeg_upload(), "worker-test", "profile_photos"))

    assert exc.value.status_code == 503
    assert "not configured correctly" in exc.value.detail


def test_image_upload_translates_object_storage_upstream_error(monkeypatch):
    from utils import storage

    class Response:
        status_code = 503

    def fail_upload(*args, **kwargs):
        raise requests.HTTPError("upstream unavailable", response=Response())

    monkeypatch.setattr(storage, "_put", fail_upload)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(storage.save_image(jpeg_upload(), "worker-test", "profile_photos"))

    assert exc.value.status_code == 502
    assert "temporarily unavailable" in exc.value.detail
