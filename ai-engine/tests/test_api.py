"""Smoke tests for FastAPI service endpoints and input validation."""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_ai_health_returns_expected_fields():
    res = client.get("/ai/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["engine"] == "coercion-shield-ai"
    assert isinstance(data["whisperAvailable"], bool)


def test_analyze_rejects_empty_text():
    res = client.post("/ai/analyze", json={"text": "   "})
    assert res.status_code == 400


def test_transcribe_rejects_empty_file():
    res = client.post(
        "/ai/transcribe",
        files={"audio": ("empty.webm", b"", "audio/webm")},
    )
    assert res.status_code == 400
