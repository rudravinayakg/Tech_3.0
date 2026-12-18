"""Hybrid conversation-level detector combining rules, context analysis, evidence, and local NLP signal."""

from typing import Any, Dict, List
from app.detection.context_analyzer import analyze_context
from app.detection.evidence_extractor import extract_sentence_evidence, format_threat_evidence
from app.detection.nlp_classifier import predict_nlp_signal
from app.detection.rules import CategorySpec, THREAT_CATEGORIES
from app.preprocessing.sentence_splitter import chunk_sentences, split_sentences
from app.preprocessing.text_cleaner import MAX_INPUT_CHARS, clean_text

_ML_BACKUP_SPEC = CategorySpec(
    category="ml_semantic_coercion",
    canonical_category="psychological_pressure",
    label="ML-Assisted Coercive Pattern",
    base_weight=24,
    severity="high",
    requires_coercive_context=True,
    patterns=[],
    explanation="Flagged by the local word+char+context NLP classifier based on coercion similarity despite non-standard phrasing.",
)


def _derive_approach_stages(raw_detections: List[Dict[str, Any]]) -> List[str]:
    """Map detected categories onto the 8 digital-arrest scam approach stages (Section 5 A-H)."""
    cats = {d["spec"].category for d in raw_detections}
    stages: List[str] = []
    if cats & {"police_govt_impersonation", "cbi_ed_authority_claim", "bank_verification_scam"}:
        stages.append("authority_establishment")
    if cats & {"arrest_imprisonment_threat", "bank_verification_scam", "psychological_coercion"}:
        stages.append("fear_creation")
    if cats & {"social_isolation_instruction", "call_isolation_instruction"}:
        stages.append("isolation")
    if cats & {"call_isolation_instruction", "psychological_coercion"}:
        stages.append("control")
    if "financial_demand" in cats:
        stages.append("financial_pressure")
    if "credential_otp_request" in cats:
        stages.append("credential_theft")
    if "urgency_intimidation" in cats:
        stages.append("urgency")
    if "video_surveillance_coercion" in cats:
        stages.append("surveillance_intimidation")
    return stages

RULE_STRENGTH_DISCLAIMER = (
    "Rule strength values (0.0-1.0) and local TF-IDF scores are decision-support signals, "
    "not scientifically calibrated fraud probabilities or legal determinations."
)


def _recommended_action_for(assessment: str, is_reported_incident: bool = False) -> str:
    if assessment == "suspicious":
        return "Do not transfer money or share banking credentials. Independently verify the caller."
    if assessment == "uncertain":
        return (
            "Context is insufficient to confirm whether this is legitimate or a scam. "
            "Verify the sender through an official website or trusted contact before acting."
        )
    if assessment == "invalid":
        return "Provide valid non-empty conversation text to analyze."
    if is_reported_incident:
        return (
            "Reported suspicious incident detected. Do not transfer money or share banking credentials; "
            "preserve call/message details and report via https://cybercrime.gov.in/ or helpline 1930."
        )
    return (
        "No active digital arrest or financial coercion indicators detected. "
        "Note: a normal result is not proof of safety—remain cautious with unsolicited callers."
    )


def _build_explanation(
    threats: List[Dict[str, Any]],
    assessment: str,
    context_signals: List[str],
) -> str:
    if assessment == "invalid":
        return "Input text is empty or invalid; provide conversation text to analyze."
    if assessment == "uncertain":
        return (
            "Insufficient context to confirm a scam. Generic urgency or verification phrasing appeared "
            "without an explicit authority claim, payment demand, or credential request."
        )
    if assessment == "normal":
        if any("reported suspicious incident" in s.lower() for s in context_signals):
            return (
                "Reported suspicious incident recognized: the text describes someone impersonating an "
                "authority or making threats/demands in third-person reported speech, not an active threat issued by the speaker."
            )
        if any(
            k in s.lower()
            for s in context_signals
            for k in ("quoted", "fictional", "reporting", "educational", "hypothetical", "negated", "benign personal")
        ):
            return (
                "No active coercion detected. Sensitive words appear within benign, negated, "
                "reported, quoted, hypothetical, fictional, or educational framing."
            )
        return "No authority impersonation, arrest threat, credential theft, or financial coercion patterns detected."

    if len(threats) >= 2:
        labels = ", ".join(t["label"] for t in threats[:4])
        return f"The conversation contains coordinated indicators of a digital arrest or coercion scam ({labels})."
    return f"Suspicious coercive indicator detected: {threats[0]['label']}."


def detect_rules_only(text: str) -> str:
    """
    Pure Layer A rule-only baseline (without context filtering or ML) used for evaluation comparison.
    Returns 'suspicious' if any rule matches (other than standalone urgency), else 'normal'.
    """
    cleaned = clean_text(text)
    if not cleaned:
        return "invalid"
    matched_categories = set()
    for spec in THREAT_CATEGORIES:
        if extract_sentence_evidence(cleaned, spec):
            matched_categories.add(spec.category)
    strong = matched_categories - {"urgency_intimidation"}
    return "suspicious" if strong else "normal"


def detect_scam(text: object) -> Dict[str, Any]:
    """
    Analyze conversation text using 3 hybrid layers (Rules + Context + Local TF-IDF NLP).
    Returns overall_assessment in {'suspicious', 'normal', 'uncertain', 'invalid'}.
    """
    if not isinstance(text, str):
        return {
            "overall_assessment": "invalid",
            "detected_threats": [],
            "conversation_context": {"is_quoted": False, "is_negated": False, "is_directed_at_recipient": False},
            "explanation": _build_explanation([], "invalid", []),
            "recommended_action": _recommended_action_for("invalid"),
            "context_signals": ["Input must be a string."],
            "nlp_prediction": {"available": False, "predicted_label": None, "probabilities": {}},
            "metadata": {"truncated": False, "sentence_count": 0, "chunk_count": 0, "disclaimer": RULE_STRENGTH_DISCLAIMER},
        }

    cleaned = clean_text(text)
    if not cleaned:
        return {
            "overall_assessment": "invalid",
            "detected_threats": [],
            "conversation_context": {"is_quoted": False, "is_negated": False, "is_directed_at_recipient": False},
            "explanation": _build_explanation([], "invalid", []),
            "recommended_action": _recommended_action_for("invalid"),
            "context_signals": ["Input text is empty after normalization."],
            "nlp_prediction": {"available": False, "predicted_label": None, "probabilities": {}},
            "metadata": {"truncated": False, "sentence_count": 0, "chunk_count": 0, "disclaimer": RULE_STRENGTH_DISCLAIMER},
        }

    truncated = False
    if len(cleaned) > MAX_INPUT_CHARS:
        cleaned = cleaned[:MAX_INPUT_CHARS]
        truncated = True

    sentences = split_sentences(cleaned)
    chunks = chunk_sentences(sentences)

    raw_detections, context_signals = analyze_context(cleaned)
    nlp_signal = predict_nlp_signal(cleaned)

    is_ambiguous = any("ambiguous or insufficient context" in s.lower() for s in context_signals)
    has_non_coercive_frame = any(
        k in s.lower()
        for s in context_signals
        for k in ("reporting", "quoted", "hypothetical", "fictional", "educational", "negated", "benign personal")
    )

    # Semantic ML backup: catch genuine unseen coercion phrasing missed by regex rules,
    # strictly gated against benign/reported/quoted/negated frames.
    if (
        not raw_detections
        and not has_non_coercive_frame
        and nlp_signal.get("available")
        and nlp_signal.get("predicted_label") == "suspicious"
    ):
        probs = nlp_signal.get("probabilities", {})
        p_susp = float(probs.get("suspicious", 0.0))
        p_norm = float(probs.get("normal", 0.0))
        strong_unambig = not is_ambiguous and p_susp >= 0.70 and (p_susp - p_norm) >= 0.28
        override_ambig = is_ambiguous and p_susp >= 0.78 and (p_susp - p_norm) >= 0.45
        if strong_unambig or override_ambig:
            raw_detections.append(
                {
                    "spec": _ML_BACKUP_SPEC,
                    "confidence": round(min(0.88, p_susp), 2),
                    "matchedPhrases": [sentences[0][:120] if sentences else cleaned[:120]],
                    "sentenceReferences": [{"sentence_index": 1, "sentence": sentences[0]}] if sentences else [],
                }
            )
            context_signals = list(context_signals) + [
                f"Improved NLP classifier identified suspicious coercion semantics (score {p_susp:.2f}) not matched by literal rules."
            ]

    detected_threats = format_threat_evidence(raw_detections)
    strong_threats = [t for t in detected_threats if t["category"] != "urgency_manipulation"]

    if is_ambiguous and not strong_threats:
        overall_assessment = "uncertain"
        detected_threats = []
        raw_detections = []
    elif detected_threats:
        overall_assessment = "suspicious"
    else:
        overall_assessment = "normal"

    is_quoted = any("quoted" in s.lower() for s in context_signals)
    is_reported_incident = any("reported suspicious incident" in s.lower() for s in context_signals)
    is_negated = any("negated" in s.lower() for s in context_signals)
    is_directed = any("direct first/second-person" in s.lower() for s in context_signals) and bool(detected_threats)
    approach_stages = _derive_approach_stages(raw_detections) if overall_assessment == "suspicious" else []
    conversation_context = {
        "is_quoted": is_quoted,
        "is_reported_incident": is_reported_incident,
        "is_negated": is_negated,
        "is_directed_at_recipient": is_directed,
        "approach_stages": approach_stages,
    }

    if nlp_signal.get("available") and nlp_signal.get("predicted_label") != overall_assessment:
        context_signals = list(context_signals) + [
            f"Contextual rules decided '{overall_assessment}' over raw TF-IDF signal '{nlp_signal.get('predicted_label')}'."
        ]

    return {
        "overall_assessment": overall_assessment,
        "detected_threats": detected_threats,
        "conversation_context": conversation_context,
        "explanation": _build_explanation(detected_threats, overall_assessment, context_signals),
        "recommended_action": _recommended_action_for(overall_assessment, is_reported_incident=is_reported_incident),
        "context_signals": context_signals,
        "nlp_prediction": nlp_signal,
        "_raw_detections": raw_detections,
        "metadata": {
            "truncated": truncated,
            "max_input_chars": MAX_INPUT_CHARS,
            "sentence_count": len(sentences),
            "chunk_count": len(chunks),
            "disclaimer": RULE_STRENGTH_DISCLAIMER,
        },
    }
