"""NLP text preprocessing and sentence segmentation utilities."""

import re
from typing import List


_WHITESPACE_RE = re.compile(r"\s+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")


def clean_text(raw_text: str) -> str:
    """Normalize whitespace and strip control characters while preserving punctuation."""
    if not raw_text:
        return ""
    cleaned = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = re.sub(r"[^\S\n]+", " ", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    return cleaned


def split_sentences(text: str) -> List[str]:
    """Split text into non-empty sentences/clauses for contextual analysis."""
    if not text:
        return []
    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(text) if p and p.strip()]
    return parts if parts else [text.strip()]
