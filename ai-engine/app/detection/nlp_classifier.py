"""Local TF-IDF (word + char n-grams + contextual features) + LogisticRegression classifier (v2).

Loads versioned trained artifact from artifacts/coercion_classifier_v2.joblib when available,
with graceful in-memory fallback fitting strictly on train+val splits (never touching test).
"""

from functools import lru_cache
import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import joblib
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.dataset.loader import load_sample_conversations
from app.detection.ml_features import build_v2_feature_union

DEFAULT_ARTIFACT_PATH = Path(__file__).resolve().parent.parent.parent / "artifacts" / "coercion_classifier_v2.joblib"


def build_old_v1_baseline_pipeline(train_texts: List[str], train_labels: List[str]) -> Pipeline:
    """Reproduce the original Phase 2 v1 word-only TF-IDF + LogisticRegression baseline for comparison."""
    from sklearn.feature_extraction.text import TfidfVectorizer

    pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)),
            ("clf", LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)),
        ]
    )
    pipeline.fit(train_texts, train_labels)
    return pipeline


@lru_cache(maxsize=1)
def _load_or_fit_v2_bundle() -> Optional[Dict[str, Any]]:
    """Load saved v2 joblib bundle if present; otherwise fit v2 pipeline strictly on train+val splits."""
    artifact_path = Path(os.getenv("COERCION_MODEL_ARTIFACT", str(DEFAULT_ARTIFACT_PATH)))
    if artifact_path.exists():
        try:
            bundle = joblib.load(artifact_path)
            if isinstance(bundle, dict) and bundle.get("overall_pipeline") is not None:
                bundle["artifact_loaded"] = True
                return bundle
        except Exception:
            pass

    dev_samples = load_sample_conversations(split="train") + load_sample_conversations(split="val")
    if not dev_samples:
        return None

    texts = [s.text for s in dev_samples]
    labels = [s.label for s in dev_samples]
    overall = Pipeline(
        [
            ("features", build_v2_feature_union()),
            ("clf", LogisticRegression(C=4.0, class_weight="balanced", max_iter=2000, random_state=42)),
        ]
    )
    overall.fit(texts, labels)
    return {
        "version": "2.0.0-memory-fallback",
        "model_name": "tfidf_word_char_context_lr_v2",
        "train_samples": len(load_sample_conversations(split="train")),
        "dev_samples": len(dev_samples),
        "overall_pipeline": overall,
        "category_pipeline": None,
        "category_mlb": None,
        "artifact_loaded": False,
    }


def clear_classifier_cache() -> None:
    _load_or_fit_v2_bundle.cache_clear()


def predict_nlp_signal(text: str) -> Dict[str, Any]:
    """
    Return local v2 TF-IDF (word+char+context) classification + multi-label category probabilities.
    Can be enabled/disabled via ENABLE_ML_CLASSIFIER (default: true).
    """
    enabled = os.getenv("ENABLE_ML_CLASSIFIER", "true").strip().lower() not in ("0", "false", "no", "off")
    if not enabled:
        return {
            "available": False,
            "enabled": False,
            "model": "disabled_by_config",
            "model_version": None,
            "artifact_loaded": False,
            "predicted_label": None,
            "probabilities": {},
            "predicted_categories": {},
            "note": "Auxiliary ML classifier is disabled via ENABLE_ML_CLASSIFIER=false.",
        }

    bundle = _load_or_fit_v2_bundle()
    if bundle is None:
        return {
            "available": False,
            "enabled": True,
            "model": "unavailable",
            "model_version": None,
            "artifact_loaded": False,
            "predicted_label": None,
            "probabilities": {},
            "predicted_categories": {},
            "note": "Dataset/model artifact unavailable; running rules + context layers only.",
        }

    overall_pipeline = bundle["overall_pipeline"]
    proba_row = overall_pipeline.predict_proba([text])[0]
    classes = list(overall_pipeline.classes_)
    probs = {str(cls): round(float(prob), 3) for cls, prob in zip(classes, proba_row)}
    predicted_label = max(probs, key=probs.get)

    predicted_categories: Dict[str, float] = {}
    cat_pipe = bundle.get("category_pipeline")
    cat_mlb = bundle.get("category_mlb")
    if cat_pipe is not None and cat_mlb is not None and predicted_label == "suspicious":
        cat_probs = cat_pipe.predict_proba([text])[0]
        for cat_name, prob in zip(cat_mlb.classes_, cat_probs):
            if float(prob) >= 0.45:
                predicted_categories[str(cat_name)] = round(float(prob), 3)
        predicted_categories = dict(sorted(predicted_categories.items(), key=lambda x: x[1], reverse=True))

    dev_count = int(bundle.get("dev_samples") or bundle.get("train_samples") or 0)
    return {
        "available": True,
        "enabled": True,
        "model": bundle.get("model_name", "tfidf_word_char_context_lr_v2"),
        "model_version": bundle.get("version", "2.0.0"),
        "artifact_loaded": bool(bundle.get("artifact_loaded")),
        "train_samples": dev_count,
        "predicted_label": predicted_label,
        "probabilities": probs,
        "predicted_categories": predicted_categories,
        "note": (
            f"Local v2 word+char TF-IDF + context LogisticRegression ({'saved artifact' if bundle.get('artifact_loaded') else 'memory fit'} "
            f"on {dev_count} dev examples); decision-support signal, not a calibrated fraud probability."
        ),
    }
