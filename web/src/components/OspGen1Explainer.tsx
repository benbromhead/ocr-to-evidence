import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  ShieldCheck,
} from "lucide-react";
import type { FixtureReplayBundle } from "../data/fixtures";

interface OspGen1ExplainerProps {
  liveBundle: FixtureReplayBundle;
}

export function OspGen1Explainer({ liveBundle }: OspGen1ExplainerProps) {
  const { summary, cases } = liveBundle;
  const runDate = liveBundle.runDate ?? "2026-12-09";
  const callCount = cases.filter(
    (c) => typeof c.provider_latency_ms === "number",
  ).length;
  const validSpanPct =
    summary.cited_cases > 0
      ? Math.round((summary.valid_slice_count / summary.cited_cases) * 100)
      : 0;
  const avgProvMs = summary.avg_provider_latency_ms ?? 0;
  const avgE2eMs = summary.avg_e2e_ms ?? 0;

  const steps = [
    {
      step: "1",
      title: "Input · Cleaned OCR Text",
      icon: FileText,
      accent: "bg-slate-100 text-slate-700",
      body: "Messy raw OCR blocks are cleaned deterministically (expanding ligatures like ﬁ → fi, rejoining Sub-\\ntotal, adding [PAGE 1]) while keeping a link back to each original OCR block.",
    },
    {
      step: "2",
      title: "osp-gen1 · Field Extraction",
      icon: Cpu,
      accent: "bg-indigo-50 text-indigo-700",
      body: "The cleaned receipt text and question go to POST /v1/extract (return_evidence=true). osp-gen1 extracts the verbatim field text from the receipt—or explicitly abstains when a field is missing.",
    },
    {
      step: "3",
      title: "Verified Highlights · Reviewer Audit",
      icon: ShieldCheck,
      accent: "bg-emerald-50 text-emerald-700",
      body: "Extracted fields are verified against the receipt, projected to real highlight boxes (exact, approximate, or unmapped — 0 boxes invented), and compared against OCR vs. human transcripts to flag typos.",
    },
  ];

  const metrics = [
    {
      label: "Endpoint & Calls",
      value: `${callCount} calls`,
      sub: `POST /v1/extract · ${liveBundle.model ?? "osp-gen1"}`,
    },
    {
      label: "Gold / OCR Recall",
      value: `${summary.overall_passed_count}/${summary.total_cases} · ${summary.ocr_evidence_correct_count}/${summary.answerable_cases} OCR`,
      sub: `${summary.gold_evidence_correct_count}/${summary.answerable_cases} gold ($435 vs $485 typo)`,
    },
    {
      label: "Verbatim Citations",
      value: `${summary.valid_slice_count}/${summary.cited_cases} (${validSpanPct}%)`,
      sub: `${summary.valid_slice_wrong_evidence_count} wrong-field · ${summary.unanswerable_correct_abstention_count}/${summary.unanswerable_cases} abstained`,
    },
    {
      label: "Highlight Boxes",
      value: `${summary.exact_box_count}E · ${summary.approximate_box_count}A · ${summary.unmapped_span_count}U`,
      sub: `${summary.invented_box_count} invented · null bbox unmapped`,
    },
    {
      label: "Tokens & Cost",
      value: `${(summary.total_input_tokens ?? 0).toLocaleString()} tok · $${(summary.total_cost_usd ?? 0).toFixed(6)}`,
      sub: `${summary.tokens_per_success ?? 0} tok / passed case`,
    },
    {
      label: "Latency (Prov / E2E)",
      value: `${avgProvMs.toFixed(1)} ms / ${(avgE2eMs / 1000).toFixed(2)} s`,
      sub: `provider compute vs client e2e`,
    },
  ];

  return (
    <section
      aria-label="How osp-gen1 is used and measured performance"
      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
    >
      {/* Explainer Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold tracking-tight text-slate-900">
            How <code className="font-mono text-indigo-700">osp-gen1</code> is used
          </h2>
          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-indigo-800">
            POST /v1/extract · return_evidence=true
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Measured on {runDate} · examples/live_osp_gen1_report.json
        </span>
      </div>

      {/* 3-Step Flow */}
      <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {steps.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={item.step}
              className="flex flex-col rounded-lg border border-slate-200/90 bg-slate-50/70 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5.5 w-5.5 items-center justify-center rounded-md ${item.accent}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {item.step}. {item.title}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 md:block" />
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                {item.body}
              </p>
            </div>
          );
        })}
      </div>

      {/* Performance Metrics Strip */}
      <div className="mt-2.5 border-t border-slate-100 pt-2.5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            osp-gen1 Performance Metrics · Measured {runDate}
          </span>
          <span className="text-[10.5px] text-slate-500">
            Human-reviewer spotlight: <code className="font-mono text-slate-700">case-04</code>{" "}
            keeps the upstream OCR typo (<code className="font-mono text-rose-700">$435.00</code>{" "}
            vs <code className="font-mono text-emerald-700">$485.00</code> printed) immediately visible · 0 boxes invented
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-1.5"
            >
              <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                {metric.label}
              </div>
              <div className="mt-0.5 font-mono text-[13px] font-bold tracking-tight text-slate-900">
                {metric.value}
              </div>
              <div className="mt-0.5 truncate text-[10px] text-slate-500" title={metric.sub}>
                {metric.sub}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
