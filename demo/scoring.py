"""Separate scoring of normalized-text slice validity, OCR box location, gold transcript match, and abstention.

Key boundary principle:
- `valid_span`: exactness against the normalized text submitted to the extractor.
- `right_evidence_ocr`: whether the cited span answers the question *within the submitted OCR text*.
- `matches_gold_transcript`: whether the cited answer agrees with the *true scanned document* (catches upstream OCR typos!).
- `right_evidence`: True only when BOTH `right_evidence_ocr` AND `matches_gold_transcript` hold.
- `location_status`: `"exact" | "approximate" | "partial_unmapped" | "unmapped"` back to OCR boxes (never inventing geometry).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from demo.receipt import ReceiptVerification, SpanVerification


@dataclass(frozen=True)
class CaseResult:
    case_id: str
    title: str
    category: str
    source_id: str
    question: str
    arm: str
    mode: str
    model: str | None
    version: str | None
    expected_outcome: str
    outcome: str
    case_passed: bool
    identity_valid: bool
    identity_error: str | None
    valid_span: bool | None
    right_evidence_ocr: bool | None
    matches_gold_transcript: bool | None
    right_evidence: bool | None
    abstained: bool
    right_abstention: bool | None
    location_status: str | None
    mapped_box_count: int
    end_to_end_ms: float | None
    provider_latency_ms: float | None
    tool_calls: int | None
    input_uncached_tokens: int | None
    input_cached_tokens: int | None
    output_tokens: int | None
    selector_tokens: int | None
    measured_cost: float | None
    request_id: str | None
    error: str | None
    gold_answer: str | None
    expected_spans: list[dict[str, Any]]
    label_notes: str
    receipt: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _span_matches_expected(span: SpanVerification, expected: dict[str, Any]) -> bool:
    if not span.valid_slice:
        return False
    if span.source_id != expected["source_id"]:
        return False
    exp_start = int(expected["start"])
    exp_end = int(expected["end"])
    if span.start == exp_start and span.end == exp_end:
        return True
    clause_start = int(expected.get("acceptable_clause_start", exp_start))
    clause_end = int(expected.get("acceptable_clause_end", exp_end))
    within_clause = clause_start <= span.start and span.end <= clause_end
    overlaps_target = max(span.start, exp_start) < min(span.end, exp_end)
    return within_clause and overlaps_target


def _matches_gold_answer(
    spans: list[SpanVerification],
    gold_answer: str | None,
    *,
    evidence_spans: list[SpanVerification] | None = None,
    expected_spans: list[dict[str, Any]] | None = None,
) -> bool:
    if gold_answer is None:
        return False
    target = gold_answer.strip()
    value_part = target.split(":", 1)[1].strip() if ":" in target else ""

    for sp in spans:
        if not sp.valid_slice or sp.actual_slice is None:
            continue
        actual = sp.actual_slice.strip()
        if target in sp.actual_slice or actual == target:
            return True

        # Atomic-span containment for label-prefixed gold answers (e.g., '$420.00' inside
        # 'Subtotal: $420.00') while rejecting mismatched values ('$435.00' != '$485.00')
        # or label-only substrings ('Subtotal').
        span_in_expected = (
            any(_span_matches_expected(sp, exp) for exp in expected_spans)
            if expected_spans
            else True
        )
        if not span_in_expected:
            continue

        if value_part and (value_part in actual or actual == value_part):
            return True

        if evidence_spans:
            for ev in evidence_spans:
                if (
                    ev.valid_slice
                    and ev.actual_slice is not None
                    and ev.source_id == sp.source_id
                    and ev.start <= sp.start
                    and sp.end <= ev.end
                    and target in ev.actual_slice
                ):
                    if value_part:
                        if value_part in actual or actual == value_part:
                            return True
                    elif len(actual) >= 3 and actual in target:
                        return True
    return False


def score_case(
    case_input: dict[str, Any],
    label: dict[str, Any],
    verification: ReceiptVerification,
    *,
    arm: str,
    mode: str,
    model: str | None,
    version: str | None,
    end_to_end_ms: float | None = None,
    provider_latency_ms: float | None = None,
    tool_calls: int | None = None,
    input_uncached_tokens: int | None = None,
    input_cached_tokens: int | None = None,
    output_tokens: int | None = None,
    selector_tokens: int | None = None,
    measured_cost: float | None = None,
    request_id: str | None = None,
    error: str | None = None,
) -> CaseResult:
    expected_outcome = str(label["expected_outcome"])
    expected_spans = list(label.get("expected_spans") or [])
    gold_answer = label.get("gold_answer")
    label_notes = str(label.get("notes", ""))

    first_mapping = (
        verification.spans[0].ocr_mapping
        if verification.spans and verification.spans[0].ocr_mapping is not None
        else None
    )
    # If return_evidence=True returned a wider validated evidence span covering the atomic
    # answer span (e.g., 'Subtotal: $420.00' covering '$420.00' across dehyphenated 'Sub-\ntotal'),
    # surface the wider span's non-exact OCR mapping so normalization uncertainty stays explicit.
    if (
        first_mapping is not None
        and first_mapping.get("location_status") == "exact"
        and verification.spans
        and verification.evidence_spans
    ):
        sp0 = verification.spans[0]
        for ev in verification.evidence_spans:
            if (
                ev.valid_slice
                and ev.ocr_mapping is not None
                and ev.source_id == sp0.source_id
                and ev.start <= sp0.start
                and sp0.end <= ev.end
                and (not expected_spans or any(_span_matches_expected(ev, exp) for exp in expected_spans))
                and ev.ocr_mapping.get("location_status") in {"approximate", "partial_unmapped", "unmapped"}
            ):
                first_mapping = ev.ocr_mapping
                break
    location_status = first_mapping["location_status"] if first_mapping else None
    mapped_box_count = len(first_mapping["boxes"]) if first_mapping else 0

    right_evidence_ocr: bool | None = None
    matches_gold: bool | None = None
    right_evidence: bool | None = None
    right_abstention: bool | None = None
    case_passed = False

    if error is not None or verification.status == "error":
        outcome = "error"
        right_evidence_ocr = False if expected_outcome == "answer" else None
        matches_gold = False if expected_outcome == "answer" else None
        right_evidence = False if expected_outcome == "answer" else None
        right_abstention = False if expected_outcome == "abstain" else None
    elif not verification.identity_valid:
        outcome = "identity_mismatch"
        right_evidence_ocr = False if expected_outcome == "answer" else None
        matches_gold = False if expected_outcome == "answer" else None
        right_evidence = False if expected_outcome == "answer" else None
        right_abstention = False if expected_outcome == "abstain" else None
    elif expected_outcome == "abstain":
        if verification.abstained:
            outcome = "correct_abstention"
            right_abstention = True
            case_passed = True
        else:
            outcome = "false_positive_citation"
            right_abstention = False
            right_evidence = False
            right_evidence_ocr = False
            matches_gold = False
    elif expected_outcome == "answer":
        if verification.abstained:
            outcome = "missed_answer"
            right_evidence_ocr = False
            matches_gold = False
            right_evidence = False
            right_abstention = False
        elif not verification.valid_slice:
            outcome = "invalid_slice"
            right_evidence_ocr = False
            matches_gold = False
            right_evidence = False
        else:
            matched_ocr = any(
                _span_matches_expected(sp, exp)
                for sp in verification.spans
                for exp in expected_spans
            )
            gold_ok = _matches_gold_answer(
                verification.spans,
                gold_answer,
                evidence_spans=verification.evidence_spans,
                expected_spans=expected_spans,
            )
            right_evidence_ocr = matched_ocr
            matches_gold = gold_ok

            if matched_ocr and gold_ok:
                right_evidence = True
                case_passed = True
                if location_status == "unmapped":
                    outcome = "verified_unmapped_geometry"
                elif location_status == "approximate":
                    outcome = "verified_approximate_box"
                else:
                    outcome = "verified_exact_box"
            elif matched_ocr and not gold_ok:
                # Upstream OCR transcription mistake: extractor was faithful to OCR text,
                # but OCR text disagrees with the gold transcript of the scanned page!
                right_evidence = False
                case_passed = False
                outcome = "ocr_upstream_typo"
            else:
                right_evidence = False
                case_passed = False
                outcome = "valid_slice_wrong_evidence"
    else:
        raise ValueError(f"Unknown expected_outcome: {expected_outcome!r}")

    return CaseResult(
        case_id=str(case_input["case_id"]),
        title=str(case_input["title"]),
        category=str(case_input["category"]),
        source_id=str(case_input["source_id"]),
        question=str(case_input["question"]),
        arm=arm,
        mode=mode,
        model=model,
        version=version,
        expected_outcome=expected_outcome,
        outcome=outcome,
        case_passed=case_passed,
        identity_valid=verification.identity_valid,
        identity_error=verification.identity_error,
        valid_span=verification.valid_slice,
        right_evidence_ocr=right_evidence_ocr,
        matches_gold_transcript=matches_gold,
        right_evidence=right_evidence,
        abstained=verification.abstained,
        right_abstention=right_abstention,
        location_status=location_status,
        mapped_box_count=mapped_box_count,
        end_to_end_ms=end_to_end_ms,
        provider_latency_ms=provider_latency_ms,
        tool_calls=tool_calls,
        input_uncached_tokens=input_uncached_tokens,
        input_cached_tokens=input_cached_tokens,
        output_tokens=output_tokens,
        selector_tokens=selector_tokens,
        measured_cost=measured_cost,
        request_id=request_id,
        error=error,
        gold_answer=gold_answer,
        expected_spans=expected_spans,
        label_notes=label_notes,
        receipt=verification.to_dict(),
    )


def summarize_results(results: list[CaseResult]) -> dict[str, Any]:
    total = len(results)
    answerable = [r for r in results if r.expected_outcome == "answer"]
    unanswerable = [r for r in results if r.expected_outcome == "abstain"]

    identity_valid_count = sum(1 for r in results if r.identity_valid)
    identity_mismatch_count = sum(1 for r in results if r.outcome == "identity_mismatch")
    cited = [r for r in results if r.valid_span is not None]
    valid_slice_count = sum(1 for r in cited if r.valid_span is True)

    ocr_evidence_correct = sum(1 for r in answerable if r.right_evidence_ocr is True)
    gold_evidence_correct = sum(1 for r in answerable if r.right_evidence is True)
    ocr_typo_failures = sum(1 for r in results if r.outcome == "ocr_upstream_typo")
    wrong_evidence_valid_slice = sum(
        1 for r in results if r.outcome == "valid_slice_wrong_evidence"
    )
    false_abstentions = sum(1 for r in answerable if r.abstained)
    unanswerable_correct = sum(1 for r in unanswerable if r.right_abstention is True)
    overall_passed = sum(1 for r in results if r.case_passed)
    errors = sum(1 for r in results if r.outcome == "error")

    exact_box_count = sum(1 for r in results if r.location_status == "exact")
    approximate_box_count = sum(1 for r in results if r.location_status == "approximate")
    unmapped_span_count = sum(
        1 for r in results if r.location_status in {"unmapped", "partial_unmapped"}
    )

    measured_tokens = [r.input_uncached_tokens for r in results if r.input_uncached_tokens is not None]
    measured_costs = [r.measured_cost for r in results if r.measured_cost is not None]
    total_input_tokens = sum(measured_tokens) if measured_tokens else None
    total_cost_usd = round(sum(measured_costs), 9) if measured_costs else None
    tokens_per_success = (
        round(total_input_tokens / overall_passed, 2)
        if total_input_tokens is not None and overall_passed > 0
        else None
    )

    return {
        "total_cases": total,
        "answerable_cases": len(answerable),
        "unanswerable_cases": len(unanswerable),
        "identity_valid_count": identity_valid_count,
        "identity_mismatch_count": identity_mismatch_count,
        "cited_cases": len(cited),
        "valid_slice_count": valid_slice_count,
        "ocr_evidence_correct_count": ocr_evidence_correct,
        "gold_evidence_correct_count": gold_evidence_correct,
        "gold_answerable_recall": (
            round(gold_evidence_correct / len(answerable), 4) if answerable else None
        ),
        "ocr_upstream_typo_count": ocr_typo_failures,
        "valid_slice_wrong_evidence_count": wrong_evidence_valid_slice,
        "false_abstention_count": false_abstentions,
        "unanswerable_correct_abstention_count": unanswerable_correct,
        "abstention_accuracy": (
            round(unanswerable_correct / len(unanswerable), 4) if unanswerable else None
        ),
        "exact_box_count": exact_box_count,
        "approximate_box_count": approximate_box_count,
        "unmapped_span_count": unmapped_span_count,
        "overall_passed_count": overall_passed,
        "error_count": errors,
        "total_input_tokens": total_input_tokens,
        "total_cost_usd": total_cost_usd,
        "tokens_per_success": tokens_per_success,
    }
