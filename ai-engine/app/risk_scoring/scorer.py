"""Heuristic risk scoring engine separate from detection confidence."""

from typing import Dict, List, Tuple
from app.models.schemas import DetectedCategory, RiskLevel

DEFAULT_SAFE_ACTIONS = [
    "No immediate coercion patterns detected.",
    "Stay cautious with unsolicited callers requesting money or personal details.",
]

HIGH_RISK_ACTIONS = [
    "Do not transfer money.",
    "Do not share OTP or banking details.",
    "Independently verify the caller.",
    "Contact a trusted person.",
]

MEDIUM_RISK_ACTIONS = [
    "Pause and verify the sender through an official helpline or bank branch.",
    "Do not share OTPs, PINs, or remote screen access.",
    "Consult a trusted family member before taking any action.",
]

SCORE_NOTE = (
    "Overall Risk Score (0-100) is a heuristic severity indicator combining threat categories "
    "and coercive context. It is distinct from per-category Detection Confidence (0.0-1.0) and is "
    "not a calibrated statistical probability of fraud."
)


def compute_risk_assessment(
    raw_detections: List[Dict],
    context_signals: List[str],
) -> Tuple[int, RiskLevel, bool, str, List[DetectedCategory], List[str]]:
    """Compute overall heuristic risk score, level, categories, and recommended actions."""
    if not raw_detections:
        if any("reported suspicious incident" in s.lower() for s in context_signals):
            return (
                15,
                "Low",
                False,
                "Reported suspicious incident recognized (third-person report, not an active threat issued by the speaker). If targeted, preserve evidence and report via 1930.",
                [],
                [
                    "Do not transfer money or share OTP/banking details with the reported caller.",
                    "Preserve call logs and message screenshots.",
                    "Report suspicious impersonation attempts at https://cybercrime.gov.in/ or helpline 1930.",
                ],
            )
        if any("ambiguous or insufficient context" in s.lower() for s in context_signals):
            return (
                22,
                "Low",
                False,
                "Uncertain / insufficient context: generic verification or urgency phrasing without explicit fraud demands. Verify independently.",
                [],
                [
                    "Context is insufficient to confirm fraud or safety.",
                    "Verify the request independently via official app, website, or branch before acting.",
                ],
            )
        return (
            5,
            "Low",
            False,
            "No digital arrest, impersonation, or financial coercion patterns detected.",
            [],
            DEFAULT_SAFE_ACTIONS,
        )

    categories_out: List[DetectedCategory] = []
    weighted_sum = 0.0
    category_keys = set()
    has_high_severity_category = False

    for item in raw_detections:
        spec = item["spec"]
        conf = item["confidence"]
        category_keys.add(spec.category)
        if spec.severity == "high":
            has_high_severity_category = True
        weighted_sum += spec.base_weight * conf
        categories_out.append(
            DetectedCategory(
                category=spec.category,
                label=spec.label,
                confidence=conf,
                severity=spec.severity,
                matchedPhrases=item["matchedPhrases"],
                explanation=spec.explanation,
            )
        )

    # Compound coercion synergy bonus (e.g., Authority + Threat + Demand/Isolation)
    has_authority = bool(category_keys & {"police_govt_impersonation", "cbi_ed_authority_claim", "bank_verification_scam"})
    has_threat_or_urgency = bool(category_keys & {"arrest_imprisonment_threat", "psychological_coercion", "urgency_intimidation"})
    has_demand_or_isolation = bool(category_keys & {"financial_demand", "credential_otp_request", "upi_payment_fraud", "call_isolation_instruction", "social_isolation_instruction", "video_surveillance_coercion"})

    synergy_bonus = 0
    if has_authority and has_threat_or_urgency:
        synergy_bonus += 12
    if has_demand_or_isolation and (has_authority or has_threat_or_urgency):
        synergy_bonus += 14
    if len(category_keys) >= 4:
        synergy_bonus += 8

    # Damp score if educational context was flagged
    is_educational = any("educational" in s.lower() for s in context_signals)
    if is_educational:
        weighted_sum *= 0.45
        synergy_bonus = 0

    risk_score = int(round(weighted_sum + synergy_bonus))
    # Ensure a single confirmed high-severity threat or direct coercion/isolation pattern is at least Medium (>= 32)
    has_non_financial_coercion = bool(category_keys & {"psychological_coercion", "social_isolation_instruction", "call_isolation_instruction", "video_surveillance_coercion"})
    if has_high_severity_category and not is_educational:
        risk_score = max(35, risk_score)
    elif has_non_financial_coercion and not is_educational:
        risk_score = max(32, risk_score)
    risk_score = max(0, min(100, risk_score))

    categories_out.sort(key=lambda c: c.confidence, reverse=True)
    top_labels = ", ".join(c.label for c in categories_out[:3])

    if risk_score >= 70:
        risk_level: RiskLevel = "High"
        is_coercion = True
        summary = f"WARNING: High-risk coercion detected ({top_labels})."
        actions = HIGH_RISK_ACTIONS
    elif risk_score >= 30:
        risk_level = "Medium"
        is_coercion = True
        summary = f"Suspicious signal detected ({top_labels}). Verify independently."
        actions = MEDIUM_RISK_ACTIONS
    elif category_keys == {"bank_verification_scam"}:
        risk_level = "Low"
        is_coercion = False
        summary = (
            "Bank/KYC alert cue detected without credential or payment demand. "
            "Bank warnings alone do not prove fraud—check directly in your official bank app or branch."
        )
        actions = MEDIUM_RISK_ACTIONS
    else:
        risk_level = "Low"
        is_coercion = False
        summary = "Low risk. Minor or ambiguous cues detected without strong coercive intent."
        actions = DEFAULT_SAFE_ACTIONS

    return risk_score, risk_level, is_coercion, summary, categories_out, actions


def fuse_face_risk(
    base_risk_score: int,
    face_risk_score: int,
    face_reasons: List[str],
    weight: float = 0.18,
    min_scam_score: int = 30,
) -> Tuple[int, RiskLevel, bool, List[str]]:
    """
    Fuse on-device FaceRiskScore (0-100) into base coercion risk score with a small weight (~18%).
    Never triggers a warning alone; only raises the score when scam language is already detected.
    """
    base = max(0, min(100, int(base_risk_score)))
    face = max(0, min(100, int(face_risk_score)))
    if base < min_scam_score:
        level: RiskLevel = "Low"
        return base, level, False, []

    fused = min(100, base + round(face * weight))
    level = "High" if fused >= 70 else "Medium" if fused >= 30 else "Low"
    return fused, level, True, list(face_reasons)
