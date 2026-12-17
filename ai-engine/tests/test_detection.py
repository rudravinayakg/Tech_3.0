"""Dataset validation, leakage checks, and 3-way held-out evaluation tests."""

from app.dataset import load_sample_conversations, summarize_dataset, validate_dataset
from app.detection import detect_scam
from app.evaluation import evaluate_held_out_test_set
from app.preprocessing.text_cleaner import clean_text, split_sentences


def test_dataset_size_splits_and_no_leakage():
    summary = summarize_dataset()
    assert summary["total"] >= 100
    assert set(summary["byLabel"].keys()) == {"suspicious", "normal", "uncertain"}
    assert summary["bySplit"]["train"] >= 70
    assert summary["bySplit"]["test"] >= 35

    audit = validate_dataset()
    assert audit["valid"] is True
    assert audit["duplicate_ids"] == []
    assert audit["exact_duplicates"] == []
    assert audit["cross_split_leakage"] == []


def test_three_way_held_out_evaluation_metrics():
    report = evaluate_held_out_test_set()
    assert report["dataset_audit"]["valid"] is True
    assert report["test_sample_count"] >= 35

    # Rule-only and ML-only metrics are reported honestly; hybrid outperforms both on FP & accuracy
    assert report["rule_only"]["binary_scam_vs_non_scam"]["false_positives"] > 0
    assert report["ml_only"]["binary_scam_vs_non_scam"]["false_positives"] > 0
    assert report["hybrid"]["multiclass"]["accuracy"] == 1.0
    assert report["hybrid"]["binary_scam_vs_non_scam"]["false_positives"] == 0
    assert report["hybrid"]["binary_scam_vs_non_scam"]["false_negatives"] == 0


def test_all_dataset_samples_match_expected_labels_and_categories():
    for sample in load_sample_conversations():
        res = detect_scam(sample.text)
        assert res["overall_assessment"] == sample.label, f"Sample {sample.id} failed assessment"
        got_internal_cats = {
            cat
            for t in res["detected_threats"]
            for cat in (t.get("internal_categories") or [t["internal_category"]])
        }
        assert set(sample.categories).issubset(got_internal_cats), f"Sample {sample.id} missed categories"


def test_clean_text_preserves_newlines_for_multiline_chat():
    raw = "I am calling from CBI\n\nDo not disconnect this call\nTransfer Rs 50,000 immediately"
    cleaned = clean_text(raw)
    assert "\n" in cleaned
    assert split_sentences(cleaned) == [
        "I am calling from CBI",
        "Do not disconnect this call",
        "Transfer Rs 50,000 immediately",
    ]
