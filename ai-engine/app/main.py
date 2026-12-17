"""FastAPI entrypoint for Coercion Shield AI Service."""

import os
from typing import Optional
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.audio.transcriber import _detect_whisper_backend, transcribe_audio_bytes
from app.detection.context_analyzer import analyze_context
from app.models.schemas import AnalyzeTextRequest, AnalyzeTextResponse, TranscribeResponse
from app.preprocessing.text_cleaner import clean_text
from app.risk_scoring.scorer import SCORE_NOTE, compute_risk_assessment

load_dotenv()

app = FastAPI(
    title="Coercion Shield AI Service",
    description="Context-aware NLP & Speech-to-Text service for Digital Arrest & Coercion Detection",
    version="0.1.0",
)

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5000,http://localhost:5173").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/ai/health")
def health_check():
    backend = _detect_whisper_backend()
    return {
        "status": "ok",
        "engine": "coercion-shield-ai",
        "whisperAvailable": backend is not None,
        "transcriptionMode": backend or "fallback_mock",
    }


@app.post("/ai/analyze", response_model=AnalyzeTextResponse)
def analyze_text(payload: AnalyzeTextRequest):
    cleaned = clean_text(payload.text)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Input text cannot be empty.")

    raw_detections, context_signals = analyze_context(cleaned)
    risk_score, risk_level, is_coercion, summary, categories, actions = compute_risk_assessment(
        raw_detections, context_signals
    )

    return AnalyzeTextResponse(
        transcript=payload.text,
        normalizedText=cleaned,
        riskScore=risk_score,
        riskLevel=risk_level,
        isCoercionDetected=is_coercion,
        summary=summary,
        scoreNote=SCORE_NOTE,
        contextSignals=context_signals,
        detectedCategories=categories,
        recommendedActions=actions,
    )


@app.post("/ai/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(
    audio: UploadFile = File(...),
    fallback_text: Optional[str] = Form(default=None),
):
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    return transcribe_audio_bytes(
        file_bytes=content,
        filename=audio.filename,
        fallback_text=fallback_text,
    )
