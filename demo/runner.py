"""Fixture loader, runner, terminal formatter, and artifact writer for ocr-to-evidence."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from demo import __version__
from demo.live import DEFAULT_EFFORT, DEFAULT_MAX_CALLS, DEFAULT_MODEL, extract_live, resolve_live_config
from demo.normalizer import NormalizedOcrDocument, normalize_ocr_blocks
from demo.overlay import render_static_overlay_html
from demo.receipt import verify_receipt
from demo.scoring import CaseResult, score_case, summarize_results


def default_fixtures_dir() -> Path:
    pkg_adjacent = Path(__file__).resolve().parent.parent / "fixtures"
    if pkg_adjacent.is_dir():
        return pkg_adjacent
    cwd_fixtures = Path.cwd() / "fixtures"
    if cwd_fixtures.is_dir():
        return cwd_fixtures
    return pkg_adjacent


def load_fixtures(
    fixtures_dir: Path | None = None,
) -> tuple[
    NormalizedOcrDocument,
    dict[str, Any],
    bytes,
    list[dict[str, Any]],
    dict[str, dict[str, Any]],
    dict[str, Any],
]:
    """Load OCR blocks, serialize normalized text, and load gold transcript + separated inputs/labels."""
    root = fixtures_dir or default_fixtures_dir()
    ocr_raw = json.loads((root / "ocr_blocks.json").read_text(encoding="utf-8"))
    gold_raw = json.loads((root / "gold_transcript.json").read_text(encoding="utf-8"))
    svg_bytes = (root / "synthetic_receipt.svg").read_bytes()
    inputs_raw = json.loads((root / "inputs.json").read_text(encoding="utf-8"))
    labels_raw = json.loads((root / "labels.json").read_text(encoding="utf-8"))
    receipts_raw = json.loads((root / "synthetic_receipts.json").read_text(encoding="utf-8"))

    doc = normalize_ocr_blocks(ocr_raw)
    if not doc.verify_self_digest():
        raise ValueError(f"Normalized OCR document SHA-256 self-check failed for {doc.source_id}")

    return doc, gold_raw, svg_bytes, list(inputs_raw["cases"]), dict(labels_raw["labels"]), receipts_raw


def run_ocr_boundary(
    *,
    mode: str = "fixture",
    fixtures_dir: Path | None = None,
    model: str = DEFAULT_MODEL,
    effort: str = DEFAULT_EFFORT,
    max_calls: int = DEFAULT_MAX_CALLS,
    api_base: str | None = None,
) -> tuple[dict[str, Any], bytes]:
    """Run the `ocr-boundary` demo in offline fixture or explicit live mode."""
    if mode not in {"fixture", "live"}:
        raise ValueError(f"Unsupported mode: {mode!r} (expected 'fixture' or 'live')")

    doc, gold_raw, svg_bytes, cases, labels_by_id, synthetic_bundle = load_fixtures(fixtures_dir)
    docs_by_id = {doc.source_id: doc}
    results: list[CaseResult] = []

    if mode == "fixture":
        receipts_map = synthetic_bundle["receipts"]
        for case in cases:
            cid = case["case_id"]
            label = labels_by_id[cid]
            receipt = receipts_map[cid]
            verification = verify_receipt(
                receipt,
                docs_by_id,
                expected_source_id=case["source_id"],
            )
            results.append(
                score_case(
                    case,
                    label,
                    verification,
                    arm="ocr-boundary-verifier",
                    mode="fixture",
                    model=None,
                    version=__version__,
                )
            )
        report_label = "SYNTHETIC FIXTURE REPLAY (live not run)"
        live_run = False
        used_model: str | None = None
    else:
        api_key, resolved_base = resolve_live_config(
            num_requests=len(cases),
            max_calls=max_calls,
            api_base=api_base,
        )
        for case in cases:
            cid = case["case_id"]
            label = labels_by_id[cid]
            live_resp = extract_live(
                api_key=api_key,
                api_base=resolved_base,
                doc=doc,
                question=case["question"],
                model=model,
                effort=effort,
            )
            verification = verify_receipt(
                live_resp.receipt,
                docs_by_id,
                expected_source_id=case["source_id"],
            )
            results.append(
                score_case(
                    case,
                    label,
                    verification,
                    arm="lanius-live",
                    mode="live",
                    model=live_resp.model,
                    version=__version__,
                    end_to_end_ms=live_resp.end_to_end_ms,
                    provider_latency_ms=live_resp.provider_latency_ms,
                    tool_calls=1,
                    input_uncached_tokens=live_resp.input_uncached_tokens,
                    measured_cost=live_resp.measured_cost_usd,
                    request_id=live_resp.request_id,
                    error=live_resp.error,
                )
            )
        report_label = f"LIVE RUN (Lanius {model})"
        live_run = True
        used_model = model

    summary = summarize_results(results)
    generated_at = (
        "deterministic-fixture"
        if mode == "fixture"
        else datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    )

    report = {
        "schema_version": "1.0",
        "fixture_id": "ocr-to-evidence-receipt-v1",
        "variant": "ocr-boundary",
        "mode": mode,
        "live_run": live_run,
        "label": report_label,
        "model": used_model,
        "tool_version": __version__,
        "generated_at": generated_at,
        "summary": summary,
        "document": {
            "source_id": doc.source_id,
            "name": doc.name,
            "version": doc.version,
            "page_width": doc.page_width,
            "page_height": doc.page_height,
            "line_ending_mode": doc.line_ending_mode,
            "normalization_policy": doc.normalization_policy,
            "text_sha256": doc.text_sha256,
            "raw_total_codepoints": doc.raw_total_codepoints,
            "raw_total_utf8_bytes": doc.raw_total_utf8_bytes,
            "normalized_codepoints": doc.normalized_codepoints,
            "normalized_utf8_bytes": doc.normalized_utf8_bytes,
            "text": doc.text,
            "blocks": [b.to_dict() for b in doc.blocks],
        },
        "gold_transcript": gold_raw,
        "cases": [r.to_dict() for r in results],
    }
    return report, svg_bytes


def _yn(val: bool | None) -> str:
    if val is True:
        return "YES"
    if val is False:
        return "NO"
    return "n/a"


def format_terminal_report(report: dict[str, Any]) -> str:
    d = report["document"]
    lines: list[str] = []
    lines.append("=" * 104)
    lines.append(f"ocr-to-evidence :: {report['variant']} :: {report['label']}")
    lines.append("=" * 104)
    if not report["live_run"]:
        lines.append(
            "NOTE: Offline synthetic fixture replay — live not run. "
            "Metrics below demonstrate the OCR->normalized-text->evidence boundary, not live model accuracy."
        )
    else:
        lines.append(
            f"NOTE: Live API run against Lanius ({report['model']}) at {report['generated_at']}."
        )
    lines.append(
        f"Source: {d['source_id']} v{d['version']} | sha256={d['text_sha256'][:16]}... | "
        f"raw OCR={d['raw_total_codepoints']} cp ({d['raw_total_utf8_bytes']} B) -> "
        f"normalized={d['normalized_codepoints']} cp ({d['normalized_utf8_bytes']} B)"
    )
    lines.append(f"Normalization policy: {d['normalization_policy']}")
    lines.append("")

    header = (
        f"{'CASE ID':<30} {'ID':<4} {'SLICE':<5} {'OCR_EV':<6} {'GOLD':<5} "
        f"{'BOX_MAP':<12} {'BOXES':<5} {'VERDICT':<28}"
    )
    lines.append(header)
    lines.append("-" * 104)

    for c in report["cases"]:
        loc = c["location_status"] or "n/a"
        verdict = ("PASS " if c["case_passed"] else "FAIL ") + c["outcome"]
        lines.append(
            f"{c['case_id']:<30} "
            f"{_yn(c['identity_valid']):<4} "
            f"{_yn(c['valid_span']):<5} "
            f"{_yn(c['right_evidence_ocr']):<6} "
            f"{_yn(c['matches_gold_transcript']):<5} "
            f"{loc:<12} "
            f"{c['mapped_box_count']:<5} "
            f"{verdict:<28}"
        )

    lines.append("-" * 104)
    lines.append("Boundary Highlights (Normalized Offsets vs OCR Boxes vs Gold Transcript):")
    for c in report["cases"]:
        spans = c["receipt"].get("spans") or []
        if c["valid_span"] is True and spans:
            sp = spans[0]
            lr = sp["line_range"]
            m = sp["ocr_mapping"]
            rules_str = f", rules={m['rules_applied']}" if m["rules_applied"] else ""
            lines.append(
                f"  - {c['case_id']}: cp[{sp['start']}:{sp['end']}] "
                f"bytes[{sp['utf8_byte_start']}:{sp['utf8_byte_end']}] "
                f"L{lr['start_line']}:C{lr['start_col']} -> {sp['actual_slice']!r} "
                f"| map={m['location_status']} (boxes={len(m['boxes'])}{rules_str})"
            )
            if c["outcome"] == "ocr_upstream_typo":
                lines.append(
                    f"      [OCR TYPO VISIBLE] : Faithful to normalized OCR text ({sp['actual_slice']!r}), "
                    f"but scanned receipt gold transcript is {c['gold_answer']!r}!"
                )
            elif c["outcome"] == "valid_slice_wrong_evidence":
                lines.append(
                    f"      [WRONG FIELD]      : Valid verbatim OCR slice ({sp['actual_slice']!r}) in "
                    f"{m['block_ids']}, expected {c['gold_answer']!r}!"
                )
            elif m["location_status"] == "unmapped":
                lines.append(
                    "      [UNMAPPED]         : OCR block has bbox=null; explicitly marked unmapped (0 boxes invented)."
                )
        elif c["outcome"] == "identity_mismatch":
            lines.append(
                f"  - {c['case_id']}: REJECTED ({c['identity_error']}: claimed "
                f"{c['receipt']['claimed_sha256'][:12]}... != actual {c['receipt']['actual_sha256'][:12]}...; 0 boxes mapped)"
            )
        elif c["outcome"] == "correct_abstention":
            lines.append(f"  - {c['case_id']}: Correct abstention (status={c['receipt']['status']}, 0 spans)")
        elif c["outcome"] == "missed_answer":
            lines.append(
                f"  - {c['case_id']}: [RECALL FAIL] False abstention; gold answer is {c['gold_answer']!r}"
            )
        elif c["outcome"] == "error":
            lines.append(f"  - {c['case_id']}: [ERROR] {c['error']}")

    s = report["summary"]
    lines.append("")
    lines.append("Summary:")
    lines.append(
        f"  Overall passed (gold)    : {s['overall_passed_count']}/{s['total_cases']} "
        f"(identity valid: {s['identity_valid_count']}/{s['total_cases']}, "
        f"rejected: {s['identity_mismatch_count']})"
    )
    lines.append(
        f"  Valid normalized slices  : {s['valid_slice_count']}/{s['cited_cases']} "
        f"(wrong-field valid slices: {s['valid_slice_wrong_evidence_count']})"
    )
    lines.append(
        f"  OCR-text vs Gold recall  : OCR-text {s['ocr_evidence_correct_count']}/{s['answerable_cases']} | "
        f"Gold transcript {s['gold_evidence_correct_count']}/{s['answerable_cases']} "
        f"(upstream OCR typos: {s['ocr_upstream_typo_count']}, false abstentions: {s['false_abstention_count']})"
    )
    lines.append(
        f"  OCR box translation      : exact={s['exact_box_count']}, "
        f"approximate={s['approximate_box_count']}, unmapped={s['unmapped_span_count']} (0 boxes invented)"
    )
    lines.append(
        f"  Unanswerable abstention  : {s['unanswerable_correct_abstention_count']}/{s['unanswerable_cases']}"
    )
    if report["live_run"]:
        lines.append(
            f"  Measured billing         : input_tokens={s['total_input_tokens']}, "
            f"cost_usd={s['total_cost_usd']}, tokens_per_success={s['tokens_per_success']}"
        )
    else:
        lines.append("  Live API status          : live not run")
    return "\n".join(lines) + "\n"


def write_outputs(
    report: dict[str, Any],
    svg_bytes: bytes,
    *,
    json_out: Path | None = None,
    html_out: Path | None = None,
) -> None:
    if json_out is not None:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if html_out is not None:
        html_out.parent.mkdir(parents=True, exist_ok=True)
        html_out.write_text(render_static_overlay_html(report, svg_bytes), encoding="utf-8")
