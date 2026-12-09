import { useMemo } from "react";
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

export function OcrChartsRow({ cases, summary }: OcrChartsRowProps) {
  const boxStatusData = useMemo(
    () => ({
      labels: [
        "Exact box",
        "Approximate box",
        "No box (not faked)",
        "Faked boxes",
        "Not needed ('Not found')",
      ],
      datasets: [
        {
          label: "Cases",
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

  const leftOptions: ChartOptions<"bar"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 0 },
      plugins: {
        legend: {
          display: false,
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
          suggestedMax: 6,
          grid: { color: "#f1f5f9" },
          ticks: {
            stepSize: 1,
            color: "#64748b",
            font: { size: 10.5 },
          },
          border: { display: false },
          title: {
            display: true,
            text: "Cases",
            color: "#64748b",
            font: { size: 10.5, weight: 600 },
          },
        },
      },
    }),
    [],
  );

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
        "1. Receipt Verified",
        "2. Exact Quote",
        "3. Matches OCR Text",
        "4. Matches Real Receipt",
      ],
      datasets: [
        {
          label: "Passed",
          data: [idValid, sliceValid, ocrEvPass, goldEvPass],
          backgroundColor: "#10b981",
          borderRadius: 4,
        },
        {
          label: "Correct 'Not found'",
          data: [0, 0, correctAbstain, correctAbstain],
          backgroundColor: "#0d9488",
          borderRadius: 4,
        },
        {
          label: "Said 'Not found'",
          data: [0, sliceAbst, 0, 0],
          backgroundColor: "#94a3b8",
          borderRadius: 4,
        },
        {
          label: "OCR typo caught ($435 vs $485)",
          data: [0, 0, 0, ocrTypo],
          backgroundColor: "#e11d48",
          borderRadius: 4,
        },
        {
          label: "Real quote, wrong field",
          data: [0, 0, wrongField, wrongField],
          backgroundColor: "#f43f5e",
          borderRadius: 4,
        },
        {
          label: "Missed (said 'Not found')",
          data: [0, 0, falseAbst, falseAbst],
          backgroundColor: "#f59e0b",
          borderRadius: 4,
        },
        {
          label: "Wrong document blocked",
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
            text: `All ${cases.length} cases — Matches OCR text: ${summary.ocr_evidence_correct_count}/${summary.answerable_cases} vs Matches real receipt: ${summary.gold_evidence_correct_count}/${summary.answerable_cases}`,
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
    [
      cases.length,
      summary.ocr_evidence_correct_count,
      summary.gold_evidence_correct_count,
      summary.answerable_cases,
    ],
  );

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
      {/* Left Chart: Highlight Box Status */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-6">
        <div className="mb-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            Highlight Box Outcomes (0 Boxes Faked)
          </h3>
          <p className="text-[11px] text-slate-500">
            {summary.exact_box_count} Exact box · {summary.approximate_box_count} Approximate box
            (ligatures &amp; line wraps) · {summary.unmapped_span_count} No box coordinates (not
            faked)
          </p>
        </div>
        <div className="h-[164px] w-full">
          <Bar data={boxStatusData} options={leftOptions} />
        </div>
      </section>

      {/* Right Chart: OCR Text vs Real Receipt Breakdown */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-6">
        <div className="mb-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            OCR Text vs. Real Receipt Check (9 Cases)
          </h3>
          <p className="text-[11px] text-slate-500">
            Matches OCR text {summary.ocr_evidence_correct_count}/{summary.answerable_cases} vs
            Real receipt {summary.gold_evidence_correct_count}/{summary.answerable_cases} — the
            upstream OCR typo ($435 vs $485) stays clearly flagged
          </p>
        </div>
        <div className="h-[164px] w-full">
          <Bar data={recallBreakdownData} options={recallBreakdownOptions} />
        </div>
      </section>
    </div>
  );
}
