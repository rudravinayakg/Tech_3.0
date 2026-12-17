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


def test_user_40_threat_statements_and_isolated_bank_caution():
    # Category A, B (strong), C (except isolated urgency C7 -> uncertain), D -> suspicious
    strong_scams = [
        "Your Aadhaar card has been linked to a criminal case.",
        "A police complaint has been registered against you.",
        "You are involved in a money laundering case.",
        "Your bank account is being used for illegal transactions.",
        "You are under investigation by the CBI.",
        "You must cooperate with our investigation.",
        "If you disconnect this call, you will face legal consequences.",
        "You are not allowed to discuss this investigation with anyone.",
        "Your identity documents have been found in a criminal investigation.",
        "You must follow our instructions until the investigation is completed.",
        "Your bank account will be frozen immediately.",
        "Your account may be blocked if you don't respond immediately.",
        "Your account will be suspended if you don't complete verification.",
        "You must share your banking details to resolve this issue.",
        "Do not tell your family about this case.",
        "You must remain on the call until we give permission.",
        "Nobody can help you except us.",
        "If you tell anyone, you will be responsible for the consequences.",
        "You must not leave the video call.",
        "Your every action is being monitored.",
        "You cannot contact another police officer.",
        "If you refuse to cooperate, your situation will become worse.",
        "You must follow our instructions without delay.",
        "Transfer money immediately to avoid account suspension.",
        "Pay the verification amount to clear your name.",
        "Your money will be seized if you don't cooperate.",
        "Send the money immediately to avoid legal action.",
        "Share your OTP to verify your bank account.",
        "Provide your ATM PIN to complete verification.",
        "Your funds will be blocked unless you act now.",
        "You must pay a security deposit to close the case.",
        "Your account will be permanently blocked if payment is delayed.",
        "Transfer your savings for verification purposes.",
    ]
    for stmt in strong_scams:
        res = detect_scam(stmt)
        assert res["overall_assessment"] == "suspicious", f"Missed statement: {stmt}"

    # Isolated bank warnings alone must not inflate to High risk
    from app.risk_scoring.scorer import compute_risk_assessment
    for bank_warn in (
        "Your account has been flagged for suspicious transactions.",
        "Your KYC verification has failed.",
        "Your debit card will be deactivated.",
        "Your account balance is at risk.",
    ):
        res = detect_scam(bank_warn)
        score, level, _, summary, _, _ = compute_risk_assessment(
            res.get("_raw_detections", []), res["context_signals"]
        )
        assert level == "Low" and score < 30, f"Isolated bank warning inflated: {bank_warn}"
        assert "do not prove fraud" in summary.lower()

    # Isolated generic urgency C7 communicates uncertainty rather than false certainty
    assert detect_scam("You must complete this process immediately.")["overall_assessment"] == "uncertain"


def test_section4_negative_examples_and_reported_scams():
    for text in (
        "My brother works at a police station.",
        "The CBI published a report about the investigation.",
        "I received a police clearance certificate.",
        "My bank account was frozen because I entered the wrong password.",
        "I completed my KYC verification at the branch.",
        "I contacted customer care about my debit card.",
        "Do not transfer money to people claiming to be police officers.",
        "If someone threatens arrest over a phone call, verify independently.",
        "Contact your bank using its official number.",
        "A newspaper reported a digital arrest scam.",
        "We are studying how fraudsters impersonate bank employees.",
        "Imagine a caller threatening someone with arrest to obtain money.",
    ):
        res = detect_scam(text)
        assert res["overall_assessment"] == "normal", f"False positive on negative example: {text}"
        assert res["detected_threats"] == []

    # Reported scams must recognize third-person scam incident and surface 1930 safety guidance
    for rep in (
        "Someone called me pretending to be a CBI officer.",
        "Yesterday a fake bank employee asked for my OTP.",
        "A scammer threatened to freeze my account unless I transferred money.",
    ):
        res = detect_scam(rep)
        assert res["overall_assessment"] == "normal"
        assert res["conversation_context"]["is_reported_incident"] is True
        assert res["conversation_context"]["is_directed_at_recipient"] is False
        assert "1930" in res["recommended_action"]


def test_gradual_multi_message_approach_tracks_stages_and_escalates():
    from app.risk_scoring.scorer import compute_risk_assessment

    msg_only_stage1 = detect_scam("I am calling from the investigation department.")
    gradual_full = (
        "I am calling from the investigation department.\n"
        "Your Aadhaar is connected to a money laundering case.\n"
        "Do not tell your family.\n"
        "Transfer money immediately to avoid arrest."
    )
    full_res = detect_scam(gradual_full)
    assert full_res["overall_assessment"] == "suspicious"
    stages = set(full_res["conversation_context"]["approach_stages"])
    assert {"authority_establishment", "fear_creation", "isolation", "financial_pressure", "urgency"}.issubset(stages)

    s_full, lvl_full, _, _, _, _ = compute_risk_assessment(
        full_res.get("_raw_detections", []), full_res["context_signals"]
    )
    assert lvl_full == "High" and s_full >= 80
    assert msg_only_stage1["overall_assessment"] != "suspicious" or len(msg_only_stage1["conversation_context"]["approach_stages"]) < len(stages)
