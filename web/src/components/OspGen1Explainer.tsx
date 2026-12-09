import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  MapPin,
  MapPinOff,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { FixtureReplayBundle } from "../data/fixtures";

interface OspGen1ExplainerProps {
  liveBundle: FixtureReplayBundle;
  onSelectCase?: (caseId: string) => void;
}

export function OspGen1Explainer({ liveBundle, onSelectCase }: OspGen1ExplainerProps) {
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

  const outcomeLegend = [
    {
      title: "Exact box",
      body: "Matches a clean OCR text block directly on the receipt",
      caseId: "case-01-exact-invoice-id",
      icon: CheckCircle2,
      cardClass: "border-emerald-200 bg-emerald-50/50 hover:border-emerald-300",
      badgeClass: "bg-emerald-100 text-emerald-900",
      iconClass: "text-emerald-600",
    },
    {
      title: "Approximate box",
      body: "Spans a line wrap like Sub-\\ntotal or ligature like ﬁ that OCR cleaned up",
      caseId: "case-03-approx-dehyphenation",
      icon: MapPin,
      cardClass: "border-amber-200 bg-amber-50/50 hover:border-amber-300",
      badgeClass: "bg-amber-100 text-amber-900",
      iconClass: "text-amber-600",
    },
    {
      title: "No box coordinates (not faked)",
      body: "OCR dropped the box for this line, so the app refuses to invent one",
      caseId: "case-05-unmapped-missing-box",
      icon: MapPinOff,
      cardClass: "border-slate-300 border-dashed bg-slate-50/80 hover:border-slate-400",
      badgeClass: "bg-slate-200 text-slate-800",
      iconClass: "text-slate-600",
    },
    {
      title: "OCR typo caught ($435 vs $485)",
      body: "osp-gen1 faithfully extracted $435.00 from the OCR text, while the gold check exposes the upstream OCR misread",
      caseId: "case-04-ocr-typo-visible",
      icon: AlertOctagon,
      cardClass: "border-rose-200 bg-rose-50/55 hover:border-rose-300",
      badgeClass: "bg-rose-600 text-white",
      iconClass: "text-rose-600",
    },
  ];

  const steps = [
    {
      step: "1",
      title: "Clean the OCR text",
      icon: FileText,
      accent: "bg-slate-100 text-slate-700",
      body: "Expand ligatures (ﬁ → fi) and rejoin wrapped words (Sub-\\ntotal → Subtotal) while remembering which OCR box every character came from.",
    },
    {
      step: "2",
      title: "Extract with osp-gen1",
      icon: Cpu,
      accent: "bg-indigo-50 text-indigo-700",
      body: "Send the cleaned receipt and question to POST /v1/extract. osp-gen1 returns an exact quote from the receipt—or says 'Not found' when a field is absent.",
    },
    {
      step: "3",
      title: "Draw boxes & check typos",
      icon: ShieldCheck,
      accent: "bg-emerald-50 text-emerald-700",
      body: "Map quotes back to real highlight boxes (0 faked when coordinates are missing) and compare against the human-read receipt so OCR typos stay visible.",
    },
  ];

  const metrics = [
    {
      label: "API Calls",
      value: `${callCount} calls`,
      sub: `POST /v1/extract · ${liveBundle.model ?? "osp-gen1"}`,
    },
    {
      label: "Passed Check",
      value: `${summary.overall_passed_count}/${summary.total_cases} passed`,
      sub: `${summary.ocr_evidence_correct_count}/${summary.answerable_cases} OCR · ${summary.gold_evidence_correct_count}/${summary.answerable_cases} real receipt`,
    },
    {
      label: "Exact Quotes",
      value: `${summary.valid_slice_count}/${summary.cited_cases} (${validSpanPct}%)`,
      sub: `${summary.valid_slice_wrong_evidence_count} wrong field · ${summary.unanswerable_correct_abstention_count}/${summary.unanswerable_cases} Correct 'Not found'`,
    },
    {
      label: "Highlight Boxes",
      value: `${summary.exact_box_count} exact · ${summary.approximate_box_count} approx · ${summary.unmapped_span_count} none`,
      sub: `${summary.invented_box_count} faked boxes`,
    },
    {
      label: "Tokens & Cost",
      value: `${(summary.total_input_tokens ?? 0).toLocaleString()} tok · $${(summary.total_cost_usd ?? 0).toFixed(6)}`,
      sub: `${summary.tokens_per_success ?? 0} tok / passed case`,
    },
    {
      label: "Speed (Model / Total)",
      value: `${avgProvMs.toFixed(1)} ms / ${(avgE2eMs / 1000).toFixed(2)} s`,
      sub: "model compute vs client round-trip",
    },
  ];

  return (
    <section
      aria-label="What this demo is testing and what the 4 outcomes mean"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      {/* Top Plain-English Story */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold tracking-tight text-slate-900">
              What this demo is testing
            </h2>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
            OCR turns a scanned receipt into text, and{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-indigo-700">
              osp-gen1
            </code>{" "}
            extracts fields like merchant, subtotal, and total. This demo shows what happens when
            you map those extracted answers back to highlight boxes on the original image—without
            faking missing boxes or hiding upstream OCR typos.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Live osp-gen1 run · {runDate}
        </span>
      </div>

      {/* Crisp 4-Outcome Plain-English Legend */}
      <div className="mt-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            What the 4 outcomes mean
          </span>
          <span className="text-[11px] text-slate-500">
            Click any card to jump straight to that example below
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {outcomeLegend.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onSelectCase?.(item.caseId)}
                className={`flex flex-col rounded-lg border p-2.5 text-left transition ${item.cardClass}`}
              >
                <div className="flex items-center gap-1.5">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${item.iconClass}`} />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${item.badgeClass}`}
                  >
                    {item.title}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-slate-700">{item.body}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* What We're Comparing / 3-Step Pipeline */}
      <div className="mt-3.5 border-t border-slate-100 pt-3">
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          How each receipt check works
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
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
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.body}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Measured Live Performance Strip */}
      <div className="mt-3 border-t border-slate-100 pt-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Live osp-gen1 run summary · {runDate}
          </span>
          <span className="text-[11px] text-slate-500">
            Honest miss kept visible: <strong>Case 4</strong> shows{" "}
            <code className="font-mono text-rose-700">$435.00</code> from OCR vs{" "}
            <code className="font-mono text-emerald-700">$485.00</code> on the real receipt · 0
            boxes faked
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-1.5"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {metric.label}
              </div>
              <div className="mt-0.5 font-mono text-[12.5px] font-bold tracking-tight text-slate-900">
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
