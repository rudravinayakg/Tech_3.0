"""Local TF-IDF (word + char n-grams + ContextFeatureExtractorV3) classifier loader (v3).

Loads the configured trained artifact (`artifacts/coercion_classifier_v3.joblib` by default,
overridable via `COERCION_MODEL_ARTIFACT`). Does not silently fall back to older model versions
if the configured artifact is missing or invalid.
"""

from functools import lru_cache
import os
from pathlib import Path
from typing import Any, Dict, List
import joblib
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

DEFAULT_ARTIFACT_PATH = Path(__file__).resolve().parent.parent.parent / "artifacts" / "coercion_classifier_v3.joblib"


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
def _load_model_bundle() -> Dict[str, Any]:
    """Load the configured ML joblib bundle explicitly without silently downgrading to older artifacts."""
    artifact_path = Path(os.getenv("COERCION_MODEL_ARTIFACT", str(DEFAULT_ARTIFACT_PATH)))
    if not artifact_path.exists():
        err = f"Configured ML model artifact not found: {artifact_path}"
        if os.getenv("STRICT_MODEL_LOADING", "false").strip().lower() in ("1", "true", "yes"):
            raise RuntimeError(err)
        return {"_load_error": err, "artifact_path": str(artifact_path)}

    try:
        bundle = joblib.load(artifact_path)
    except Exception as exc:
        err = f"Failed to load ML model artifact {artifact_path}: {exc}"
        if os.getenv("STRICT_MODEL_LOADING", "false").strip().lower() in ("1", "true", "yes"):
            raise RuntimeError(err) from exc
        return {"_load_error": err, "artifact_path": str(artifact_path)}

    if not isinstance(bundle, dict) or (
        bundle.get("label_clf") is None and bundle.get("overall_pipeline") is None
    ):
        err = f"Invalid ML model bundle schema in {artifact_path}"
        if os.getenv("STRICT_MODEL_LOADING", "false").strip().lower() in ("1", "true", "yes"):
            raise RuntimeError(err)
        return {"_load_error": err, "artifact_path": str(artifact_path)}

    bundle["artifact_loaded"] = True
    bundle["artifact_path"] = str(artifact_path)
    return bundle


def clear_classifier_cache() -> None:
    _load_model_bundle.cache_clear()


def predict_nlp_signal(text: str) -> Dict[str, Any]:
    """
    Return local TF-IDF (word+char+context) classification + multi-label category probabilities.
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

    bundle = _load_model_bundle()
    if bundle.get("_load_error"):
        return {
            "available": False,
            "enabled": True,
            "model": "artifact_load_error",
            "model_version": None,
            "artifact_loaded": False,
            "error": bundle["_load_error"],
            "predicted_label": None,
            "probabilities": {},
            "predicted_categories": {},
            "note": f"ML artifact load failed ({bundle['_load_error']}); running rules + context layers only.",
        }

    # Support both v3 (`features` + `label_clf` + `cat_clf`) and explicit v2 (`overall_pipeline`) schemas
    if bundle.get("label_clf") is not None and bundle.get("features") is not None:
        X_vec = bundle["features"].transform([text])
        label_clf = bundle["label_clf"]
        proba_row = label_clf.predict_proba(X_vec)[0]
        classes = list(label_clf.classes_)
        probs = {str(cls): round(float(prob), 3) for cls, prob in zip(classes, proba_row)}
        predicted_label = max(probs, key=probs.get)

        predicted_categories: Dict[str, float] = {}
        cat_clf = bundle.get("cat_clf")
        categories = bundle.get("categories") or []
        if cat_clf is not None and categories and predicted_label == "suspicious":
            cat_probs = cat_clf.predict_proba(X_vec)[0]
            for cat_name, prob in zip(categories, cat_probs):
                if float(prob) >= 0.45:
                    predicted_categories[str(cat_name)] = round(float(prob), 3)
            predicted_categories = dict(sorted(predicted_categories.items(), key=lambda x: x[1], reverse=True))

        fit_count = int(bundle.get("fit_samples") or bundle.get("train_samples") or 0)
        algo = bundle.get("selected_algorithm", "tfidf_word_char_context_v3")
        version = str(bundle.get("model_version", "3.0.0"))
        return {
            "available": True,
            "enabled": True,
            "model": algo,
            "model_version": version,
            "dataset_version": bundle.get("dataset_version", "3.0.0"),
            "artifact_loaded": True,
            "train_samples": fit_count,
            "predicted_label": predicted_label,
            "probabilities": probs,
            "predicted_categories": predicted_categories,
            "note": (
                f"Local v{version} word+char TF-IDF + ContextFeatureExtractorV3 ({algo}) "
                f"fitted on {fit_count} train+val samples; decision-support signal, not calibrated fraud probability."
            ),
        }

    overall_pipeline = bundle["overall_pipeline"]
    proba_row = overall_pipeline.predict_proba([text])[0]
    classes = list(overall_pipeline.classes_)
    probs = {str(cls): round(float(prob), 3) for cls, prob in zip(classes, proba_row)}
    predicted_label = max(probs, key=probs.get)

    predicted_categories = {}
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
        "artifact_loaded": True,
        "train_samples": dev_count,
        "predicted_label": predicted_label,
        "probabilities": probs,
        "predicted_categories": predicted_categories,
        "note": f"Loaded custom v2 model artifact on {dev_count} dev samples.",
    }
