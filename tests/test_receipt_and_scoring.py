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


def test_atomic_span_and_return_evidence_scoring_preserves_typo_and_wrong_field() -> None:
    from demo.scoring import score_case

    doc, _, _, cases, labels, _ = load_fixtures()
    docs = {doc.source_id: doc}
    case_by_id = {c["case_id"]: c for c in cases}

    # 1. case-03 with atomic '$420.00' + wider evidence 'Subtotal: $420.00' -> PASS + approximate box
    sub_full = "Subtotal: $420.00"
    sub_full_start = doc.text.index(sub_full)
    amt_420 = "$420.00"
    amt_420_start = doc.text.index(amt_420, sub_full_start)
    ver_c3_ev = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [
                {
                    "source_id": doc.source_id,
                    "start": amt_420_start,
                    "end": amt_420_start + len(amt_420),
                    "text": amt_420,
                    "score": 0.99,
                }
            ],
            "evidence_spans": [
                {
                    "source_id": doc.source_id,
                    "start": sub_full_start,
                    "end": sub_full_start + len(sub_full),
                    "text": sub_full,
                    "score": 0.99,
                }
            ],
        },
        docs,
        expected_source_id=doc.source_id,
    )
    assert ver_c3_ev.valid_slice is True
    assert len(ver_c3_ev.evidence_spans) == 1
    assert ver_c3_ev.evidence_spans[0].valid_slice is True
    res_c3_ev = score_case(
        case_by_id["case-03-approx-dehyphenation"],
        labels["case-03-approx-dehyphenation"],
        ver_c3_ev,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert res_c3_ev.case_passed is True
    assert res_c3_ev.right_evidence_ocr is True
    assert res_c3_ev.matches_gold_transcript is True
    assert res_c3_ev.location_status == "approximate"
    assert res_c3_ev.outcome == "verified_approximate_box"

    # 2. case-03 with atomic '$420.00' alone (no evidence_spans) -> STILL PASSES gold value check
    ver_c3_atomic = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [
                {
                    "source_id": doc.source_id,
                    "start": amt_420_start,
                    "end": amt_420_start + len(amt_420),
                    "text": amt_420,
                }
            ],
        },
        docs,
        expected_source_id=doc.source_id,
    )
    res_c3_atomic = score_case(
        case_by_id["case-03-approx-dehyphenation"],
        labels["case-03-approx-dehyphenation"],
        ver_c3_atomic,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert res_c3_atomic.case_passed is True
    assert res_c3_atomic.matches_gold_transcript is True

    # 3. NEGATIVE: case-03 with label-only substring 'Subtotal' (missing '$420.00') STILL FAILS
    ver_c3_label_only = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [
                {
                    "source_id": doc.source_id,
                    "start": sub_full_start,
                    "end": sub_full_start + len("Subtotal"),
                    "text": "Subtotal",
                }
            ],
        },
        docs,
        expected_source_id=doc.source_id,
    )
    res_c3_label_only = score_case(
        case_by_id["case-03-approx-dehyphenation"],
        labels["case-03-approx-dehyphenation"],
        ver_c3_label_only,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert res_c3_label_only.matches_gold_transcript is False
    assert res_c3_label_only.case_passed is False

    # 4. NEGATIVE: case-04 upstream OCR typo ($435.00 vs $485.00) STILL FAILS even with evidence_spans
    tot_full = "Total Due: $435.00"
    tot_full_start = doc.text.index(tot_full)
    amt_435 = "$435.00"
    amt_435_start = doc.text.index(amt_435, tot_full_start)
    ver_c4 = verify_receipt(
        {
            "source_id": doc.source_id,
            "text_sha256": doc.text_sha256,
            "status": "answered",
            "spans": [
                {
                    "source_id": doc.source_id,
                    "start": amt_435_start,
                    "end": amt_435_start + len(amt_435),
                    "text": amt_435,
                }
            ],
            "evidence_spans": [
                {
                    "source_id": doc.source_id,
                    "start": tot_full_start,
                    "end": tot_full_start + len(tot_full),
                    "text": tot_full,
                }
            ],
        },
        docs,
        expected_source_id=doc.source_id,
    )
    res_c4 = score_case(
        case_by_id["case-04-ocr-typo-visible"],
        labels["case-04-ocr-typo-visible"],
        ver_c4,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert res_c4.right_evidence_ocr is True
    assert res_c4.matches_gold_transcript is False
    assert res_c4.case_passed is False
    assert res_c4.outcome == "ocr_upstream_typo"

    # 5. NEGATIVE: case-06 wrong field (Subtotal '$420.00' cited for Tax '$65.00') STILL FAILS
    res_c6_wrong = score_case(
        case_by_id["case-06-wrong-field-verbatim"],
        labels["case-06-wrong-field-verbatim"],
        ver_c3_ev,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert res_c6_wrong.valid_span is True
    assert res_c6_wrong.right_evidence_ocr is False
    assert res_c6_wrong.case_passed is False
    assert res_c6_wrong.outcome == "valid_slice_wrong_evidence"
