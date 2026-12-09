import { useMemo, useState } from "react";
import { Check, Code2, Copy, Eye, GitCompareArrows } from "lucide-react";
import type { CaseResult, NormalizedOcrDocument } from "../lib/ocrPipeline";

interface ProvenancePanelProps {
  document: NormalizedOcrDocument;
  activeCase: CaseResult;
}

const BLOCK_FRIENDLY_NAMES: Record<string, string> = {
  "blk-01-header": "Receipt header",
  "blk-02-invoice-meta": "Invoice & date",
  "blk-03-item": "Line 1 item",
  "blk-04-subtotal": "Subtotal",
  "blk-05-tax": "Tax",
  "blk-06-total": "Total due",
  "blk-07-terms": "Payment terms",
  "blk-08-footer": "Dispatch footer",
};

interface TextSegment {
  text: string;
  kind:
    | "normal"
    | "injected"
    | "approx"
    | "null-bbox"
    | "active-pass"
    | "active-approx"
    | "active-fail"
    | "active-unmapped";
}

function buildNormalizedSegments(
  doc: NormalizedOcrDocument,
  activeRange: [number, number] | null,
  activeCase: CaseResult,
): TextSegment[] {
  const segments: TextSegment[] = [];
  let currentKind: TextSegment["kind"] | null = null;
  let buf = "";

  for (let i = 0; i < doc.char_map.length; i++) {
    const entry = doc.char_map[i];
    let kind: TextSegment["kind"] = "normal";

    if (activeRange && i >= activeRange[0] && i < activeRange[1]) {
      if (
        activeCase.outcome === "ocr_upstream_typo" ||
        activeCase.outcome === "valid_slice_wrong_evidence"
      ) {
        kind = "active-fail";
      } else if (activeCase.location_status === "approximate") {
        kind = "active-approx";
      } else if (activeCase.location_status === "unmapped") {
        kind = "active-unmapped";
      } else {
        kind = "active-pass";
      }
    } else if (entry.rule === "injected_page_marker") {
      kind = "injected";
    } else if (entry.text_mapping === "approximate") {
      kind = "approx";
    } else if (entry.block_id !== null && !entry.has_bbox) {
      kind = "null-bbox";
    }

    if (kind !== currentKind) {
      if (buf.length > 0 && currentKind !== null) {
        segments.push({ text: buf, kind: currentKind });
      }
      currentKind = kind;
      buf = entry.char;
    } else {
      buf += entry.char;
    }
  }
  if (buf.length > 0 && currentKind !== null) {
    segments.push({ text: buf, kind: currentKind });
  }
  return segments;
}

export function ProvenancePanel({ document, activeCase }: ProvenancePanelProps) {
  const [subTab, setSubTab] = useState<"diff" | "charmap" | "json">("diff");
  const [copied, setCopied] = useState(false);

  const firstSpan = activeCase.receipt.spans[0] ?? null;
  const activeRange: [number, number] | null =
    firstSpan && firstSpan.valid_slice ? [firstSpan.start, firstSpan.end] : null;

  const segments = useMemo(
    () => buildNormalizedSegments(document, activeRange, activeCase),
    [document, activeRange, activeCase],
  );

  const charWindow = useMemo(() => {
    const focus =
      activeRange ??
      (activeCase.expected_spans[0]
        ? [activeCase.expected_spans[0].start, activeCase.expected_spans[0].end]
        : [0, 32]);
    const wStart = Math.max(0, focus[0] - 6);
    const wEnd = Math.min(document.char_map.length, focus[1] + 6);
    return document.char_map.slice(wStart, wEnd);
  }, [document.char_map, activeRange, activeCase.expected_spans]);

  const activeBlockId =
    firstSpan?.ocr_mapping?.block_ids[0] ??
    (activeCase.expected_spans[0]
      ? document.char_map[activeCase.expected_spans[0].start]?.block_id ?? null
      : null);
  const activeBlock = activeBlockId ? document.blocks_by_id[activeBlockId] : null;
  const activeBlockSummary = activeBlockId
    ? document.block_summaries.find((b) => b.block_id === activeBlockId) ?? null
    : null;
  const activeBlockLabel = activeBlockId
    ? BLOCK_FRIENDLY_NAMES[activeBlockId] ?? activeBlockId
    : "Receipt";

  const jsonPayload = useMemo(
    () =>
      JSON.stringify(
        {
          case_id: activeCase.case_id,
          outcome: activeCase.outcome,
          case_passed: activeCase.case_passed,
          right_evidence_ocr: activeCase.right_evidence_ocr,
          matches_gold_transcript: activeCase.matches_gold_transcript,
          location_status: activeCase.location_status,
          mapped_box_count: activeCase.mapped_box_count,
          gold_answer: activeCase.gold_answer,
          receipt: activeCase.receipt,
        },
        null,
        2,
      ),
    [activeCase],
  );

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(jsonPayload).catch(() => {});
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[10.5px]">
          <span className="font-semibold text-slate-700">
            Cleaned Receipt Text Sent to osp-gen1 ({document.blocks.length} OCR blocks,{" "}
            {document.blocks.filter((b) => !b.bbox).length} missing box)
          </span>
        </div>

        <div className="flex items-center gap-1">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[10.5px] font-medium">
            <button
              type="button"
              onClick={() => setSubTab("diff")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
                subTab === "diff"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Eye className="h-3 w-3" />
              Text &amp; Comparison
            </button>
            <button
              type="button"
              onClick={() => setSubTab("charmap")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
                subTab === "charmap"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <GitCompareArrows className="h-3 w-3" />
              Character Links
            </button>
            <button
              type="button"
              onClick={() => setSubTab("json")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
                subTab === "json"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Code2 className="h-3 w-3" />
              Raw JSON
            </button>
          </div>
          {subTab === "json" && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] text-slate-600 hover:bg-slate-50"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab 1: Cleaned Receipt Text + Side-by-Side Comparison */}
      {subTab === "diff" && (
        <div className="flex flex-1 flex-col divide-y divide-slate-200 bg-white">
          <div className="thin-scroll max-h-[168px] flex-1 overflow-auto p-2.5 font-mono text-[11px] leading-[1.6] text-slate-800 whitespace-pre-wrap break-words">
            {segments.map((seg, idx) => {
              switch (seg.kind) {
                case "injected":
                  return (
                    <span
                      key={idx}
                      title="Page marker added during cleanup (no box on image)"
                      className="rounded-xs border border-dashed border-slate-300 bg-slate-100 px-0.5 text-slate-500"
                    >
                      {seg.text}
                    </span>
                  );
                case "approx":
                  return (
                    <span
                      key={idx}
                      title="Cleaned from a ligature or line wrap (Approximate box)"
                      className="rounded-xs bg-amber-100/90 px-0.5 font-semibold text-amber-900"
                    >
                      {seg.text}
                    </span>
                  );
                case "null-bbox":
                  return (
                    <span
                      key={idx}
                      title="Dispatch footer has no OCR box coordinates (not faked)"
                      className="border-b border-dashed border-slate-400 text-slate-600"
                    >
                      {seg.text}
                    </span>
                  );
                case "active-pass":
                  return (
                    <mark
                      key={idx}
                      className="rounded-xs bg-emerald-100 px-0.5 font-bold text-emerald-950 ring-1 ring-emerald-500"
                    >
                      {seg.text}
                    </mark>
                  );
                case "active-approx":
                  return (
                    <mark
                      key={idx}
                      className="rounded-xs bg-amber-200/80 px-0.5 font-bold text-amber-950 ring-1 ring-amber-500"
                    >
                      {seg.text}
                    </mark>
                  );
                case "active-fail":
                  return (
                    <mark
                      key={idx}
                      className="rounded-xs bg-rose-100 px-0.5 font-bold text-rose-950 ring-1 ring-rose-500"
                    >
                      {seg.text}
                    </mark>
                  );
                case "active-unmapped":
                  return (
                    <mark
                      key={idx}
                      className="rounded-xs border border-dashed border-slate-700 bg-slate-200 px-0.5 font-bold text-slate-900"
                    >
                      {seg.text}
                    </mark>
                  );
                default:
                  return <span key={idx}>{seg.text}</span>;
              }
            })}
          </div>

          {/* Side-by-side Raw OCR vs Cleaned Text vs Real Receipt */}
          {activeBlock && activeBlockSummary ? (
            <div className="grid grid-cols-1 gap-1.5 bg-slate-50/90 p-2 sm:grid-cols-3">
              <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
                <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold uppercase text-slate-500">
                  <span className="truncate">Raw OCR</span>
                  <span className="shrink-0">{activeBlock.bbox ? "Has box" : "No box"}</span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-800">
                  {activeBlock.raw_text.replace(/\n/g, "↵")}
                </div>
              </div>

              <div className="rounded border border-indigo-200 bg-white px-2 py-1.5">
                <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold uppercase text-indigo-700">
                  <span className="truncate">Cleaned Text</span>
                  <span className="shrink-0">
                    {activeBlock.raw_text === activeBlockSummary.norm_text ? "Unchanged" : "Cleaned"}
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[10.5px] font-semibold text-indigo-950">
                  {activeBlockSummary.norm_text.replace(/\n/g, "↵")}
                </div>
              </div>

              <div
                className={`rounded border px-2 py-1.5 ${
                  activeCase.outcome === "ocr_upstream_typo"
                    ? "border-rose-400 bg-rose-50"
                    : "border-emerald-200 bg-emerald-50/50"
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-1 text-[9.5px] font-bold uppercase ${
                    activeCase.outcome === "ocr_upstream_typo"
                      ? "text-rose-800"
                      : "text-emerald-800"
                  }`}
                >
                  <span className="truncate">Real Receipt</span>
                  <span className="shrink-0">
                    {activeCase.outcome === "ocr_upstream_typo" ? "Typo!" : "Verified"}
                  </span>
                </div>
                <div
                  className={`mt-0.5 truncate font-mono text-[10.5px] font-bold ${
                    activeCase.outcome === "ocr_upstream_typo"
                      ? "text-rose-900"
                      : "text-emerald-950"
                  }`}
                >
                  {activeCase.gold_answer ?? "(Not on receipt — say 'Not found')"}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              {activeCase.label_notes}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Character-by-Character Links */}
      {subTab === "charmap" && (
        <div className="thin-scroll flex-1 overflow-x-auto bg-white p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              How each cleaned character links back to the original OCR block
            </span>
            <span className="font-semibold text-slate-600">{activeBlockLabel}</span>
          </div>
          <div className="flex gap-1 pb-1">
            {charWindow.map((c) => {
              const inActive = activeRange
                ? c.norm_index >= activeRange[0] && c.norm_index < activeRange[1]
                : false;
              let cardStyle = "border-slate-200 bg-slate-50";
              if (inActive) cardStyle = "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300";
              else if (c.text_mapping === "approximate") cardStyle = "border-amber-300 bg-amber-50";
              else if (c.text_mapping === "unmapped" || !c.has_bbox)
                cardStyle = "border-dashed border-slate-400 bg-slate-100";

              const displayGlyph =
                c.char === "\n" ? "↵" : c.char === " " ? "·" : c.char;

              return (
                <div
                  key={c.norm_index}
                  title={`Cleaned pos ${c.norm_index} · ${c.block_id ? BLOCK_FRIENDLY_NAMES[c.block_id] ?? c.block_id : "Page marker"} · ${c.text_mapping === "approximate" ? "Approximate box" : !c.has_bbox ? "No box coordinates" : "Exact box"}`}
                  className={`flex min-w-[46px] shrink-0 flex-col items-center rounded border px-1 py-1 font-mono ${cardStyle}`}
                >
                  <span className="text-sm font-semibold text-slate-900">{displayGlyph}</span>
                  <span className="text-[9.5px] font-bold text-slate-800">{c.norm_index}</span>
                  <span className="text-[8.5px] text-slate-500">
                    {c.raw_start !== null ? `${c.raw_start}:${c.raw_end}` : "added"}
                  </span>
                  <span
                    className={`mt-0.5 rounded px-1 font-sans text-[8px] font-bold ${
                      c.text_mapping === "approximate"
                        ? "bg-amber-200 text-amber-900"
                        : c.text_mapping === "unmapped" || !c.has_bbox
                          ? "bg-slate-300 text-slate-800"
                          : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {c.text_mapping === "approximate"
                      ? "approx"
                      : !c.has_bbox
                        ? "no box"
                        : "exact"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Raw JSON */}
      {subTab === "json" && (
        <pre className="thin-scroll max-h-[215px] flex-1 overflow-auto bg-slate-900 p-3 font-mono text-[10.5px] leading-relaxed text-slate-100">
          {jsonPayload}
        </pre>
      )}
    </div>
  );
}
