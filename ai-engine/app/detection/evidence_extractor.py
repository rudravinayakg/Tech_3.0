"""Evidence extraction helpers linking matched spans and sentences back to original text."""

from typing import Dict, List
from app.detection.rules import CategorySpec


def extract_sentence_evidence(sentence: str, spec: CategorySpec) -> List[str]:
    """Return deduplicated matched text spans from a single sentence for a given category."""
    matches: List[str] = []
    seen = set()
    for pattern in spec.patterns:
        for match in pattern.finditer(sentence):
            phrase = match.group(0).strip()
            key = phrase.lower()
            if phrase and key not in seen:
                seen.add(key)
                matches.append(phrase)
    return matches


def format_threat_evidence(raw_detections: List[Dict]) -> List[Dict]:
    """Convert raw contextual detections into deduplicated Phase 2 threat evidence records with sentence references."""
    by_canonical: Dict[str, Dict] = {}
    for item in raw_detections:
        spec: CategorySpec = item["spec"]
        canonical = spec.canonical_category
        phrases = item["matchedPhrases"]
        sent_refs = item.get("sentenceReferences", [])

        if canonical not in by_canonical:
            by_canonical[canonical] = {
                "category": canonical,
                "internal_category": spec.category,
                "internal_categories": [spec.category],
                "label": spec.label,
                "evidence": "; ".join(phrases),
                "phrases": list(phrases),
                "reason": spec.explanation,
                "explanation": spec.explanation,
                "confidence": item["confidence"],
                "rule_strength": item["confidence"],
                "sentence_references": list(sent_refs),
            }
        else:
            existing = by_canonical[canonical]
            if spec.category not in existing["internal_categories"]:
                existing["internal_categories"].append(spec.category)
            for p in phrases:
                if p.lower() not in {x.lower() for x in existing["phrases"]}:
                    existing["phrases"].append(p)
            seen_idxs = {r["sentence_index"] for r in existing["sentence_references"]}
            for ref in sent_refs:
                if ref["sentence_index"] not in seen_idxs:
                    seen_idxs.add(ref["sentence_index"])
                    existing["sentence_references"].append(ref)
            existing["evidence"] = "; ".join(existing["phrases"][:6])
            existing["rule_strength"] = max(existing["rule_strength"], item["confidence"])
            existing["confidence"] = existing["rule_strength"]

    results = list(by_canonical.values())
    for entry in results:
        entry.pop("phrases", None)
        entry["sentence_references"].sort(key=lambda r: r["sentence_index"])
    results.sort(key=lambda item: item["rule_strength"], reverse=True)
    return results
