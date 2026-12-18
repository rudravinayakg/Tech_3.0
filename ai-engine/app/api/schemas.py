"""Pydantic request and response schemas for the AI service."""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

RiskLevel = Literal["Low", "Medium", "High"]
SeverityLevel = Literal["low", "medium", "high"]
OverallAssessment = Literal["normal", "uncertain", "suspicious", "safe", "ambiguous"]


class AnalyzeTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=50000)
    source: str = Field(default="text_input", max_length=64)
    faceRiskScore: Optional[int] = Field(default=None, ge=0, le=100)
    emblemRiskScore: Optional[int] = Field(default=None, ge=0, le=100)
    faceReasons: List[str] = Field(default_factory=list)


class SentenceReference(BaseModel):
    sentence_index: int = Field(..., ge=1)
    sentence: str


class DetectedCategory(BaseModel):
    category: str
    label: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    severity: SeverityLevel
    matchedPhrases: List[str]
    explanation: str


class DetectedThreat(BaseModel):
    category: str
    internal_category: Optional[str] = None
    internal_categories: List[str] = Field(default_factory=list)
    label: Optional[str] = None
    evidence: str
    reason: str
    explanation: str = ""
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    rule_strength: Optional[float] = None
    sentence_references: List[SentenceReference] = Field(default_factory=list)


class ConversationContext(BaseModel):
    is_quoted: bool = False
    is_reported_incident: bool = False
    is_negated: bool = False
    is_directed_at_recipient: bool = False
    approach_stages: List[str] = Field(default_factory=list)


class AnalyzeTextResponse(BaseModel):
    # Backend-compatible fields (Member 2 integration)
    transcript: str
    normalizedText: str
    riskScore: int = Field(..., ge=0, le=100)
    riskLevel: RiskLevel
    isCoercionDetected: bool
    overallAssessment: Literal["safe", "ambiguous", "suspicious"] = "safe"
    summary: str
    scoreNote: str
    contextSignals: List[str]
    detectedCategories: List[DetectedCategory]
    recommendedActions: List[str]

    # Phase 2 hybrid detection fields
    risk_score: int = Field(default=0, ge=0, le=100)
    risk_level: Literal["low", "medium", "high"] = "low"
    overall_assessment: Literal["normal", "uncertain", "suspicious"] = "normal"
    detected_threats: List[DetectedThreat] = Field(default_factory=list)
    conversation_context: ConversationContext = Field(default_factory=ConversationContext)
    explanation: str = ""
    recommended_action: str = ""
    recommendations: List[str] = Field(default_factory=list)
    nlp_prediction: Dict[str, Any] = Field(default_factory=dict)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    faceAuthenticity: Optional[Dict[str, Any]] = None


class TranscribeResponse(BaseModel):
    transcript: str
    language: str
    mode: Literal["whisper", "client_transcript", "fallback_mock"]
    filename: Optional[str] = None
    sizeBytes: int = 0
    note: str
