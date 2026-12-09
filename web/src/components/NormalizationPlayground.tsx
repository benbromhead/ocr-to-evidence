import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Fingerprint,
  MapPin,
  MapPinOff,
  Sparkles,
} from "lucide-react";
import {
  codePointToUtf8ByteRange,
  deriveLineRange,
  formatLineRange,
  mapSpanToOcr,
  normalizeOcrBlocks,
  type OcrBlock,
} from "../lib/ocrPipeline";
import { sha256Sync, sha256WebCrypto } from "../lib/sha256";
import {
  PLAYGROUND_PRESETS,
  type PlaygroundBlockInput,
} from "../data/fixtures";

export function NormalizationPlayground() {
  const defaultPreset = PLAYGROUND_PRESETS[0];
  const [activePreset, setActivePreset] = useState<string>(defaultPreset.name);
  const [blocks, setBlocks] = useState<PlaygroundBlockInput[]>(defaultPreset.blocks);
  const [start, setStart] = useState<number>(defaultPreset.start);
  const [end, setEnd] = useState<number>(defaultPreset.end);

  const normalizedDoc = useMemo(() => {
    const ocrBlocks: OcrBlock[] = blocks.map((b, idx) => ({
      block_id: b.block_id,
      page: 1,
      bbox: b.has_bbox ? [48, 80 + idx * 90, 504, 52] : null,
      raw_text: b.raw_text,
      ocr_confidence: 0.96,
      known_ocr_error: b.has_bbox ? null : "Detector omitted bbox (bbox=null)",
    }));

    return normalizeOcrBlocks({
      source_id: "playground-ocr-doc",
      name: "interactive-ocr-blocks.json",
      version: "1.0.0",
      page_width: 600,
      page_height: 760,
      blocks: ocrBlocks,
    });
  }, [blocks]);

  const [shaInfo, setShaInfo] = useState<{ hex: string; engine: "webcrypto" | "fallback" }>({
    hex: sha256Sync(normalizedDoc.text),
    engine: "fallback",
  });

  useEffect(() => {
    let cancelled = false;
    sha256WebCrypto(normalizedDoc.text).then((res) => {
      if (!cancelled) setShaInfo(res);
    });
    return () => {
      cancelled = true;
    };
  }, [normalizedDoc.text]);

  const maxCp = normalizedDoc.normalized_codepoints;
  const clampedStart = Math.max(0, Math.min(start, Math.max(0, maxCp - 1)));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(end, maxCp));
  const boundsValid = maxCp > 0 && clampedStart < clampedEnd && clampedEnd <= maxCp;

  const sliceText = boundsValid
    ? normalizedDoc.code_points.slice(clampedStart, clampedEnd).join("")
    : "";
  const lineRange = boundsValid
    ? deriveLineRange(normalizedDoc.code_points, clampedStart, clampedEnd)
    : null;
  const [byteStart, byteEnd] = boundsValid
    ? codePointToUtf8ByteRange(normalizedDoc.code_points, clampedStart, clampedEnd)
    : [0, 0];
  const mapping = boundsValid
    ? mapSpanToOcr(normalizedDoc, clampedStart, clampedEnd)
    : null;

  const handleLoadPreset = (preset: (typeof PLAYGROUND_PRESETS)[number]) => {
    setActivePreset(preset.name);
    setBlocks(preset.blocks.map((b) => ({ ...b })));
    setStart(preset.start);
    setEnd(preset.end);
  };

  const updateBlockText = (index: number, nextText: string) => {
    setActivePreset("Custom Edited OCR Blocks");
    setBlocks((prev) =>
      prev.map((b, i) => (i === index ? { ...b, raw_text: nextText } : b)),
    );
  };

  const toggleBlockBbox = (index: number) => {
    setBlocks((prev) =>
      prev.map((b, i) => (i === index ? { ...b, has_bbox: !b.has_bbox } : b)),
    );
  };

  const charWindow = useMemo(() => {
    const wStart = Math.max(0, clampedStart - 6);
    const wEnd = Math.min(normalizedDoc.char_map.length, clampedEnd + 6);
    return normalizedDoc.char_map.slice(wStart, wEnd);
  }, [normalizedDoc.char_map, clampedStart, clampedEnd]);

  return (
    <div className="flex flex-col gap-3">
      {/* Preset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            OCR Presets:
          </span>
          {PLAYGROUND_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleLoadPreset(preset)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                activePreset === preset.name
                  ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Raw {normalizedDoc.raw_total_codepoints} cp ({normalizedDoc.raw_total_utf8_bytes} B) → Norm{" "}
          {normalizedDoc.normalized_codepoints} cp ({normalizedDoc.normalized_utf8_bytes} B)
        </span>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left: Editable OCR Blocks + Offset Sliders */}
        <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
              Raw OCR Blocks Input
            </h2>
            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10.5px] font-medium text-indigo-700">
              {activePreset}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {blocks.map((blk, idx) => (
              <div
                key={blk.block_id}
                className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-slate-800">
                    {blk.block_id}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleBlockBbox(idx)}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                      blk.has_bbox
                        ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                        : "border border-dashed border-slate-400 bg-slate-200 text-slate-700 hover:bg-slate-300"
                    }`}
                  >
                    {blk.has_bbox ? (
                      <>
                        <MapPin className="h-3 w-3" />
                        bbox: present
                      </>
                    ) : (
                      <>
                        <MapPinOff className="h-3 w-3" />
                        bbox: null (unmapped)
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  value={blk.raw_text}
                  onChange={(e) => updateBlockText(idx, e.target.value)}
                  rows={2}
                  spellCheck={false}
                  aria-label={`Raw OCR text for ${blk.block_id}`}
                  className="w-full rounded border border-slate-300 bg-white p-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Half-open Code-Point Sliders */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                Normalized Span [start, end)
              </span>
              <span className="font-mono text-[11px] font-bold text-indigo-700">
                {formatLineRange(lineRange)} · B[{byteStart}:{byteEnd})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="ocr-cp-start" className="text-slate-600">
                    start (CP)
                  </label>
                  <input
                    id="ocr-cp-start"
                    type="number"
                    min={0}
                    max={Math.max(0, maxCp - 1)}
                    value={clampedStart}
                    onChange={(e) => setStart(Number(e.target.value) || 0)}
                    className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-right font-mono text-xs font-semibold"
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, maxCp - 1)}
                  value={clampedStart}
                  onChange={(e) => setStart(Number(e.target.value))}
                  aria-label="Normalized start offset slider"
                  className="mt-1.5 w-full accent-indigo-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="ocr-cp-end" className="text-slate-600">
                    end (CP)
                  </label>
                  <input
                    id="ocr-cp-end"
                    type="number"
                    min={1}
                    max={maxCp}
                    value={clampedEnd}
                    onChange={(e) => setEnd(Number(e.target.value) || 1)}
                    className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-right font-mono text-xs font-semibold"
                  />
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, maxCp)}
                  value={clampedEnd}
                  onChange={(e) => setEnd(Number(e.target.value))}
                  aria-label="Normalized end offset slider"
                  className="mt-1.5 w-full accent-indigo-600"
                />
              </div>
            </div>
          </div>

          {/* Live WebCrypto SHA-256 */}
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
              <Fingerprint className="h-3.5 w-3.5 text-indigo-600" />
              Normalized Submitted SHA-256 (
              {shaInfo.engine === "webcrypto" ? "WebCrypto API" : "Pure-TS Fallback"})
            </div>
            <div className="mt-1 break-all font-mono text-[10.5px] text-slate-700">
              {shaInfo.hex}
            </div>
          </div>
        </section>

        {/* Right: Normalized Output + Live Box Mapping Result + Interactive Provenance Ribbon */}
        <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
              Live Deterministic Normalization &amp; Box-Mapping Output
            </h2>
            {mapping && (
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase ${
                  mapping.location_status === "exact"
                    ? "bg-emerald-100 text-emerald-800"
                    : mapping.location_status === "approximate"
                      ? "bg-amber-100 text-amber-900"
                      : "bg-slate-200 text-slate-800"
                }`}
              >
                {mapping.location_status} · {mapping.boxes.length}{" "}
                {mapping.boxes.length === 1 ? "box" : "boxes"}
              </span>
            )}
          </div>

          {/* Normalized Output Box */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
            {normalizedDoc.code_points.slice(0, clampedStart).join("")}
            <mark className="rounded-xs bg-indigo-100 px-0.5 font-bold text-indigo-950 ring-1 ring-indigo-500">
              {sliceText}
            </mark>
            {normalizedDoc.code_points.slice(clampedEnd).join("")}
          </div>

          {/* Live Mapping Verdict Cards */}
          {mapping && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-emerald-800">
                  <span>Selected Slice</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <div className="mt-1 break-all font-mono text-xs font-bold text-slate-900">
                  {sliceText.replace(/\n/g, "↵")}
                </div>
                <div className="mt-1 font-mono text-[10px] text-emerald-700">
                  cp[{clampedStart}:{clampedEnd}) · bytes[{byteStart}:{byteEnd})
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-amber-900">
                  Char Provenance Split
                </div>
                <div className="mt-1 font-mono text-xs font-bold text-slate-900">
                  {mapping.exact_char_count} exact · {mapping.approximate_char_count} approx ·{" "}
                  {mapping.unmapped_char_count} unmapped
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-amber-900">
                  rules:{" "}
                  {mapping.rules_applied.length > 0
                    ? mapping.rules_applied.join(", ")
                    : "none (1:1 exact)"}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-bold uppercase text-slate-700">
                  OCR Geometry Output
                </div>
                <div className="mt-1 font-mono text-xs font-bold text-slate-900">
                  {mapping.boxes.length === 0
                    ? "0 boxes (0 invented!)"
                    : `${mapping.boxes.length} mapped box(es)`}
                </div>
                <div className="mt-1 truncate font-mono text-[10px] text-slate-600">
                  {mapping.boxes.length > 0
                    ? mapping.boxes
                        .map((b) => `${b.block_id} raw[${b.raw_start}:${b.raw_end})`)
                        .join(" · ")
                    : "Missing bbox or injected marker"}
                </div>
              </div>
            </div>
          )}

          {/* Interactive Clickable Character Provenance Map */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-slate-600">
              <span className="font-semibold">
                Interactive CharProvenance Ribbon (click to set start, Shift+click to set end)
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                Glyph · Norm · Raw · Status
              </span>
            </div>
            <div className="thin-scroll flex gap-1 overflow-x-auto pb-1">
              {charWindow.map((c) => {
                const inSpan = c.norm_index >= clampedStart && c.norm_index < clampedEnd;
                let style = "border-slate-200 bg-white hover:border-indigo-300";
                if (inSpan) style = "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300";
                else if (c.text_mapping === "approximate")
                  style = "border-amber-300 bg-amber-50";
                else if (c.text_mapping === "unmapped" || !c.has_bbox)
                  style = "border-dashed border-slate-400 bg-slate-100";

                const glyph = c.char === "\n" ? "↵" : c.char === " " ? "·" : c.char;

                return (
                  <button
                    key={c.norm_index}
                    type="button"
                    onClick={(e) => {
                      if (e.shiftKey) {
                        setEnd(Math.min(maxCp, Math.max(clampedStart + 1, c.norm_index + 1)));
                      } else {
                        setStart(c.norm_index);
                        if (clampedEnd <= c.norm_index) {
                          setEnd(Math.min(maxCp, c.norm_index + 1));
                        }
                      }
                    }}
                    className={`flex min-w-[44px] shrink-0 flex-col items-center rounded border px-1 py-1 font-mono transition ${style}`}
                    title={`norm=${c.norm_index} | block=${c.block_id ?? "injected"} | raw=${c.raw_start ?? "—"}:${c.raw_end ?? "—"} | ${c.text_mapping} | rule=${c.rule ?? "none"}`}
                  >
                    <span className="text-sm font-semibold text-slate-900">{glyph}</span>
                    <span className="text-[9.5px] font-bold text-slate-800">{c.norm_index}</span>
                    <span className="text-[8.5px] text-slate-500">
                      {c.raw_start !== null ? `${c.raw_start}:${c.raw_end}` : "inj"}
                    </span>
                    <span
                      className={`mt-0.5 rounded px-1 text-[8px] font-bold uppercase ${
                        c.text_mapping === "approximate"
                          ? "bg-amber-200 text-amber-900"
                          : c.text_mapping === "unmapped" || !c.has_bbox
                            ? "bg-slate-300 text-slate-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {c.text_mapping === "approximate"
                        ? "appr"
                        : !c.has_bbox
                          ? "unmp"
                          : "exct"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
