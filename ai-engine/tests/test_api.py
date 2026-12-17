"""FastAPI endpoint, schema validation, compatibility, and error-handling tests."""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_ai_health_and_root_endpoints():
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json()["docsUrl"] == "/docs"
    assert root_res.json()["testerUrl"] == "/tester"

    tester_res = client.get("/tester")
    assert tester_res.status_code == 200
    assert "Coercion Shield" in tester_res.text

    res = client.get("/ai/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["engine"] == "coercion-shield-ai"
    assert isinstance(data["whisperAvailable"], bool)


def test_analyze_text_endpoint_scam_and_backend_compatibility():
    payload = {
        "text": (
            "I am from CBI. Your Aadhaar is involved in illegal activity. "
            "Transfer ₹50,000 immediately or you will be arrested. Do not inform your family."
        )
    }
    res = client.post("/ai/analyze", json=payload)
    assert res.status_code == 200
    data = res.json()

    # Phase 2 fields
    assert data["overall_assessment"] == "suspicious"
    assert data["risk_score"] >= 70
    assert data["risk_level"] == "high"
    assert data["conversation_context"]["is_directed_at_recipient"] is True
    assert len(data["recommendations"]) >= 3
    assert len(data["detected_threats"]) >= 4
    assert all(t["sentence_references"] for t in data["detected_threats"])
    assert data["explanation"]
    assert data["recommended_action"]
    assert data["nlp_prediction"]["available"] is True

    # Member 2 Node.js backend-compatible fields
    assert data["riskLevel"] == "High"
    assert data["riskScore"] >= 70
    assert data["isCoercionDetected"] is True
    assert data["overallAssessment"] == "suspicious"
    assert len(data["detectedCategories"]) >= 4


def test_analyze_normal_and_uncertain_via_api():
    normal_res = client.post("/ai/analyze", json={"text": "Police arrested a criminal yesterday."})
    assert normal_res.status_code == 200
    assert normal_res.json()["overall_assessment"] == "normal"
    assert normal_res.json()["isCoercionDetected"] is False
    assert normal_res.json()["riskScore"] < 30

    uncertain_res = client.post("/ai/analyze", json={"text": "Please verify your details urgently before 5 PM."})
    assert uncertain_res.status_code == 200
    assert uncertain_res.json()["overall_assessment"] == "uncertain"
    assert uncertain_res.json()["overallAssessment"] == "ambiguous"


def test_analyze_validation_invalid_json_and_oversized_input():
    assert client.post("/ai/analyze", json={"text": ""}).status_code == 422
    assert client.post("/ai/analyze", json={"text": "   "}).status_code == 400
    assert client.post("/ai/analyze", json={"text": 12345}).status_code == 422
    assert client.post("/ai/analyze", json={}).status_code == 422
    assert client.post("/ai/analyze", content="{bad json", headers={"Content-Type": "application/json"}).status_code == 422
    assert client.post("/ai/analyze", json={"text": "a" * 50001}).status_code == 422


def test_transcribe_rejects_empty_file_and_no_fake_scam_fallback():
    empty_res = client.post("/ai/transcribe", files={"audio": ("empty.webm", b"", "audio/webm")})
    assert empty_res.status_code == 400

    # Invalid/unreadable audio with no fallback_text must fail cleanly with 422 rather than returning fake scam text
    no_speech_res = client.post("/ai/transcribe", files={"audio": ("invalid.webm", b"not-valid-audio", "audio/webm")})
    assert no_speech_res.status_code == 422
    assert "transfer rs 25,000" not in no_speech_res.text.lower()

    ok_res = client.post(
        "/ai/transcribe",
        files={"audio": ("sample.webm", b"dummy-audio-bytes", "audio/webm")},
        data={"fallback_text": "I am a CBI officer. Transfer money now."},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["transcript"] == "I am a CBI officer. Transfer money now."
