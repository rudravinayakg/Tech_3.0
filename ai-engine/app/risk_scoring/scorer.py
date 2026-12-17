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

    for item in raw_detections:
        spec = item["spec"]
        conf = item["confidence"]
        category_keys.add(spec.category)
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
    has_demand_or_isolation = bool(category_keys & {"financial_demand", "credential_otp_request", "call_isolation_instruction", "social_isolation_instruction"})

    synergy_bonus = 0
    if has_authority and has_threat_or_urgency:
        synergy_bonus += 12
    if has_demand_or_isolation and (has_authority or has_threat_or_urgency):
        synergy_bonus += 14
    if len(category_keys) >= 4:
        synergy_bonus += 8

    # Damp score if educational context was flagged
    if any("educational phrasing" in s.lower() for s in context_signals):
        weighted_sum *= 0.45
        synergy_bonus = 0

    risk_score = max(0, min(100, int(round(weighted_sum + synergy_bonus))))

    if risk_score >= 65:
        risk_level: RiskLevel = "High"
        is_coercion = True
        summary = "WARNING: High-risk digital arrest or coercion pattern detected."
        actions = HIGH_RISK_ACTIONS
    elif risk_score >= 30:
        risk_level = "Medium"
        is_coercion = True
        summary = "Suspicious pressure or verification pattern detected. Verify independently."
        actions = MEDIUM_RISK_ACTIONS
    else:
        risk_level = "Low"
        is_coercion = False
        summary = "Low risk. Minor or ambiguous keywords detected without strong coercive intent."
        actions = DEFAULT_SAFE_ACTIONS

    # Sort detected categories by highest confidence first
    categories_out.sort(key=lambda c: c.confidence, reverse=True)
    return risk_score, risk_level, is_coercion, summary, categories_out, actions
