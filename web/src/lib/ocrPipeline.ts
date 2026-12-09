/**
 * Pure TypeScript deterministic OCR block normalizer, per-codepoint provenance
 * tracker, receipt verifier, and OCR-vs-gold scorer matching demo/normalizer.py,
 * demo/receipt.py, and demo/scoring.py.
 */

import { sha256Sync } from "./sha256";

const utf8Encoder = new TextEncoder();

export const LIGATURE_MAP: Record<string, string> = {
  "\ufb00": "ff",
  "\ufb01": "fi",
  "\ufb02": "fl",
  "\ufb03": "ffi",
  "\ufb04": "ffl",
};

export interface OcrBlock {
  block_id: string;
  page: number;
  bbox: [number, number, number, number] | null;
  raw_text: string;
  ocr_confidence: number;
  known_ocr_error: string | null;
}

export interface OcrBlocksPayload {
  source_id: string;
  name: string;
  version: string;
  page_width: number;
  page_height: number;
  blocks: OcrBlock[];
}

export interface CharProvenance {
  norm_index: number;
  char: string;
  block_id: string | null;
  raw_start: number | null;
  raw_end: number | null;
  text_mapping: "exact" | "approximate" | "unmapped";
  rule: string | null;
  has_bbox: boolean;
}

export interface BlockOffsetSummary {
  block_id: string;
  raw_cp: number;
  raw_bytes: number;
  norm_start: number;
  norm_end: number;
  norm_cp: number;
  norm_bytes: number;
  norm_text: string;
  has_bbox: boolean;
  rules: string[];
}

export interface NormalizedOcrDocument {
  source_id: string;
  name: string;
  version: string;
  page_width: number;
  page_height: number;
  line_ending_mode: "LF";
  normalization_policy: string;
  text: string;
  code_points: string[];
  text_sha256: string;
  blocks: OcrBlock[];
  blocks_by_id: Record<string, OcrBlock>;
  char_map: CharProvenance[];
  block_summaries: BlockOffsetSummary[];
  raw_total_codepoints: number;
  raw_total_utf8_bytes: number;
  normalized_codepoints: number;
  normalized_utf8_bytes: number;
}

export interface MappedBox {
  block_id: string;
  page: number;
  bbox: [number, number, number, number];
  ocr_confidence: number;
  raw_start: number;
  raw_end: number;
  raw_slice: string;
  known_ocr_error: string | null;
}

export type LocationStatus = "exact" | "approximate" | "partial_unmapped" | "unmapped";

export interface SpanLocationMapping {
  location_status: LocationStatus;
  boxes: MappedBox[];
  rules_applied: string[];
  exact_char_count: number;
  approximate_char_count: number;
  unmapped_char_count: number;
  block_ids: string[];
}

export interface LineRange {
  start_line: number;
  start_col: number;
  end_line: number;
  end_col: number;
}

export interface RawSpan {
  source_id?: string;
  start: number;
  end: number;
  text: string;
  score?: number | null;
}

export interface RawReceipt {
  source_id: string;
  text_sha256: string;
  status: string;
  confidence: number | null;
  spans: RawSpan[];
}

export interface SpanVerification {
  source_id: string;
  start: number;
  end: number;
  claimed_text: string;
  actual_slice: string | null;
  score: number | null;
  bounds_valid: boolean;
  verbatim_match: boolean;
  valid_slice: boolean;
  error: string | null;
  line_range: LineRange | null;
  utf8_byte_start: number | null;
  utf8_byte_end: number | null;
  ocr_mapping: SpanLocationMapping | null;
}

export interface ReceiptVerification {
  source_id: string;
  claimed_sha256: string;
  actual_sha256: string | null;
  status: string;
  confidence: number | null;
  identity_valid: boolean;
  identity_error: string | null;
  abstained: boolean;
  valid_slice: boolean | null;
  spans: SpanVerification[];
  evidence_spans?: SpanVerification[];
}

export interface CaseInput {
  case_id: string;
  title: string;
  category: string;
  source_id: string;
  question: string;
}

export interface ExpectedSpan {
  source_id: string;
  start: number;
  end: number;
  text: string;
  acceptable_clause_start?: number;
  acceptable_clause_end?: number;
}

export interface CaseLabel {
  expected_outcome: "answer" | "abstain";
  expected_spans: ExpectedSpan[];
  gold_answer: string | null;
  expected_location_status: LocationStatus | null;
  notes: string;
}

export type CaseOutcome =
  | "verified_exact_box"
  | "verified_approximate_box"
  | "verified_unmapped_geometry"
  | "ocr_upstream_typo"
  | "valid_slice_wrong_evidence"
  | "identity_mismatch"
  | "correct_abstention"
  | "missed_answer"
  | "invalid_slice"
  | "false_positive_citation"
  | "error";

export interface CaseResult {
  case_id: string;
  title: string;
  category: string;
  source_id: string;
  question: string;
  expected_outcome: "answer" | "abstain";
  outcome: CaseOutcome;
  case_passed: boolean;
  identity_valid: boolean;
  identity_error: string | null;
  valid_span: boolean | null;
  right_evidence_ocr: boolean | null;
  matches_gold_transcript: boolean | null;
  right_evidence: boolean | null;
  abstained: boolean;
  right_abstention: boolean | null;
  location_status: LocationStatus | null;
  mapped_box_count: number;
  gold_answer: string | null;
  expected_spans: ExpectedSpan[];
  label_notes: string;
  receipt: ReceiptVerification;
  end_to_end_ms?: number | null;
  provider_latency_ms?: number | null;
  input_uncached_tokens?: number | null;
  measured_cost?: number | null;
  request_id?: string | null;
}

export interface SummaryMetrics {
  total_cases: number;
  answerable_cases: number;
  unanswerable_cases: number;
  identity_valid_count: number;
  identity_mismatch_count: number;
  cited_cases: number;
  valid_slice_count: number;
  ocr_evidence_correct_count: number;
  gold_evidence_correct_count: number;
  gold_answerable_recall: number | null;
  ocr_upstream_typo_count: number;
  valid_slice_wrong_evidence_count: number;
  false_abstention_count: number;
  unanswerable_correct_abstention_count: number;
  abstention_accuracy: number | null;
  exact_box_count: number;
  approximate_box_count: number;
  unmapped_span_count: number;
  invented_box_count: number;
  overall_passed_count: number;
  total_input_tokens: number | null;
  total_cost_usd: number | null;
  tokens_per_success?: number | null;
  avg_provider_latency_ms?: number | null;
  avg_e2e_ms?: number | null;
}

function isLetter(ch: string): boolean {
  return /\p{L}/u.test(ch);
}

export function utf8Length(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function normalizeOcrBlocks(payload: OcrBlocksPayload): NormalizedOcrDocument {
  const blocks: OcrBlock[] = payload.blocks.map((b) => ({
    ...b,
    bbox: b.bbox ? [...b.bbox] as [number, number, number, number] : null,
  }));
  const blocksById: Record<string, OcrBlock> = Object.fromEntries(
    blocks.map((b) => [b.block_id, b]),
  );

  const outChars: string[] = [];
  const charMap: CharProvenance[] = [];
  const blockSummaries: BlockOffsetSummary[] = [];

  const emit = (
    ch: string,
    meta: Omit<CharProvenance, "norm_index" | "char">,
  ) => {
    const idx = outChars.length;
    outChars.push(ch);
    charMap.push({
      norm_index: idx,
      char: ch,
      ...meta,
    });
  };

  // 1. Pipeline-injected page marker (unmapped — no OCR box)
  for (const ch of Array.from("[PAGE 1]\n")) {
    emit(ch, {
      block_id: null,
      raw_start: null,
      raw_end: null,
      text_mapping: "unmapped",
      rule: "injected_page_marker",
      has_bbox: false,
    });
  }

  // 2. Normalize each OCR block deterministically
  for (const block of blocks) {
    const rawCps = Array.from(block.raw_text);
    const hasBbox = block.bbox !== null;
    const normStart = outChars.length;
    const blockRules = new Set<string>();
    if (!hasBbox) blockRules.add("missing_ocr_bbox");

    let i = 0;
    while (i < rawCps.length) {
      // Rule A: line-wrap dehyphenation ("-\n" followed by alphabetic char)
      if (
        rawCps[i] === "-" &&
        i + 2 < rawCps.length &&
        rawCps[i + 1] === "\n" &&
        isLetter(rawCps[i + 2])
      ) {
        blockRules.add("dehyphenation");
        emit(rawCps[i + 2], {
          block_id: block.block_id,
          raw_start: i,
          raw_end: i + 3,
          text_mapping: "approximate",
          rule: "dehyphenation",
          has_bbox: hasBbox,
        });
        i += 3;
        continue;
      }

      // Rule B: typographic ligature expansion (e.g. U+FB01 'ﬁ' -> 'fi')
      const expanded = LIGATURE_MAP[rawCps[i]];
      if (expanded) {
        blockRules.add("ligature_expansion");
        for (const expCh of Array.from(expanded)) {
          emit(expCh, {
            block_id: block.block_id,
            raw_start: i,
            raw_end: i + 1,
            text_mapping: "approximate",
            rule: "ligature_expansion",
            has_bbox: hasBbox,
          });
        }
        i += 1;
        continue;
      }

      // Verbatim 1-to-1 code point
      emit(rawCps[i], {
        block_id: block.block_id,
        raw_start: i,
        raw_end: i + 1,
        text_mapping: "exact",
        rule: null,
        has_bbox: hasBbox,
      });
      i += 1;
    }

    const normEnd = outChars.length;
    const normBlockText = outChars.slice(normStart, normEnd).join("");

    blockSummaries.push({
      block_id: block.block_id,
      raw_cp: rawCps.length,
      raw_bytes: utf8Length(block.raw_text),
      norm_start: normStart,
      norm_end: normEnd,
      norm_cp: normEnd - normStart,
      norm_bytes: utf8Length(normBlockText),
      norm_text: normBlockText,
      has_bbox: hasBbox,
      rules: Array.from(blockRules).sort(),
    });

    // Pipeline-injected block separator
    emit("\n", {
      block_id: null,
      raw_start: null,
      raw_end: null,
      text_mapping: "unmapped",
      rule: "injected_block_separator",
      has_bbox: false,
    });
  }

  const normalizedText = outChars.join("");
  const digest = sha256Sync(normalizedText);
  const rawTotalCp = blocks.reduce((acc, b) => acc + Array.from(b.raw_text).length, 0);
  const rawTotalBytes = blocks.reduce((acc, b) => acc + utf8Length(b.raw_text), 0);

  return {
    source_id: payload.source_id,
    name: payload.name,
    version: payload.version,
    page_width: payload.page_width,
    page_height: payload.page_height,
    line_ending_mode: "LF",
    normalization_policy: "ligature_expansion + line_wrap_dehyphenation + explicit_page_marker",
    text: normalizedText,
    code_points: outChars,
    text_sha256: digest,
    blocks,
    blocks_by_id: blocksById,
    char_map: charMap,
    block_summaries: blockSummaries,
    raw_total_codepoints: rawTotalCp,
    raw_total_utf8_bytes: rawTotalBytes,
    normalized_codepoints: outChars.length,
    normalized_utf8_bytes: utf8Length(normalizedText),
  };
}

export function mapSpanToOcr(
  doc: NormalizedOcrDocument,
  start: number,
  end: number,
): SpanLocationMapping {
  const entries = doc.char_map.slice(start, end);
  let exactChars = 0;
  let approxChars = 0;
  let unmappedChars = 0;
  const rules = new Set<string>();
  const blockOrder: string[] = [];
  const blockRawBounds: Record<string, [number, number]> = {};

  for (const entry of entries) {
    if (entry.rule) rules.add(entry.rule);
    if (entry.block_id !== null) {
      if (!(entry.block_id in blockRawBounds)) {
        blockOrder.push(entry.block_id);
        blockRawBounds[entry.block_id] = [
          entry.raw_start ?? 0,
          entry.raw_end ?? 0,
        ];
      } else {
        if (entry.raw_start !== null) {
          blockRawBounds[entry.block_id][0] = Math.min(
            blockRawBounds[entry.block_id][0],
            entry.raw_start,
          );
        }
        if (entry.raw_end !== null) {
          blockRawBounds[entry.block_id][1] = Math.max(
            blockRawBounds[entry.block_id][1],
            entry.raw_end,
          );
        }
      }
    }

    if (entry.text_mapping === "unmapped" || !entry.has_bbox) {
      unmappedChars += 1;
      if (entry.block_id !== null && !entry.has_bbox) {
        rules.add("missing_ocr_bbox");
      }
    } else if (entry.text_mapping === "approximate") {
      approxChars += 1;
    } else {
      exactChars += 1;
    }
  }

  const boxes: MappedBox[] = [];
  for (const bid of blockOrder) {
    const blk = doc.blocks_by_id[bid];
    if (!blk || blk.bbox === null) {
      // Explicit refusal to invent geometry for null-bbox blocks
      continue;
    }
    const [rStart, rEnd] = blockRawBounds[bid];
    const rawCps = Array.from(blk.raw_text);
    boxes.push({
      block_id: blk.block_id,
      page: blk.page,
      bbox: [...blk.bbox] as [number, number, number, number],
      ocr_confidence: blk.ocr_confidence,
      raw_start: rStart,
      raw_end: rEnd,
      raw_slice: rawCps.slice(rStart, rEnd).join(""),
      known_ocr_error: blk.known_ocr_error,
    });
  }

  let locationStatus: LocationStatus;
  if (boxes.length === 0) {
    locationStatus = "unmapped";
  } else if (unmappedChars > 0) {
    locationStatus = "partial_unmapped";
  } else if (approxChars > 0) {
    locationStatus = "approximate";
  } else {
    locationStatus = "exact";
  }

  return {
    location_status: locationStatus,
    boxes,
    rules_applied: Array.from(rules).sort(),
    exact_char_count: exactChars,
    approximate_char_count: approxChars,
    unmapped_char_count: unmappedChars,
    block_ids: blockOrder,
  };
}

function lineColAt(cps: string[], targetIdx: number): [number, number] {
  let line = 1;
  let col = 1;
  let i = 0;
  while (i < targetIdx) {
    if (cps[i] === "\r") {
      if (i + 1 < cps.length && cps[i + 1] === "\n") {
        if (i + 1 === targetIdx) return [line, col + 1];
        line += 1;
        col = 1;
        i += 2;
        continue;
      }
      line += 1;
      col = 1;
      i += 1;
    } else if (cps[i] === "\n") {
      line += 1;
      col = 1;
      i += 1;
    } else {
      col += 1;
      i += 1;
    }
  }
  return [line, col];
}

export function deriveLineRange(cps: string[], start: number, end: number): LineRange | null {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > cps.length) {
    return null;
  }
  const [start_line, start_col] = lineColAt(cps, start);
  const [end_line, end_col] = lineColAt(cps, end - 1);
  return { start_line, start_col, end_line, end_col };
}

export function formatLineRange(lr: LineRange | null): string {
  if (!lr) return "n/a";
  return `L${lr.start_line}:C${lr.start_col}–L${lr.end_line}:C${lr.end_col}`;
}

export function codePointToUtf8ByteRange(cps: string[], start: number, end: number): [number, number] {
  const byteStart = utf8Length(cps.slice(0, start).join(""));
  const byteEnd = byteStart + utf8Length(cps.slice(start, end).join(""));
  return [byteStart, byteEnd];
}

export function verifyReceipt(
  receipt: RawReceipt,
  docsById: Record<string, NormalizedOcrDocument>,
  expectedSourceId?: string,
): ReceiptVerification {
  const sourceId = receipt.source_id;
  const claimedSha = receipt.text_sha256;
  const doc = docsById[sourceId];
  const actualSha = doc ? doc.text_sha256 : null;

  let identityValid = true;
  let identityError: string | null = null;
  if (!doc) {
    identityValid = false;
    identityError = "unknown_source_id";
  } else if (expectedSourceId && sourceId !== expectedSourceId) {
    identityValid = false;
    identityError = "source_id_mismatch";
  } else if (claimedSha !== actualSha) {
    identityValid = false;
    identityError = "source_digest_mismatch";
  }

  const rawSpans = receipt.spans ?? [];
  const abstained = rawSpans.length === 0 && (receipt.status === "empty" || receipt.status === "insufficient");

  const verifiedSpans: SpanVerification[] = rawSpans.map((raw) => {
    const spanSrcId = raw.source_id ?? sourceId;
    const start = raw.start;
    const end = raw.end;
    const claimedText = raw.text;
    const score = raw.score ?? null;

    if (!identityValid || !doc) {
      return {
        source_id: spanSrcId,
        start,
        end,
        claimed_text: claimedText,
        actual_slice: null,
        score,
        bounds_valid: false,
        verbatim_match: false,
        valid_slice: false,
        error: identityError ?? "identity_mismatch",
        line_range: null,
        utf8_byte_start: null,
        utf8_byte_end: null,
        ocr_mapping: null,
      };
    }

    const boundsValid =
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      start < end &&
      end <= doc.code_points.length;

    if (!boundsValid) {
      return {
        source_id: spanSrcId,
        start,
        end,
        claimed_text: claimedText,
        actual_slice: null,
        score,
        bounds_valid: false,
        verbatim_match: false,
        valid_slice: false,
        error: "offset_out_of_bounds",
        line_range: null,
        utf8_byte_start: null,
        utf8_byte_end: null,
        ocr_mapping: null,
      };
    }

    const actualSlice = doc.code_points.slice(start, end).join("");
    const verbatimMatch = actualSlice === claimedText;
    const lineRange = deriveLineRange(doc.code_points, start, end);
    const [byteStart, byteEnd] = codePointToUtf8ByteRange(doc.code_points, start, end);
    const mapping = verbatimMatch ? mapSpanToOcr(doc, start, end) : null;

    return {
      source_id: spanSrcId,
      start,
      end,
      claimed_text: claimedText,
      actual_slice: actualSlice,
      score,
      bounds_valid: true,
      verbatim_match: verbatimMatch,
      valid_slice: verbatimMatch,
      error: verbatimMatch ? null : "span_text_mismatch",
      line_range: lineRange,
      utf8_byte_start: byteStart,
      utf8_byte_end: byteEnd,
      ocr_mapping: mapping,
    };
  });

  let validSlice: boolean | null;
  if (!identityValid) {
    validSlice = false;
  } else if (verifiedSpans.length === 0) {
    validSlice = abstained ? null : false;
  } else {
    validSlice = verifiedSpans.every((sp) => sp.valid_slice);
  }

  return {
    source_id: sourceId,
    claimed_sha256: claimedSha,
    actual_sha256: actualSha,
    status: receipt.status,
    confidence: receipt.confidence,
    identity_valid: identityValid,
    identity_error: identityError,
    abstained,
    valid_slice: validSlice,
    spans: verifiedSpans,
  };
}

function spanMatchesExpected(span: SpanVerification, expected: ExpectedSpan): boolean {
  if (!span.valid_slice || span.source_id !== expected.source_id) return false;
  if (span.start === expected.start && span.end === expected.end) return true;
  const clauseStart = expected.acceptable_clause_start ?? expected.start;
  const clauseEnd = expected.acceptable_clause_end ?? expected.end;
  const withinClause = clauseStart <= span.start && span.end <= clauseEnd;
  const overlapsTarget = Math.max(span.start, expected.start) < Math.min(span.end, expected.end);
  return withinClause && overlapsTarget;
}

function matchesGoldAnswer(spans: SpanVerification[], goldAnswer: string | null): boolean {
  if (goldAnswer === null) return false;
  const target = goldAnswer.trim();
  return spans.some(
    (sp) =>
      sp.valid_slice &&
      sp.actual_slice !== null &&
      (sp.actual_slice.includes(target) || sp.actual_slice.trim() === target),
  );
}

export function scoreCase(
  caseInput: CaseInput,
  label: CaseLabel,
  verification: ReceiptVerification,
): CaseResult {
  const expectedOutcome = label.expected_outcome;
  const expectedSpans = label.expected_spans ?? [];
  const goldAnswer = label.gold_answer;

  const firstMapping = verification.spans[0]?.ocr_mapping ?? null;
  const locationStatus = firstMapping ? firstMapping.location_status : null;
  const mappedBoxCount = firstMapping ? firstMapping.boxes.length : 0;

  let outcome: CaseOutcome;
  let rightEvidenceOcr: boolean | null = null;
  let matchesGold: boolean | null = null;
  let rightEvidence: boolean | null = null;
  let rightAbstention: boolean | null = null;
  let casePassed = false;

  if (!verification.identity_valid) {
    outcome = "identity_mismatch";
    rightEvidenceOcr = expectedOutcome === "answer" ? false : null;
    matchesGold = expectedOutcome === "answer" ? false : null;
    rightEvidence = expectedOutcome === "answer" ? false : null;
    rightAbstention = expectedOutcome === "abstain" ? false : null;
  } else if (expectedOutcome === "abstain") {
    if (verification.abstained) {
      outcome = "correct_abstention";
      rightAbstention = true;
      casePassed = true;
    } else {
      outcome = "false_positive_citation";
      rightAbstention = false;
      rightEvidence = false;
      rightEvidenceOcr = false;
      matchesGold = false;
    }
  } else if (verification.abstained) {
    outcome = "missed_answer";
    rightEvidenceOcr = false;
    matchesGold = false;
    rightEvidence = false;
    rightAbstention = false;
  } else if (!verification.valid_slice) {
    outcome = "invalid_slice";
    rightEvidenceOcr = false;
    matchesGold = false;
    rightEvidence = false;
  } else {
    const matchedOcr = verification.spans.some((sp) =>
      expectedSpans.some((exp) => spanMatchesExpected(sp, exp)),
    );
    const goldOk = matchesGoldAnswer(verification.spans, goldAnswer);
    rightEvidenceOcr = matchedOcr;
    matchesGold = goldOk;

    if (matchedOcr && goldOk) {
      rightEvidence = true;
      casePassed = true;
      if (locationStatus === "unmapped") outcome = "verified_unmapped_geometry";
      else if (locationStatus === "approximate") outcome = "verified_approximate_box";
      else outcome = "verified_exact_box";
    } else if (matchedOcr && !goldOk) {
      rightEvidence = false;
      casePassed = false;
      outcome = "ocr_upstream_typo";
    } else {
      rightEvidence = false;
      casePassed = false;
      outcome = "valid_slice_wrong_evidence";
    }
  }

  return {
    case_id: caseInput.case_id,
    title: caseInput.title,
    category: caseInput.category,
    source_id: caseInput.source_id,
    question: caseInput.question,
    expected_outcome: expectedOutcome,
    outcome,
    case_passed: casePassed,
    identity_valid: verification.identity_valid,
    identity_error: verification.identity_error,
    valid_span: verification.valid_slice,
    right_evidence_ocr: rightEvidenceOcr,
    matches_gold_transcript: matchesGold,
    right_evidence: rightEvidence,
    abstained: verification.abstained,
    right_abstention: rightAbstention,
    location_status: locationStatus,
    mapped_box_count: mappedBoxCount,
    gold_answer: goldAnswer,
    expected_spans: expectedSpans,
    label_notes: label.notes,
    receipt: verification,
  };
}

export function summarizeResults(results: CaseResult[]): SummaryMetrics {
  const answerable = results.filter((r) => r.expected_outcome === "answer");
  const unanswerable = results.filter((r) => r.expected_outcome === "abstain");
  const cited = results.filter((r) => r.valid_span !== null);

  const ocrCorrect = answerable.filter((r) => r.right_evidence_ocr === true).length;
  const goldCorrect = answerable.filter((r) => r.right_evidence === true).length;
  const unanswerableCorrect = unanswerable.filter((r) => r.right_abstention === true).length;

  return {
    total_cases: results.length,
    answerable_cases: answerable.length,
    unanswerable_cases: unanswerable.length,
    identity_valid_count: results.filter((r) => r.identity_valid).length,
    identity_mismatch_count: results.filter((r) => r.outcome === "identity_mismatch").length,
    cited_cases: cited.length,
    valid_slice_count: cited.filter((r) => r.valid_span === true).length,
    ocr_evidence_correct_count: ocrCorrect,
    gold_evidence_correct_count: goldCorrect,
    gold_answerable_recall: answerable.length > 0 ? goldCorrect / answerable.length : null,
    ocr_upstream_typo_count: results.filter((r) => r.outcome === "ocr_upstream_typo").length,
    valid_slice_wrong_evidence_count: results.filter(
      (r) => r.outcome === "valid_slice_wrong_evidence",
    ).length,
    false_abstention_count: answerable.filter((r) => r.abstained).length,
    unanswerable_correct_abstention_count: unanswerableCorrect,
    abstention_accuracy: unanswerable.length > 0 ? unanswerableCorrect / unanswerable.length : null,
    exact_box_count: results.filter((r) => r.location_status === "exact").length,
    approximate_box_count: results.filter((r) => r.location_status === "approximate").length,
    unmapped_span_count: results.filter(
      (r) => r.location_status === "unmapped" || r.location_status === "partial_unmapped",
    ).length,
    invented_box_count: 0,
    overall_passed_count: results.filter((r) => r.case_passed).length,
    total_input_tokens: null,
    total_cost_usd: null,
  };
}
