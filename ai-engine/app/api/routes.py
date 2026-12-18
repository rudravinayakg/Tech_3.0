"""FastAPI router exposing health, text scam detection, and audio transcription endpoints."""

from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from app.api.schemas import AnalyzeTextRequest, AnalyzeTextResponse, TranscribeResponse
from app.audio.transcriber import (
    TranscriptionUnavailableError,
    _detect_whisper_backend,
    transcribe_audio_bytes,
)
from app.detection.context_analyzer import analyze_context
from app.detection.detector import detect_scam
from app.preprocessing.text_cleaner import MAX_INPUT_CHARS, clean_text
from app.risk_scoring.scorer import SCORE_NOTE, compute_risk_assessment, fuse_face_risk

router = APIRouter(prefix="/ai", tags=["AI Detection Engine"])


@router.get("/health")
def health_check():
    backend = _detect_whisper_backend()
    return {
        "status": "ok",
        "engine": "coercion-shield-ai",
        "whisperAvailable": backend is not None,
        "transcriptionMode": backend or "fallback_mock",
    }


@router.post("/analyze", response_model=AnalyzeTextResponse)
def analyze_text(payload: AnalyzeTextRequest):
    cleaned = clean_text(payload.text)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Input text cannot be empty.")

    bounded_text = cleaned[:MAX_INPUT_CHARS]
    phase2_result = detect_scam(bounded_text)

    raw_detections = phase2_result.get("_raw_detections", [])
    context_signals = phase2_result["context_signals"]
    is_uncertain = phase2_result["overall_assessment"] == "uncertain"

    risk_score, risk_level, is_coercion, summary, categories, actions = compute_risk_assessment(
        raw_detections, context_signals
    )

    face_auth_meta = None
    if payload.faceRiskScore is not None or payload.emblemRiskScore is not None:
        combined_visual_score = max(payload.faceRiskScore or 0, payload.emblemRiskScore or 0)
        fused_score, fused_level, applied, reasons = fuse_face_risk(
            risk_score, combined_visual_score, payload.faceReasons
        )
        risk_score = fused_score
        risk_level = fused_level
        face_auth_meta = {
            "faceRiskScore": payload.faceRiskScore or 0,
            "emblemRiskScore": payload.emblemRiskScore or 0,
            "applied": applied,
            "reasons": reasons,
        }
        if applied and reasons:
            summary = f"{summary} Video/Face signals: {'; '.join(reasons)}"

    if is_uncertain:
        overall_compat = "ambiguous"
        summary = "Insufficient context to determine if this is a scam. Verify the sender independently."
    elif phase2_result["overall_assessment"] == "suspicious":
        overall_compat = "suspicious"
    else:
        overall_compat = "safe"

    return AnalyzeTextResponse(
        transcript=payload.text,
        normalizedText=bounded_text,
        riskScore=risk_score,
        riskLevel=risk_level,
        isCoercionDetected=is_coercion,
        overallAssessment=overall_compat,
        summary=summary,
        scoreNote=SCORE_NOTE,
        contextSignals=phase2_result["context_signals"],
        detectedCategories=categories,
        recommendedActions=actions,
        risk_score=risk_score,
        risk_level=risk_level.lower(),
        overall_assessment=phase2_result["overall_assessment"],
        detected_threats=phase2_result["detected_threats"],
        conversation_context=phase2_result["conversation_context"],
        explanation=phase2_result["explanation"],
        recommended_action=phase2_result["recommended_action"],
        recommendations=actions,
        nlp_prediction=phase2_result["nlp_prediction"],
        metadata=phase2_result["metadata"],
        faceAuthenticity=face_auth_meta,
    )


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(
    audio: UploadFile = File(...),
    fallback_text: Optional[str] = Form(default=None),
):
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    try:
        return transcribe_audio_bytes(
            file_bytes=content,
            filename=audio.filename,
            fallback_text=fallback_text,
        )
    except TranscriptionUnavailableError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
