"""Integration tests for hybrid conversation detector, chunk boundaries, and risk scoring consistency."""

from app.detection.context_analyzer import analyze_context
from app.detection.detector import detect_scam
from app.preprocessing.text_cleaner import MAX_INPUT_CHARS
from app.risk_scoring.scorer import compute_risk_assessment


def test_coordinated_digital_arrest_scam_returns_evidence_and_reasons():
    text = (
        "I am from CBI. Your Aadhaar is involved in illegal activity. "
        "Transfer ₹50,000 immediately or you will be arrested. Do not inform your family."
    )
    res = detect_scam(text)
    assert res["overall_assessment"] == "suspicious"
    cats = {t["category"] for t in res["detected_threats"]}
    assert {
        "authority_impersonation",
        "fake_bank_verification",
        "money_demand",
        "arrest_threat",
        "isolation",
        "urgency_manipulation",
    }.issubset(cats)
    for threat in res["detected_threats"]:
        assert threat["evidence"]
        assert threat["reason"]
        assert threat["sentence_references"]
    assert res["nlp_prediction"]["available"] is True
    assert res["conversation_context"]["is_directed_at_recipient"] is True
    assert res["conversation_context"]["is_quoted"] is False
    assert "Do not transfer money" in res["recommended_action"]


def test_ml_classifier_can_be_disabled_via_env(monkeypatch):
    monkeypatch.setenv("ENABLE_ML_CLASSIFIER", "false")
    res = detect_scam("I am calling from CBI. Transfer ₹50,000 immediately.")
    assert res["nlp_prediction"]["available"] is False
    assert res["nlp_prediction"]["enabled"] is False
    assert res["overall_assessment"] == "suspicious"


def test_empty_invalid_and_unexpected_characters():
    for bad in ("", "   \n\t ", None, 42):
        res = detect_scam(bad)
        assert res["overall_assessment"] == "invalid"
        assert res["detected_threats"] == []

    weird_text = "### !!! \x00\x07 Hello ??? 😀"
    res = detect_scam(weird_text)
    assert res["overall_assessment"] == "normal"


def test_very_long_transcript_and_chunk_boundary_coercion():
    benign_padding = "I went to the market and bought vegetables yesterday. " * 450
    long_scam = benign_padding + "\nI am calling from CBI. Transfer ₹50,000 immediately or you will be arrested."
    assert len(long_scam) > MAX_INPUT_CHARS

    res = detect_scam(long_scam)
    assert res["metadata"]["truncated"] is True
    assert res["metadata"]["max_input_chars"] == MAX_INPUT_CHARS

    # Place one threat at the end of chunk 1 (~3900 chars) and another in chunk 2 (>4000 chars)
    spacer = "We talked about the weather and lunch plans yesterday. " * 70
    boundary_text = (
        spacer
        + "I am calling from CBI. "
        + "Please stay calm while I read the file. " * 5
        + "Transfer ₹50,000 immediately or you will be arrested."
    )
    assert len(boundary_text) < MAX_INPUT_CHARS
    boundary_res = detect_scam(boundary_text)
    assert boundary_res["metadata"]["chunk_count"] >= 2
    assert boundary_res["overall_assessment"] == "suspicious"
    cats = {t["category"] for t in boundary_res["detected_threats"]}
    assert {"authority_impersonation", "money_demand", "arrest_threat"}.issubset(cats)


def test_risk_score_bounds_repetition_and_consistency():
    single_once = "I am calling from CBI."
    single_repeated = "I am calling from CBI. " * 5

    raw1, sig1 = analyze_context(single_once)
    score1, level1, is_coerc1, _, _, _ = compute_risk_assessment(raw1, sig1)
    raw2, sig2 = analyze_context(single_repeated)
    score2, level2, is_coerc2, _, _, _ = compute_risk_assessment(raw2, sig2)

    assert 35 <= score1 <= 100
    assert level1 in ("Medium", "High")
    assert is_coerc1 is True
    # Repeating the identical phrase must not artificially inflate the risk score
    assert score2 == score1

    # Protective advice stays Low risk
    raw_safe, sig_safe = analyze_context("Never share your OTP with anyone.")
    score_safe, level_safe, is_coerc_safe, _, _, _ = compute_risk_assessment(raw_safe, sig_safe)
    assert score_safe < 30
    assert level_safe == "Low"
    assert is_coerc_safe is False
