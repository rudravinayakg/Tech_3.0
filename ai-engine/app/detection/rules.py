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
            r"\b(?:i am|this is|speaking from|calling from|we are(?: officers)? from)\b.{0,45}\b(?:police|cyber\s*crime|cybercrime|crime\s*branch|inspector|sub[\s-]*inspector|acp|dcp|ips|customs|trai|telecom\s*department|department\s+of\s+telecom|supreme\s*court|high\s*court|police\s*station)\b",
            r"\b(?:i am|this is)\s+(?:a\s+)?(?:police\s*officer|customs\s*officer|trai\s*officer)\b|\bdepartment\s+of\s+telecom\s+officer\s+speaking\b",
            r"\b(?:case\s+has\s+been\s+transferred\s+to\s+our\s+(?:police\s+)?department|police\s*headquarters|cyber\s*cell)\b",
            r"\b(?:police\s+complaint|fir)\s+(?:has\s+been|is)\s+(?:registered|filed|lodged)\s+against\s+(?:you|your\s+sim)\b",
            r"\b(?:cooperate\s+with\s+our\s+investigation|follow\s+our\s+instructions\s+until\s+(?:the\s+)?investigation\s+is\s+completed|cannot\s+contact\s+another\s+police\s+officer)\b",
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
            r"\b(?:cbi\s*(?:headquarters|officers?)|ed\s*(?:officers?|notice)|enforcement directorate|narcotics control bureau)\b",
            r"\b(?:under\s+investigation\s+by\s+(?:the\s+)?(?:cbi|ed|ncb|nia|enforcement directorate))\b",
            r"\b(?:cbi|ed|ncb)\s+(?:officer\s+)?(?:se\s+)?(?:bol\s+raha|bol\s+rahi)\b",
            r"\b(?:money\s*laundering(?:\s+case)?|hawala|terror\s*funding|aadhaar\s*(?:card|number)?\s*(?:has\s+been\s+)?(?:linked|misused)|aadhaar\s+parcel\s+issue|(?:illegal|drugs|international)\s*parcel(?:\s+case)?|drugs\s*parcel)\b",
            r"(?:प्रवर्तन\s+निदेशालय|संदिग्ध\s+लेनदेन|अवैध\s+पार्सल|सीबीआई\s+अधिकारी|मनी\s+लॉन्ड्रिंग)",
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
            r"\b(?:warrant\s+(?:has\s+been\s+)?issued\s+against\s+you|(?:to\s+avoid|or\s+face|without)\s+(?:arrest|detention|imprisonment|jail|court\s+detention)|court\s+detention\s+is\s+mandatory)\b",
            r"\byour\s+family\s+will\s+also\s+be\s+investigated\b",
            r"\b(?:arrest\s+ho\s+jaoge|jail\s+jana\s+padega)\b|डिजिटल\s+अरेस्ट",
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
            r"\b(?:rbi\s*verification|bank\s*verification|electronic\s+kyc\s+confirmation|kyc\s*(?:verification\s+has\s+failed|verification|suspended|expired|blocked|update)|(?:bank\s+|salary\s+)?account\s*(?:will\s+be|will|has\s+been|may\s+be|is)\s*(?:permanently\s+)?(?:frozen|blocked|suspended|suspend|seized|flagged))\b",
            r"\b(?:(?:debit|credit|atm)\s+card\s+(?:will|may)\s+be\s+(?:deactivated|blocked|suspended)|account\s+balance\s+is\s+at\s+(?:severe\s+)?risk)\b",
            r"\b(?:your\s+(?:bank\s+)?account\s+is\s+(?:involved\s+in\s+illegal\s+transactions|being\s+used\s+for\s+illegal\s+transactions|connected\s+to\s+(?:a\s+)?suspicious\s+(?:money\s+)?transfer|under\s+investigation)|suspicious\s*transaction(?:s)?\s+(?:on|for)\s+your\s+account)\b",
            r"\b(?:(?:your\s+)?(?:pan\s+(?:card\s+)?and\s+)?aadhaar\s*(?:card|number)?\s*(?:is|are|has\s+been|have)?\s*(?:linked|involved|found|connected|appeared)\s+(?:to|in)\s+(?:a\s+|an\s+)?(?:illegal\s+activit(?:y|ies)|criminal\s+(?:case|investigation)|money[\s-]*laundering\s+case|(?:international\s+)?parcel\s+case)|your\s+identity(?:\s+documents?)?\s+(?:has|have)\s+been\s+(?:used|found)\s+in\s+a\s+criminal\s+(?:case|investigation))\b",
            r"\b(?:verify\s+your\s+(?:bank\s*account|debit\s*card|credit\s*card|upi|identity)|complete\s+(?:this\s+)?(?:security\s+)?verification|transfer\s+(?:money|your\s+savings).{0,25}for\s+verification)\b",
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
            r"\b(?:share|send|tell|give|read|enter|provide|reply\s+with|need|require|forward|confirm|what\s+is)\b.{0,50}\b(?:otp|one\s*time\s*password|upi\s*pin|atm\s*pin|banking\s*pin|bank\s*pin|card\s*pin|cvv|password|mpin|net\s*banking|card\s*number|(?:debit|credit)\s+card\s+details|banking\s+(?:login\s+)?(?:credentials|details)|account\s+verification\s+codes?)\b",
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
            r"\b(?:transfer|transferring|send|sending|pay|paying|wire|remit|move)\b.{0,45}(?:₹\s*\d[\d,]*|\b(?:money|the\s+money|amount|verification\s+amount|clearance\s+bond|funds|savings|your\s+savings|rs\.?\s*\d*|\d[\d,]*|inr|rupees|dollars|lakh|thousand|fine|penalty|fee|bail|security\s*deposit)\b)|(?<!cheque\s)(?<!fixed\s)(?<!recurring\s)\bdeposit(?:ing)?\s+(?:money|funds|cash|the\s+amount|a\s+(?:fine|bail|clearance|verification|security)|₹\s*\d|rs\.?\s*\d|inr\s*\d)",
            r"\b(?:money|funds)\s+will\s+be\s+(?:seized|blocked|frozen)\b|\b(?:account\s+will\s+be\s+permanently\s+blocked\s+if\s+payment\s+is\s+delayed|borrow\s+funds.{0,45}pay\s+the\s+(?:clearance|verification|bail))\b",
            r"\b(?:safe\s*account|rbi\s*escrow|verification\s*account|court\s*deposit|clearance\s*fee|clearance\s*bond|transfer\s*money|security\s*deposit|verification\s*amount)\b",
            r"(?:\bpaise\s+(?:bhejo|transfer\s+(?:karo|nahi\s+kiye|nahi\s+kiya))|₹\s*\d[\d,]*.{0,35}\bbhejo)\b",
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
            r"\b(?:do\s*not|don'?t|never|must\s+not)\s*(?:hang\s*up(?:\s+(?:the|this)?\s*(?:call|line|phone))?|(?:disconnect|cut|end|leave)\s*(?:the|this)?\s*(?:call|video\s*call|line|zoom|skype|whatsapp|phone))\b",
            r"\b(?:if\s+you\s+(?:disconnect|hang\s*up|cut|end|leave)\s*(?:the|this)?\s*(?:call|video\s*call|line)|(?:stay|remain)\s+on\s+(?:(?:the|this)\s+)?(?:(?:whatsapp|zoom|skype)(?:\s+(?:call|video\s*call|line))?|(?:call|video\s*call|line))|keep\s+(?:your\s+)?(?:camera|video)\s+(?:on|open))\b",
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
            r"\b(?:do\s*not|don'?t|never|not\s+allowed\s+to)\s*(?:tell|inform|call|contact|talk\s+to|speak\s+to|discuss\s+(?:this(?:\s+investigation|\s+matter)?\s+)?with)\s*(?:anyone|anybody|(?:your\s+)?(?:family|spouse|wife|husband|parents|friends|relatives|lawyer|police))\b",
            r"\b(?:if\s+you\s+tell\s+anyone|cannot\s+contact\s+another\s+police\s+officer|nobody\s+outside\s+(?:should|must)\s+know)\b",
            r"\b(?:do\s*not|don'?t|never|cannot|can'?t|not\s+allowed\s+to)\s*(?:visit|go\s+to)\s+(?:the\s+|your\s+|ur\s+)?bank(?:\s+branch)?\b|\btell\s+bank\s+clerks\s+why\s+you\s+are\s+wiring\s+funds\b",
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
            r"\b(?:under\s+(?:digital|video|camera|24[\s-]*hour)\s+(?:surveillance|monitoring)|(?:you\s+are|your\s+every\s+action\s+is)\s+being\s+(?:recorded|monitored)(?:\s+(?:on\s+)?(?:video|camera))?)\b",
            r"\b(?:remain\s+visible\s+on\s+(?:the\s+)?(?:video\s+)?camera|keep\s+your\s+face\s+visible|keep\s+(?:your\s+)?(?:front\s+|web\s*)?camera\s+(?:on|open)|cannot\s+leave\s+(?:the|this)\s+video\s+call|do\s+not\s+leave\s+(?:the|this)\s+video\s+call)\b",
        ]),
        explanation="Text claims the recipient is under continuous video or behavioral surveillance (text-pattern detection only).",
    ),
    CategorySpec(
        category="psychological_coercion",
        canonical_category="psychological_pressure",
        label="Psychological Pressure & Fear Creation",
        base_weight=18,
        severity="medium",
        requires_coercive_context=True,
        patterns=_compile([
            r"\b(?:career\s+will\s+be\s+ruined|assets\s+will\s+be\s+seized|attach\s+your\s+property|property\s+attached|family\s+(?:is\s+|will\s+face\s+|will\s+be\s+)?(?:in\s+trouble|in\s+danger|serious\s+consequences|serious\s+legal\s+action|arrested)|(?:serious\s+)?legal\s+(?:action|consequences)|responsible\s+for\s+the\s+consequences|situation\s+will\s+become\s+worse|criminal\s+record|life\s+will\s+be\s+ruined|ruin\s+your\s+life|cooperate\s+or\s+face)\b",
            r"\b(?:if\s+you\s+(?:do\s*not|don'?t|refuse\s+to|fail\s+to)\s+(?:cooperate|obey)|(?:you\s+must\s+)?(?:obey|follow)\s+our\s+instructions|(?:no\s+one|nobody)\s+can\s+(?:save|help)\s+you(?:\s+except\s+us)?|you\s+have\s+no\s+other\s+option|you\s+are\s+a\s+suspect|you\s+are\s+under\s+investigation|wait\s+for\s+magistrate\s+call)\b",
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
            r"\b(?:verify|pay|transfer|send|share|act)\b.{0,25}\bnow\b",
            r"\b(?:turant|abhi(?:\s+ke\s+abhi)?|or\s+else|failing\s+which|without\s+delay)\b",
        ]),
        explanation="Creates artificial time pressure to prevent calm verification.",
    ),
    CategorySpec(
        category="upi_payment_fraud",
        canonical_category="upi_payment_fraud",
        label="UPI / QR Code / Collect Payment Fraud",
        base_weight=34,
        severity="high",
        requires_coercive_context=False,
        patterns=_compile([
            r"\b(?:scan\s+(?:this|the)\s+qr\s+code|qr\s+code\s+(?:to\s+receive|to\s+get|for\s+refund|for\s+cashback)|approve\s+(?:the\s+|this\s+)?(?:upi\s+)?collect\s+request|accept\s+(?:the\s+|this\s+)?collect\s+request|enter\s+(?:your\s+)?(?:upi\s+)?pin\s+(?:to\s+(?:receive|get|claim|verify)|for\s+(?:refund|cashback|credit)))\b",
            r"\b(?:phonepe|gpay|google\s*pay|paytm|bhim|upi)\b.{0,45}\b(?:collect\s+request|qr\s+code|refund|validation\s+transfer|verification\s+transfer|receive\s+money|screen\s*shar(?:e|ing)|anydesk|teamviewer|quicksupport)\b",
            r"\b(?:qr\s+code\s+scan\s+karo|upi\s+pin\s+(?:daalo|dalo|enter\s+karo)\s+(?:paise|refund)\s+(?:lene|milega|aayega)|collect\s+request\s+approve\s+karo)\b",
            r"(?:ओटीपी|यूपीआई\s*पिन|बैंक\s*पिन).{0,25}(?:बताएं|भेजें|डालें)",
        ]),
        explanation="Attempts UPI/QR-code/collect-request fraud or remote-access scam to siphon funds.",
    ),
]
