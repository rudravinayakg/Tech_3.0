"""NLP text preprocessing utilities preserving punctuation, quotes, and line breaks."""

import re
from app.preprocessing.sentence_splitter import split_sentences

MAX_INPUT_CHARS = 20000

_MULTI_SPACE_RE = re.compile(r"[^\S\n]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{2,}")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(raw_text: str) -> str:
    """
    Normalize whitespace and strip non-printable control characters
    without losing quotes, currency symbols, or newline boundaries.
    """
    if not raw_text:
        return ""
    cleaned = _CONTROL_CHARS_RE.sub("", raw_text)
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned)
    cleaned = "\n".join(line.strip() for line in cleaned.split("\n"))
    cleaned = _MULTI_NEWLINE_RE.sub("\n", cleaned).strip()
    return cleaned


__all__ = ["MAX_INPUT_CHARS", "clean_text", "split_sentences"]
