"""Held-out evaluation comparing Rule-Only, Old v1 ML, Improved v2 ML, and Hybrid detectors."""

import json
import re
from typing import Any, Callable, Dict, List
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support
from app.dataset.loader import load_sample_conversations, validate_dataset
from app.detection.detector import detect_rules_only, detect_scam
from app.detection.nlp_classifier import build_old_v1_baseline_pipeline, predict_nlp_signal

_HINGLISH_RE = re.compile(r"\b(?:se bol|bol raha|turant|bhejo|batao|ho jaoge|jana padega|mat batana|mat katna|paisa|paise)\b", re.I)


def _compute_metrics(
    y_true: List[str],
    y_pred: List[str],
    test_samples: List[Any],
) -> Dict[str, Any]:
    labels_order = ["suspicious", "normal", "uncertain"]
    acc = accuracy_score(y_true, y_pred)
    macro_p, macro_r, macro_f1, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=labels_order, average="macro", zero_division=0
    )
    per_p, per_r, per_f1, per_sup = precision_recall_fscore_support(
        y_true, y_pred, labels=labels_order, average=None, zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred, labels=labels_order)

    per_class = {
        lbl: {
            "precision": round(float(p), 4),
            "recall": round(float(r), 4),
            "f1_score": round(float(f), 4),
            "support": int(s),
        }
        for lbl, p, r, f, s in zip(labels_order, per_p, per_r, per_f1, per_sup)
    }

    y_true_bin = [1 if y == "suspicious" else 0 for y in y_true]
    y_pred_bin = [1 if y == "suspicious" else 0 for y in y_pred]
    bin_p, bin_r, bin_f1, _ = precision_recall_fscore_support(
        y_true_bin, y_pred_bin, average="binary", zero_division=0
    )
    tn, fp, fn, tp = confusion_matrix(y_true_bin, y_pred_bin, labels=[0, 1]).ravel()
    fpr = round(float(fp) / max(1, fp + tn), 4)
    fnr = round(float(fn) / max(1, fn + tp), 4)

    misclassified = [
        {
            "id": sample.id,
            "group": sample.group,
            "expected": exp,
            "predicted": pred,
        }
        for sample, exp, pred in zip(test_samples, y_true, y_pred)
        if exp != pred
    ]

    return {
        "multiclass": {
            "labels": labels_order,
            "accuracy": round(float(acc), 4),
            "macro_precision": round(float(macro_p), 4),
            "macro_recall": round(float(macro_r), 4),
            "macro_f1": round(float(macro_f1), 4),
            "per_class": per_class,
            "confusion_matrix": cm.tolist(),
        },
        "binary_scam_vs_non_scam": {
            "precision": round(float(bin_p), 4),
            "recall": round(float(bin_r), 4),
            "f1_score": round(float(bin_f1), 4),
            "true_positives": int(tp),
            "false_positives": int(fp),
            "true_negatives": int(tn),
            "false_negatives": int(fn),
            "false_positive_rate": fpr,
            "false_negative_rate": fnr,
        },
        "misclassified_count": len(misclassified),
        "misclassified_samples": misclassified,
    }


def _evaluate_predictor(
    test_samples: List[Any],
    predict_fn: Callable[[str], str],
) -> Dict[str, Any]:
    y_true = [s.label for s in test_samples]
    y_pred = [predict_fn(s.text) for s in test_samples]
    return _compute_metrics(y_true, y_pred, test_samples)


def _slice_accuracy(
    samples: List[Any],
    hybrid_fn: Callable[[str], str],
    v1_fn: Callable[[str], str],
    v2_fn: Callable[[str], str],
) -> Dict[str, Any]:
    if not samples:
        return {"count": 0}
    y_true = [s.label for s in samples]
    return {
        "count": len(samples),
        "old_ml_v1_accuracy": round(float(accuracy_score(y_true, [v1_fn(s.text) for s in samples])), 4),
        "improved_ml_v2_accuracy": round(float(accuracy_score(y_true, [v2_fn(s.text) for s in samples])), 4),
        "hybrid_accuracy": round(float(accuracy_score(y_true, [hybrid_fn(s.text) for s in samples])), 4),
    }


def evaluate_held_out_test_set() -> Dict[str, Any]:
    """Compare Rule-Only, Old v1 ML, Improved v2 ML, and Hybrid on the untouched 'test' split."""
    audit = validate_dataset()
    train_samples = load_sample_conversations(split="train")
    val_samples = load_sample_conversations(split="val")
    test_samples = load_sample_conversations(split="test")

    dev_samples = train_samples + val_samples
    v1_pipe = build_old_v1_baseline_pipeline(
        [s.text for s in dev_samples],
        [s.label for s in dev_samples],
    )

    v1_predict = lambda txt: str(v1_pipe.predict([txt])[0])
    v2_predict = lambda txt: str(predict_nlp_signal(txt).get("predicted_label") or "normal")
    hybrid_predict = lambda txt: str(detect_scam(txt)["overall_assessment"])

    rule_only = _evaluate_predictor(test_samples, detect_rules_only)
    old_ml_v1 = _evaluate_predictor(test_samples, v1_predict)
    ml_only = _evaluate_predictor(test_samples, v2_predict)
    hybrid = _evaluate_predictor(test_samples, hybrid_predict)

    # Category-level F1 across suspicious test samples (rules+context hybrid vs expected categories)
    susp_test = [s for s in test_samples if s.label == "suspicious" and s.categories]
    cat_exact_matches = 0
    cat_recall_hits = 0
    cat_total = 0
    for sample in susp_test:
        res = detect_scam(sample.text)
        got = {
            c
            for t in res["detected_threats"]
            for c in (t.get("internal_categories") or [t["internal_category"]])
        }
        expected = set(sample.categories)
        cat_total += len(expected)
        cat_recall_hits += len(expected & got)
        if expected.issubset(got):
            cat_exact_matches += 1

    # Domain slice evaluations requested for Section 8
    normal_bank_slice = [
        s for s in test_samples
        if s.label == "normal" and re.search(r"\b(?:bank|kyc|debit|otp|transferred|upi|account|password)\b", s.text, re.I)
    ]
    police_news_reporting_slice = [
        s for s in test_samples
        if s.label == "normal" and (
            s.group == "quoted_reported"
            or re.search(r"\b(?:police|cbi|arrest|suspect|scam)\b", s.text, re.I)
        )
    ]
    hinglish_slice = [s for s in test_samples if _HINGLISH_RE.search(s.text)]
    multi_threat_slice = [
        s for s in test_samples
        if s.label == "suspicious" and len(s.categories) >= 2
    ]

    return {
        "dataset_audit": {
            "valid": audit["valid"],
            "total_samples": audit["total_samples"],
            "train_samples": len(train_samples),
            "val_samples": len(val_samples),
            "cross_split_leakage_count": len(audit["cross_split_leakage"]),
            "near_duplicates_count": len(audit["near_duplicates"]),
        },
        "test_sample_count": len(test_samples),
        "rule_only": rule_only,
        "old_ml_v1": old_ml_v1,
        "ml_only": ml_only,
        "hybrid": hybrid,
        "category_detection_on_suspicious_test": {
            "suspicious_test_samples": len(susp_test),
            "sample_all_expected_categories_matched": cat_exact_matches,
            "category_recall": round(float(cat_recall_hits) / max(1, cat_total), 4),
        },
        "slice_metrics": {
            "normal_bank_messages": _slice_accuracy(normal_bank_slice, hybrid_predict, v1_predict, v2_predict),
            "police_news_and_reporting": _slice_accuracy(police_news_reporting_slice, hybrid_predict, v1_predict, v2_predict),
            "hinglish_examples": _slice_accuracy(hinglish_slice, hybrid_predict, v1_predict, v2_predict),
            "multi_threat_messages": _slice_accuracy(multi_threat_slice, hybrid_predict, v1_predict, v2_predict),
        },
        "note": (
            "Evaluated on untouched synthetic held-out test split; metrics reflect test consistency "
            "and are not calibrated real-world fraud probabilities."
        ),
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_held_out_test_set(), indent=2))
