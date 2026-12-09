import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BarChart2,
  CheckCircle2,
  MapPin,
  MapPinOff,
  MinusCircle,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  formatLineRange,
  type CaseOutcome,
  type SummaryMetrics,
} from "../lib/ocrPipeline";
import type { FixtureReplayBundle } from "../data/fixtures";
import { ReceiptSvgOverlay } from "./ReceiptSvgOverlay";
import { ProvenancePanel } from "./ProvenancePanel";
import { OcrChartsRow } from "./OcrChartsRow";
import { OspGen1Explainer } from "./OspGen1Explainer";

interface OcrWorkbenchProps {
  bundle: FixtureReplayBundle;
  liveBundle: FixtureReplayBundle;
  selectedCaseId: string;
  onSelectCase: (caseId: string) => void;
  onOpenPlayground: () => void;
}

const CASE_FRIENDLY_LABELS: Record<string, { short: string; title: string }> = {
  "case-01-exact-invoice-id": { short: "Case 1", title: "Invoice number" },
  "case-02-approx-ligature": { short: "Case 2", title: "Line 1 item (ﬁ ligature)" },
  "case-03-approx-dehyphenation": { short: "Case 3", title: "Subtotal (Sub-total wrap)" },
  "case-04-ocr-typo-visible": { short: "Case 4", title: "Total due ($435 vs $485)" },
  "case-05-unmapped-missing-box": { short: "Case 5", title: "Warehouse bay (missing box)" },
  "case-06-wrong-field-verbatim": { short: "Case 6", title: "Tax amount" },
  "case-07-digest-mismatch": { short: "Case 7", title: "Receipt date" },
  "case-08-correct-abstention": { short: "Case 8", title: "Missing PO phone number" },
  "case-09-false-abstention": { short: "Case 9", title: "Payment terms" },
};

const BLOCK_FRIENDLY_NAMES: Record<string, string> = {
  "blk-01-header": "Receipt header",
  "blk-02-invoice-meta": "Invoice & date block",
  "blk-03-item": "Line 1 item block",
  "blk-04-subtotal": "Subtotal block",
  "blk-05-tax": "Tax block",
  "blk-06-total": "Total due block",
  "blk-07-terms": "Payment terms block",
  "blk-08-footer": "Dispatch footer",
};

function formatRuleName(rule: string): string {
  switch (rule) {
    case "ligature_expansion":
      return "expanded ligature (ﬁ → fi)";
    case "dehyphenation":
      return "rejoined line wrap (Sub-total)";
    case "injected_page_marker":
      return "page header marker";
    case "injected_block_separator":
      return "block separator";
    default:
      return rule;
  }
}

function outcomeBadge(outcome: CaseOutcome): {
  label: string;
  compactLabel: string;
  className: string;
} {
  switch (outcome) {
    case "verified_exact_box":
      return {
        label: "Exact box",
        compactLabel: "Exact box",
        className: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
      };
    case "verified_approximate_box":
      return {
        label: "Approximate box",
        compactLabel: "Approximate box",
        className: "bg-amber-50 text-amber-900 ring-1 ring-amber-300",
      };
    case "verified_unmapped_geometry":
      return {
        label: "No box coordinates (not faked)",
        compactLabel: "No box (not faked)",
        className: "bg-slate-100 text-slate-800 ring-1 ring-slate-300",
      };
    case "correct_abstention":
      return {
        label: "Correct 'Not found'",
        compactLabel: "Correct 'Not found'",
        className: "bg-teal-50 text-teal-800 ring-1 ring-teal-200",
      };
    case "ocr_upstream_typo":
      return {
        label: "OCR typo caught ($435 vs $485)",
        compactLabel: "OCR typo caught",
        className: "bg-rose-600 text-white shadow-xs",
      };
    case "valid_slice_wrong_evidence":
      return {
        label: "Real quote, wrong field",
        compactLabel: "Wrong field",
        className: "bg-rose-100 text-rose-900 ring-1 ring-rose-300",
      };
    case "identity_mismatch":
      return {
        label: "Wrong document blocked",
        compactLabel: "Doc mismatch",
        className: "bg-rose-100 text-rose-900 ring-1 ring-rose-300",
      };
    case "missed_answer":
      return {
        label: "Missed (said 'Not found')",
        compactLabel: "Missed ('Not found')",
        className: "bg-amber-100 text-amber-900 ring-1 ring-amber-300",
      };
    default:
      return {
        label: "Needs review",
        compactLabel: "Review",
        className: "bg-rose-100 text-rose-800",
      };
  }
}

function formatLocationHeading(
  status: string | null,
  mappedBoxCount: number,
): string {
  if (status === "exact") {
    return `Exact box (${mappedBoxCount} ${mappedBoxCount === 1 ? "box" : "boxes"})`;
  }
  if (status === "approximate") {
    return `Approximate box (${mappedBoxCount} ${mappedBoxCount === 1 ? "box" : "boxes"})`;
  }
  if (status === "unmapped" || status === "partial_unmapped") {
    return "No box coordinates (not faked)";
  }
  return "No highlight needed (0 boxes)";
}

function KpiStrip({
  summary,
  isLive,
}: {
  summary: SummaryMetrics;
  isLive: boolean;
}) {
  const cards = [
    {
      label: "Passed Reviewer Check",
      value: `${summary.overall_passed_count} / ${summary.total_cases}`,
      detail: `Receipt verified ${summary.identity_valid_count}/${summary.total_cases} · ${summary.identity_mismatch_count} blocked`,
      accent: "border-l-emerald-500",
    },
    {
      label: "OCR vs. Real Receipt Match",
      value: `${summary.ocr_evidence_correct_count}/${summary.answerable_cases} · ${summary.gold_evidence_correct_count}/${summary.answerable_cases}`,
      detail: `${summary.ocr_upstream_typo_count} OCR typo ($435 vs $485) · ${summary.false_abstention_count} missed`,
      accent: "border-l-rose-500",
    },
    {
      label: "Exact Quotes Verified",
      value: `${summary.valid_slice_count} / ${summary.cited_cases}`,
      detail:
        summary.valid_slice_wrong_evidence_count > 0
          ? `${summary.valid_slice_wrong_evidence_count} real quote, wrong field ($420 for Tax)`
          : "0 wrong-field quotes · 1/1 Correct 'Not found'",
      accent: "border-l-indigo-500",
    },
    {
      label: "Highlight Box Results",
      value: `${summary.exact_box_count} exact · ${summary.approximate_box_count} approx · ${summary.unmapped_span_count} none`,
      detail: `${summary.invented_box_count} faked boxes · missing stays unboxed`,
      accent: "border-l-amber-500",
    },
    isLive && summary.total_input_tokens != null
      ? {
          label: "Live osp-gen1 Usage",
          value: `${summary.total_input_tokens.toLocaleString()} tok · $${(summary.total_cost_usd ?? 0).toFixed(6)}`,
          detail: `${summary.avg_provider_latency_ms ?? 0} ms avg model · ${summary.avg_e2e_ms ?? 0} ms total`,
          accent: "border-l-teal-500",
        }
      : {
          label: "Offline Sample Data",
          value: `${summary.total_cases} cases · offline`,
          detail: "Live API not run · tokens & cost: N/A",
          accent: "border-l-teal-500",
        },
  ];

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`rounded-lg border border-slate-200 border-l-4 ${card.accent} bg-white px-3 py-2 shadow-xs`}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {card.label}
          </div>
          <div className="mt-0.5 font-mono text-[15.5px] font-bold tracking-tight text-slate-900">
            {card.value}
          </div>
          <div className="truncate text-[10.5px] text-slate-500" title={card.detail}>
            {card.detail}
          </div>
        </div>
      ))}
    </div>
  );
}

export function OcrWorkbench({
  bundle,
  liveBundle,
  selectedCaseId,
  onSelectCase,
  onOpenPlayground,
}: OcrWorkbenchProps) {
  const activeCase =
    bundle.cases.find((c) => c.case_id === selectedCaseId) ?? bundle.cases[0];
  const activeMeta = CASE_FRIENDLY_LABELS[activeCase.case_id] ?? {
    short: "Case",
    title: activeCase.title,
  };
  const firstSpan = activeCase.receipt.spans[0] ?? null;
  const coveringEvidenceMapping =
    firstSpan &&
    activeCase.location_status &&
    firstSpan.ocr_mapping &&
    firstSpan.ocr_mapping.location_status !== activeCase.location_status
      ? (activeCase.receipt.evidence_spans ?? []).find(
          (ev) =>
            ev.valid_slice &&
            ev.ocr_mapping &&
            ev.ocr_mapping.location_status === activeCase.location_status,
        )?.ocr_mapping ?? null
      : null;
  const mapping = coveringEvidenceMapping ?? firstSpan?.ocr_mapping ?? null;

  return (
    <div className="flex flex-col gap-4">
      {/* Row 0: Plain-English Story + 4-Outcome Legend + Live Performance Summary */}
      <OspGen1Explainer liveBundle={liveBundle} onSelectCase={onSelectCase} />

      {/* Measured Results Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2">
          <BarChart2 className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-bold tracking-tight text-slate-900">
            Measured Results
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              bundle.isLive
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
            }`}
          >
            {bundle.isLive
              ? `Live osp-gen1 run (${bundle.runDate ?? "2026-12-09"})`
              : "Offline sample data"}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenPlayground}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
        >
          Try It Yourself: OCR Cleanup Playground
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Row 1: KPI Strip */}
      <KpiStrip summary={bundle.summary} isLive={bundle.isLive} />

      {/* Row 2: 3-Column Split (9 Cases | 4-Check Inspector + Text Comparison | Interactive Receipt Overlay) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left: 9 Receipt Questions */}
        <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-3">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-3 py-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Receipt Questions ({bundle.cases.length})
            </h3>
            <span className="text-[10.5px] text-slate-500">Northstar Lab receipt</span>
          </div>
          <div className="thin-scroll divide-y divide-slate-100 overflow-y-auto">
            {bundle.cases.map((c) => {
              const isSelected = c.case_id === activeCase.case_id;
              const badge = outcomeBadge(c.outcome);
              const meta = CASE_FRIENDLY_LABELS[c.case_id] ?? {
                short: "Case",
                title: c.title,
              };
              const isAlert =
                c.outcome === "ocr_upstream_typo" ||
                c.outcome === "valid_slice_wrong_evidence";

              return (
                <button
                  key={c.case_id}
                  type="button"
                  onClick={() => onSelectCase(c.case_id)}
                  className={`flex w-full flex-col gap-0.5 px-2.5 py-2 text-left transition ${
                    isSelected
                      ? isAlert
                        ? "bg-rose-50/90 ring-1 ring-inset ring-rose-300"
                        : "bg-indigo-50/80 ring-1 ring-inset ring-indigo-300"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11.5px] font-bold text-slate-900">
                      {meta.short} · {meta.title}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${badge.className}`}
                    >
                      {badge.compactLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[10.5px] text-slate-500">{c.question}</span>
                    <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
                      {c.mapped_box_count} {c.mapped_box_count === 1 ? "box" : "boxes"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center: Active Case 4-Check Verdict + Text Comparison */}
        <section className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-5">
          {/* Case Header */}
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-slate-900">
                  {activeMeta.short}: {activeMeta.title}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    outcomeBadge(activeCase.outcome).className
                  }`}
                >
                  {outcomeBadge(activeCase.outcome).label}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-700">
                <span className="font-semibold text-slate-500">Question:</span>{" "}
                {activeCase.question}
              </p>
            </div>
          </div>

          {/* 4-Check Verdict Grid */}
          <div className="grid grid-cols-2 gap-2">
            {/* 1. Receipt Identity Check */}
            <div
              className={`rounded-lg border p-2 ${
                activeCase.identity_valid
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-rose-400 bg-rose-50 ring-1 ring-rose-300"
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase text-slate-600">
                <span>1. Receipt Identity</span>
                {activeCase.identity_valid ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                )}
              </div>
              <div
                className={`mt-0.5 text-[11px] font-bold ${
                  activeCase.identity_valid ? "text-emerald-800" : "text-rose-800"
                }`}
              >
                {activeCase.identity_valid
                  ? "Matches scanned receipt"
                  : "Blocked · Wrong document"}
              </div>
              <div className="truncate text-[10px] text-slate-600">
                {activeCase.identity_valid
                  ? `Fingerprint verified (${activeCase.receipt.actual_sha256?.slice(0, 10)}…)`
                  : "Document fingerprint did not match"}
              </div>
            </div>

            {/* 2. Exact Quote Check */}
            <div
              className={`rounded-lg border p-2 ${
                activeCase.valid_span === true
                  ? "border-emerald-200 bg-emerald-50/50"
                  : activeCase.valid_span === null
                    ? "border-slate-200 bg-slate-50"
                    : "border-rose-300 bg-rose-50"
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase text-slate-600">
                <span>2. Exact Quote</span>
                {activeCase.valid_span === true ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : activeCase.valid_span === null ? (
                  <MinusCircle className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-rose-600" />
                )}
              </div>
              <div
                className={`mt-0.5 truncate text-[11px] font-bold ${
                  activeCase.valid_span === true
                    ? "text-emerald-800"
                    : activeCase.valid_span === null
                      ? "text-slate-700"
                      : "text-rose-800"
                }`}
              >
                {firstSpan && firstSpan.valid_slice
                  ? `Exact quote: '${firstSpan.actual_slice}'`
                  : activeCase.abstained
                    ? "Said 'Not found'"
                    : "Blocked before quoting"}
              </div>
              <div className="truncate text-[10px] text-slate-600">
                {firstSpan && firstSpan.valid_slice
                  ? `${formatLineRange(firstSpan.line_range)} · verified verbatim`
                  : activeCase.abstained
                    ? "No quote returned for absent field"
                    : "Stopped at identity check"}
              </div>
            </div>

            {/* 3. OCR vs. Real Receipt Check */}
            <div
              className={`rounded-lg border p-2 ${
                activeCase.case_passed
                  ? "border-emerald-200 bg-emerald-50/50"
                  : activeCase.outcome === "ocr_upstream_typo"
                    ? "border-rose-500 bg-rose-50 ring-2 ring-rose-500/35"
                    : activeCase.outcome === "missed_answer"
                      ? "border-amber-400 bg-amber-50"
                      : "border-rose-300 bg-rose-50"
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase text-slate-600">
                <span>3. OCR vs. Real Receipt</span>
                {activeCase.case_passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : activeCase.outcome === "ocr_upstream_typo" ? (
                  <AlertOctagon className="h-3.5 w-3.5 text-rose-600" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                )}
              </div>
              <div
                className={`mt-0.5 text-[11px] font-bold ${
                  activeCase.case_passed
                    ? "text-emerald-800"
                    : activeCase.outcome === "missed_answer"
                      ? "text-amber-900"
                      : "text-rose-800"
                }`}
              >
                {activeCase.outcome === "ocr_upstream_typo" &&
                  "OCR typo caught ($435 vs $485)"}
                {activeCase.outcome === "valid_slice_wrong_evidence" &&
                  "Real quote, wrong field"}
                {activeCase.outcome === "identity_mismatch" && "Wrong document blocked"}
                {activeCase.outcome === "missed_answer" && "Missed (said 'Not found')"}
                {activeCase.outcome === "correct_abstention" && "Correct 'Not found'"}
                {(activeCase.outcome === "verified_exact_box" ||
                  activeCase.outcome === "verified_approximate_box" ||
                  activeCase.outcome === "verified_unmapped_geometry") &&
                  "Matches OCR & real receipt"}
              </div>
              <div className="truncate text-[10px] text-slate-600">
                {activeCase.outcome === "ocr_upstream_typo"
                  ? "OCR read $435.00; real receipt prints $485.00"
                  : activeCase.outcome === "valid_slice_wrong_evidence"
                    ? "Quoted '$420.00' (Subtotal) instead of '$65.00' (Tax)"
                    : activeCase.gold_answer
                      ? `Real receipt: '${activeCase.gold_answer}'`
                      : "Field is not on the receipt"}
              </div>
            </div>

            {/* 4. Highlight Box on Image */}
            <div
              className={`rounded-lg border p-2 ${
                activeCase.location_status === "exact"
                  ? "border-emerald-200 bg-emerald-50/50"
                  : activeCase.location_status === "approximate"
                    ? "border-amber-300 bg-amber-50/70"
                    : "border-slate-300 bg-slate-50"
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase text-slate-600">
                <span>4. Highlight Box on Image</span>
                {activeCase.mapped_box_count > 0 ? (
                  <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                ) : (
                  <MapPinOff className="h-3.5 w-3.5 text-slate-500" />
                )}
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-slate-900">
                {formatLocationHeading(
                  activeCase.location_status,
                  activeCase.mapped_box_count,
                )}
              </div>
              <div className="truncate text-[10px] text-slate-600">
                {mapping && mapping.rules_applied.length > 0
                  ? `Cleanup: ${mapping.rules_applied.map(formatRuleName).join(", ")}`
                  : mapping && mapping.boxes[0]
                    ? `${BLOCK_FRIENDLY_NAMES[mapping.boxes[0].block_id] ?? mapping.boxes[0].block_id} · box ready`
                    : "0 boxes faked"}
              </div>
            </div>
          </div>

          {/* Text & Comparison Panel */}
          <ProvenancePanel document={bundle.document} activeCase={activeCase} />
        </section>

        {/* Right: Interactive Scanned Receipt Image & Highlight Boxes */}
        <div className="lg:col-span-4">
          <ReceiptSvgOverlay
            receiptSvgUrl={bundle.receiptSvgUrl}
            document={bundle.document}
            cases={bundle.cases}
            activeCase={activeCase}
            onSelectCase={onSelectCase}
          />
        </div>
      </div>

      {/* Row 3: Charts */}
      <OcrChartsRow
        document={bundle.document}
        cases={bundle.cases}
        summary={bundle.summary}
      />
    </div>
  );
}
