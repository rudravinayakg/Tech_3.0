"""Pydantic request and response schemas for the AI service."""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


RiskLevel = Literal["Low", "Medium", "High"]
SeverityLevel = Literal["low", "medium", "high"]


class AnalyzeTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=20000)
    source: str = Field(default="text_input")


class DetectedCategory(BaseModel):
    category: str
    label: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    severity: SeverityLevel
    matchedPhrases: List[str]
    explanation: str


class AnalyzeTextResponse(BaseModel):
    transcript: str
    normalizedText: str
    riskScore: int = Field(..., ge=0, le=100)
    riskLevel: RiskLevel
    isCoercionDetected: bool
    summary: str
    scoreNote: str
    contextSignals: List[str]
    detectedCategories: List[DetectedCategory]
    recommendedActions: List[str]


class TranscribeResponse(BaseModel):
    transcript: str
    language: str
    mode: Literal["whisper", "client_transcript", "fallback_mock"]
    filename: Optional[str] = None
    sizeBytes: int = 0
    note: str
