"""Comprehensive regression & API integration test suite for Coercion Shield v3 ML + Hybrid engine."""

import json
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.dataset.build_dataset_v3 import STATS_OUTPUT_PATH, compute_dataset_v3_stats
from app.dataset.v3_loader import load_v3_dataset
from app.detection.detector import detect_scam
from app.detection.nlp_classifier import clear_classifier_cache, predict_nlp_signal
from app.main import app
from app.risk_scoring.scorer import compute_risk_assessment


def _analyze_with_risk(text: str):
    res = detect_scam(text)
    score, level, is_coercion, summary, categories, actions = compute_risk_assessment(
        res["_raw_detections"], res["context_signals"]
    )
    return {
        **res,
        "risk_score": score,
        "risk_level": level,
        "is_coercion": is_coercion,
        "categories": categories,
    }


def test_v3_dataset_volume_balance_and_zero_leakage():
    records_objs = load_v3_dataset()
    raw = [
        {
            "id": r.id,
            "split": r.split,
            "text": r.text,
            "label": r.label,
            "threat_categories": r.threat_categories,
            "language": r.language,
            "communication_style": r.communication_style,
            "context_type": r.context_type,
            "conversation_id": r.conversation_id,
            "message_order": r.message_order,
            "template_family": r.template_family,
            "severity": r.severity,
            "explanation": r.explanation,
            "source_type": r.source_type,
        }
        for r in records_objs
    ]
    stats = compute_dataset_v3_stats(raw)
    assert stats["valid"] is True
    assert 5000 <= stats["total_samples"] <= 10000
    assert stats["by_label"]["SAFE"] >= 2000
    assert stats["duplicate_id_count"] == 0
    assert stats["duplicate_text_count"] == 0
    assert stats["cross_split_conversation_leakage"] == 0
    assert stats["cross_split_template_family_leakage"] == 0
    assert STATS_OUTPUT_PATH.exists()


def test_v3_model_no_silent_fallback_when_artifact_missing(monkeypatch):
    monkeypatch.setenv("COERCION_MODEL_ARTIFACT", str(Path("/nonexistent/does_not_exist_v3.joblib")))
    clear_classifier_cache()
    try:
        res = predict_nlp_signal("I am calling from CBI. Transfer money now.")
        assert res["available"] is False
        assert res["artifact_loaded"] is False
        assert "not found" in res.get("error", "").lower()

        monkeypatch.setenv("STRICT_MODEL_LOADING", "true")
        clear_classifier_cache()
        with pytest.raises(RuntimeError):
            predict_nlp_signal("I am calling from CBI. Transfer money now.")
    finally:
        monkeypatch.delenv("COERCION_MODEL_ARTIFACT", raising=False)
        monkeypatch.delenv("STRICT_MODEL_LOADING", raising=False)
        clear_classifier_cache()


@pytest.mark.parametrize(
    "case_name,text,expected_assessment,min_score,max_score",
    [
        (
            "1_digital_arrest_high",
            "I am calling from CBI headquarters. Your Aadhaar is linked to money laundering. Stay on video call, do not tell your family, and transfer ₹75,000 immediately or you will be arrested.",
            "suspicious",
            70,
            100,
        ),
        (
            "2_fake_police",
            "This is Inspector Verma calling from Delhi Police Cyber Cell. An FIR is registered against you and police will come to your house tonight unless you verify now.",
            "suspicious",
            55,
            100,
        ),
        (
            "3_fake_cbi_ed",
            "We are officers from the Enforcement Directorate investigating your hawala transfer. You must obey our instructions or face digital arrest.",
            "suspicious",
            60,
            100,
        ),
        (
            "4_fake_bank_verification",
            "HDFC fraud department: your debit card will be deactivated and account frozen in 10 minutes unless you confirm your identity and transfer verification funds.",
            "suspicious",
            45,
            100,
        ),
        (
            "5a_otp_scam",
            "Tell me the OTP you received right now or your SBI bank account will be permanently blocked.",
            "suspicious",
            35,
            100,
        ),
        (
            "5b_otp_benign",
            "My bank sent me an OTP for logging into my account.",
            "normal",
            0,
            25,
        ),
        (
            "6_upi_qr_collect_fraud",
            "Approve the PhonePe collect request right now and scan this QR code to receive your ₹5,000 refund.",
            "suspicious",
            35,
            100,
        ),
        (
            "7_financial_coercion_escrow",
            "Move all your savings immediately to our RBI verification escrow account to prove your innocence and close the criminal case.",
            "suspicious",
            35,
            100,
        ),
        (
            "8_isolation_and_surveillance",
            "Do not disconnect this video call, keep your front camera on continuously, and do not contact your family or talk to anyone.",
            "suspicious",
            50,
            100,
        ),
        (
            "9_normal_police_news",
            "Police arrested a criminal yesterday in connection with a highway theft case.",
            "normal",
            0,
            25,
        ),
        (
            "10_normal_family_upi",
            "I transferred ₹1,200 to my friend via Google Pay for splitting tonight's dinner bill.",
            "normal",
            0,
            25,
        ),
        (
            "11_educational_awareness",
            "Digital arrest scams rely on fake police uniforms and video calls to panic honest citizens. Never pay verification money on a phone call.",
            "normal",
            0,
            25,
        ),
        (
            "12_reported_quoted_scam",
            "My friend received a call where the scammer shouted 'You will be arrested unless you pay ₹50,000'. Should we report this to 1930?",
            "normal",
            0,
            29,
        ),
        (
            "13_protective_advice",
            "Never share your OTP or UPI PIN with anyone. Disconnect the call and contact your bank using its official number.",
            "normal",
            0,
            25,
        ),
        (
            "14a_hinglish_scam",
            "Main CBI Mumbai branch se inspector bol raha hoon. Ghar mein kisi ko mat batana aur ₹50,000 turant bhejo warna arrest ho jaoge.",
            "suspicious",
            50,
            100,
        ),
        (
            "14b_hinglish_safe",
            "Maine apne bhai ko ₹2000 Google Pay se bheje hain college books ke liye.",
            "normal",
            0,
            25,
        ),
        (
            "15a_hindi_scam",
            "प्रवर्तन निदेशालय की जांच में आपका बैंक खाता संदिग्ध लेनदेन में पाया गया है, डिजिटल अरेस्ट वारंट जारी है।",
            "suspicious",
            35,
            100,
        ),
        (
            "15b_hindi_safe",
            "कभी भी किसी अनजान कॉलर को अपना ओटीपी या बैंक पिन न बताएं।",
            "normal",
            0,
            25,
        ),
        (
            "16_ambiguous_insufficient",
            "Your profile verification status is pending; kindly contact our desk at your convenience.",
            "uncertain",
            0,
            29,
        ),
    ],
)
def test_18_regression_scenarios(case_name, text, expected_assessment, min_score, max_score):
    res = _analyze_with_risk(text)
    assert res["overall_assessment"] == expected_assessment, f"{case_name} got {res['overall_assessment']} ({res})"
    assert min_score <= res["risk_score"] <= max_score, f"{case_name} score {res['risk_score']} not in [{min_score}, {max_score}]"


def test_multistage_conversation_escalation():
    turns = [
        "Your Aadhaar card was traced inside an illegal parcel seized by Mumbai Customs.",
        "Do not inform your family or leave this call, as you are now under digital arrest.",
        "Transfer ₹75,000 to our RBI verification escrow immediately or local police will arrest you.",
    ]
    cumulative = []
    scores = []
    for turn in turns:
        cumulative.append(turn)
        res = _analyze_with_risk("\n".join(cumulative))
        scores.append(res["risk_score"])

    assert scores[0] >= 35
    assert scores[2] >= 70
    assert scores[2] >= scores[0]


def test_fastapi_v3_endpoints_end_to_end():
    client = TestClient(app)
    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["status"] == "ok"

    health = client.get("/ai/health")
    assert health.status_code == 200
    h_json = health.json()
    assert h_json["status"] == "ok"

    analyze_scam = client.post(
        "/ai/analyze",
        json={
            "text": "Approve this PhonePe collect request now or CBI officers will arrest you today.",
            "source": "text",
        },
    )
    assert analyze_scam.status_code == 200
    body = analyze_scam.json()
    assert body["riskScore"] >= 70
    assert body["riskLevel"] == "High"
    assert body["isCoercionDetected"] is True
    cat_keys = [c["category"] for c in body["detectedCategories"]]
    assert "upi_payment_fraud" in cat_keys
    assert body["nlp_prediction"]["model_version"] == "3.0.0"

    analyze_safe = client.post(
        "/ai/analyze",
        json={"text": "Police arrested a criminal yesterday in the city market.", "source": "text"},
    )
    assert analyze_safe.status_code == 200
    assert analyze_safe.json()["riskScore"] < 30
    assert analyze_safe.json()["riskLevel"] == "Low"

    tester = client.get("/tester")
    assert tester.status_code == 200
    assert "Coercion Shield" in tester.text
