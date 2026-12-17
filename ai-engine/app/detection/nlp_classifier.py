"""Lightweight local TF-IDF + LogisticRegression NLP classifier trained strictly on the synthetic train split."""

from functools import lru_cache
import os
from typing import Any, Dict, List
from app.dataset.loader import load_sample_conversations

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline

    _SKLEARN_AVAILABLE = True
except ImportError:
    _SKLEARN_AVAILABLE = False


@lru_cache(maxsize=1)
def _get_trained_pipeline():
    """Fit a lightweight CPU-only TF-IDF + LogisticRegression pipeline on the 'train' split only."""
    if not _SKLEARN_AVAILABLE:
        return None, 0

    train_samples = load_sample_conversations(split="train")
    if not train_samples:
        return None, 0

    texts: List[str] = [s.text for s in train_samples]
    labels: List[str] = [s.label for s in train_samples]

    pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)),
            ("clf", LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)),
        ]
    )
    pipeline.fit(texts, labels)
    return pipeline, len(train_samples)


def predict_nlp_signal(text: str) -> Dict[str, Any]:
    """
    Return a local TF-IDF NLP classification signal as a complementary layer.
    Can be enabled/disabled via ENABLE_ML_CLASSIFIER (default: true).
    """
    enabled = os.getenv("ENABLE_ML_CLASSIFIER", "true").strip().lower() not in ("0", "false", "no", "off")
    if not enabled:
        return {
            "available": False,
            "enabled": False,
            "model": "disabled_by_config",
            "predicted_label": None,
            "probabilities": {},
            "note": "Auxiliary ML classifier is disabled via ENABLE_ML_CLASSIFIER=false.",
        }

    pipeline, train_count = _get_trained_pipeline()
    if pipeline is None:
        return {
            "available": False,
            "enabled": True,
            "model": "unavailable",
            "predicted_label": None,
            "probabilities": {},
            "note": "scikit-learn is not installed; running rules + context layers only.",
        }

    proba_row = pipeline.predict_proba([text])[0]
    classes = list(pipeline.classes_)
    probs = {str(cls): round(float(prob), 3) for cls, prob in zip(classes, proba_row)}
    predicted_label = max(probs, key=probs.get)

    return {
        "available": True,
        "enabled": True,
        "model": "tfidf_logistic_regression_local",
        "train_samples": train_count,
        "predicted_label": predicted_label,
        "probabilities": probs,
        "note": (
            f"Lightweight local TF-IDF classifier fitted on {train_count} synthetic train-split "
            "examples; used as an auxiliary signal alongside rules and context checks."
        ),
    }
