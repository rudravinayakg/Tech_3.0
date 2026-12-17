"""Threat category definitions and contextual linguistic patterns."""

from dataclasses import dataclass
from typing import List, Pattern
import re


@dataclass(frozen=True)
class CategorySpec:
    category: str
    label: str
    base_weight: int
    severity: str
    requires_coercive_context: bool
    patterns: List[Pattern[str]]
    explanation: str


def _compile(items: List[str]) -> List[Pattern[str]]:
    return [re.compile(p, re.IGNORECASE) for p in items]


THREAT_CATEGORIES: List[CategorySpec] = [
    CategorySpec(
        category="police_govt_impersonation",
        label="Fake Police / Government Authority",
        base_weight=24,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:i am|this is|speaking from|calling from|we are from)\b.{0,35}\b(?:police|cyber\s*crime|crime\s*branch|inspector|sub[\s-]*inspector|acp|dcp|ips|customs|trai|telecom\s*department|supreme\s*court|high\s*court)\b",
            r"\b(?:police\s*officer|police\s*headquarters|cyber\s*cell|police\s*station|customs\s*officer|trai\s*officer)\b",
        ]),
        explanation="Speaker claims or implies law-enforcement or government authority to intimidate the listener.",
    ),
    CategorySpec(
        category="cbi_ed_authority_claim",
        label="Fake CBI / ED / NCB Authority Claim",
        base_weight=28,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:cbi|central bureau of investigation|enforcement directorate|ed\s*officer|ed\s*notice|ncb|narcotics control bureau|nia)\b",
            r"\b(?:money\s*laundering|hawala|terror\s*funding|aadhaar\s*(?:linked|misused)|illegal\s*parcel|drugs\s*parcel)\b",
        ]),
        explanation="References federal investigative agencies (CBI/ED/NCB) or fabricated money-laundering/parcel allegations common in digital arrest scams.",
    ),
    CategorySpec(
        category="arrest_imprisonment_threat",
        label="Threat of Arrest or Imprisonment",
        base_weight=26,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:you\s+(?:will|are\s+going\s+to|shall)\s+be\s+(?:arrested|detained|jailed|imprisoned))\b",
            r"\b(?:digital\s*arrest|house\s*arrest|under\s*arrest|arrest\s*warrant|non[\s-]*bailable\s*warrant|send\s*you\s*to\s*jail|put\s*you\s*behind\s*bars)\b",
            r"\b(?:warrant\s+(?:has\s+been\s+)?issued\s+against\s+you)\b",
        ]),
        explanation="Explicitly threatens arrest, a warrant, or imprisonment directed at the victim.",
    ),
    CategorySpec(
        category="bank_verification_scam",
        label="Fake Bank / KYC Verification Request",
        base_weight=20,
        severity="medium",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:rbi\s*verification|bank\s*verification|kyc\s*(?:suspended|expired|blocked|update)|account\s*(?:will\s+be|has\s+been)\s*(?:frozen|blocked|suspended|seized))\b",
            r"\b(?:verify\s+your\s+(?:bank\s*account|debit\s*card|credit\s*card|upi)|suspicious\s*transaction\s+on\s+your\s+account)\b",
        ]),
        explanation="Uses fabricated account-freeze or KYC/RBI verification claims to induce compliance.",
    ),
    CategorySpec(
        category="credential_otp_request",
        label="Request for OTP / PIN / Banking Credentials",
        base_weight=30,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:share|send|tell|give|read|enter|provide)\b.{0,30}\b(?:otp|one\s*time\s*password|upi\s*pin|atm\s*pin|cvv|password|mpin|net\s*banking|card\s*number)\b",
            r"\b(?:anydesk|teamviewer|quicksupport|screen\s*share|remote\s*access)\b",
        ]),
        explanation="Requests sensitive authentication credentials (OTP, PIN, CVV) or remote screen-sharing.",
    ),
    CategorySpec(
        category="financial_demand",
        label="Financial Transfer / Escrow Demand",
        base_weight=28,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:transfer|send|pay|deposit|wire|remit)\b.{0,35}\b(?:money|amount|funds|rs\.?|inr|rupees|dollars|lakh|thousand|fine|penalty|fee|bail|security\s*deposit)\b",
            r"\b(?:safe\s*account|rbi\s*escrow|verification\s*account|court\s*deposit|clearance\s*fee|transfer\s*money)\b",
        ]),
        explanation="Demands transferring money, paying a fake fine, or depositing funds into a 'verification/safe' account.",
    ),
    CategorySpec(
        category="call_isolation_instruction",
        label="Instruction Not to Disconnect Call",
        base_weight=22,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:do\s*not|don'?t|never)\s*(?:disconnect|hang\s*up|cut|end|leave)\s*(?:the|this)?\s*(?:call|video\s*call|line|zoom|skype|whatsapp)\b",
            r"\b(?:stay\s+on\s+(?:the\s+)?(?:call|video\s*call|line)|keep\s+(?:your\s+)?(?:camera|video)\s+on)\b",
        ]),
        explanation="Pressures the victim to stay continuously on a voice or video call, a signature tactic of digital arrest scams.",
    ),
    CategorySpec(
        category="social_isolation_instruction",
        label="Instruction Not to Contact Family / Others",
        base_weight=22,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:do\s*not|don'?t|never)\s*(?:tell|inform|call|contact|talk\s+to|discuss\s+with)\s*(?:anyone|anybody|your\s*family|parents|friends|relatives|lawyer|police)\b",
            r"\b(?:keep\s+this\s+(?:secret|confidential)|stay\s+alone|lock\s+(?:the\s+)?door)\b",
        ]),
        explanation="Attempts to isolate the victim from family or trusted advisors so the scam cannot be verified.",
    ),
    CategorySpec(
        category="psychological_coercion",
        label="Psychological Pressure & Fear Creation",
        base_weight=18,
        severity="medium",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:career\s+will\s+be\s+ruined|assets\s+will\s+be\s+seized|property\s+attached|family\s+(?:is\s+)?in\s+(?:trouble|danger)|criminal\s+record|ruin\s+your\s+life|cooperate\s+or\s+face)\b",
            r"\b(?:if\s+you\s+(?:do\s*not|don'?t)\s+cooperate|no\s+one\s+can\s+save\s+you|you\s+are\s+a\s+suspect)\b",
        ]),
        explanation="Uses fear, intimidation, or threats of reputational/family harm to force compliance.",
    ),
    CategorySpec(
        category="urgency_intimidation",
        label="Urgency & Time-Pressure Intimidation",
        base_weight=16,
        severity="medium",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:within\s+\d+\s*(?:minutes?|hours?|seconds?)|immediately|right\s+now|at\s+once|last\s+warning|final\s+(?:warning|chance|notice)|before\s+it\s+is\s+too\s+late)\b",
            r"\b(?:or\s+else|failing\s+which|without\s+delay)\b",
        ]),
        explanation="Creates artificial time pressure to prevent the victim from thinking calmly or verifying claims.",
    ),
]
