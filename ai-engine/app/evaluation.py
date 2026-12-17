"""Held-out evaluation comparing Rule-Only, ML-Only, and Combined Hybrid detectors."""

import json
from typing import Any, Callable, Dict, List
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from app.dataset.loader import load_sample_conversations, validate_dataset
from app.detection.detector import detect_rules_only, detect_scam
from app.detection.nlp_classifier import predict_nlp_signal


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


def evaluate_held_out_test_set() -> Dict[str, Any]:
    """Compare Rule-Only, ML-Only, and Combined Hybrid on the held-out 'test' split."""
    audit = validate_dataset()
    test_samples = load_sample_conversations(split="test")

    rule_only = _evaluate_predictor(test_samples, detect_rules_only)
    ml_only = _evaluate_predictor(
        test_samples,
        lambda txt: str(predict_nlp_signal(txt).get("predicted_label") or "normal"),
    )
    hybrid = _evaluate_predictor(
        test_samples,
        lambda txt: str(detect_scam(txt)["overall_assessment"]),
    )

    return {
        "dataset_audit": {
            "valid": audit["valid"],
            "total_samples": audit["total_samples"],
            "cross_split_leakage_count": len(audit["cross_split_leakage"]),
            "near_duplicates_count": len(audit["near_duplicates"]),
        },
        "test_sample_count": len(test_samples),
        "rule_only": rule_only,
        "ml_only": ml_only,
        "hybrid": hybrid,
        "note": (
            "Evaluated on synthetic held-out test split; metrics reflect test consistency "
            "and are not calibrated real-world fraud probabilities."
        ),
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_held_out_test_set(), indent=2))
