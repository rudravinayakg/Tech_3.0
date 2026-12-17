"""Dataset loader, validation, and leakage-check helpers for sample_conversations.jsonl."""

from dataclasses import dataclass
from difflib import SequenceMatcher
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_DATASET_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "sample_conversations.jsonl"
VALID_LABELS = {"suspicious", "normal", "uncertain"}
VALID_SPLITS = {"train", "val", "test"}
VALID_SEVERITIES = {"low", "medium", "high"}
REQUIRED_FIELDS = {"id", "split", "group", "text", "label", "categories", "evidence", "explanation"}


@dataclass(frozen=True)
class ConversationSample:
    id: str
    split: str
    group: str
    text: str
    label: str
    categories: List[str]
    evidence: List[str]
    explanation: str
    context_metadata: Optional[Dict[str, Any]] = None
    expected_risk_severity: str = "low"


def load_sample_conversations(
    path: Optional[Path] = None,
    split: Optional[str] = None,
) -> List[ConversationSample]:
    """Load and validate labelled conversation samples from JSONL (or JSON)."""
    dataset_path = Path(path) if path else DEFAULT_DATASET_PATH
    raw_text = dataset_path.read_text(encoding="utf-8").strip()

    if dataset_path.suffix.lower() == ".jsonl":
        raw_items = [json.loads(line) for line in raw_text.splitlines() if line.strip()]
    else:
        raw_items = json.loads(raw_text)

    samples: List[ConversationSample] = []
    for idx, item in enumerate(raw_items):
        missing = REQUIRED_FIELDS - set(item.keys())
        if missing:
            raise ValueError(f"Missing required fields {sorted(missing)} at sample index {idx}")
        label = item["label"]
        if label not in VALID_LABELS:
            raise ValueError(f"Invalid label '{label}' at sample index {idx}")
        item_split = item["split"]
        if item_split not in VALID_SPLITS:
            raise ValueError(f"Invalid split '{item_split}' at sample index {idx}")
        text = str(item["text"]).strip()
        if not text:
            raise ValueError(f"Empty text at sample index {idx}")
        if label == "suspicious" and not item.get("categories"):
            raise ValueError(f"Suspicious sample '{item['id']}' is missing threat categories")
        if split and item_split != split:
            continue

        default_sev = "high" if label == "suspicious" and len(item.get("categories", [])) >= 2 else ("medium" if label == "suspicious" else "low")
        sev = str(item.get("expected_risk_severity") or default_sev).lower()
        if sev not in VALID_SEVERITIES:
            raise ValueError(f"Invalid expected_risk_severity '{sev}' at sample index {idx}")

        samples.append(
            ConversationSample(
                id=item["id"],
                split=item_split,
                group=item["group"],
                text=text,
                label=label,
                categories=list(item.get("categories", [])),
                evidence=list(item.get("evidence", [])),
                explanation=item["explanation"],
                context_metadata=item.get("context_metadata"),
                expected_risk_severity=sev,
            )
        )
    return samples


def validate_dataset(
    path: Optional[Path] = None,
    similarity_threshold: float = 0.85,
) -> Dict[str, Any]:
    """
    Validate dataset integrity, duplicate IDs/texts, and train/test near-duplicate leakage.
    Raises ValueError if structural errors are found; returns a structured audit report.
    """
    samples = load_sample_conversations(path=path)

    seen_ids = set()
    duplicate_ids: List[str] = []
    for s in samples:
        if s.id in seen_ids:
            duplicate_ids.append(s.id)
        seen_ids.add(s.id)

    exact_duplicates: List[Dict[str, str]] = []
    near_duplicates: List[Dict[str, Any]] = []
    cross_split_leakage: List[Dict[str, Any]] = []

    for i in range(len(samples)):
        for j in range(i + 1, len(samples)):
            a, b = samples[i], samples[j]
            t1, t2 = a.text.lower().strip(), b.text.lower().strip()
            if t1 == t2:
                exact_duplicates.append({"id_a": a.id, "id_b": b.id})
                if a.split != b.split:
                    cross_split_leakage.append({"id_a": a.id, "id_b": b.id, "similarity": 1.0})
                continue

            sim = SequenceMatcher(None, t1, t2).ratio()
            if sim >= similarity_threshold:
                entry = {
                    "id_a": a.id,
                    "split_a": a.split,
                    "id_b": b.id,
                    "split_b": b.split,
                    "similarity": round(sim, 3),
                }
                near_duplicates.append(entry)
                if a.split != b.split:
                    cross_split_leakage.append(entry)

    is_clean = not (duplicate_ids or exact_duplicates or cross_split_leakage)
    return {
        "valid": is_clean,
        "total_samples": len(samples),
        "duplicate_ids": duplicate_ids,
        "exact_duplicates": exact_duplicates,
        "near_duplicates": near_duplicates,
        "cross_split_leakage": cross_split_leakage,
        "similarity_threshold": similarity_threshold,
    }


def summarize_dataset(samples: Optional[List[ConversationSample]] = None) -> Dict[str, object]:
    """Return sample counts grouped by label, split, and category group."""
    rows = samples if samples is not None else load_sample_conversations()
    by_label: Dict[str, int] = {}
    by_split: Dict[str, int] = {}
    by_group: Dict[str, int] = {}
    for row in rows:
        by_label[row.label] = by_label.get(row.label, 0) + 1
        by_split[row.split] = by_split.get(row.split, 0) + 1
        by_group[row.group] = by_group.get(row.group, 0) + 1
    return {
        "total": len(rows),
        "byLabel": by_label,
        "bySplit": by_split,
        "byGroup": by_group,
    }
