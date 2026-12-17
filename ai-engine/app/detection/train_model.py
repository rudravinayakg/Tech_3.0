"""Reproducible training pipeline for the Coercion Shield ML classifier (v2).

Validates the dataset (aborting on cross-split leakage), tunes regularization
on the held-out 'val' split only, trains overall + multi-label category classifiers,
and saves a versioned artifact under ai-engine/artifacts/.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List
import joblib
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MultiLabelBinarizer

from app.dataset.loader import load_sample_conversations, validate_dataset
from app.detection.ml_features import build_v2_feature_union

MODEL_VERSION = "2.0.0"
DEFAULT_ARTIFACT_DIR = Path(__file__).resolve().parent.parent.parent / "artifacts"
ARTIFACT_PATH = DEFAULT_ARTIFACT_DIR / "coercion_classifier_v2.joblib"
METADATA_PATH = DEFAULT_ARTIFACT_DIR / "coercion_classifier_v2.meta.json"


def _build_overall_pipeline(c_value: float) -> Pipeline:
    return Pipeline(
        [
            ("features", build_v2_feature_union()),
            (
                "clf",
                LogisticRegression(
                    C=c_value,
                    class_weight="balanced",
                    max_iter=2000,
                    random_state=42,
                ),
            ),
        ]
    )


def _fit_category_pipeline(train_samples: List[Any], c_value: float):
    suspicious = [s for s in train_samples if s.label == "suspicious" and s.categories]
    if not suspicious:
        return None, None
    mlb = MultiLabelBinarizer()
    Y = mlb.fit_transform([s.categories for s in suspicious])
    texts = [s.text for s in suspicious]
    cat_pipeline = Pipeline(
        [
            ("features", build_v2_feature_union()),
            (
                "clf",
                OneVsRestClassifier(
                    LogisticRegression(
                        C=c_value,
                        class_weight="balanced",
                        max_iter=1500,
                        random_state=42,
                    )
                ),
            ),
        ]
    )
    cat_pipeline.fit(texts, Y)
    return cat_pipeline, mlb


def train_and_save_model(
    artifact_path: Path = ARTIFACT_PATH,
    metadata_path: Path = METADATA_PATH,
) -> Dict[str, Any]:
    """Validate dataset splits, tune on 'val', fit artifact, and save versioned files."""
    audit = validate_dataset()
    if not audit["valid"]:
        raise RuntimeError(f"Dataset validation failed before training: {audit}")

    train_samples = load_sample_conversations(split="train")
    val_samples = load_sample_conversations(split="val")
    test_samples = load_sample_conversations(split="test")

    if not train_samples or not val_samples:
        raise RuntimeError("Both 'train' and 'val' splits are required for reproducible model selection.")

    train_texts = [s.text for s in train_samples]
    train_labels = [s.label for s in train_samples]
    val_texts = [s.text for s in val_samples]
    val_labels = [s.label for s in val_samples]

    candidates = [0.5, 1.0, 2.0, 4.0, 6.0]
    best_c = 1.0
    best_val_f1 = -1.0
    best_val_acc = 0.0
    tuning_history = []

    for c_val in candidates:
        cand = _build_overall_pipeline(c_val)
        cand.fit(train_texts, train_labels)
        val_pred = cand.predict(val_texts)
        val_f1 = float(f1_score(val_labels, val_pred, average="macro", zero_division=0))
        val_acc = float(accuracy_score(val_labels, val_pred))
        tuning_history.append({"C": c_val, "val_macro_f1": round(val_f1, 4), "val_accuracy": round(val_acc, 4)})
        if val_f1 > best_val_f1 or (val_f1 == best_val_f1 and val_acc > best_val_acc):
            best_val_f1 = val_f1
            best_val_acc = val_acc
            best_c = c_val

    # Refit final artifact strictly on train + val (never touching held-out test!)
    dev_samples = train_samples + val_samples
    dev_texts = [s.text for s in dev_samples]
    dev_labels = [s.label for s in dev_samples]

    final_overall = _build_overall_pipeline(best_c)
    final_overall.fit(dev_texts, dev_labels)

    category_pipeline, category_mlb = _fit_category_pipeline(dev_samples, best_c)

    trained_at = datetime.now(timezone.utc).isoformat()
    bundle = {
        "version": MODEL_VERSION,
        "trained_at": trained_at,
        "model_name": "tfidf_word_char_context_lr_v2",
        "best_C": best_c,
        "train_samples": len(train_samples),
        "val_samples": len(val_samples),
        "dev_samples": len(dev_samples),
        "overall_pipeline": final_overall,
        "category_pipeline": category_pipeline,
        "category_mlb": category_mlb,
    }

    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, artifact_path)

    meta = {
        "version": MODEL_VERSION,
        "trained_at": trained_at,
        "model_name": "tfidf_word_char_context_lr_v2",
        "features": {
            "word_tfidf": {"ngram_range": [1, 3], "max_features": 12000, "sublinear_tf": True},
            "char_tfidf": {"analyzer": "char_wb", "ngram_range": [3, 5], "max_features": 12000, "min_df": 2},
            "context_features": "13 domain-agnostic linguistic/role indicators",
        },
        "classifier": {"type": "LogisticRegression", "class_weight": "balanced", "selected_C": best_c},
        "multilabel_category_classifier": {
            "type": "OneVsRestClassifier(LogisticRegression)",
            "classes": list(category_mlb.classes_) if category_mlb is not None else [],
        },
        "splits": {
            "train": len(train_samples),
            "val": len(val_samples),
            "untouched_test": len(test_samples),
        },
        "validation_tuning": tuning_history,
        "best_validation_macro_f1": round(best_val_f1, 4),
        "best_validation_accuracy": round(best_val_acc, 4),
        "dataset_audit": {
            "valid": audit["valid"],
            "total_samples": audit["total_samples"],
            "cross_split_leakage": len(audit["cross_split_leakage"]),
        },
    }
    metadata_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta


if __name__ == "__main__":
    report = train_and_save_model()
    print(json.dumps(report, indent=2))
