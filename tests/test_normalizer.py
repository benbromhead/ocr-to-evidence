"""Unit tests for OCR block normalization, byte/code-point boundaries, and unmapped spans."""

from __future__ import annotations

from demo.normalizer import map_span_to_ocr
from demo.receipt import codepoint_to_utf8_byte_range
from demo.runner import load_fixtures


def test_normalization_documents_byte_and_codepoint_shifts() -> None:
    doc, _, _, _, _, _ = load_fixtures()
    assert doc.verify_self_digest()

    # Raw OCR contains multi-byte em-dash and U+FB01 ligature; normalized text adds markers & expands ligature
    assert doc.raw_total_utf8_bytes > doc.raw_total_codepoints
    assert doc.normalized_utf8_bytes > doc.normalized_codepoints
    assert len(doc.char_map) == len(doc.text)

    # Ligature U+FB01 (1 cp, 3 UTF-8 bytes) expanded to "fi" (2 cp, 2 UTF-8 bytes)
    item_start = doc.text.index("Glass filter kit")
    item_end = item_start + len("Glass filter kit")
    b_start, b_end = codepoint_to_utf8_byte_range(doc.text, item_start, item_end)
    # Earlier em-dash U+2014 (3 bytes vs 1 cp) shifts UTF-8 byte offsets ahead of code-point offsets by +2
    assert b_start - item_start == 2
    assert b_end - b_start == len("Glass filter kit".encode("utf-8"))

    m_item = map_span_to_ocr(doc, item_start, item_end)
    assert m_item.location_status == "approximate"
    assert m_item.rules_applied == ["ligature_expansion"]
    assert m_item.approximate_char_count == 2  # 'f' and 'i'
    assert m_item.unmapped_char_count == 0
    assert len(m_item.boxes) == 1
    assert m_item.boxes[0]["block_id"] == "blk-03-item"
    assert "\ufb01" in m_item.boxes[0]["raw_slice"]


def test_dehyphenation_maps_as_approximate_with_raw_block_slice() -> None:
    doc, _, _, _, _, _ = load_fixtures()
    start = doc.text.index("Subtotal: $420.00")
    end = start + len("Subtotal: $420.00")
    m = map_span_to_ocr(doc, start, end)
    assert m.location_status == "approximate"
    assert m.rules_applied == ["dehyphenation"]
    assert len(m.boxes) == 1
    assert m.boxes[0]["block_id"] == "blk-04-subtotal"
    assert m.boxes[0]["raw_slice"] == "Sub-\ntotal: $420.00"


def test_injected_characters_and_null_bbox_never_invent_boxes() -> None:
    doc, _, _, _, _, _ = load_fixtures()

    # 1. Pipeline-injected page marker "[PAGE 1]" is 100% unmapped with 0 boxes
    m_marker = map_span_to_ocr(doc, 0, len("[PAGE 1]"))
    assert m_marker.location_status == "unmapped"
    assert m_marker.boxes == []
    assert m_marker.unmapped_char_count == len("[PAGE 1]")
    assert m_marker.rules_applied == ["injected_page_marker"]

    # 2. Span crossing a pipeline-injected block separator is labelled partial_unmapped
    cross = "2026-04-19\n1x Glass"
    c_start = doc.text.index(cross)
    c_end = c_start + len(cross)
    m_cross = map_span_to_ocr(doc, c_start, c_end)
    assert m_cross.location_status == "partial_unmapped"
    assert m_cross.unmapped_char_count == 1
    assert "injected_block_separator" in m_cross.rules_applied
    assert [b["block_id"] for b in m_cross.boxes] == ["blk-02-invoice-meta", "blk-03-item"]

    # 3. Block with bbox=null is explicitly unmapped with 0 boxes invented
    bay = "Warehouse Bay 4"
    b_start = doc.text.index(bay)
    b_end = b_start + len(bay)
    m_bay = map_span_to_ocr(doc, b_start, b_end)
    assert m_bay.location_status == "unmapped"
    assert m_bay.boxes == []
    assert m_bay.block_ids == ["blk-08-footer"]
    assert m_bay.rules_applied == ["missing_ocr_bbox"]
    assert m_bay.unmapped_char_count == len(bay)
