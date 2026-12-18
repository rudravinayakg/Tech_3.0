"""
Rigorous independent evaluation comparing Coercion Shield v2 vs v3 (and Hybrid)
on the untouched held-out `v3 test` split (unseen template families & conversations).
"""

import ctypes
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List

import joblib
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)

from app.dataset.v3_loader import V3DatasetSample, load_v3_dataset
from app.detection.detector import detect_rules_only, detect_scam
from app.detection.train_v3_model import DEFAULT_V3_ARTIFACT_PATH

DEFAULT_V2_ARTIFACT_PATH = Path(__file__).resolve().parent.parent / "artifacts" / "coercion_classifier_v2.joblib"

LABELS_3 = ["suspicious", "normal", "uncertain"]
REPORT_PATH = Path(__file__).resolve().parent.parent / "artifacts" / "evaluation_v3_report.json"


def _compute_3class_and_binary_metrics(
    samples: List[V3DatasetSample],
    preds: List[str],
) -> Dict[str, Any]:
    y_true = [s.canonical_label for s in samples]
    cm = confusion_matrix(y_true, preds, labels=LABELS_3).tolist()
    acc = float(accuracy_score(y_true, preds))
    macro_f1 = float(f1_score(y_true, preds, labels=LABELS_3, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true, preds, labels=LABELS_3, average="weighted", zero_division=0))

    # Binary SCAM detection metrics: "suspicious" vs non-"suspicious" ("normal" + "uncertain")
    y_bin_true = [1 if y == "suspicious" else 0 for y in y_true]
    y_bin_pred = [1 if p == "suspicious" else 0 for p in preds]

    bin_prec = float(precision_score(y_bin_true, y_bin_pred, zero_division=0))
    bin_rec = float(recall_score(y_bin_true, y_bin_pred, zero_division=0))
    bin_f1 = float(f1_score(y_bin_true, y_bin_pred, zero_division=0))

    fp = sum(1 for yt, yp in zip(y_bin_true, y_bin_pred) if yt == 0 and yp == 1)
    tn = sum(1 for yt, yp in zip(y_bin_true, y_bin_pred) if yt == 0 and yp == 0)
    fn = sum(1 for yt, yp in zip(y_bin_true, y_bin_pred) if yt == 1 and yp == 0)
    tp = sum(1 for yt, yp in zip(y_bin_true, y_bin_pred) if yt == 1 and yp == 1)

    fpr = float(fp / max(1, fp + tn))
    fnr = float(fn / max(1, fn + tp))

    # SAFE false-positive rate specifically on SAFE ("normal") samples
    safe_total = sum(1 for y in y_true if y == "normal")
    safe_fp = sum(1 for y, p in zip(y_true, preds) if y == "normal" and p == "suspicious")

    # Language slice accuracies
    by_lang: Dict[str, Dict[str, Any]] = {}
    for lang in sorted({s.language for s in samples}):
        idx_l = [i for i, s in enumerate(samples) if s.language == lang]
        yt_l = [y_true[i] for i in idx_l]
        yp_l = [preds[i] for i in idx_l]
        by_lang[lang] = {
            "count": len(idx_l),
            "accuracy": round(float(accuracy_score(yt_l, yp_l)), 4),
            "macro_f1": round(float(f1_score(yt_l, yp_l, average="macro", zero_division=0)), 4),
        }

    # Style/context slice accuracy on key tricky slices
    by_style: Dict[str, Dict[str, Any]] = {}
    for style in sorted({s.communication_style for s in samples}):
        idx_s = [i for i, s in enumerate(samples) if s.communication_style == style]
        yt_s = [y_true[i] for i in idx_s]
        yp_s = [preds[i] for i in idx_s]
        by_style[style] = {
            "count": len(idx_s),
            "accuracy": round(float(accuracy_score(yt_s, yp_s)), 4),
        }

    return {
        "total": len(samples),
        "accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "binary_precision": round(bin_prec, 4),
        "binary_recall": round(bin_rec, 4),
        "binary_f1": round(bin_f1, 4),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "fpr": round(fpr, 4),
        "fnr": round(fnr, 4),
        "safe_only_fpr": round(float(safe_fp / max(1, safe_total)), 4),
        "confusion_matrix_labels": LABELS_3,
        "confusion_matrix": cm,
        "by_language": by_lang,
        "by_style": by_style,
    }


def _eval_bundle_on_samples(bundle_path: Path, samples: List[V3DatasetSample]) -> Dict[str, Any]:
    t_load0 = time.perf_counter()
    bundle = joblib.load(bundle_path)
    load_sec = time.perf_counter() - t_load0

    texts = [s.text for s in samples]
    t_inf0 = time.perf_counter()
    if "label_clf" in bundle and "features" in bundle:
        features = bundle["features"]
        label_clf = bundle["label_clf"]
        cat_clf = bundle["cat_clf"]
        categories = bundle["categories"]
        X_vec = features.transform(texts)
        preds = [str(x) for x in label_clf.predict(X_vec)]
        cat_probs = cat_clf.predict_proba(X_vec)
    else:
        overall_pipeline = bundle["overall_pipeline"]
        cat_pipe = bundle.get("category_pipeline")
        cat_mlb = bundle.get("category_mlb")
        categories = list(cat_mlb.classes_) if cat_mlb is not None else []
        preds = [str(x) for x in overall_pipeline.predict(texts)]
        cat_probs = cat_pipe.predict_proba(texts) if cat_pipe is not None else None
    inf_sec = time.perf_counter() - t_inf0

    metrics = _compute_3class_and_binary_metrics(samples, preds)

    # Category-level precision/recall/F1 on shared categories (excluding AMBIGUOUS/SAFE empty sets still evaluated)
    per_category: Dict[str, Dict[str, Any]] = {}
    if cat_probs is not None:
        for c_i, cat in enumerate(categories):
            y_c_true = [1 if cat in s.threat_categories else 0 for s in samples]
            y_c_pred = [1 if float(cat_probs[row_i][c_i]) >= 0.45 else 0 for row_i in range(len(samples))]
            per_category[cat] = {
                "support": int(sum(y_c_true)),
                "precision": round(float(precision_score(y_c_true, y_c_pred, zero_division=0)), 4),
                "recall": round(float(recall_score(y_c_true, y_c_pred, zero_division=0)), 4),
                "f1": round(float(f1_score(y_c_true, y_c_pred, zero_division=0)), 4),
            }

    # Misclassified examples sample (up to 10)
    mistakes = []
    for s, p in zip(samples, preds):
        if s.canonical_label != p:
            mistakes.append({
                "id": s.id,
                "true": s.canonical_label,
                "pred": p,
                "language": s.language,
                "context_type": s.context_type,
                "text_preview": s.text[:160],
            })

    return {
        "model_version": bundle.get("model_version", "unknown"),
        "selected_algorithm": bundle.get("selected_algorithm", "logreg_v2"),
        "artifact_size_mb": round(os.path.getsize(bundle_path) / (1024.0 * 1024.0), 3),
        "load_seconds": round(load_sec, 4),
        "avg_inference_ms": round((inf_sec / max(1, len(samples))) * 1000.0, 4),
        "metrics": metrics,
        "per_category": per_category,
        "mistake_count": len(mistakes),
        "sample_mistakes": mistakes[:10],
    }


def _eval_detector_fn(samples: List[V3DatasetSample], fn: Callable[[str], Any]) -> Dict[str, Any]:
    t0 = time.perf_counter()
    preds: List[str] = []
    for s in samples:
        res = fn(s.text)
        if isinstance(res, dict):
            preds.append(str(res.get("overall_assessment", "uncertain")))
        else:
            preds.append(str(res))
    total_sec = time.perf_counter() - t0
    metrics = _compute_3class_and_binary_metrics(samples, preds)
    return {
        "avg_inference_ms": round((total_sec / max(1, len(samples))) * 1000.0, 4),
        "metrics": metrics,
    }


def _get_rss_mb() -> float:
    try:
        if sys.platform == "win32":
            from ctypes import wintypes

            class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
                _fields_ = [
                    ("cb", wintypes.DWORD),
                    ("PageFaultCount", wintypes.DWORD),
                    ("PeakWorkingSetSize", ctypes.c_size_t),
                    ("WorkingSetSize", ctypes.c_size_t),
                    ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                    ("PagefileUsage", ctypes.c_size_t),
                    ("PeakPagefileUsage", ctypes.c_size_t),
                ]

            kernel32 = ctypes.windll.kernel32
            psapi = ctypes.windll.psapi
            kernel32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESS_MEMORY_COUNTERS), wintypes.DWORD]
            psapi.GetProcessMemoryInfo.restype = wintypes.BOOL

            pmc = PROCESS_MEMORY_COUNTERS()
            pmc.cb = ctypes.sizeof(pmc)
            h = kernel32.GetCurrentProcess()
            if psapi.GetProcessMemoryInfo(h, ctypes.byref(pmc), pmc.cb):
                return round(pmc.WorkingSetSize / (1024.0 * 1024.0), 2)
        with open("/proc/self/statm", "r", encoding="utf-8") as fh:
            rss_pages = int(fh.read().split()[1])
        return round((rss_pages * os.sysconf("SC_PAGE_SIZE")) / (1024.0 * 1024.0), 2)
    except Exception:
        return 0.0


def run_v3_evaluation(
    save_path: Path = REPORT_PATH,
    v2_path: Path = DEFAULT_V2_ARTIFACT_PATH,
    v3_path: Path = DEFAULT_V3_ARTIFACT_PATH,
) -> Dict[str, Any]:
    test_samples = load_v3_dataset(split="test")

    rss_before_mb = _get_rss_mb()

    old_v2 = _eval_bundle_on_samples(v2_path, test_samples) if v2_path.exists() else {"available": False}
    new_v3 = _eval_bundle_on_samples(v3_path, test_samples)
    rules_only = _eval_detector_fn(test_samples, detect_rules_only)
    hybrid_v3 = _eval_detector_fn(test_samples, detect_scam)

    rss_after_mb = _get_rss_mb()

    report = {
        "dataset_version": "3.0.0",
        "test_split_samples": len(test_samples),
        "test_label_counts": {
            lbl: sum(1 for s in test_samples if s.canonical_label == lbl)
            for lbl in LABELS_3
        },
        "rss_memory_mb": {
            "before_eval": rss_before_mb,
            "after_eval": rss_after_mb,
        },
        "old_ml_v2_on_v3_test": old_v2,
        "new_ml_v3_on_v3_test": new_v3,
        "rules_only_on_v3_test": rules_only,
        "hybrid_active_detector_on_v3_test": hybrid_v3,
    }

    save_path.parent.mkdir(parents=True, exist_ok=True)
    save_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    out = run_v3_evaluation()
    print(json.dumps(out, indent=2))
