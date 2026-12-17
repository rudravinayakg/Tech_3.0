"""Dataset validation, leakage checks, and 3-way held-out evaluation tests."""

from app.dataset import load_sample_conversations, summarize_dataset, validate_dataset
from app.detection import detect_scam
from app.evaluation import evaluate_held_out_test_set
from app.preprocessing.text_cleaner import clean_text, split_sentences


def test_dataset_size_splits_and_no_leakage():
    summary = summarize_dataset()
    assert summary["total"] >= 180
    assert set(summary["byLabel"].keys()) == {"suspicious", "normal", "uncertain"}
    assert summary["bySplit"]["train"] >= 100
    assert summary["bySplit"]["val"] >= 15
    assert summary["bySplit"]["test"] >= 50

    audit = validate_dataset()
    assert audit["valid"] is True
    assert audit["duplicate_ids"] == []
    assert audit["exact_duplicates"] == []
    assert audit["cross_split_leakage"] == []


def test_three_way_held_out_evaluation_metrics():
    report = evaluate_held_out_test_set()
    assert report["dataset_audit"]["valid"] is True
    assert report["test_sample_count"] >= 50

    # Improved v2 ML outperforms old v1 baseline; hybrid clears remaining edge cases (0 FP, 0 FN)
    assert report["rule_only"]["binary_scam_vs_non_scam"]["false_positives"] > 0
    assert report["ml_only"]["multiclass"]["accuracy"] >= report["old_ml_v1"]["multiclass"]["accuracy"]
    assert report["ml_only"]["binary_scam_vs_non_scam"]["false_positives"] < report["old_ml_v1"]["binary_scam_vs_non_scam"]["false_positives"]
    assert report["hybrid"]["multiclass"]["accuracy"] == 1.0
    assert report["hybrid"]["binary_scam_vs_non_scam"]["false_positives"] == 0
    assert report["hybrid"]["binary_scam_vs_non_scam"]["false_negatives"] == 0


def test_saved_v2_artifact_loaded_for_inference():
    res = detect_scam("I am from CBI. Share your OTP immediately.")
    nlp = res["nlp_prediction"]
    assert nlp["available"] is True
    assert nlp["artifact_loaded"] is True
    assert nlp["model_version"] == "2.0.0"
    assert nlp["predicted_label"] == "suspicious"
    assert isinstance(nlp["predicted_categories"], dict)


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
