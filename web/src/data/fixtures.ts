import ocrBlocksRaw from "../../../fixtures/ocr_blocks.json";
import goldTranscriptRaw from "../../../fixtures/gold_transcript.json";
import inputsRaw from "../../../fixtures/inputs.json";
import labelsRaw from "../../../fixtures/labels.json";
import syntheticReceiptsRaw from "../../../fixtures/synthetic_receipts.json";
import liveReportRaw from "../../../examples/live_osp_gen1_report.json";
import receiptSvgUrl from "../../../fixtures/synthetic_receipt.svg";
import {
  normalizeOcrBlocks,
  scoreCase,
  summarizeResults,
  verifyReceipt,
  type CaseInput,
  type CaseLabel,
  type CaseResult,
  type NormalizedOcrDocument,
  type OcrBlocksPayload,
  type RawReceipt,
  type SummaryMetrics,
} from "../lib/ocrPipeline";

export interface GoldTranscript {
  source_id: string;
  text: string;
  fields: Record<string, string>;
}

export interface FixtureReplayBundle {
  fixtureId: string;
  isLive: boolean;
  runDate?: string;
  model?: string | null;
  receiptSvgUrl: string;
  document: NormalizedOcrDocument;
  goldTranscript: GoldTranscript;
  cases: CaseResult[];
  summary: SummaryMetrics;
}

export function runOcrFixtureReplay(): FixtureReplayBundle {
  const payload = ocrBlocksRaw as unknown as OcrBlocksPayload;
  const doc = normalizeOcrBlocks(payload);
  const docsById: Record<string, NormalizedOcrDocument> = {
    [doc.source_id]: doc,
  };

  const inputs = inputsRaw.cases as CaseInput[];
  const labels = labelsRaw.labels as Record<string, CaseLabel>;
  const receipts = syntheticReceiptsRaw.receipts as Record<string, RawReceipt>;

  const cases: CaseResult[] = inputs.map((caseInput) => {
    const label = labels[caseInput.case_id];
    const receipt = receipts[caseInput.case_id];
    const verification = verifyReceipt(receipt, docsById, caseInput.source_id);
    return scoreCase(caseInput, label, verification);
  });

  return {
    fixtureId: inputsRaw.fixture_id,
    isLive: false,
    model: null,
    receiptSvgUrl,
    document: doc,
    goldTranscript: goldTranscriptRaw as GoldTranscript,
    cases,
    summary: summarizeResults(cases),
  };
}

export function loadOcrLiveReplay(doc: NormalizedOcrDocument): FixtureReplayBundle {
  const cases = liveReportRaw.cases as unknown as CaseResult[];
  const provLats = cases
    .map((c) => c.provider_latency_ms)
    .filter((v): v is number => typeof v === "number");
  const e2eLats = cases
    .map((c) => c.end_to_end_ms)
    .filter((v): v is number => typeof v === "number");
  const rawSummary = liveReportRaw.summary as unknown as Omit<SummaryMetrics, "invented_box_count">;

  return {
    fixtureId: liveReportRaw.fixture_id,
    isLive: true,
    runDate: "2026-12-09",
    model: liveReportRaw.model,
    receiptSvgUrl,
    document: doc,
    goldTranscript: goldTranscriptRaw as GoldTranscript,
    cases,
    summary: {
      ...rawSummary,
      invented_box_count: 0,
      avg_provider_latency_ms: provLats.length
        ? Math.round((provLats.reduce((a, b) => a + b, 0) / provLats.length) * 10) / 10
        : null,
      avg_e2e_ms: e2eLats.length
        ? Math.round(e2eLats.reduce((a, b) => a + b, 0) / e2eLats.length)
        : null,
    },
  };
}

export interface PlaygroundBlockInput {
  block_id: string;
  raw_text: string;
  has_bbox: boolean;
}

export interface PlaygroundPreset {
  id: string;
  name: string;
  description: string;
  blocks: PlaygroundBlockInput[];
  start: number;
  end: number;
}

export const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: "preset-northstar-core",
    name: "Ligature + Dehyphenation + Null BBox",
    description: "Replicates blk-03 (ﬁ ligature), blk-04 (Sub-\\ntotal), and blk-08 (bbox=null) in one interactive pipeline.",
    blocks: [
      { block_id: "blk-03-item", raw_text: "1x Glass \ufb01lter kit (borosilicate) .... $420.00", has_bbox: true },
      { block_id: "blk-04-subtotal", raw_text: "Sub-\ntotal: $420.00", has_bbox: true },
      { block_id: "blk-08-footer", raw_text: "Dispatch Note: Dock pickup at Warehouse Bay 4", has_bbox: false },
    ],
    start: 12,
    end: 28,
  },
  {
    id: "preset-dehyphenation",
    name: "Line-Wrap Dehyphenation (-\\n)",
    description: "Shows how 'Sub-\\ntotal' shrinks by 2 code points and marks the merged character approximate.",
    blocks: [
      { block_id: "blk-01-wrap", raw_text: "Sub-\ntotal: $420.00\nReim-\nbursement: $50.00", has_bbox: true },
    ],
    start: 9,
    end: 26,
  },
  {
    id: "preset-multi-ligature",
    name: "All 5 Typographic Ligatures",
    description: "Expands ﬀ, ﬁ, ﬂ, ﬃ, ﬄ (3 UTF-8 bytes each -> 2-3 ASCII bytes) with exact vs approximate provenance.",
    blocks: [
      { block_id: "blk-01-lig", raw_text: "O\ufb00ice \ufb01lter \ufb02ow ba\ufb04e e\ufb03ciency report", has_bbox: true },
    ],
    start: 9,
    end: 30,
  },
  {
    id: "preset-injected-marker",
    name: "Injected [PAGE 1] Boundary",
    description: "Selecting across [PAGE 1]\\n yields partial_unmapped or unmapped with 0 invented geometry.",
    blocks: [
      { block_id: "blk-01-header", raw_text: "NORTHSTAR LAB SUPPLIES — Receipt", has_bbox: true },
      { block_id: "blk-02-null", raw_text: "Footer note with missing detector box", has_bbox: false },
    ],
    start: 0,
    end: 18,
  },
];
