import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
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

function outcomeBadge(outcome: CaseOutcome): { label: string; className: string } {
  switch (outcome) {
    case "verified_exact_box":
      return {
        label: "PASS · EXACT BOX",
        className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
      };
    case "verified_approximate_box":
      return {
        label: "PASS · APPROX BOX",
        className: "bg-amber-50 text-amber-800 ring-1 ring-amber-300",
      };
    case "verified_unmapped_geometry":
      return {
        label: "PASS · UNMAPPED",
        className: "bg-slate-100 text-slate-700 ring-1 ring-slate-300",
      };
    case "correct_abstention":
      return {
        label: "PASS · ABSTAIN",
        className: "bg-teal-50 text-teal-700 ring-1 ring-teal-200",
      };
    case "ocr_upstream_typo":
      return {
        label: "FAIL · OCR TYPO",
        className: "bg-rose-600 text-white shadow-xs",
      };
    case "valid_slice_wrong_evidence":
      return {
        label: "FAIL · WRONG FIELD",
        className: "bg-rose-100 text-rose-800 ring-1 ring-rose-300",
      };
    case "identity_mismatch":
      return {
        label: "FAIL · SHA REJECT",
        className: "bg-rose-100 text-rose-800 ring-1 ring-rose-300",
      };
    case "missed_answer":
      return {
        label: "FAIL · FALSE ABST.",
        className: "bg-amber-100 text-amber-900 ring-1 ring-amber-300",
      };
    default:
      return {
        label: `FAIL · ${outcome}`,
        className: "bg-rose-100 text-rose-800",
      };
  }
}

function KpiStrip({
  summary,
  isLive,
  rawCp,
  rawBytes,
  normCp,
  normBytes,
}: {
  summary: SummaryMetrics;
  isLive: boolean;
  rawCp: number;
  rawBytes: number;
  normCp: number;
  normBytes: number;
}) {
  const cards = [
    {
      label: "Overall Passed (Gold)",
      value: `${summary.overall_passed_count} / ${summary.total_cases}`,
      detail: `Identity ${summary.identity_valid_count}/${summary.total_cases} · ${summary.identity_mismatch_count} SHA reject`,
      accent: "border-l-emerald-500",
    },
    {
      label: "OCR vs Gold Recall",
      value: `${summary.ocr_evidence_correct_count}/${summary.answerable_cases} · ${summary.gold_evidence_correct_count}/${summary.answerable_cases}`,
      detail: `${summary.ocr_upstream_typo_count} OCR typo ($435 vs $485) · ${summary.false_abstention_count} false abst.`,
      accent: "border-l-rose-500",
    },
    {
      label: "Valid Normalized Slices",
      value: `${summary.valid_slice_count} / ${summary.cited_cases}`,
      detail:
        summary.valid_slice_wrong_evidence_count > 0
          ? `${summary.valid_slice_wrong_evidence_count} valid-slice wrong-field ($420 for Tax)`
          : "0 wrong-field citations · 1/1 abstention",
      accent: "border-l-indigo-500",
    },
    {
      label: "OCR Box Translation",
      value: `${summary.exact_box_count}E · ${summary.approximate_box_count}A · ${summary.unmapped_span_count}U`,
      detail: `${summary.invented_box_count} boxes invented · null stays unmapped`,
      accent: "border-l-amber-500",
    },
    isLive && summary.total_input_tokens != null
      ? {
          label: "Measured Live Billing",
          value: `${summary.total_input_tokens.toLocaleString()} tok · $${(summary.total_cost_usd ?? 0).toFixed(6)}`,
          detail: `${summary.avg_provider_latency_ms ?? 0}ms avg prov · ${summary.avg_e2e_ms ?? 0}ms e2e · ${rawCp}→${normCp} cp`,
          accent: "border-l-teal-500",
        }
      : {
          label: "Raw → Normalized Shift",
          value: `${rawCp} → ${normCp} cp`,
          detail: `${rawBytes} → ${normBytes} B · tokens/cost: N/A`,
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
          <div className="mt-0.5 font-mono text-[17px] font-bold tracking-tight text-slate-900">
            {card.value}
          </div>
          <div className="truncate text-[10.5px] text-slate-500">{card.detail}</div>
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
    <div className="flex flex-col gap-3">
      {/* Row 0: How osp-gen1 is used & Measured Performance Strip */}
      <OspGen1Explainer liveBundle={liveBundle} />

      {/* Row 1: KPI Strip */}
      <KpiStrip
        summary={bundle.summary}
        isLive={bundle.isLive}
        rawCp={bundle.document.raw_total_codepoints}
        rawBytes={bundle.document.raw_total_utf8_bytes}
        normCp={bundle.document.normalized_codepoints}
        normBytes={bundle.document.normalized_utf8_bytes}
      />

      {/* Row 2: 3-Column Split (9 Cases | Boundary Inspector + Provenance | Interactive SVG Receipt Overlay) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left: 9 Fixture Cases */}
        <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-3">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-3 py-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Cases ({bundle.cases.length})
            </h2>
            <span className="font-mono text-[10px] text-slate-500">
              {bundle.document.source_id}
            </span>
          </div>
          <div className="thin-scroll divide-y divide-slate-100 overflow-y-auto">
            {bundle.cases.map((c) => {
              const isSelected = c.case_id === activeCase.case_id;
              const badge = outcomeBadge(c.outcome);
              const isAlert =
                c.outcome === "ocr_upstream_typo" ||
                c.outcome === "valid_slice_wrong_evidence";

              return (
                <button
                  key={c.case_id}
                  type="button"
                  onClick={() => onSelectCase(c.case_id)}
                  className={`flex w-full flex-col gap-0.5 px-2.5 py-1.5 text-left transition ${
                    isSelected
                      ? isAlert
                        ? "bg-rose-50/90 ring-1 ring-inset ring-rose-300"
                        : "bg-indigo-50/80 ring-1 ring-inset ring-indigo-300"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate font-mono text-[10.5px] font-semibold text-slate-900">
                      {c.case_id}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[10.5px] text-slate-600">{c.title}</span>
                    <span className="shrink-0 font-mono text-[9.5px] text-slate-500">
                      {c.mapped_box_count}b
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center: Active Case Boundary Verdict + Raw↔Normalized Provenance Map */}
        <section className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-5">
          {/* Case Header */}
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-slate-900">
                  {activeCase.case_id}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold tracking-wide ${
                    outcomeBadge(activeCase.outcome).className
                  }`}
                >
                  {outcomeBadge(activeCase.outcome).label}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-700">
                <span className="font-semibold text-slate-500">Q:</span> {activeCase.question}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPlayground}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10.5px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              Playground
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {/* 4-Boundary Verdict Grid (2x2 compact) */}
          <div className="grid grid-cols-2 gap-2">
            {/* 1. Normalized Identity */}
            <div
              className={`rounded-lg border p-2 ${
                activeCase.identity_valid
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-rose-400 bg-rose-50 ring-1 ring-rose-300"
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase text-slate-600">
                <span>1. Normalized SHA-256</span>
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
                  ? "PASS · Digest Verified"
                  : `REJECT · ${activeCase.identity_error}`}
              </div>
              <div className="truncate font-mono text-[9.5px] text-slate-600">
                {activeCase.identity_valid
                  ? `sha256: ${activeCase.receipt.actual_sha256?.slice(0, 14)}…`
                  : `claimed ffff… ≠ actual c568…`}
              </div>
            </div>

            {/* 2. Normalized Slice */}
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
                <span>2. Normalized Slice</span>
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
                  ? `PASS · '${firstSpan.actual_slice}'`
                  : activeCase.abstained
                    ? "N/A · Abstained"
                    : "FAIL · Rejected Pre-Slice"}
              </div>
              <div className="truncate font-mono text-[9.5px] text-slate-600">
                {firstSpan && firstSpan.valid_slice
                  ? `cp[${firstSpan.start}:${firstSpan.end}) · B[${firstSpan.utf8_byte_start}:${firstSpan.utf8_byte_end}) · ${formatLineRange(firstSpan.line_range)}`
                  : `status=${activeCase.receipt.status}`}
              </div>
            </div>

            {/* 3. OCR-Text vs Gold Transcript */}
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
                <span>3. OCR vs Gold Score</span>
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
                  "OCR ✓ ($435) · GOLD ✗ ($485)"}
                {activeCase.outcome === "valid_slice_wrong_evidence" &&
                  "FAIL · Wrong Field Cited"}
                {activeCase.outcome === "identity_mismatch" && "FAIL · Blocked by SHA-256"}
                {activeCase.outcome === "missed_answer" && "FAIL · False Abstention"}
                {activeCase.outcome === "correct_abstention" && "PASS · Correct Abstention"}
                {(activeCase.outcome === "verified_exact_box" ||
                  activeCase.outcome === "verified_approximate_box" ||
                  activeCase.outcome === "verified_unmapped_geometry") &&
                  "PASS · OCR ✓ & Gold ✓"}
              </div>
              <div className="truncate text-[9.5px] text-slate-600">
                {activeCase.outcome === "ocr_upstream_typo"
                  ? "Upstream OCR digit error kept visible"
                  : activeCase.outcome === "valid_slice_wrong_evidence"
                    ? `Quoted '$420.00' (Subtotal), expected '$65.00'`
                    : activeCase.gold_answer
                      ? `Gold: '${activeCase.gold_answer}'`
                      : "Expected abstention (absent field)"}
              </div>
            </div>

            {/* 4. OCR Box Translation */}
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
                <span>4. OCR Box Mapping</span>
                {activeCase.mapped_box_count > 0 ? (
                  <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                ) : (
                  <MapPinOff className="h-3.5 w-3.5 text-slate-500" />
                )}
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-slate-900">
                {activeCase.location_status
                  ? `${activeCase.location_status.toUpperCase()} (${activeCase.mapped_box_count} ${
                      activeCase.mapped_box_count === 1 ? "box" : "boxes"
                    })`
                  : "N/A (0 boxes mapped)"}
              </div>
              <div className="truncate font-mono text-[9.5px] text-slate-600">
                {mapping && mapping.rules_applied.length > 0
                  ? `rules: ${mapping.rules_applied.join(", ")}`
                  : mapping && mapping.boxes[0]
                    ? `${mapping.boxes[0].block_id} [${mapping.boxes[0].bbox.join(",")}]`
                    : "0 boxes invented"}
              </div>
            </div>
          </div>

          {/* Provenance Viewer: Normalized Text + Raw OCR vs Gold Diff / Char Map / JSON */}
          <ProvenancePanel document={bundle.document} activeCase={activeCase} />
        </section>

        {/* Right: Interactive SVG Receipt Overlay */}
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

      {/* Row 3: Real Interactive Chart.js Visualizations */}
      <OcrChartsRow
        document={bundle.document}
        cases={bundle.cases}
        summary={bundle.summary}
      />
    </div>
  );
}
