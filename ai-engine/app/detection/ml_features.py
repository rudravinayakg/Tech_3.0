"""Custom domain-aware linguistic feature extractor for the local TF-IDF + LogisticRegression classifier."""

import re
from typing import Iterable, List
import numpy as np
from scipy.sparse import csr_matrix
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion

_DIRECT_SECOND_PERSON = re.compile(
    r"\b(?:you must|you will|you are|your account|your bank account|your aadhaar|your pan|your identity|your debit card|your funds|your money|against you|share your|provide your|transfer|send the money|pay the|remain on|do not leave|follow our)\b",
    re.IGNORECASE,
)
_AUTHORITY_TERMS = re.compile(
    r"\b(?:cbi|enforcement directorate|\bed\b|police|cyber\s*crime|cybercrime|crime branch|rbi|ncb|magistrate|court|trai|sub-inspector|inspector|acp|dcp)\b",
    re.IGNORECASE,
)
_THREAT_FEAR_TERMS = re.compile(
    r"\b(?:arrest|jail|imprison|warrant|money laundering|criminal case|criminal investigation|illegal transactions?|frozen|blocked|suspended|deactivated|seized|legal action|legal consequences|monitored|nobody can help)\b",
    re.IGNORECASE,
)
_CREDENTIAL_DEMAND_TERMS = re.compile(
    r"\b(?:otp|atm\s*pin|upi\s*pin|mpin|cvv|password|banking details|login credentials|anydesk|teamviewer|screen share)\b",
    re.IGNORECASE,
)
_ISOLATION_CONTROL_TERMS = re.compile(
    r"\b(?:do not tell|don't tell|not allowed to discuss|if you tell anyone|do not disconnect|disconnect this call|remain on the call|must not leave|cannot contact|kisi ko mat batana|call mat katna|stay alone|keep camera)\b",
    re.IGNORECASE,
)
_PROTECTIVE_NEGATION_TERMS = re.compile(
    r"\b(?:never share your|do not transfer money|not transfer money|not pay any fine|verify independently|official number|wrong password|at the branch|customer care|did not ask|paise mat bhejo|paise bhejo nahi|otp mat batana)\b",
    re.IGNORECASE,
)
_BENIGN_PERSONAL_TERMS = re.compile(
    r"(?:\b(?:paid|transfer|transferred|sent)\b.{0,40}\b(?:landlord|friend|sister|brother|father|mother|parents|uncle|for lunch|college fees|train ticket|restaurant bill|electricity)\b|\b(?:father|mother|brother|sister|friend|bank)\s+(?:transferred|sent)\b.{0,30}\bto my\b|\bbank sent me an otp\b)",
    re.IGNORECASE,
)
_REPORTING_EDU_NEWS_TERMS = re.compile(
    r"\b(?:yesterday|last week|newspaper|published a report|clearance certificate|works at a police station|studying|imagine|for example|suppose|movie|tv serial|scammers often|how fraudsters|pretending to be|scammer threatened|fake bank employee asked|friend told me|he said|article|claiming to be from|blocked the number|teacher|workshop)\b",
    re.IGNORECASE,
)
_URGENCY_TERMS = re.compile(
    r"\b(?:immediately|right now|within \d+ minutes?|without delay|if payment is delayed|act now|turant|abhi ke abhi|final warning)\b",
    re.IGNORECASE,
)
_HINGLISH_MARKERS = re.compile(
    r"\b(?:se bol raha|bol raha hoon|turant|bhejo|batao|ho jaoge|jana padega|mat batana|mat katna|kisi ko|apna|paisa|paise)\b",
    re.IGNORECASE,
)


class ContextFeatureExtractor(BaseEstimator, TransformerMixin):
    """Extract compact, interpretable linguistic context features without hardcoding dataset labels."""

    def fit(self, X: Iterable[str], y=None):
        return self

    def transform(self, X: Iterable[str]) -> csr_matrix:
        rows: List[List[float]] = []
        for raw in X:
            text = str(raw or "")
            has_neg_or_prot = 1.0 if _PROTECTIVE_NEGATION_TERMS.search(text) else 0.0
            has_benign_pers = 1.0 if _BENIGN_PERSONAL_TERMS.search(text) else 0.0
            has_report_edu = 1.0 if _REPORTING_EDU_NEWS_TERMS.search(text) else 0.0
            non_coercive = 1.0 if (has_neg_or_prot or has_benign_pers or has_report_edu) else 0.0

            direct_hits = float(len(_DIRECT_SECOND_PERSON.findall(text)))
            auth_hits = float(len(_AUTHORITY_TERMS.findall(text)))
            threat_hits = float(len(_THREAT_FEAR_TERMS.findall(text)))
            cred_hits = float(len(_CREDENTIAL_DEMAND_TERMS.findall(text)))
            iso_hits = float(len(_ISOLATION_CONTROL_TERMS.findall(text)))
            urg_hits = float(len(_URGENCY_TERMS.findall(text)))
            hin_hits = float(len(_HINGLISH_MARKERS.findall(text)))
            has_rupee = 1.0 if ("₹" in text or re.search(r"\brs\.?\s*\d", text, re.I)) else 0.0

            rows.append([
                min(direct_hits, 4.0) / 4.0,
                min(auth_hits, 3.0) / 3.0,
                min(threat_hits, 4.0) / 4.0,
                1.0 if cred_hits > 0 and not has_neg_or_prot else 0.0,
                min(iso_hits, 3.0) / 3.0,
                min(urg_hits, 3.0) / 3.0,
                1.0 if hin_hits > 0 else 0.0,
                has_rupee if not has_benign_pers else 0.0,
                has_neg_or_prot,
                has_benign_pers,
                has_report_edu,
                non_coercive,
                1.0 if (direct_hits > 0 and (auth_hits > 0 or threat_hits > 0 or cred_hits > 0 or iso_hits > 0) and not non_coercive) else 0.0,
            ])
        return csr_matrix(np.asarray(rows, dtype=np.float64))


def build_v2_feature_union() -> FeatureUnion:
    """Build combined word n-gram, char_wb n-gram, and linguistic context features."""
    return FeatureUnion(
        transformer_list=[
            (
                "word_tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 3),
                    sublinear_tf=True,
                    min_df=1,
                    max_features=12000,
                ),
            ),
            (
                "char_tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    sublinear_tf=True,
                    min_df=2,
                    max_features=12000,
                ),
            ),
            ("context_features", ContextFeatureExtractor()),
        ],
        transformer_weights={
            "word_tfidf": 1.0,
            "char_tfidf": 0.75,
            "context_features": 1.25,
        },
    )


class ContextFeatureExtractorV3(BaseEstimator, TransformerMixin):
    """
    Expanded 20-signal domain & linguistic context feature extractor for v3.

    Captures authority claims, arrest/warrant intimidation, UPI/QR/collect/screen-share
    cues, secrecy/isolation/surveillance commands, urgency pressure, and counter-signals
    (negation, protective advice, educational/fictional/reporting framing, benign personal
    transfers/OTPs) cleanly without overfitting to individual synthetic IDs.
    """

    _PATTERNS_V3 = [
        # 0: Authority claim (English + Hinglish + Hindi/Kannada cues)
        re.compile(r"\b(?:cbi|enforcement directorate|rbi|cyber\s*crime|cyber\s*police|police|inspector|customs|trai|court|magistrate|bank\s+(?:manager|officer|fraud\s+(?:team|desk|cell)))\b|सीबीआई|पुलिस|बैंक\s*अधिकारी", re.I),
        # 1: Arrest / FIR / warrant / illegal parcel threat
        re.compile(r"\b(?:digital\s+arrest|arrested|warrant|fir\s+(?:filed|registered)|money\s+laundering|contraband|illegal\s+parcel|narcotics|jail|imprisonment|seized|giraftari)\b", re.I),
        # 2: Direct financial / escrow / clearance payment demand
        re.compile(r"\b(?:transfer|send|pay|deposit|wire|move)\b.{0,40}\b(?:money|funds|amount|escrow|verification\s+(?:account|bond|fee)|bail|penalty|fine|rs\.?|inr|₹|rupees)\b|\b(?:paise\s+(?:bhejo|transfer)|verification\s+amount)\b", re.I),
        # 3: UPI QR / collect / remote access / credential request
        re.compile(r"\b(?:qr\s+code|collect\s+request|upi\s+pin|atm\s+pin|cvv|anydesk|teamviewer|quicksupport|screen\s*shar|tell\s+me\s+the\s+otp|share\s+(?:your\s+)?(?:otp|pin|password|banking\s+details))\b", re.I),
        # 4: Isolation / secrecy / call retention / camera surveillance
        re.compile(r"\b(?:do\s*not|don'?t)\s+(?:disconnect|hang\s+up|cut\s+the\s+call|tell|inform|contact|leave\s+(?:the\s+)?(?:call|video))\b|\b(?:keep\s+(?:your\s+)?camera\s+on|being\s+recorded|being\s+monitored|stay\s+on\s+(?:this\s+)?(?:video\s+)?call|mat\s+batana|mat\s+katna|yaargu\s+helbedi)\b", re.I),
        # 5: Artificial urgency / ultimatum
        re.compile(r"\b(?:immediately|within\s+\d+\s*(?:min|mins|minutes|hours)|right\s+now|last\s+chance|final\s+(?:warning|notice)|without\s+delay|turant|abhi)\b", re.I),
        # 6: Account freeze / KYC block / card deactivation scare
        re.compile(r"\b(?:account\s+(?:will\s+be\s+)?(?:frozen|blocked|suspended|deactivated)|kyc\s+(?:failed|blocked|suspended)|debit\s+card\s+will\s+be\s+deactivated)\b", re.I),
        # 7: Negated demand / protective advice counter-signal
        re.compile(r"\b(?:never\s+(?:share|pay|transfer|scan|enter|install|approve)|do\s*not\s+(?:share|transfer|pay|approve)|reject\s+any.{0,20}collect|mat\s+(?:bhejo|batana|dalo)|helbedi|madbedi|न\s+बताएं|नहीं\s+कहते)\b", re.I),
        # 8: Reporting / news / past event framing counter-signal
        re.compile(r"\b(?:yesterday|last\s+week|newspaper|according\s+to|my\s+(?:friend|uncle|dad|brother)\s+told|reported\s+a|blocked\s+the\s+number|police\s+clearance|file\s+a\s+complaint|lost\s+wallet|moot\s+court|akhbar|padha)\b", re.I),
        # 9: Educational / cyber-awareness / training / helpline framing counter-signal
        re.compile(r"\b(?:digital\s+arrest\s+scams?\s+(?:rely|use)|how\s+(?:fraudsters|scammers)|seminar|workshop|quiz\s+question|training|awareness|bulletin|handbook|helpline\s+1930|dial\s+(?:national\s+helpline\s+)?1930|cybercrime\.gov\.in)\b", re.I),
        # 10: Fictional / quoted dialogue counter-signal
        re.compile(r"\b(?:movie|thriller|novel|chapter\s+\w+|short\s+film|rehearsal|theater\s+club|podcast|audiobook|villain|the\s+caller\s+(?:said|shouted)|is\s+this\s+(?:a\s+)?scam\s*\?)\b", re.I),
        # 11: Benign personal transfer / everyday bank branch / delivery OTP counter-signal
        re.compile(r"\b(?:for\s+(?:dinner|grocery|groceries|rent|medicines|cab\s+fare|college)|to\s+my\s+(?:friend|landlord|mom|dad|sister|brother|savings\s+account)|branch\s+(?:manager|counter|form)|visited\s+my\s+.{0,15}branch|delivery\s+partner|delivery\s+code|order\s+handed\s+over|refund\s+of\s+.{0,15}credited)\b", re.I),
        # 12: Direct 2nd-person coercive imperative cue
        re.compile(r"\b(?:you\s+(?:will\s+be|are\s+under|must)|your\s+(?:aadhaar|pan|bank\s+account|account|every\s+action|family)|tell\s+me\s+the|obey\s+our|aapke?\s+(?:account|aadhaar)|ninna)\b", re.I),
        # 13: Currency / numeric amount presence
        re.compile(r"(?:₹|rs\.?|inr)\s*\d[\d,]*|\d[\d,]*\s*(?:rupees|inr)\b", re.I),
        # 14: Ambiguous desk / generic pending status without explicit demand
        re.compile(r"\b(?:verification\s+(?:status\s+is\s+)?pending|compliance\s+check\s+incomplete|routine\s+review|during\s+working\s+hours|desk\s+closes|at\s+your\s+convenience|reference\s+(?:code|number)|pending\s+dikha\s+raha)\b", re.I),
    ]

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        rows = []
        for text in X:
            s = str(text or "")
            counts = [float(len(p.findall(s))) for p in self._PATTERNS_V3]
            n_chars = float(len(s))
            n_words = float(len(s.split()))
            n_lines = float(max(1, s.count("\n") + 1))
            n_exclam = float(s.count("!"))
            n_quest = float(s.count("?"))
            # Coercion minus protective balance score (bounded linear feature)
            threat_sum = counts[0] + counts[1] + counts[2] + counts[3] + counts[4] + counts[5] + counts[6]
            safe_sum = counts[7] + counts[8] + counts[9] + counts[10] + counts[11]
            rows.append(
                counts
                + [
                    min(n_chars / 250.0, 4.0),
                    min(n_words / 45.0, 4.0),
                    min(n_lines / 5.0, 2.0),
                    min(n_exclam, 3.0),
                    min(n_quest, 3.0),
                    threat_sum - 1.2 * safe_sum,
                ]
            )
        return np.asarray(rows, dtype=np.float64)


def build_v3_feature_union() -> FeatureUnion:
    """Build v3 word+char TF-IDF + 21-dim ContextFeatureExtractorV3 feature pipeline."""
    return FeatureUnion(
        transformer_list=[
            (
                "word_tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 3),
                    sublinear_tf=True,
                    min_df=2,
                    max_features=20000,
                ),
            ),
            (
                "char_tfidf",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    sublinear_tf=True,
                    min_df=3,
                    max_features=20000,
                ),
            ),
            ("context_features", ContextFeatureExtractorV3()),
        ],
        transformer_weights={
            "word_tfidf": 1.0,
            "char_tfidf": 0.85,
            "context_features": 1.15,
        },
    )
