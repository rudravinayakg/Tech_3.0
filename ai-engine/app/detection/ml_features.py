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
