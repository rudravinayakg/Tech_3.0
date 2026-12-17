"""Sentence segmentation and chunking helpers for multi-sentence transcripts."""

import re
from typing import List

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")


def split_sentences(text: str) -> List[str]:
    """Split normalized text into non-empty sentences or line-separated chat turns."""
    if not text or not text.strip():
        return []
    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(text) if p and p.strip()]
    return parts if parts else [text.strip()]


def chunk_sentences(sentences: List[str], max_chars: int = 4000) -> List[List[str]]:
    """Group sentences into bounded chunks for long conversation transcripts."""
    if not sentences:
        return []
    chunks: List[List[str]] = []
    current_chunk: List[str] = []
    current_len = 0

    for sent in sentences:
        sent_len = len(sent) + 1
        if current_chunk and current_len + sent_len > max_chars:
            chunks.append(current_chunk)
            current_chunk = [sent]
            current_len = sent_len
        else:
            current_chunk.append(sent)
            current_len += sent_len

    if current_chunk:
        chunks.append(current_chunk)
    return chunks
