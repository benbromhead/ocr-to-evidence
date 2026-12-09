import { useMemo, useState } from "react";
import { FlaskConical, FileScan, Layers } from "lucide-react";
import { loadOcrLiveReplay, runOcrFixtureReplay } from "./data/fixtures";
import { OcrWorkbench } from "./components/OcrWorkbench";
import { NormalizationPlayground } from "./components/NormalizationPlayground";

type ActiveTab = "workbench" | "playground";
type DataMode = "live" | "fixture";

export function App() {
  const bundles = useMemo(() => {
    const fixture = runOcrFixtureReplay();
    const live = loadOcrLiveReplay(fixture.document);
    return { fixture, live };
  }, []);
  const [dataMode, setDataMode] = useState<DataMode>("live");
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("tab") === "playground" ? "playground" : "workbench";
  });
  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    "case-04-ocr-typo-visible",
  );

  const activeBundle = dataMode === "live" ? bundles.live : bundles.fixture;
  const isLive = dataMode === "live";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand + Honest Mode Badge */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
              <FileScan className="h-4.5 w-4.5 text-emerald-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-sm font-bold tracking-tight text-slate-950">
                  ocr-to-evidence
                </h1>
                {activeTab === "workbench" ? (
                  isLive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-emerald-900">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      LIVE RUN · osp-gen1 · 2026-12-09
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-amber-900">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      SYNTHETIC FIXTURE REPLAY · LIVE NOT RUN
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-indigo-900">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
                    OCR CLEANUP PLAYGROUND · INTERACTIVE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Trace extracted receipt fields to real highlight boxes · Flag OCR typos &amp; missing geometry
              </p>
            </div>
          </div>

          {/* Mode & Dataset Switchers */}
          <div className="flex flex-wrap items-center gap-2">
            <nav
              aria-label="Application mode"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                onClick={() => setActiveTab("workbench")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                  activeTab === "workbench"
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                Receipt Review (9 Cases)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("playground")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                  activeTab === "playground"
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5 text-emerald-600" />
                OCR Cleanup Playground
              </button>
            </nav>

            {activeTab === "workbench" && (
              <div
                role="group"
                aria-label="Dataset mode"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold"
              >
                <button
                  type="button"
                  onClick={() => setDataMode("live")}
                  className={`rounded-md px-2.5 py-1.5 transition ${
                    isLive
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Live osp-gen1 (2026-12-09)
                </button>
                <button
                  type="button"
                  onClick={() => setDataMode("fixture")}
                  className={`rounded-md px-2.5 py-1.5 transition ${
                    !isLive
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Synthetic Fixture
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-3">
        {activeTab === "workbench" ? (
          <OcrWorkbench
            bundle={activeBundle}
            liveBundle={bundles.live}
            selectedCaseId={selectedCaseId}
            onSelectCase={setSelectedCaseId}
            onOpenPlayground={() => setActiveTab("playground")}
          />
        ) : (
          <NormalizationPlayground />
        )}
      </main>
    </div>
  );
}

export default App;
