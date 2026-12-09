import { useMemo, useState } from "react";
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Title,
  Tooltip,
  type ChartOptions,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import type { CaseResult, NormalizedOcrDocument, SummaryMetrics } from "../lib/ocrPipeline";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

interface OcrChartsRowProps {
  document: NormalizedOcrDocument;
  cases: CaseResult[];
  summary: SummaryMetrics;
}

export function OcrChartsRow({ document, cases, summary }: OcrChartsRowProps) {
  const [leftView, setLeftView] = useState<"boxes" | "shift">("boxes");

  const boxStatusData = useMemo(
    () => ({
      labels: [
        "Exact Box",
        "Approximate",
        "Unmapped (null)",
        "Invented Boxes",
        "N/A (Abst./Rej.)",
      ],
      datasets: [
        {
          label: "Cases / Boxes",
          data: [
            summary.exact_box_count,
            summary.approximate_box_count,
            summary.unmapped_span_count,
            summary.invented_box_count,
            cases.filter((c) => c.location_status === null).length,
          ],
          backgroundColor: ["#10b981", "#f59e0b", "#64748b", "#e11d48", "#cbd5e1"],
          borderRadius: 5,
          barPercentage: 0.62,
        },
      ],
    }),
    [summary, cases],
  );

  const stageShiftData = useMemo(
    () => ({
      labels: ["Raw OCR Blocks", "Normalized Submitted"],
      datasets: [
        {
          label: "Unicode Code Points (cp)",
          data: [document.raw_total_codepoints, document.normalized_codepoints],
          backgroundColor: "#4f46e5",
          borderRadius: 5,
          barPercentage: 0.72,
          categoryPercentage: 0.6,
        },
        {
          label: "UTF-8 Bytes (B)",
          data: [document.raw_total_utf8_bytes, document.normalized_utf8_bytes],
          backgroundColor: "#0d9488",
          borderRadius: 5,
          barPercentage: 0.72,
          categoryPercentage: 0.6,
        },
      ],
    }),
    [document],
  );

  const leftOptions: ChartOptions<"bar"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 0 },
      plugins: {
        legend: {
          display: leftView === "shift",
          position: "top",
          align: "start",
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: "rectRounded",
            color: "#334155",
            font: { size: 10.5, weight: 500 },
          },
        },
        tooltip: {
          backgroundColor: "#0f172a",
          padding: 9,
          cornerRadius: 6,
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#475569", font: { size: 10.5, weight: 500 } },
          border: { color: "#e2e8f0" },
        },
        y: {
          beginAtZero: true,
          suggestedMax: leftView === "boxes" ? 4 : 300,
          grid: { color: "#f1f5f9" },
          ticks: {
            stepSize: leftView === "boxes" ? 1 : undefined,
            color: "#64748b",
            font: { size: 10.5 },
          },
          border: { display: false },
          title: {
            display: true,
            text: leftView === "boxes" ? "Count" : "Length (cp / bytes)",
            color: "#64748b",
            font: { size: 10.5, weight: 600 },
          },
        },
      },
    }),
    [leftView],
  );

  // Right chart: OCR-text vs Gold Recall & 9-Case Multi-Axis Breakdown
  const recallBreakdownData = useMemo(() => {
    const idValid = cases.filter((c) => c.identity_valid).length;
    const idRej = cases.filter((c) => !c.identity_valid).length;

    const sliceValid = cases.filter((c) => c.valid_span === true).length;
    const sliceRej = cases.filter((c) => c.valid_span === false).length;
    const sliceAbst = cases.filter((c) => c.valid_span === null).length;

    const ocrEvPass = summary.ocr_evidence_correct_count;
    const goldEvPass = summary.gold_evidence_correct_count;
    const correctAbstain = summary.unanswerable_correct_abstention_count;
    const ocrTypo = summary.ocr_upstream_typo_count;
    const wrongField = summary.valid_slice_wrong_evidence_count;
    const falseAbst = summary.false_abstention_count;

    return {
      labels: [
        "1. SHA-256 Identity",
        "2. Normalized Slice",
        "3. OCR-Text Fidelity",
        "4. Gold Transcript",
      ],
      datasets: [
        {
          label: "Pass / Verified",
          data: [idValid, sliceValid, ocrEvPass, goldEvPass],
          backgroundColor: "#10b981",
          borderRadius: 4,
        },
        {
          label: "Correct Abstain",
          data: [0, 0, correctAbstain, correctAbstain],
          backgroundColor: "#0d9488",
          borderRadius: 4,
        },
        {
          label: "Abstained (N/A)",
          data: [0, sliceAbst, 0, 0],
          backgroundColor: "#94a3b8",
          borderRadius: 4,
        },
        {
          label: "OCR Upstream Typo ($435≠$485)",
          data: [0, 0, 0, ocrTypo],
          backgroundColor: "#e11d48",
          borderRadius: 4,
        },
        {
          label: "Wrong Field (Valid Slice)",
          data: [0, 0, wrongField, wrongField],
          backgroundColor: "#f43f5e",
          borderRadius: 4,
        },
        {
          label: "False Abstention",
          data: [0, 0, falseAbst, falseAbst],
          backgroundColor: "#f59e0b",
          borderRadius: 4,
        },
        {
          label: "SHA-256 Rejected",
          data: [idRej, sliceRej, idRej, idRej],
          backgroundColor: "#64748b",
          borderRadius: 4,
        },
      ],
    };
  }, [cases, summary]);

  const recallBreakdownOptions: ChartOptions<"bar"> = useMemo(
    () => ({
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 0 },
      plugins: {
        legend: {
          position: "top",
          align: "start",
          labels: {
            boxWidth: 9,
            boxHeight: 9,
            usePointStyle: true,
            pointStyle: "rectRounded",
            color: "#334155",
            font: { size: 10, weight: 500 },
            padding: 7,
          },
        },
        tooltip: {
          backgroundColor: "#0f172a",
          padding: 9,
          cornerRadius: 6,
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.x} / ${cases.length} cases`,
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          max: cases.length,
          grid: { color: "#f1f5f9" },
          ticks: { stepSize: 1, color: "#64748b", font: { size: 10.5 } },
          border: { display: false },
          title: {
            display: true,
            text: `Cases (n = ${cases.length}) — OCR Recall ${summary.ocr_evidence_correct_count}/${summary.answerable_cases} vs Gold Recall ${summary.gold_evidence_correct_count}/${summary.answerable_cases}`,
            color: "#64748b",
            font: { size: 10.5, weight: 600 },
          },
        },
        y: {
          stacked: true,
          grid: { display: false },
          ticks: { color: "#1e293b", font: { size: 10.5, weight: 600 } },
          border: { color: "#e2e8f0" },
        },
      },
    }),
    [cases.length, summary.ocr_evidence_correct_count, summary.gold_evidence_correct_count, summary.answerable_cases],
  );

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      {/* Left Chart: Box Translation & Stage Offset Drift */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-xs lg:col-span-6">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
              {leftView === "boxes"
                ? "OCR Box-Translation Status (0 Invented)"
                : "Raw OCR → Normalized Stage Offset Shift"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {leftView === "boxes"
                ? `exact=${summary.exact_box_count} · approximate=${summary.approximate_box_count} · unmapped=${summary.unmapped_span_count} · ${summary.invented_box_count} boxes ever fabricated for null bbox`
                : `Raw ${document.raw_total_codepoints} cp (${document.raw_total_utf8_bytes} B) → Normalized ${document.normalized_codepoints} cp (${document.normalized_utf8_bytes} B) via [PAGE 1], ligatures, dehyphenation`}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[10.5px] font-medium">
            <button
              type="button"
              onClick={() => setLeftView("boxes")}
              className={`rounded-md px-2 py-1 transition ${
                leftView === "boxes"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Box Status
            </button>
            <button
              type="button"
              onClick={() => setLeftView("shift")}
              className={`rounded-md px-2 py-1 transition ${
                leftView === "shift"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Stage Shift
            </button>
          </div>
        </div>
        <div className="h-[156px] w-full">
          <Bar
            data={leftView === "boxes" ? boxStatusData : stageShiftData}
            options={leftOptions}
          />
        </div>
      </section>

      {/* Right Chart: OCR-Text vs Gold Recall & 9-Case Breakdown */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-xs lg:col-span-6">
        <div className="mb-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            OCR-Text vs Gold Transcript Scoring Breakdown (9 Cases)
          </h2>
          <p className="text-[11px] text-slate-500">
            OCR-text recall {summary.ocr_evidence_correct_count}/{summary.answerable_cases} vs Gold recall {summary.gold_evidence_correct_count}/{summary.answerable_cases} — upstream OCR typo ($435 vs $485) stays visible
          </p>
        </div>
        <div className="h-[156px] w-full">
          <Bar data={recallBreakdownData} options={recallBreakdownOptions} />
        </div>
      </section>
    </div>
  );
}
