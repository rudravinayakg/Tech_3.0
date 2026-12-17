"""NLP text preprocessing and sentence segmentation utilities."""

import re
from typing import List


_MULTI_SPACE_RE = re.compile(r"[^\S\n]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{2,}")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")


def clean_text(raw_text: str) -> str:
    """Normalize whitespace and strip control characters while preserving newlines and punctuation."""
    if not raw_text:
        return ""
    cleaned = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned)
    cleaned = "\n".join(line.strip() for line in cleaned.split("\n"))
    cleaned = _MULTI_NEWLINE_RE.sub("\n", cleaned).strip()
    return cleaned


def split_sentences(text: str) -> List[str]:
    """Split text into non-empty sentences/clauses for contextual analysis."""
    if not text:
        return []
    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(text) if p and p.strip()]
    return parts if parts else [text.strip()]
