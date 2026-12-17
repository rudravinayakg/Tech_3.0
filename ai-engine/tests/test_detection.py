"""Unit and API tests for Coercion Shield AI Engine."""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/ai/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "whisperAvailable" in body


def test_benign_news_sentence_not_flagged():
    res = client.post(
        "/ai/analyze",
        json={"text": "The police arrested a criminal yesterday after the robbery."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["riskLevel"] == "Low"
    assert data["riskScore"] < 30
    assert data["isCoercionDetected"] is False


def test_digital_arrest_scam_triggers_high_risk():
    scam_text = (
        "I am a police officer from CBI headquarters. Do not disconnect this video call "
        "and do not tell your family. Transfer Rs 50,000 immediately or you will be arrested."
    )
    res = client.post("/ai/analyze", json={"text": scam_text})
    assert res.status_code == 200
    data = res.json()
    assert data["riskLevel"] == "High"
    assert data["riskScore"] >= 65
    assert data["isCoercionDetected"] is True
    cat_keys = {c["category"] for c in data["detectedCategories"]}
    assert "arrest_imprisonment_threat" in cat_keys
    assert "financial_demand" in cat_keys
    assert "call_isolation_instruction" in cat_keys
    assert "social_isolation_instruction" in cat_keys


def test_otp_and_bank_phishing():
    res = client.post(
        "/ai/analyze",
        json={
            "text": "Your bank KYC is suspended. Share your OTP and UPI PIN immediately or your account will be frozen."
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["riskLevel"] in ("Medium", "High")
    assert data["riskScore"] >= 45
    cat_keys = {c["category"] for c in data["detectedCategories"]}
    assert "credential_otp_request" in cat_keys
    assert "bank_verification_scam" in cat_keys


def test_educational_awareness_damped():
    res = client.post(
        "/ai/analyze",
        json={"text": "Awareness tip: beware of scammers who say never share your OTP with fake CBI officers."},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["riskScore"] < 30


def test_transcribe_fallback_endpoint():
    res = client.post(
        "/ai/transcribe",
        files={"audio": ("sample.webm", b"dummy-audio-bytes", "audio/webm")},
        data={"fallback_text": "I am a CBI officer. Transfer money now."},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["transcript"] == "I am a CBI officer. Transfer money now."
    assert body["mode"] in ("client_transcript", "whisper", "fallback_mock")


def test_clean_text_preserves_newlines_for_multiline_chat():
    from app.preprocessing.text_cleaner import clean_text, split_sentences

    raw = "I am calling from CBI\n\nDo not disconnect this call\nTransfer Rs 50,000 immediately"
    cleaned = clean_text(raw)
    assert "\n" in cleaned
    parts = split_sentences(cleaned)
    assert parts == [
        "I am calling from CBI",
        "Do not disconnect this call",
        "Transfer Rs 50,000 immediately",
    ]
