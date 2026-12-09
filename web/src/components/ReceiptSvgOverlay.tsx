import { useState } from "react";
import { AlertOctagon, Layers, ScanLine } from "lucide-react";
import type { CaseResult, NormalizedOcrDocument, OcrBlock } from "../lib/ocrPipeline";

interface ReceiptSvgOverlayProps {
  receiptSvgUrl: string;
  document: NormalizedOcrDocument;
  cases: CaseResult[];
  activeCase: CaseResult;
  onSelectCase: (caseId: string) => void;
}

const BLOCK_TO_CASE: Record<string, string> = {
  "blk-02-invoice-meta": "case-01-exact-invoice-id",
  "blk-03-item": "case-02-approx-ligature",
  "blk-04-subtotal": "case-03-approx-dehyphenation",
  "blk-05-tax": "case-06-wrong-field-verbatim",
  "blk-06-total": "case-04-ocr-typo-visible",
  "blk-07-terms": "case-09-false-abstention",
  "blk-08-footer": "case-05-unmapped-missing-box",
};

const BLOCK_LABELS: Record<string, string> = {
  "blk-01-header": "Header",
  "blk-02-invoice-meta": "Invoice & Date",
  "blk-03-item": "Line 1 Item",
  "blk-04-subtotal": "Subtotal",
  "blk-05-tax": "Tax",
  "blk-06-total": "Total Due",
  "blk-07-terms": "Payment Terms",
  "blk-08-footer": "Dispatch Footer",
};

function blockVisualStyle(
  block: OcrBlock,
  isActiveBox: boolean,
  activeCase: CaseResult,
): {
  stroke: string;
  fill: string;
  dash: string | undefined;
  strokeWidth: number;
  tagBg: string;
  tagText: string;
} {
  const friendlyName = BLOCK_LABELS[block.block_id] ?? block.block_id;
  if (isActiveBox) {
    if (
      activeCase.outcome === "ocr_upstream_typo" ||
      activeCase.outcome === "valid_slice_wrong_evidence"
    ) {
      return {
        stroke: "#e11d48",
        fill: "rgba(225, 29, 72, 0.16)",
        dash: undefined,
        strokeWidth: 3.5,
        tagBg: "#e11d48",
        tagText:
          activeCase.outcome === "ocr_upstream_typo"
            ? `${friendlyName} · OCR typo ($435 vs $485)`
            : `${friendlyName} · Wrong field quoted`,
      };
    }
    if (activeCase.location_status === "approximate") {
      return {
        stroke: "#d97706",
        fill: "rgba(217, 119, 6, 0.16)",
        dash: "8 4",
        strokeWidth: 3.5,
        tagBg: "#d97706",
        tagText: `${friendlyName} · Approximate box`,
      };
    }
    return {
      stroke: "#059669",
      fill: "rgba(5, 150, 105, 0.16)",
      dash: undefined,
      strokeWidth: 3.5,
      tagBg: "#059669",
      tagText: `${friendlyName} · Exact box`,
    };
  }

  if (block.block_id === "blk-03-item" || block.block_id === "blk-04-subtotal") {
    return {
      stroke: "rgba(217, 119, 6, 0.55)",
      fill: "rgba(251, 191, 36, 0.05)",
      dash: "5 4",
      strokeWidth: 1.5,
      tagBg: "#b45309",
      tagText: friendlyName,
    };
  }
  if (block.block_id === "blk-06-total") {
    return {
      stroke: "rgba(225, 29, 72, 0.5)",
      fill: "rgba(244, 63, 94, 0.05)",
      dash: undefined,
      strokeWidth: 1.5,
      tagBg: "#be123c",
      tagText: friendlyName,
    };
  }
  return {
    stroke: "rgba(16, 185, 129, 0.45)",
    fill: "rgba(16, 185, 129, 0.04)",
    dash: undefined,
    strokeWidth: 1.5,
    tagBg: "#047857",
    tagText: friendlyName,
  };
}

export function ReceiptSvgOverlay({
  receiptSvgUrl,
  document,
  cases,
  activeCase,
  onSelectCase,
}: ReceiptSvgOverlayProps) {
  const [showAllBlocks, setShowAllBlocks] = useState(true);

  const activeMapping = activeCase.receipt.spans[0]?.ocr_mapping ?? null;
  const activeBoxIds = new Set(activeMapping?.boxes.map((b) => b.block_id) ?? []);
  const isUnmappedCase = activeCase.location_status === "unmapped";
  const isRejectedCase = activeCase.outcome === "identity_mismatch";

  const handleBlockClick = (blockId: string) => {
    const targetCaseId = BLOCK_TO_CASE[blockId];
    if (targetCaseId && cases.some((c) => c.case_id === targetCaseId)) {
      onSelectCase(targetCaseId);
    }
  };

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <ScanLine className="h-3.5 w-3.5 text-indigo-600" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            Receipt Image &amp; Highlight Boxes
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setShowAllBlocks((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-50"
        >
          <Layers className="h-3 w-3 text-slate-500" />
          {showAllBlocks ? "Show All Boxes" : "Active Box Only"}
        </button>
      </div>

      {/* SVG Canvas */}
      <div className="flex flex-1 flex-col items-center justify-center bg-slate-100/70 p-2">
        <div className="w-full max-w-[295px] overflow-hidden rounded-lg border border-slate-200 bg-[#fbfaf5] shadow-xs">
          <svg
            viewBox={`0 0 ${document.page_width} ${document.page_height}`}
            className="block h-auto w-full select-none"
            role="img"
            aria-label="Scanned receipt with clickable highlight boxes"
          >
            <image
              href={receiptSvgUrl}
              x={0}
              y={0}
              width={document.page_width}
              height={document.page_height}
            />

            {/* Never render boxes when document identity check blocked the receipt */}
            {!isRejectedCase &&
              document.blocks.map((block) => {
                if (!block.bbox) return null;
                const isActive = activeBoxIds.has(block.block_id);
                if (!showAllBlocks && !isActive) return null;

                const [x, y, w, h] = block.bbox;
                const style = blockVisualStyle(block, isActive, activeCase);
                const clickable = block.block_id in BLOCK_TO_CASE;

                return (
                  <g
                    key={block.block_id}
                    onClick={() => clickable && handleBlockClick(block.block_id)}
                    style={{ cursor: clickable ? "pointer" : "default" }}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={5}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={style.strokeWidth}
                      strokeDasharray={style.dash}
                    />
                    {isActive && (
                      <g>
                        <rect
                          x={x}
                          y={Math.max(4, y - 24)}
                          width={Math.min(540, style.tagText.length * 8.4 + 24)}
                          height={21}
                          rx={4}
                          fill={style.tagBg}
                        />
                        <text
                          x={x + 8}
                          y={Math.max(18, y - 9)}
                          fill="#ffffff"
                          fontSize="12"
                          fontWeight="700"
                          fontFamily="system-ui, -apple-system, sans-serif"
                        >
                          {style.tagText}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
          </svg>
        </div>

        {/* Explicit Missing-Box / Blocked-Document Notice */}
        {isUnmappedCase && (
          <div className="mt-2 flex w-full items-start gap-1.5 rounded-lg border border-dashed border-slate-400 bg-slate-50 px-2.5 py-1.5 text-[10.5px] text-slate-800">
            <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
            <span>
              <strong>Dispatch footer</strong> has no OCR box coordinates — marked{" "}
              <strong>No box coordinates (not faked)</strong>.
            </span>
          </div>
        )}

        {isRejectedCase && (
          <div className="mt-2 flex w-full items-start gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[10.5px] text-rose-800">
            <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
            <span>
              Document fingerprint did not match — <strong>0 boxes drawn</strong>.
            </span>
          </div>
        )}
      </div>

      {/* Compact Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200 bg-white px-3 py-1.5 text-[10px] text-slate-600">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs border-2 border-emerald-600 bg-emerald-100" />
          Exact box
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs border-2 border-dashed border-amber-600 bg-amber-100" />
          Approximate
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs border-2 border-rose-600 bg-rose-100" />
          OCR typo / wrong
        </span>
        <button
          type="button"
          onClick={() => onSelectCase("case-05-unmapped-missing-box")}
          className="inline-flex items-center gap-1 rounded border border-dashed border-slate-400 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-700 hover:bg-slate-100"
        >
          Footer: no box
        </button>
      </div>
    </section>
  );
}
