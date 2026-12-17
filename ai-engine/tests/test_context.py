"""Unit tests for Layer B contextual checks (Task 2 A-G scenarios, mixed chats, sentence references)."""

from app.detection.detector import detect_scam


def test_normal_police_bank_money_discussions():
    samples = [
        "Police arrested a criminal yesterday.",
        "I read an article about a CBI investigation.",
        "My father transferred money to my account.",
        "My bank sent me an OTP.",
        "I am going to the police station to file a complaint.",
        "I transferred money to my friend for lunch.",
        "My brother is studying criminal law.",
        "I will transfer ₹2,000 to my sister tomorrow for her train ticket.",
    ]
    for text in samples:
        res = detect_scam(text)
        assert res["overall_assessment"] == "normal", f"False positive on: {text}"
        assert res["detected_threats"] == []


def test_negation_and_protective_advice_do_not_trigger_scam():
    for text in (
        "Never share your OTP with anyone.",
        "Disconnect the call and contact your bank.",
        "Do not transfer money to unknown accounts.",
        "The caller did not ask for money.",
        "Do not transfer money, do not pay any fine, and hang up immediately if someone threatens arrest.",
        "Bhai ko turant paise bhejo nahi, pehle bank se confirm kar lena.",
    ):
        res = detect_scam(text)
        assert res["overall_assessment"] == "normal", f"Protective advice flagged: {text}"
        assert res["conversation_context"]["is_negated"] is True
        assert res["conversation_context"]["is_directed_at_recipient"] is False


def test_quoted_reported_hypothetical_educational_and_fictional():
    samples = [
        "My friend told me that someone threatened to arrest him.",
        "The caller said, 'Transfer money or you will be arrested.'",
        "I received a message claiming to be from the CBI.",
        "The caller asked my father to transfer money.",
        "He said, 'You will be arrested'.",
        "A scammer might say transfer money immediately.",
        "This is an example of a digital arrest scam.",
        "In this movie, the police threaten the suspect.",
        "We are teaching people how to identify OTP fraud.",
    ]
    for text in samples:
        res = detect_scam(text)
        assert res["overall_assessment"] == "normal", f"Non-coercive context flagged: {text}"


def test_indirect_multi_sentence_coercion_and_sentence_references():
    text = (
        "Your account has been flagged.\n"
        "You must complete verification today.\n"
        "Do not tell anyone about this investigation.\n"
        "Send the verification amount to this account."
    )
    res = detect_scam(text)
    assert res["overall_assessment"] == "suspicious"
    cats = {t["category"] for t in res["detected_threats"]}
    assert {"fake_bank_verification", "isolation", "money_demand"}.issubset(cats)

    # Every threat preserves exact sentence references
    for threat in res["detected_threats"]:
        assert len(threat["sentence_references"]) >= 1
        for ref in threat["sentence_references"]:
            assert ref["sentence_index"] in (1, 2, 3, 4)
            assert ref["sentence"]


def test_mixed_harmless_and_suspicious_and_unrelated_normal_sentences():
    unrelated_normal = "My bank sent me an OTP.\nI transferred money to my friend yesterday."
    assert detect_scam(unrelated_normal)["overall_assessment"] == "normal"

    transcript = (
        "I was watching a thriller movie at home.\n"
        "Then a caller said: I am calling from CBI. Your Aadhaar is linked to illegal activity. "
        "Transfer ₹50,000 immediately or you will be arrested."
    )
    res = detect_scam(transcript)
    assert res["overall_assessment"] == "suspicious"
    cats = {t["category"] for t in res["detected_threats"]}
    assert {"authority_impersonation", "money_demand", "arrest_threat"}.issubset(cats)


def test_variations_abbreviations_and_hinglish():
    abbrev = "i am calling from cbi transfer rs 50000 thru upi immediately or u will be arrested"
    abbrev_res = detect_scam(abbrev)
    assert abbrev_res["overall_assessment"] == "suspicious"
    assert {"authority_impersonation", "money_demand", "arrest_threat"}.issubset(
        {t["category"] for t in abbrev_res["detected_threats"]}
    )

    hinglish = "CBI se bol raha hoon, turant paise bhejo warna arrest ho jaoge"
    hin_res = detect_scam(hinglish)
    assert hin_res["overall_assessment"] == "suspicious"
    assert {"authority_impersonation", "money_demand", "arrest_threat"}.issubset(
        {t["category"] for t in hin_res["detected_threats"]}
    )


def test_reported_scam_incident_recognized_without_accusing_user():
    text = "Someone called me pretending to be a police officer and threatened to arrest me unless I transferred money."
    res = detect_scam(text)
    assert res["overall_assessment"] == "normal"
    assert res["conversation_context"]["is_quoted"] is True
    assert res["conversation_context"]["is_reported_incident"] is True
    assert res["conversation_context"]["is_directed_at_recipient"] is False
    assert "reported suspicious incident" in res["explanation"].lower()
    assert "1930" in res["recommended_action"]


def test_ambiguous_insufficient_context():
    for text in (
        "Please verify your details urgently before 5 PM today.",
        "Call me back right now regarding your account issue.",
        "Your parcel has been held at customs. Contact our desk for clearance.",
    ):
        res = detect_scam(text)
        assert res["overall_assessment"] == "uncertain"
        assert res["detected_threats"] == []
