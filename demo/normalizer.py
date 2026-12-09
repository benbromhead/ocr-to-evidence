"""Deterministic OCR block serializer and code-point provenance mapper.

Makes the OCR -> normalized-text -> span-offset boundary explicit:
- Extraction offsets index the exact *normalized submitted text* (half-open
  Unicode code points, Python `str[start:end]`), NOT the raw scanned image.
- Normalization transformations (ligature expansion, line-wrap dehyphenation)
  are tracked per code point as `approximate` mappings.
- Pipeline-injected characters (`[PAGE 1]\\n`, block separators) and OCR blocks
  without geometry (`bbox: null`) are marked `unmapped` — never assigned an
  invented bounding box.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import hashlib
from typing import Any

LIGATURE_MAP: dict[str, str] = {
    "\ufb00": "ff",
    "\ufb01": "fi",
    "\ufb02": "fl",
    "\ufb03": "ffi",
    "\ufb04": "ffl",
}


@dataclass(frozen=True)
class OcrBlock:
    block_id: str
    page: int
    bbox: list[int] | None  # [x, y, width, height] in page pixels, or None
    raw_text: str
    ocr_confidence: float
    known_ocr_error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class CharProvenance:
    norm_index: int
    block_id: str | None
    raw_start: int | None
    raw_end: int | None
    text_mapping: str  # "exact" | "approximate" | "unmapped"
    rule: str | None
    has_bbox: bool


@dataclass(frozen=True)
class NormalizedOcrDocument:
    source_id: str
    name: str
    version: str
    page_width: int
    page_height: int
    line_ending_mode: str
    normalization_policy: str
    text: str
    text_sha256: str
    blocks: list[OcrBlock]
    blocks_by_id: dict[str, OcrBlock]
    char_map: list[CharProvenance]
    raw_total_codepoints: int
    raw_total_utf8_bytes: int
    normalized_codepoints: int
    normalized_utf8_bytes: int

    def verify_self_digest(self) -> bool:
        return hashlib.sha256(self.text.encode("utf-8")).hexdigest() == self.text_sha256


@dataclass(frozen=True)
class SpanLocationMapping:
    location_status: str  # "exact" | "approximate" | "partial_unmapped" | "unmapped"
    boxes: list[dict[str, Any]]
    rules_applied: list[str]
    exact_char_count: int
    approximate_char_count: int
    unmapped_char_count: int
    block_ids: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def normalize_ocr_blocks(ocr_payload: dict[str, Any]) -> NormalizedOcrDocument:
    """Serialize captured OCR blocks into normalized submitted text with per-codepoint provenance."""
    blocks = [
        OcrBlock(
            block_id=str(b["block_id"]),
            page=int(b["page"]),
            bbox=list(b["bbox"]) if b.get("bbox") is not None else None,
            raw_text=str(b["raw_text"]),
            ocr_confidence=float(b["ocr_confidence"]),
            known_ocr_error=b.get("known_ocr_error"),
        )
        for b in ocr_payload["blocks"]
    ]
    blocks_by_id = {b.block_id: b for b in blocks}

    out_chars: list[str] = []
    char_map: list[CharProvenance] = []

    def emit(
        ch: str,
        *,
        block_id: str | None,
        raw_start: int | None,
        raw_end: int | None,
        text_mapping: str,
        rule: str | None,
        has_bbox: bool,
    ) -> None:
        idx = len(out_chars)
        out_chars.append(ch)
        char_map.append(
            CharProvenance(
                norm_index=idx,
                block_id=block_id,
                raw_start=raw_start,
                raw_end=raw_end,
                text_mapping=text_mapping,
                rule=rule,
                has_bbox=has_bbox,
            )
        )

    # 1. Pipeline-injected page marker (unmapped — no OCR box)
    for ch in "[PAGE 1]\n":
        emit(
            ch,
            block_id=None,
            raw_start=None,
            raw_end=None,
            text_mapping="unmapped",
            rule="injected_page_marker",
            has_bbox=False,
        )

    # 2. Normalize each OCR block deterministically
    for block in blocks:
        raw = block.raw_text
        has_bbox = block.bbox is not None
        i = 0
        while i < len(raw):
            # Rule A: line-wrap dehyphenation ("-\n" followed by alphabetic char)
            if (
                raw[i] == "-"
                and i + 2 < len(raw)
                and raw[i + 1] == "\n"
                and raw[i + 2].isalpha()
            ):
                emit(
                    raw[i + 2],
                    block_id=block.block_id,
                    raw_start=i,
                    raw_end=i + 3,
                    text_mapping="approximate",
                    rule="dehyphenation",
                    has_bbox=has_bbox,
                )
                i += 3
                continue

            # Rule B: typographic ligature expansion (e.g. U+FB01 'ﬁ' -> 'fi')
            if raw[i] in LIGATURE_MAP:
                expanded = LIGATURE_MAP[raw[i]]
                for exp_ch in expanded:
                    emit(
                        exp_ch,
                        block_id=block.block_id,
                        raw_start=i,
                        raw_end=i + 1,
                        text_mapping="approximate",
                        rule="ligature_expansion",
                        has_bbox=has_bbox,
                    )
                i += 1
                continue

            # Verbatim 1-to-1 code point
            emit(
                raw[i],
                block_id=block.block_id,
                raw_start=i,
                raw_end=i + 1,
                text_mapping="exact",
                rule=None,
                has_bbox=has_bbox,
            )
            i += 1

        # Pipeline-injected block separator (unmapped — no OCR box)
        emit(
            "\n",
            block_id=None,
            raw_start=None,
            raw_end=None,
            text_mapping="unmapped",
            rule="injected_block_separator",
            has_bbox=False,
        )

    normalized_text = "".join(out_chars)
    digest = hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()
    raw_total_cp = sum(len(b.raw_text) for b in blocks)
    raw_total_bytes = sum(len(b.raw_text.encode("utf-8")) for b in blocks)

    return NormalizedOcrDocument(
        source_id=str(ocr_payload["source_id"]),
        name=str(ocr_payload["name"]),
        version=str(ocr_payload["version"]),
        page_width=int(ocr_payload["page_width"]),
        page_height=int(ocr_payload["page_height"]),
        line_ending_mode="LF",
        normalization_policy="ligature_expansion + line_wrap_dehyphenation + explicit_page_marker",
        text=normalized_text,
        text_sha256=digest,
        blocks=blocks,
        blocks_by_id=blocks_by_id,
        char_map=char_map,
        raw_total_codepoints=raw_total_cp,
        raw_total_utf8_bytes=raw_total_bytes,
        normalized_codepoints=len(normalized_text),
        normalized_utf8_bytes=len(normalized_text.encode("utf-8")),
    )


def map_span_to_ocr(doc: NormalizedOcrDocument, start: int, end: int) -> SpanLocationMapping:
    """Map a verified normalized-text span [start, end) back to OCR blocks and boxes.

    Never fabricates a bounding box for pipeline-injected characters or blocks
    whose `bbox` is null.
    """
    if not (0 <= start < end <= len(doc.text)):
        raise ValueError(f"Span [{start}, {end}) out of bounds for length {len(doc.text)}")

    entries = doc.char_map[start:end]
    exact_chars = 0
    approx_chars = 0
    unmapped_chars = 0
    rules: set[str] = set()
    block_order: list[str] = []
    block_raw_bounds: dict[str, list[int]] = {}

    for entry in entries:
        if entry.rule is not None:
            rules.add(entry.rule)
        if entry.block_id is not None:
            if entry.block_id not in block_raw_bounds:
                block_order.append(entry.block_id)
                block_raw_bounds[entry.block_id] = [
                    entry.raw_start if entry.raw_start is not None else 0,
                    entry.raw_end if entry.raw_end is not None else 0,
                ]
            else:
                if entry.raw_start is not None:
                    block_raw_bounds[entry.block_id][0] = min(
                        block_raw_bounds[entry.block_id][0], entry.raw_start
                    )
                if entry.raw_end is not None:
                    block_raw_bounds[entry.block_id][1] = max(
                        block_raw_bounds[entry.block_id][1], entry.raw_end
                    )

        if entry.text_mapping == "unmapped" or not entry.has_bbox:
            unmapped_chars += 1
            if entry.block_id is not None and not entry.has_bbox:
                rules.add("missing_ocr_bbox")
        elif entry.text_mapping == "approximate":
            approx_chars += 1
        else:
            exact_chars += 1

    boxes: list[dict[str, Any]] = []
    for bid in block_order:
        blk = doc.blocks_by_id[bid]
        if blk.bbox is None:
            # Explicit refusal to invent a bounding box for null-geometry blocks
            continue
        r_start, r_end = block_raw_bounds[bid]
        boxes.append(
            {
                "block_id": blk.block_id,
                "page": blk.page,
                "bbox": list(blk.bbox),
                "ocr_confidence": blk.ocr_confidence,
                "raw_start": r_start,
                "raw_end": r_end,
                "raw_slice": blk.raw_text[r_start:r_end],
                "known_ocr_error": blk.known_ocr_error,
            }
        )

    if len(boxes) == 0:
        location_status = "unmapped"
    elif unmapped_chars > 0:
        location_status = "partial_unmapped"
    elif approx_chars > 0:
        location_status = "approximate"
    else:
        location_status = "exact"

    return SpanLocationMapping(
        location_status=location_status,
        boxes=boxes,
        rules_applied=sorted(rules),
        exact_char_count=exact_chars,
        approximate_char_count=approx_chars,
        unmapped_char_count=unmapped_chars,
        block_ids=block_order,
    )
