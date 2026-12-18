"""
Train, compare, tune, and save Coercion Shield v3 ML detection artifacts.

Strict hygiene:
- Trains and selects hyperparameters ONLY using `train` and `val` splits of
  `data/coercion_dataset_v3.jsonl`.
- Refits the winning architecture + multi-label category head on `train + val`.
- Leaves the held-out `test` split (944 unseen-template samples) untouched.
"""

import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MultiLabelBinarizer
from sklearn.svm import LinearSVC

from app.dataset.v3_loader import V3DatasetSample, load_v3_dataset
from app.detection.ml_features import build_v3_feature_union

DEFAULT_V3_ARTIFACT_PATH = Path(__file__).resolve().parent.parent.parent / "artifacts" / "coercion_classifier_v3.joblib"
DEFAULT_V3_META_PATH = Path(__file__).resolve().parent.parent.parent / "artifacts" / "coercion_classifier_v3.meta.json"


def _evaluate_candidate(
    clf_name: str,
    estimator: Any,
    train_samples: List[V3DatasetSample],
    val_samples: List[V3DatasetSample],
) -> Dict[str, Any]:
    pipe = Pipeline([
        ("features", build_v3_feature_union()),
        ("clf", estimator),
    ])
    X_train = [s.text for s in train_samples]
    y_train = [s.canonical_label for s in train_samples]
    X_val = [s.text for s in val_samples]
    y_val = [s.canonical_label for s in val_samples]

    t0 = time.perf_counter()
    pipe.fit(X_train, y_train)
    fit_sec = time.perf_counter() - t0

    preds = pipe.predict(X_val)
    macro_f1 = float(f1_score(y_val, preds, average="macro", zero_division=0))
    acc = float(accuracy_score(y_val, preds))
    susp_prec = float(precision_score(y_val, preds, labels=["suspicious"], average="macro", zero_division=0))
    susp_rec = float(recall_score(y_val, preds, labels=["suspicious"], average="macro", zero_division=0))
    fp_safe = sum(1 for yt, yp in zip(y_val, preds) if yt == "normal" and yp == "suspicious")
    normal_total = max(1, sum(1 for yt in y_val if yt == "normal"))
    fpr = float(fp_safe / normal_total)
    # Balanced selection objective: reward high macro_f1 + accuracy and penalize false positives
    selection_score = macro_f1 - 0.15 * fpr

    return {
        "name": clf_name,
        "estimator": estimator,
        "fit_seconds": round(fit_sec, 3),
        "val_accuracy": round(acc, 4),
        "val_macro_f1": round(macro_f1, 4),
        "val_suspicious_precision": round(susp_prec, 4),
        "val_suspicious_recall": round(susp_rec, 4),
        "val_safe_fpr": round(fpr, 4),
        "selection_score": round(selection_score, 4),
    }


def train_and_save_v3(
    artifact_path: Path = DEFAULT_V3_ARTIFACT_PATH,
    meta_path: Path = DEFAULT_V3_META_PATH,
) -> Dict[str, Any]:
    """Compare candidate classifiers on `val`, refit winner on `train+val`, and persist bundle."""
    train_samples = load_v3_dataset(split="train")
    val_samples = load_v3_dataset(split="val")
    test_samples = load_v3_dataset(split="test")

    candidates = [
        ("logreg_C0.5", LogisticRegression(C=0.5, max_iter=1500, class_weight="balanced", random_state=42)),
        ("logreg_C1.0", LogisticRegression(C=1.0, max_iter=1500, class_weight="balanced", random_state=42)),
        ("logreg_C2.0", LogisticRegression(C=2.0, max_iter=1500, class_weight="balanced", random_state=42)),
        ("logreg_C4.0", LogisticRegression(C=4.0, max_iter=1500, class_weight="balanced", random_state=42)),
        (
            "calibrated_svc_C0.35",
            CalibratedClassifierCV(
                estimator=LinearSVC(C=0.35, max_iter=4000, class_weight="balanced", random_state=42),
                cv=3,
                method="sigmoid",
            ),
        ),
        (
            "calibrated_svc_C0.75",
            CalibratedClassifierCV(
                estimator=LinearSVC(C=0.75, max_iter=4000, class_weight="balanced", random_state=42),
                cv=3,
                method="sigmoid",
            ),
        ),
    ]

    comparison: List[Dict[str, Any]] = []
    best_result: Dict[str, Any] | None = None
    for name, est in candidates:
        res = _evaluate_candidate(name, est, train_samples, val_samples)
        comparison.append({k: v for k, v in res.items() if k != "estimator"})
        if best_result is None or res["selection_score"] > best_result["selection_score"]:
            best_result = res

    assert best_result is not None
    # Recreate fresh estimator instance of the winner and fit on train + val
    winner_name = best_result["name"]
    winner_est_map = {
        "logreg_C0.5": LogisticRegression(C=0.5, max_iter=1500, class_weight="balanced", random_state=42),
        "logreg_C1.0": LogisticRegression(C=1.0, max_iter=1500, class_weight="balanced", random_state=42),
        "logreg_C2.0": LogisticRegression(C=2.0, max_iter=1500, class_weight="balanced", random_state=42),
        "logreg_C4.0": LogisticRegression(C=4.0, max_iter=1500, class_weight="balanced", random_state=42),
        "calibrated_svc_C0.35": CalibratedClassifierCV(
            estimator=LinearSVC(C=0.35, max_iter=4000, class_weight="balanced", random_state=42),
            cv=3,
            method="sigmoid",
        ),
        "calibrated_svc_C0.75": CalibratedClassifierCV(
            estimator=LinearSVC(C=0.75, max_iter=4000, class_weight="balanced", random_state=42),
            cv=3,
            method="sigmoid",
        ),
    }

    fit_samples = train_samples + val_samples
    X_fit = [s.text for s in fit_samples]
    y_fit = [s.canonical_label for s in fit_samples]

    features = build_v3_feature_union()
    X_fit_vec = features.fit_transform(X_fit)

    label_clf = winner_est_map[winner_name]
    label_clf.fit(X_fit_vec, y_fit)

    all_cats = sorted({cat for s in fit_samples for cat in s.threat_categories})
    mlb = MultiLabelBinarizer(classes=all_cats)
    Y_cats = mlb.fit_transform([s.threat_categories for s in fit_samples])

    cat_clf = OneVsRestClassifier(
        LogisticRegression(C=2.0, max_iter=1500, class_weight="balanced", random_state=42)
    )
    cat_clf.fit(X_fit_vec, Y_cats)

    bundle = {
        "model_version": "3.0.0",
        "dataset_version": "3.0.0",
        "selected_algorithm": winner_name,
        "features": features,
        "label_clf": label_clf,
        "cat_clf": cat_clf,
        "categories": list(mlb.classes_),
        "label_classes": list(label_clf.classes_),
        "train_samples": len(train_samples),
        "val_samples": len(val_samples),
        "fit_samples": len(fit_samples),
        "test_samples": len(test_samples),
        "validation_comparison": comparison,
    }

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, artifact_path, compress=3)
    size_mb = round(os.path.getsize(artifact_path) / (1024.0 * 1024.0), 3)

    meta = {
        "model_version": "3.0.0",
        "dataset_version": "3.0.0",
        "selected_algorithm": winner_name,
        "artifact_path": str(artifact_path.name),
        "artifact_size_mb": size_mb,
        "feature_dimensions": int(X_fit_vec.shape[1]),
        "train_samples": len(train_samples),
        "val_samples": len(val_samples),
        "fit_samples": len(fit_samples),
        "test_samples": len(test_samples),
        "categories": list(mlb.classes_),
        "label_classes": list(label_clf.classes_),
        "validation_comparison": comparison,
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta


if __name__ == "__main__":
    summary = train_and_save_v3()
    print(json.dumps(summary, indent=2))
