"""Context-aware NLP analyzer that distinguishes scams from benign mentions."""

import re
from typing import Dict, List, Tuple
from app.detection.patterns import THREAT_CATEGORIES, CategorySpec
from app.preprocessing.text_cleaner import split_sentences

# Cues indicating the speaker is making a direct 1st-person claim or 2nd-person demand/threat
_DIRECT_COERCION_RE = re.compile(
    r"\b(?:i am|this is|we are|calling from|you must|you have to|you will|your account|your aadhaar|share your|transfer|pay|do not|don't|stay on|or you will|or else)\b",
    re.IGNORECASE,
)

# Cues indicating news, past-tense third-person reporting, or fictional/educational discussion
_REPORTING_CONTEXT_RE = re.compile(
    r"\b(?:yesterday|last week|last year|news|newspaper|article|movie|film|serial|report|journalist|robbery|thief|criminal|suspect was|police arrested a|police caught|police investigated)\b",
    re.IGNORECASE,
)

# Educational / anti-scam advice context
_EDUCATIONAL_CONTEXT_RE = re.compile(
    r"\b(?:beware of|scammers\s+(?:often|may|will)|never\s+share\s+(?:your\s+)?otp|how\s+to\s+spot|awareness|safety\s+tip|example\s+of\s+a\s+scam)\b",
    re.IGNORECASE,
)


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def analyze_context(text: str) -> Tuple[List[Dict], List[str]]:
    """
    Evaluate every sentence for coercive context vs. benign/reporting context.
    Returns (raw_detections, context_signals).
    """
    sentences = split_sentences(text)
    full_direct_hits = len(_DIRECT_COERCION_RE.findall(text))
    full_reporting_hits = len(_REPORTING_CONTEXT_RE.findall(text))
    full_educational_hits = len(_EDUCATIONAL_CONTEXT_RE.findall(text))

    context_signals: List[str] = []
    if full_direct_hits > 0:
        context_signals.append("Direct first/second-person imperative or threat phrasing detected.")
    if full_reporting_hits > 0 and full_direct_hits == 0:
        context_signals.append("Third-person past/news reporting context detected (risk dampened).")
    if full_educational_hits > 0:
        context_signals.append("Awareness/educational phrasing detected (risk dampened).")

    detections: List[Dict] = []

    for spec in THREAT_CATEGORIES:
        matched_phrases: List[str] = []
        direct_sentence_support = 0
        benign_sentence_only = 0

        for sentence in sentences:
            sent_matches: List[str] = []
            for pat in spec.patterns:
                for m in pat.finditer(sentence):
                    phrase = m.group(0).strip()
                    if phrase and phrase.lower() not in {p.lower() for p in sent_matches}:
                        sent_matches.append(phrase)

            if not sent_matches:
                continue

            matched_phrases.extend(
                p for p in sent_matches if p.lower() not in {x.lower() for x in matched_phrases}
            )
            has_direct = bool(_DIRECT_COERCION_RE.search(sentence)) or full_direct_hits >= 2
            has_reporting = bool(_REPORTING_CONTEXT_RE.search(sentence)) and not has_direct
            has_edu = bool(_EDUCATIONAL_CONTEXT_RE.search(sentence))

            if has_direct and not has_edu:
                direct_sentence_support += 1
            elif has_reporting or has_edu:
                benign_sentence_only += 1
            else:
                # Neutral sentence: count cautiously unless overall text is clearly benign reporting
                if full_reporting_hits > 0 and full_direct_hits == 0:
                    benign_sentence_only += 1
                else:
                    direct_sentence_support += 0.6

        if not matched_phrases:
            continue

        # Suppress or heavily damp categories that only appear in benign reporting/educational sentences
        if direct_sentence_support == 0 and benign_sentence_only > 0:
            if spec.requires_coercive_context:
                # Do not trigger scam detection on benign news like "The police arrested a criminal yesterday"
                continue
            confidence = 0.22
        else:
            base_conf = 0.58 + min(0.24, 0.10 * len(matched_phrases))
            if direct_sentence_support >= 1:
                base_conf += 0.12
            if full_educational_hits > 0:
                base_conf -= 0.35
            confidence = _clamp(round(base_conf, 2), 0.15, 0.98)

        detections.append(
            {
                "spec": spec,
                "confidence": confidence,
                "matchedPhrases": matched_phrases[:6],
            }
        )

    return detections, context_signals
