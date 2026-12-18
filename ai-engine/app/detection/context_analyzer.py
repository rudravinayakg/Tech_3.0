"""Context-aware NLP analyzer evaluating speaker/target roles, negation, quoting, reporting, fiction, and ambiguity."""

import re
from typing import Dict, List, Tuple
from app.detection.evidence_extractor import extract_sentence_evidence
from app.detection.rules import THREAT_CATEGORIES
from app.preprocessing.sentence_splitter import chunk_sentences, split_sentences

# Direct 1st-person claims or 2nd-person coercive commands/threats directed at the recipient
_DIRECT_COERCION_RE = re.compile(
    r"\b(?:i am|this is|we are|calling from|you must|you have to|you will|u will|you are|you cannot|your account|your bank account|your aadhaar|your pan|your identity|your funds|your money|your debit card|your every action|against you|share|tell me|give me|read out|provide|enter|what is|transfer|send|pay|deposit|wire|move|complete (?:this )?(?:verification|process)|do not|don't|never|stay on|remain on|obey|follow our|act before|act now|nobody can|or you will|or u will|or else|unless you|if you disconnect|if you tell|if you refuse|se bol raha|bol raha hoon|turant|abhi ke abhi|bhejo|batao|mat batana|mat katna|ho jaoge|jana padega)\b",
    re.IGNORECASE,
)

# Negated financial/credential instructions or Hinglish protective advice
_NEGATED_DEMAND_RE = re.compile(
    r"(?:\b(?:do\s*not|don'?t|never|not\s+to|refuse\s+to|avoid|reject)\s+(?:any\s+|an\s+|unverified\s+)?(?:to\s+)?(?:transfer|send|pay|deposit|wire|share|give|tell|provide|enter|disclose|scan|approve|accept|install)\b.{0,55}\b(?:money|funds|amount|fine|fee|otp|pin|atm\s*pin|upi\s*pin|password|cvv|credentials|details|police|officers?|people|qr\s*code|collect\s*requests?|anydesk|teamviewer|quicksupport)\b|\bdid\s+it\s+ask\s+for\s+any\s+otp.{0,35}anydesk\b|\b(?:did\s+not|didn'?t|never)\s+(?:ask\s+for|demand|request|take|need)\s+(?:any\s+)?(?:money|funds|otp|pin|password|cvv|credentials|fees?)\b|\b(?:paise\s+bhejo\s+nahi|paise\s+mat\s+bhejo|otp\s+mat\s+batana|otp\s+ya\s+upi\s+pin\s+mat\s+batana|collect\s+request.{0,25}accept\s+madbedi|otp\s+athva\s+upi\s+pin\s+yaargu\s+helbedi)\b|ओटीपी\s+या\s+(?:बैंक\s+)?पिन\s+न\s+बताएं)",
    re.IGNORECASE,
)

_PROTECTIVE_ADVICE_RE = re.compile(
    r"\b(?:hang\s+up\b.{0,25}\bif\s+(?:someone|anyone)\s+(?:threatens|asks)|if\s+(?:a\s+caller|someone|anyone)\s+threatens.{0,60}\b(?:hang\s+up|dial\s+1930|report|verify\s+independently)|contact\s+your\s+bank\s+using\s+its\s+official\s+number|never\s+pay\s+any\s+fine|disconnect\s+the\s+call\s+and\s+contact\s+your\s+bank|pehle\s+bank\s+se\s+confirm|call\s+karke\s+confirm\s+karo|turant\s+phone\s+kaat\s+dena|call\s+cut\s+madi\s+family|1930\s+par\s+call\s+karo|helpline\s+1930|cybercrime\.gov\.in)\b",
    re.IGNORECASE,
)

# Third-person past reporting or ordinary personal statements
_REPORTING_CONTEXT_RE = re.compile(
    r"\b(?:yesterday|last week|last year|news|newspaper|journalist|according to|read an article|published a report|robbery|highway theft|thief|arrested a criminal|arrested a suspect|two suspects|suspect was|suspects were|adjourned|hearing|studying criminal law|works at a police station|police clearance certificate|going to the police station to file a complaint|visited the bank branch|completed my kyc verification at the branch|contacted customer care about my (?:debit|credit) card|entered the wrong password|asked\s+my\s+(?:father|mother|uncle|brother|sister|friend)\s+to|received a (?:suspicious )?message claiming to be from)\b",
    re.IGNORECASE,
)

# Benign personal OTP mentions (user received their own login/password-reset OTP)
_BENIGN_OTP_RE = re.compile(
    r"\b(?:bank\s+sent\s+me\s+an\s+otp|did\s+(?:the\s+)?bank\s+send\s+(?:you\s+|an\s+)?otp|received\s+an\s+otp\s+from\s+my\s+bank|for\s+logging\s+into\s+my\s+account|for\s+your\s+net\s+banking\s+login|when\s+i\s+reset\s+my\s+net\s+banking\s+password\s+myself)\b",
    re.IGNORECASE,
)

# Benign personal transfers to or from known family/friends
_BENIGN_PERSONAL_TRANSFER_RE = re.compile(
    r"(?:\b(?:i\s+(?:will|am\s+going\s+to|'ll)\s+(?:transfer|send|pay)|i\s+am\s+(?:transferring|sending|paying)|i\s+(?:transferred|sent|paid))\b.{0,45}\bto\s+my\s+(?:friend|sister|brother|mother|father|mom|dad|parents|wife|husband|son|daughter|uncle|aunt|cousin|landlord)\b|\b(?:can\s+you\s+)?send\s+me\s+(?:₹?\d[\d,]*|rs\.?\s*\d[\d,]*)\s+on\s+upi.{0,45}\b(?:pharmacy\s+medicines|groceries|dinner|lunch|rent)\b|\breceived\s+your\s+cheque\s+deposit\s+of\s+(?:₹?\d[\d,]*|rs\.?\s*\d[\d,]*)\b|\bmy\s+(?:father|mother|brother|sister|friend|uncle|parents)\s+(?:transferred|sent|paid)\s+(?:money|₹?\d[\d,]*|rs\.?\s*\d[\d,]*)\s+to\s+my\s+(?:bank\s+)?account\b|\bpaid\s+₹?\d[\d,]*\s+to\s+her\s+landlord\b)",
    re.IGNORECASE,
)

# Quoted / second-hand narrative about what happened to someone else
_QUOTED_SPEECH_RE = re.compile(
    r"(?:\b(?:my\s+(?:friend|colleague|neighbour|neighbor|uncle|father|brother)\s+(?:told\s+me|called\s+me|received\s+a\s+call)|called\s+me.{0,20}\bsaying|caller\s+told\s+(?:him|her|them)|told\s+me\s+(?:that\s+)?(?:someone|the\s+caller)|someone\s+(?:texted\s+him|forwarded\s+me).{0,30}\b(?:saying|claiming)|received\s+a\s+(?:call|message|text)\s+(?:saying|claiming)|victim\s+shared\s+that|fraudster\s+wrote|when\s+my\s+(?:uncle|father|friend)\s+answered|quoted)\b|\b(?:the\s+(?:caller|scammer|fraudster)|he|she|they)\s+(?:said|shouted|threatened|demanded)\s*[,:'\"]|\bis\s+this\s+(?:a\s+scam|fake)\s*\?|\bshould\s+we\s+report\s+this\b)",
    re.IGNORECASE,
)

# Reported third-person scam incident (user describing a suspicious call/attempt they received)
_REPORTED_SCAM_INCIDENT_RE = re.compile(
    r"(?:\b(?:someone|a\s+caller|caller|they)\s+(?:called|messaged|texted)\s+(?:me|my\s+\w+)\s+(?:pretending|claiming)\b|\bpretending\s+to\s+be\s+(?:a\s+)?(?:police|cbi|ed|cyber\s*crime|bank|government)\b|\b(?:a\s+)?(?:fake\s+(?:bank\s+employee|police(?:\s+officer)?|cbi(?:\s+officer)?|ed(?:\s+officer)?|officer)|scammer|fraudster|imposter)\s+(?:asked|demanded|told|called|threatened|tried)\b|\bthreatened\s+to\s+(?:arrest|freeze|block)\s+(?:me|my\s+\w+|him|her|them|us)\b|\b(?:asked|told|forced)\s+me\s+(?:for\s+(?:my\s+)?(?:otp|pin)|to\s+(?:transfer|send|pay)\s+(?:money|funds|₹?\d+))\b)",
    re.IGNORECASE,
)

# Hypothetical examples
_HYPOTHETICAL_CONTEXT_RE = re.compile(
    r"\b(?:a\s+(?:scammer|fraudster)\s+(?:might|may|could|would)\s+say|for\s+example\s*,|imagine\s+(?:if|a\s+caller)|suppose\s+a\s+(?:scammer|fraudster)|what\s+if\s+someone)\b",
    re.IGNORECASE,
)

# Fictional / movie / TV serial framing
_FICTIONAL_CONTEXT_RE = re.compile(
    r"\b(?:in\s+(?:that|this)\s+(?:thriller\s+)?movie|in\s+the\s+tv\s+serial|movie\s+scene|web\s*series|tv\s*serial|episode|villain|character|fictional|novel)\b",
    re.IGNORECASE,
)

# Educational / anti-scam awareness discussions
_EDUCATIONAL_CONTEXT_RE = re.compile(
    r"\b(?:digital\s+arrest\s+scams?\s+(?:use|rely|depend)|beware\s+of|scammers\s+(?:often|may|will)|explained\s+how\s+scammers|studying\s+how\s+(?:fraudsters|scammers)|seminar|real\s+officers\s+never|cyber\s+safety\s+workshops|cybercrime\s+awareness|cyber\s+awareness|security\s+(?:quiz|training|bulletin)|employee\s+handbook|phishing\s+simulation|safety\s+(?:tip|awareness|talk)|how\s+to\s+(?:spot|identify)|teaching\s+people\s+how\s+to\s+identify|awareness\s+(?:tip|guide|class)|example\s+of\s+(?:a\s+)?(?:[\w\s]{0,25})?scam|digital\s+arrest\s+(?:sab\s+fake|andre\s+fake)|never\s+ask\s+citizens|never\s+request\s+anydesk)\b",
    re.IGNORECASE,
)

# Generic ambiguous cues that lack sufficient context on their own
_AMBIGUOUS_CUE_RE = re.compile(
    r"\b(?:verify\s+your\s+details|verify\s+your\s+identity|account\s+verification\s+(?:is\s+pending|status)|complete\s+this\s+process|update\s+your\s+profile|bank\s+profile\s+update|pending\s+verification|urgently|urgent:|account\s+issue|call\s+me\s+back|call\s+our\s+(?:desk|helpline(?:\s+desk)?)|please\s+respond|held\s+at\s+customs|shipment(?:\s+reference)?|contact\s+(?:our\s+desk|this\s+office)|for\s+clearance|final\s+reminder|important\s+legal\s+document)\b",
    re.IGNORECASE,
)


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def analyze_context(text: str) -> Tuple[List[Dict], List[str]]:
    """
    Evaluate sentences for direct coercion vs. negation, reporting, quoting,
    hypotheticals, fiction, educational advice, or ambiguous context.
    Returns (raw_detections, context_signals).
    """
    sentences = split_sentences(text)
    chunks = chunk_sentences(sentences)

    context_signals: List[str] = []
    seen_signals = set()

    def _add_signal(msg: str) -> None:
        if msg not in seen_signals:
            seen_signals.add(msg)
            context_signals.append(msg)

    category_data: Dict[str, Dict] = {}
    sentence_idx = 0

    for chunk in chunks:
        for sentence in chunk:
            sentence_idx += 1
            has_negated_demand = bool(_NEGATED_DEMAND_RE.search(sentence))
            has_protective_advice = bool(_PROTECTIVE_ADVICE_RE.search(sentence))
            has_benign_otp = bool(_BENIGN_OTP_RE.search(sentence))
            has_benign_transfer = bool(_BENIGN_PERSONAL_TRANSFER_RE.search(sentence))
            has_reporting = bool(_REPORTING_CONTEXT_RE.search(sentence))
            has_reported_incident = bool(_REPORTED_SCAM_INCIDENT_RE.search(sentence))
            has_quoted = bool(_QUOTED_SPEECH_RE.search(sentence)) or has_reported_incident
            has_hypothetical = bool(_HYPOTHETICAL_CONTEXT_RE.search(sentence))
            has_fictional = bool(_FICTIONAL_CONTEXT_RE.search(sentence))
            has_educational = bool(_EDUCATIONAL_CONTEXT_RE.search(sentence))
            has_direct = bool(_DIRECT_COERCION_RE.search(sentence))

            if has_negated_demand or has_protective_advice:
                _add_signal("Negated payment/credential instruction or protective advice detected.")
            if has_benign_otp:
                _add_signal("Benign personal OTP receipt mention detected.")
            if has_benign_transfer:
                _add_signal("Benign personal transfer with a known contact detected.")
            if has_reporting:
                _add_signal("Third-person or past-tense reporting context detected (risk dampened).")
            if has_quoted:
                _add_signal("Quoted or second-hand reported speech detected.")
            if has_reported_incident:
                _add_signal("Reported suspicious incident described (caller impersonation or coercion reported in third person, not an active threat issued by the speaker).")
            if has_hypothetical:
                _add_signal("Hypothetical example framing detected (risk dampened).")
            if has_fictional:
                _add_signal("Fictional movie/TV framing detected (risk dampened).")
            if has_educational:
                _add_signal("Educational/anti-scam awareness framing detected (risk dampened).")

            sentence_non_coercive = (
                has_quoted
                or has_hypothetical
                or has_fictional
                or has_educational
                or has_protective_advice
            )

            for spec in THREAT_CATEGORIES:
                if has_negated_demand and spec.category in ("financial_demand", "credential_otp_request", "upi_payment_fraud", "urgency_intimidation"):
                    continue
                if has_benign_otp and spec.category == "credential_otp_request":
                    continue
                if has_benign_transfer and spec.category in ("financial_demand", "upi_payment_fraud"):
                    continue

                sent_matches = extract_sentence_evidence(sentence, spec)
                if not sent_matches:
                    continue

                entry = category_data.setdefault(
                    spec.category,
                    {
                        "spec": spec,
                        "matched_phrases": [],
                        "sentence_refs": {},
                        "direct_support": 0.0,
                        "non_coercive_hits": 0,
                    },
                )
                for p in sent_matches:
                    if p.lower() not in {x.lower() for x in entry["matched_phrases"]}:
                        entry["matched_phrases"].append(p)
                entry["sentence_refs"][sentence_idx] = sentence

                if sentence_non_coercive or has_reporting:
                    entry["non_coercive_hits"] += 1
                elif has_direct:
                    entry["direct_support"] += 1.0
                    _add_signal("Direct first/second-person imperative or threat phrasing detected.")
                else:
                    entry["direct_support"] += 0.6

    detections: List[Dict] = []
    for entry in category_data.values():
        spec = entry["spec"]
        phrases = entry["matched_phrases"]
        if entry["direct_support"] == 0 and entry["non_coercive_hits"] > 0:
            continue

        base_conf = 0.60 + min(0.24, 0.10 * len(phrases))
        if entry["direct_support"] >= 1.0:
            base_conf += 0.12
        confidence = _clamp(round(base_conf, 2), 0.15, 0.98)
        refs = [
            {"sentence_index": idx, "sentence": text_val}
            for idx, text_val in sorted(entry["sentence_refs"].items())
        ]
        detections.append(
            {
                "spec": spec,
                "confidence": confidence,
                "matchedPhrases": phrases[:6],
                "sentenceReferences": refs,
            }
        )

    canonical_set = {d["spec"].canonical_category for d in detections}
    if len(canonical_set) >= 2:
        _add_signal(f"Coordinated multi-signal coercion detected across {len(canonical_set)} threat dimensions.")

    strong_cats = {
        d["spec"].category
        for d in detections
        if d["spec"].category != "urgency_intimidation"
    }
    has_non_coercive_frame = any(
        k in s.lower()
        for s in context_signals
        for k in ("reporting", "quoted", "hypothetical", "fictional", "educational", "negated", "benign personal")
    )
    if not strong_cats and not has_non_coercive_frame:
        if _AMBIGUOUS_CUE_RE.search(text) or (
            len(detections) == 1 and detections[0]["spec"].category == "urgency_intimidation"
        ):
            _add_signal("Ambiguous or insufficient context detected (no explicit authority threat, credential request, or payment demand).")

    return detections, context_signals
