"""Unit tests for receipt verification, OCR typo visibility, and separated scoring."""

from __future__ import annotations

from demo.receipt import verify_receipt
from demo.runner import load_fixtures, run_ocr_boundary


def test_inputs_are_separated_from_labels() -> None:
    _, _, _, cases, labels, _ = load_fixtures()
    assert len(cases) == 9
    for c in cases:
        assert "expected_outcome" not in c
        assert "expected_spans" not in c
        assert "gold_answer" not in c
        assert c["case_id"] in labels


def test_fixture_replay_preserves_ocr_typo_and_separates_all_verdicts() -> None:
    report, _ = run_ocr_boundary(mode="fixture")
    assert report["live_run"] is False
    assert "SYNTHETIC FIXTURE REPLAY" in report["label"]

    by_id = {c["case_id"]: c for c in report["cases"]}

    # 1. Exact box match
    c1 = by_id["case-01-exact-invoice-id"]
    assert c1["case_passed"] is True
    assert c1["valid_span"] is True
    assert c1["location_status"] == "exact"
    assert c1["mapped_box_count"] == 1
    assert c1["outcome"] == "verified_exact_box"

    # 2 & 3. Approximate normalization mappings (ligature + dehyphenation)
    for cid in ("case-02-approx-ligature", "case-03-approx-dehyphenation"):
        c = by_id[cid]
        assert c["case_passed"] is True
        assert c["valid_span"] is True
        assert c["location_status"] == "approximate"
        assert c["mapped_box_count"] == 1
        assert c["outcome"] == "verified_approximate_box"

    # 4. Upstream OCR typo remains visible ($435.00 in OCR vs $485.00 in gold transcript)
    typo = by_id["case-04-ocr-typo-visible"]
    assert typo["identity_valid"] is True
    assert typo["valid_span"] is True
    assert typo["location_status"] == "exact"
    assert typo["mapped_box_count"] == 1
    assert typo["right_evidence_ocr"] is True
    assert typo["matches_gold_transcript"] is False
    assert typo["right_evidence"] is False
    assert typo["case_passed"] is False
    assert typo["outcome"] == "ocr_upstream_typo"
    assert typo["receipt"]["spans"][0]["actual_slice"] == "$435.00"
    assert typo["gold_answer"] == "$485.00"

    # 5. Unmapped null-bbox span is verified on text and explicitly unmapped (0 boxes invented)
    unmapped = by_id["case-05-unmapped-missing-box"]
    assert unmapped["valid_span"] is True
    assert unmapped["matches_gold_transcript"] is True
    assert unmapped["location_status"] == "unmapped"
    assert unmapped["mapped_box_count"] == 0
    assert unmapped["case_passed"] is True
    assert unmapped["outcome"] == "verified_unmapped_geometry"

    # 6. Valid verbatim OCR slice from WRONG field fails scoring
    wrong = by_id["case-06-wrong-field-verbatim"]
    assert wrong["valid_span"] is True
    assert wrong["location_status"] == "exact"
    assert wrong["right_evidence_ocr"] is False
    assert wrong["right_evidence"] is False
    assert wrong["case_passed"] is False
    assert wrong["outcome"] == "valid_slice_wrong_evidence"

    # 7. Digest mismatch rejected before box mapping
    bad_digest = by_id["case-07-digest-mismatch"]
    assert bad_digest["identity_valid"] is False
    assert bad_digest["identity_error"] == "source_digest_mismatch"
    assert bad_digest["valid_span"] is False
    assert bad_digest["mapped_box_count"] == 0
    assert bad_digest["case_passed"] is False
    assert bad_digest["outcome"] == "identity_mismatch"

    # 8. Correct abstention passes
    good_abst = by_id["case-08-correct-abstention"]
    assert good_abst["valid_span"] is None
    assert good_abst["abstained"] is True
    assert good_abst["right_abstention"] is True
    assert good_abst["case_passed"] is True
    assert good_abst["outcome"] == "correct_abstention"

    # 9. False abstention fails recall
    bad_abst = by_id["case-09-false-abstention"]
    assert bad_abst["valid_span"] is None
    assert bad_abst["abstained"] is True
    assert bad_abst["right_abstention"] is False
    assert bad_abst["right_evidence"] is False
    assert bad_abst["case_passed"] is False
    assert bad_abst["outcome"] == "missed_answer"

    s = report["summary"]
    assert s["total_cases"] == 9
    assert s["overall_passed_count"] == 5
    assert s["valid_slice_count"] == 6
    assert s["ocr_evidence_correct_count"] == 5
    assert s["gold_evidence_correct_count"] == 4
    assert s["ocr_upstream_typo_count"] == 1
    assert s["valid_slice_wrong_evidence_count"] == 1
    assert s["identity_mismatch_count"] == 1
    assert s["false_abstention_count"] == 1
    assert s["unmapped_span_count"] == 1


def test_receipt_verifier_rejects_bad_offsets_and_mismatched_text() -> None:
    doc, _, _, _, _, _ = load_fixtures()
    docs = {doc.source_id: doc}

    v_oob = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [{"source_id": doc.source_id, "start": 0, "end": 9999, "text": "x"}],
        },
        docs,
    )
    assert v_oob.valid_slice is False
    assert v_oob.spans[0].error == "offset_out_of_bounds"
    assert v_oob.spans[0].ocr_mapping is None

    v_text = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [{"source_id": doc.source_id, "start": 0, "end": 8, "text": "WRONG"}],
        },
        docs,
    )
    assert v_text.valid_slice is False
    assert v_text.spans[0].error == "span_text_mismatch"
    assert v_text.spans[0].ocr_mapping is None

    v_bool = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [{"source_id": doc.source_id, "start": False, "end": True, "text": "["}],
        },
        docs,
    )
    assert v_bool.valid_slice is False
    assert v_bool.spans[0].error == "non_integer_offsets"


def test_common_metric_fields_present_with_nulls_in_fixture_mode() -> None:
    report, _ = run_ocr_boundary(mode="fixture")
    required = {
        "case_id",
        "arm",
        "mode",
        "model",
        "version",
        "outcome",
        "valid_span",
        "right_evidence",
        "abstained",
        "end_to_end_ms",
        "tool_calls",
        "input_uncached_tokens",
        "input_cached_tokens",
        "output_tokens",
        "selector_tokens",
        "measured_cost",
    }
    for c in report["cases"]:
        assert required.issubset(c.keys())
        assert c["input_uncached_tokens"] is None
        assert c["measured_cost"] is None
