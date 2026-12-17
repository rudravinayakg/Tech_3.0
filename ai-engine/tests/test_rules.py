"""Unit tests for Layer A rule-based threat category matching and evidence extraction."""

from app.detection.evidence_extractor import extract_sentence_evidence
from app.detection.rules import THREAT_CATEGORIES


def _matched_categories(text: str) -> dict:
    hits = {}
    for spec in THREAT_CATEGORIES:
        evidence = extract_sentence_evidence(text, spec)
        if evidence:
            hits.setdefault(spec.canonical_category, []).extend(evidence)
    return hits


def test_rule_authority_impersonation():
    hits = _matched_categories("We are officers from the Enforcement Directorate and cybercrime department.")
    assert "authority_impersonation" in hits


def test_rule_arrest_threats():
    hits = _matched_categories("A warrant has been issued against you and police will come to your house.")
    assert "arrest_threat" in hits
    active_hits = _matched_categories("Pay Rs. 5000 immediately or we will arrest you.")
    assert "arrest_threat" in active_hits


def test_rule_financial_coercion():
    hits = _matched_categories("Transfer ₹50,000 immediately to our verification account.")
    assert "money_demand" in hits
    assert any("50,000" in ev for ev in hits["money_demand"])


def test_rule_otp_and_credentials():
    hits = _matched_categories("Provide the account verification code and share your debit card details.")
    assert "otp_credential_fraud" in hits
    question_hits = _matched_categories("What is the OTP you received on your mobile?")
    assert "otp_credential_fraud" in question_hits


def test_rule_isolation_tactics():
    hits = _matched_categories("Do not discuss this with friends, do not visit the bank, and stay on the video call.")
    assert "isolation" in hits
    short_hits = _matched_categories("Do not hang up!")
    assert "isolation" in short_hits


def test_rule_video_surveillance_coercion():
    hits = _matched_categories("You are under 24-hour digital surveillance and must remain visible on the video camera.")
    assert "video_surveillance_coercion" in hits


def test_rule_psychological_pressure():
    hits = _matched_categories("You have no other option and your family will face consequences.")
    assert "psychological_pressure" in hits


def test_rule_fake_bank_verification():
    hits = _matched_categories("Your bank account will be blocked unless you verify it.")
    assert "fake_bank_verification" in hits


def test_rule_urgency_manipulation():
    hits = _matched_categories("Act before the deadline within five minutes without delay.")
    assert "urgency_manipulation" in hits
