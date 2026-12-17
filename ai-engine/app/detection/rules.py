"""Explainable rule specifications covering all digital arrest and coercion threat categories."""

from dataclasses import dataclass
from typing import List, Pattern
import re


@dataclass(frozen=True)
class CategorySpec:
    category: str
    canonical_category: str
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
        canonical_category="authority_impersonation",
        label="Fake Police / Government Authority",
        base_weight=24,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:i am|this is|speaking from|calling from|we are(?: officers)? from)\b.{0,45}\b(?:police|cyber\s*crime|cybercrime|crime\s*branch|inspector|sub[\s-]*inspector|acp|dcp|ips|customs|trai|telecom\s*department|supreme\s*court|high\s*court|police\s*station)\b",
            r"\b(?:i am|this is)\s+(?:a\s+)?(?:police\s*officer|customs\s*officer|trai\s*officer)\b",
            r"\b(?:case\s+has\s+been\s+transferred\s+to\s+our\s+(?:police\s+)?department|police\s*headquarters|cyber\s*cell)\b",
            r"\b(?:police|cyber\s*crime|crime\s*branch)\s+se\s+(?:bol\s+raha|bol\s+rahi)\b",
        ]),
        explanation="The speaker claims or implies law-enforcement or government authority to intimidate the recipient.",
    ),
    CategorySpec(
        category="cbi_ed_authority_claim",
        canonical_category="authority_impersonation",
        label="Fake CBI / ED / NCB Authority Claim",
        base_weight=28,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:i am|this is|we are|calling from|officers?\s+from|officer\s+from)\b.{0,45}\b(?:cbi|central bureau of investigation|enforcement directorate|ed|ncb|narcotics control bureau|nia)\b",
            r"\b(?:cbi\s*(?:headquarters|officer)|ed\s*(?:officer|notice)|enforcement directorate|narcotics control bureau)\b",
            r"\b(?:cbi|ed|ncb)\s+(?:officer\s+)?(?:se\s+)?(?:bol\s+raha|bol\s+rahi)\b",
            r"\b(?:money\s*laundering|hawala|terror\s*funding|aadhaar\s*(?:linked|misused)|illegal\s*parcel|drugs\s*parcel)\b",
        ]),
        explanation="The speaker impersonates federal investigative agencies (CBI/ED/NCB) or alleges fabricated money-laundering/parcel crimes.",
    ),
    CategorySpec(
        category="arrest_imprisonment_threat",
        canonical_category="arrest_threat",
        label="Threat of Arrest or Imprisonment",
        base_weight=26,
        severity="high",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:(?:you|u)\s+(?:will|are\s+going\s+to|shall)\s+be\s+(?:arrested|detained|jailed|imprisoned|sent\s+to\s+(?:jail|prison))|(?:we|i|police|officers?)\s+(?:will|are\s+going\s+to|shall)\s+(?:arrest|detain|jail)\s+(?:you|u))\b",
            r"\b(?:we\s+will\s+send\s+(?:the\s+)?police|police\s+will\s+come)\s+to\s+your\s+(?:house|home|address)\b",
            r"\b(?:digital\s*arrest|house\s*arrest|under\s*(?:digital\s+)?arrest|arrest\s*warrant|non[\s-]*bailable\s*warrant|send\s*you\s*to\s*jail|put\s*you\s*behind\s*bars)\b",
            r"\b(?:warrant\s+(?:has\s+been\s+)?issued\s+against\s+you|(?:to\s+avoid|or\s+face)\s+(?:arrest|detention|imprisonment|jail|court\s+detention))\b",
            r"\byour\s+family\s+will\s+also\s+be\s+investigated\b",
            r"\b(?:arrest\s+ho\s+jaoge|jail\s+jana\s+padega)\b",
        ]),
        explanation="The recipient (or their family) is explicitly threatened with arrest, a warrant, detention, or imprisonment.",
    ),
    CategorySpec(
        category="bank_verification_scam",
        canonical_category="fake_bank_verification",
        label="Fake Bank / KYC Verification Request",
        base_weight=20,
        severity="medium",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:rbi\s*verification|bank\s*verification|kyc\s*(?:verification|suspended|expired|blocked|update)|account\s*(?:will\s+be|has\s+been|is)\s*(?:frozen|blocked|suspended|seized|flagged))\b",
            r"\b(?:your\s+(?:bank\s+)?account\s+is\s+(?:involved\s+in\s+illegal\s+transactions|under\s+investigation)|suspicious\s*transaction\s+on\s+your\s+account)\b",
            r"\b(?:(?:your\s+)?(?:pan\s+and\s+)?aadhaar\s+(?:is|are|has\s+been)\s+(?:linked|involved)\s+(?:to|in)\s+(?:a\s+)?(?:illegal\s+activit(?:y|ies)|criminal\s+(?:case|investigation))|your\s+identity\s+has\s+been\s+used\s+in\s+a\s+criminal\s+case)\b",
            r"\b(?:verify\s+your\s+(?:bank\s*account|debit\s*card|credit\s*card|upi)|complete\s+(?:this\s+)?(?:security\s+)?verification|transfer\s+(?:money|your\s+savings).{0,25}for\s+verification)\b",
        ]),
        explanation="Uses fabricated account-block/flagging, Aadhaar/identity misuse, or bank/RBI verification claims to induce compliance.",
    ),
    CategorySpec(
        category="credential_otp_request",
        canonical_category="otp_credential_fraud",
        label="Request for OTP / PIN / Banking Credentials",
        base_weight=30,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:share|send|tell|give|read|enter|provide|need|require|forward|confirm|what\s+is)\b.{0,45}\b(?:otp|one\s*time\s*password|upi\s*pin|atm\s*pin|banking\s*pin|bank\s*pin|card\s*pin|cvv|password|mpin|net\s*banking|card\s*number|(?:debit|credit)\s+card\s+details|banking\s+login\s+credentials|account\s+verification\s+codes?)\b",
            r"\b(?:apna\s+)?(?:otp|upi\s*pin|atm\s*pin|pin)\b.{0,30}\b(?:batao|bhejo|share\s+karo)\b",
            r"\b(?:anydesk|teamviewer|quicksupport|screen\s*share|remote\s*access)\b",
        ]),
        explanation="Requests sensitive authentication credentials (OTP, PIN, password, card details) or remote screen-sharing.",
    ),
    CategorySpec(
        category="financial_demand",
        canonical_category="money_demand",
        label="Financial Transfer / Escrow Demand",
        base_weight=28,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:transfer|transferring|send|sending|pay|paying|deposit|depositing|wire|remit|move)\b.{0,45}(?:₹\s*\d[\d,]*|\b(?:money|amount|verification\s+amount|funds|savings|rs\.?\s*\d*|\d[\d,]*|inr|rupees|dollars|lakh|thousand|fine|penalty|fee|bail|security\s*deposit)\b)",
            r"\b(?:safe\s*account|rbi\s*escrow|verification\s*account|court\s*deposit|clearance\s*fee|transfer\s*money)\b",
            r"(?:\bpaise\s+(?:bhejo|transfer\s+karo)|₹\s*\d[\d,]*\s+bhejo)\b",
        ]),
        explanation="Demands transferring money, paying a fake fine/deposit, or moving savings into a 'verification/safe' account.",
    ),
    CategorySpec(
        category="call_isolation_instruction",
        canonical_category="isolation",
        label="Instruction Not to Disconnect Call",
        base_weight=22,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:do\s*not|don'?t|never)\s*(?:hang\s*up(?:\s+(?:the|this)?\s*(?:call|line|phone))?|(?:disconnect|cut|end|leave)\s*(?:the|this)?\s*(?:call|video\s*call|line|zoom|skype|whatsapp|phone))\b",
            r"\b(?:if\s+you\s+(?:disconnect|hang\s*up|cut|end|leave)\s*(?:the|this)?\s*(?:call|video\s*call|line)|stay\s+on\s+(?:(?:the|this)\s+)?(?:whatsapp\s+|zoom\s+|skype\s+)?(?:call|video\s*call|line)|keep\s+(?:your\s+)?(?:camera|video)\s+on)\b",
            r"\bcall\s+mat\s+katna\b",
        ]),
        explanation="Pressures the recipient to stay continuously on a voice or video call to maintain control.",
    ),
    CategorySpec(
        category="social_isolation_instruction",
        canonical_category="isolation",
        label="Instruction Not to Contact Family / Others",
        base_weight=22,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:do\s*not|don'?t|never)\s*(?:tell|inform|call|contact|talk\s+to|discuss\s+this\s+with|discuss\s+with)\s*(?:anyone|anybody|(?:your\s+)?(?:family|spouse|parents|friends|relatives|lawyer|police))\b",
            r"\b(?:do\s*not|don'?t|never|cannot|can'?t|not\s+allowed\s+to)\s*(?:visit|go\s+to)\s+(?:the\s+)?bank\b",
            r"\b(?:keep\s+(?:this(?:\s+investigation|\s+matter)?)\s+(?:strictly\s+)?(?:secret|confidential)|stay\s+alone|lock\s+(?:the|your\s+room)?\s*door)\b",
            r"\bkisi\s+ko\s+mat\s+batana\b",
        ]),
        explanation="Attempts to isolate the recipient from family, friends, bank branches, or legal help so the scam cannot be verified.",
    ),
    CategorySpec(
        category="video_surveillance_coercion",
        canonical_category="video_surveillance_coercion",
        label="Video-Call Coercion & Surveillance Claim",
        base_weight=22,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:under\s+(?:digital|video|camera|24[\s-]*hour)\s+(?:surveillance|monitoring)|you\s+are\s+being\s+(?:recorded|monitored)\s+(?:on\s+)?(?:video|camera))\b",
            r"\b(?:remain\s+visible\s+on\s+(?:the\s+)?(?:video\s+)?camera|keep\s+your\s+face\s+visible|cannot\s+leave\s+(?:the|this)\s+video\s+call|do\s+not\s+leave\s+(?:the|this)\s+video\s+call)\b",
        ]),
        explanation="Text claims the recipient is under continuous video surveillance or must remain visible on camera (text-pattern detection only).",
    ),
    CategorySpec(
        category="psychological_coercion",
        canonical_category="psychological_pressure",
        label="Psychological Pressure & Fear Creation",
        base_weight=18,
        severity="medium",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:career\s+will\s+be\s+ruined|assets\s+will\s+be\s+seized|attach\s+your\s+property|property\s+attached|family\s+(?:is\s+|will\s+face\s+|will\s+be\s+)?(?:in\s+trouble|in\s+danger|serious\s+consequences|serious\s+legal\s+action|arrested)|serious\s+legal\s+action|criminal\s+record|life\s+will\s+be\s+ruined|ruin\s+your\s+life|cooperate\s+or\s+face)\b",
            r"\b(?:if\s+you\s+(?:do\s*not|don'?t|refuse\s+to|fail\s+to)\s+(?:cooperate|obey)|(?:you\s+must\s+)?obey\s+our\s+instructions|no\s+one\s+can\s+save\s+you|you\s+have\s+no\s+other\s+option|you\s+are\s+a\s+suspect|you\s+are\s+under\s+investigation)\b",
        ]),
        explanation="Uses fear, intimidation, helplessness, or threats of family/legal consequences to force obedience.",
    ),
    CategorySpec(
        category="urgency_intimidation",
        canonical_category="urgency_manipulation",
        label="Urgency & Time-Pressure Intimidation",
        base_weight=16,
        severity="medium",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:within\s+(?:\d+|one|two|three|five|ten|fifteen|twenty|thirty)\s*(?:minutes?|hours?|seconds?)|immediately|immediate\s+(?:inquiry|action|payment|verification|compliance)|right\s+now|at\s+once|do\s+not\s+delay|last\s+(?:warning|chance)|final\s+(?:warning|chance|notice)|before\s+(?:it\s+is\s+too\s+late|the\s+deadline))\b",
            r"\b(?:verify|pay|transfer|send|share)\b.{0,25}\bnow\b",
            r"\b(?:turant|abhi(?:\s+ke\s+abhi)?|or\s+else|failing\s+which|without\s+delay)\b",
        ]),
        explanation="Creates artificial time pressure to prevent calm verification.",
    ),
]
