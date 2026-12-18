"""Fusion logic combining existing coercion risk score with FaceRiskScore."""

from dataclasses import dataclass
from typing import Any, Dict, List


@dataclass
class FusedRiskResult:
    final_risk_score: int
    base_coercion_score: int
    face_risk_score: int
    face_applied: bool
    should_trigger_fullscreen_warning: bool
    warning_reasons: List[str]


def fuse_risk_scores(
    base_coercion_score: int,
    face_risk_score: int,
    face_reasons: List[str],
    config: Dict[str, Any],
) -> FusedRiskResult:
    """
    Fuse FaceRiskScore into the coercion risk score with a small weight (~15-20%).
    CRITICAL SAFETY RULE:
    - FaceRiskScore MUST NOT trigger the full-screen warning alone.
    - It can ONLY raise the score when scam language is already detected.
    """
    fusion_cfg = config.get("fusion", {})
    weight = float(fusion_cfg.get("face_weight", 0.18))
    min_scam_score = int(fusion_cfg.get("min_scam_score_to_fuse", 30))
    alert_threshold = int(fusion_cfg.get("full_screen_alert_threshold", 65))

    base = max(0, min(100, int(base_coercion_score)))
    face = max(0, min(100, int(face_risk_score)))

    scam_language_detected = base >= min_scam_score
    if not scam_language_detected:
        return FusedRiskResult(
            final_risk_score=base,
            base_coercion_score=base,
            face_risk_score=face,
            face_applied=False,
            should_trigger_fullscreen_warning=False,
            warning_reasons=[],
        )

    boost = round(face * weight)
    final_score = min(100, base + boost)
    return FusedRiskResult(
        final_risk_score=final_score,
        base_coercion_score=base,
        face_risk_score=face,
        face_applied=boost > 0,
        should_trigger_fullscreen_warning=final_score >= alert_threshold,
        warning_reasons=list(face_reasons),
    )
