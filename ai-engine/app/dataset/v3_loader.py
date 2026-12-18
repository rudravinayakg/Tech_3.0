"""Loader and validator for the expanded Coercion Shield v3 dataset (`coercion_dataset_v3.jsonl`)."""

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_V3_DATASET_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "coercion_dataset_v3.jsonl"

LABEL_TO_CANONICAL = {
    "SCAM": "suspicious",
    "SAFE": "normal",
    "AMBIGUOUS": "uncertain",
    "suspicious": "suspicious",
    "normal": "normal",
    "uncertain": "uncertain",
}

CANONICAL_TO_V3 = {
    "suspicious": "SCAM",
    "normal": "SAFE",
    "uncertain": "AMBIGUOUS",
}


@dataclass(frozen=True)
class V3DatasetSample:
    id: str
    split: str
    text: str
    label: str  # SCAM | SAFE | AMBIGUOUS
    canonical_label: str  # suspicious | normal | uncertain
    threat_categories: List[str]
    language: str
    communication_style: str
    context_type: str
    conversation_id: str
    message_order: int
    template_family: str
    severity: str
    explanation: str
    source_type: str


def load_v3_dataset(
    path: Optional[Path] = None,
    split: Optional[str] = None,
) -> List[V3DatasetSample]:
    """Load and structurally validate records from coercion_dataset_v3.jsonl."""
    dataset_path = Path(path) if path else DEFAULT_V3_DATASET_PATH
    if not dataset_path.exists():
        raise FileNotFoundError(f"v3 dataset not found at {dataset_path}")

    samples: List[V3DatasetSample] = []
    with dataset_path.open("r", encoding="utf-8") as fh:
        for line_no, raw in enumerate(fh, start=1):
            stripped = raw.strip()
            if not stripped:
                continue
            item: Dict[str, Any] = json.loads(stripped)
            raw_label = str(item.get("label", ""))
            if raw_label not in LABEL_TO_CANONICAL:
                raise ValueError(f"Invalid label '{raw_label}' on line {line_no}")
            item_split = str(item.get("split", ""))
            if item_split not in {"train", "val", "test"}:
                raise ValueError(f"Invalid split '{item_split}' on line {line_no}")
            if split and item_split != split:
                continue
            text = str(item.get("text", "")).strip()
            if not text:
                raise ValueError(f"Empty text on line {line_no}")

            samples.append(
                V3DatasetSample(
                    id=str(item["id"]),
                    split=item_split,
                    text=text,
                    label=CANONICAL_TO_V3[LABEL_TO_CANONICAL[raw_label]],
                    canonical_label=LABEL_TO_CANONICAL[raw_label],
                    threat_categories=list(item.get("threat_categories") or []),
                    language=str(item.get("language", "en")),
                    communication_style=str(item.get("communication_style", "standard")),
                    context_type=str(item.get("context_type", "general")),
                    conversation_id=str(item.get("conversation_id", item["id"])),
                    message_order=int(item.get("message_order", 1)),
                    template_family=str(item.get("template_family", item["id"])),
                    severity=str(item.get("severity", "low")),
                    explanation=str(item.get("explanation", "")),
                    source_type=str(item.get("source_type", "synthetic_curated")),
                )
            )
    return samples
