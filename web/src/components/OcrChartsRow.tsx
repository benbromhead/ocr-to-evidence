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
        "1. Document Verified",
        "2. Verbatim Quote",
        "3. Matches OCR Text",
        "4. Matches Gold Receipt",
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
          label: "Wrong Field Cited",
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
          label: "Document Rejected",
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
      {/* Left Chart: Highlight Box Status */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-xs lg:col-span-6">
        <div className="mb-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            Receipt Highlight Box Mapping (0 Invented)
          </h2>
          <p className="text-[11px] text-slate-500">
            exact={summary.exact_box_count} · approximate={summary.approximate_box_count} (ligatures &amp; line wraps) · unmapped={summary.unmapped_span_count} · {summary.invented_box_count} boxes ever faked for missing geometry
          </p>
        </div>
        <div className="h-[156px] w-full">
          <Bar data={boxStatusData} options={leftOptions} />
        </div>
      </section>

      {/* Right Chart: OCR-Text vs Gold Recall & 9-Case Breakdown */}
      <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-xs lg:col-span-6">
        <div className="mb-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            OCR-Text vs Gold Receipt Audit Breakdown (9 Cases)
          </h2>
          <p className="text-[11px] text-slate-500">
            OCR-text recall {summary.ocr_evidence_correct_count}/{summary.answerable_cases} vs Gold recall {summary.gold_evidence_correct_count}/{summary.answerable_cases} — upstream OCR typo ($435 vs $485) stays visible to reviewers
          </p>
        </div>
        <div className="h-[156px] w-full">
          <Bar data={recallBreakdownData} options={recallBreakdownOptions} />
        </div>
      </section>
    </div>
  );
}
