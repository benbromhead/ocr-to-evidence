"""Evidence receipt verification and OCR block coordinate translation.

Coordinate contract:
- Span offsets [start, end) are half-open Unicode code-point indices into the
  exact *normalized submitted text* (`doc.text[start:end] == span.text`).
- UTF-8 byte offsets [utf8_byte_start, utf8_byte_end) are computed alongside
  code-point offsets so the byte vs. code-point boundary is always explicit.
- 1-based line/column ranges are derived directly from the exact submitted text.
- Only spans passing source identity and slice checks are mapped back through
  the OCR normalization map; unmapped chars / null bboxes never get invented boxes.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import hashlib
from typing import Any

from demo.normalizer import NormalizedOcrDocument, map_span_to_ocr


def compute_text_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _line_col_at(text: str, target_idx: int) -> tuple[int, int]:
    line = 1
    col = 1
    i = 0
    while i < target_idx:
        ch = text[i]
        if ch == "\r":
            if i + 1 < len(text) and text[i + 1] == "\n":
                if i + 1 == target_idx:
                    return line, col + 1
                line += 1
                col = 1
                i += 2
                continue
            line += 1
            col = 1
            i += 1
        elif ch == "\n":
            line += 1
            col = 1
            i += 1
        else:
            col += 1
            i += 1
    return line, col


def derive_line_range(text: str, start: int, end: int) -> dict[str, int]:
    if not (0 <= start < end <= len(text)):
        raise ValueError(f"Invalid half-open span [{start}, {end}) for len={len(text)}")
    start_line, start_col = _line_col_at(text, start)
    end_line, end_col = _line_col_at(text, end - 1)
    return {
        "start_line": start_line,
        "start_col": start_col,
        "end_line": end_line,
        "end_col": end_col,
    }


def codepoint_to_utf8_byte_range(text: str, start: int, end: int) -> tuple[int, int]:
    byte_start = len(text[:start].encode("utf-8"))
    byte_end = byte_start + len(text[start:end].encode("utf-8"))
    return byte_start, byte_end


@dataclass(frozen=True)
class SpanVerification:
    source_id: str
    start: int
    end: int
    claimed_text: str
    actual_slice: str | None
    score: float | None
    bounds_valid: bool
    verbatim_match: bool
    valid_slice: bool
    error: str | None
    line_range: dict[str, int] | None
    utf8_byte_start: int | None
    utf8_byte_end: int | None
    ocr_mapping: dict[str, Any] | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class ReceiptVerification:
    source_id: str
    claimed_sha256: str
    actual_sha256: str | None
    status: str
    confidence: float | None
    identity_valid: bool
    identity_error: str | None
    abstained: bool
    valid_slice: bool | None
    spans: list[SpanVerification]
    evidence_spans: list[SpanVerification] = field(default_factory=list)
    raw_api_status: str | None = None
    diagnostics: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["spans"] = [s.to_dict() for s in self.spans]
        data["evidence_spans"] = [s.to_dict() for s in self.evidence_spans]
        return data


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _verify_span_item(
    raw: dict[str, Any],
    *,
    source_id: str,
    doc: NormalizedOcrDocument | None,
    identity_valid: bool,
    identity_error: str | None,
) -> SpanVerification:
    span_src_id = str(raw.get("source_id", source_id))
    start = raw.get("start")
    end = raw.get("end")
    claimed_text = str(raw.get("text", ""))
    span_score = raw.get("score")

    if not identity_valid or doc is None:
        return SpanVerification(
            source_id=span_src_id,
            start=start if _is_int(start) else -1,
            end=end if _is_int(end) else -1,
            claimed_text=claimed_text,
            actual_slice=None,
            score=span_score,
            bounds_valid=False,
            verbatim_match=False,
            valid_slice=False,
            error=identity_error or "identity_mismatch",
            line_range=None,
            utf8_byte_start=None,
            utf8_byte_end=None,
            ocr_mapping=None,
        )

    if span_src_id != source_id:
        return SpanVerification(
            source_id=span_src_id,
            start=start if _is_int(start) else -1,
            end=end if _is_int(end) else -1,
            claimed_text=claimed_text,
            actual_slice=None,
            score=span_score,
            bounds_valid=False,
            verbatim_match=False,
            valid_slice=False,
            error="span_source_id_mismatch",
            line_range=None,
            utf8_byte_start=None,
            utf8_byte_end=None,
            ocr_mapping=None,
        )

    if not (_is_int(start) and _is_int(end)):
        return SpanVerification(
            source_id=span_src_id,
            start=-1,
            end=-1,
            claimed_text=claimed_text,
            actual_slice=None,
            score=span_score,
            bounds_valid=False,
            verbatim_match=False,
            valid_slice=False,
            error="non_integer_offsets",
            line_range=None,
            utf8_byte_start=None,
            utf8_byte_end=None,
            ocr_mapping=None,
        )

    bounds_valid = 0 <= start < end <= len(doc.text)
    if not bounds_valid:
        return SpanVerification(
            source_id=span_src_id,
            start=start,
            end=end,
            claimed_text=claimed_text,
            actual_slice=None,
            score=span_score,
            bounds_valid=False,
            verbatim_match=False,
            valid_slice=False,
            error="offset_out_of_bounds",
            line_range=None,
            utf8_byte_start=None,
            utf8_byte_end=None,
            ocr_mapping=None,
        )

    actual_slice = doc.text[start:end]
    verbatim_match = actual_slice == claimed_text
    line_range = derive_line_range(doc.text, start, end)
    byte_start, byte_end = codepoint_to_utf8_byte_range(doc.text, start, end)
    mapping = map_span_to_ocr(doc, start, end).to_dict() if verbatim_match else None

    return SpanVerification(
        source_id=span_src_id,
        start=start,
        end=end,
        claimed_text=claimed_text,
        actual_slice=actual_slice,
        score=span_score,
        bounds_valid=True,
        verbatim_match=verbatim_match,
        valid_slice=verbatim_match,
        error=None if verbatim_match else "span_text_mismatch",
        line_range=line_range,
        utf8_byte_start=byte_start,
        utf8_byte_end=byte_end,
        ocr_mapping=mapping,
    )


def verify_receipt(
    receipt: dict[str, Any],
    docs_by_id: dict[str, NormalizedOcrDocument],
    expected_source_id: str | None = None,
) -> ReceiptVerification:
    """Verify normalized-text identity, slice invariants, and OCR block mapping."""
    source_id = str(receipt.get("source_id", ""))
    claimed_sha256 = str(receipt.get("text_sha256", ""))
    status = str(receipt.get("status", "unknown"))
    raw_api_status = receipt.get("raw_api_status")
    diagnostics = receipt.get("diagnostics") if isinstance(receipt.get("diagnostics"), dict) else None
    confidence = receipt.get("confidence")
    raw_spans = list(receipt.get("spans") or [])
    raw_evidence = list(receipt.get("evidence_spans") or receipt.get("evidence") or [])

    doc = docs_by_id.get(source_id)
    actual_sha256 = compute_text_sha256(doc.text) if doc is not None else None

    identity_valid = True
    identity_error: str | None = None
    if doc is None:
        identity_valid = False
        identity_error = "unknown_source_id"
    elif expected_source_id is not None and source_id != expected_source_id:
        identity_valid = False
        identity_error = "source_id_mismatch"
    elif claimed_sha256 != actual_sha256:
        identity_valid = False
        identity_error = "source_digest_mismatch"

    abstained = len(raw_spans) == 0 and status in {"empty", "insufficient", "abstained"}

    verified_spans = [
        _verify_span_item(
            raw,
            source_id=source_id,
            doc=doc,
            identity_valid=identity_valid,
            identity_error=identity_error,
        )
        for raw in raw_spans
    ]
    verified_evidence_spans = [
        _verify_span_item(
            raw,
            source_id=source_id,
            doc=doc,
            identity_valid=identity_valid,
            identity_error=identity_error,
        )
        for raw in raw_evidence
    ]

    all_evidence_valid = all(sp.valid_slice for sp in verified_evidence_spans)
    valid_slice: bool | None
    if not identity_valid:
        valid_slice = False
    elif len(verified_spans) == 0:
        if abstained:
            valid_slice = None if all_evidence_valid else False
        else:
            valid_slice = False
    else:
        valid_slice = all(sp.valid_slice for sp in verified_spans) and all_evidence_valid

    return ReceiptVerification(
        source_id=source_id,
        claimed_sha256=claimed_sha256,
        actual_sha256=actual_sha256,
        status=status,
        confidence=confidence,
        identity_valid=identity_valid,
        identity_error=identity_error,
        abstained=abstained,
        valid_slice=valid_slice,
        spans=verified_spans,
        evidence_spans=verified_evidence_spans,
        raw_api_status=str(raw_api_status) if raw_api_status is not None else None,
        diagnostics=diagnostics,
    )
