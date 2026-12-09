"""HTTP-free static HTML overlay inspector for ocr-to-evidence reports.

Security & offline guarantees:
- Zero external network requests, fonts, CDNs, or servers (opens directly via file://).
- Embeds the authored synthetic receipt SVG as an inline data URI and overlays
  OCR bounding boxes via `document.createElementNS` (never `innerHTML`).
- Never fabricates an overlay rectangle for unmapped spans or rejected receipts.
"""

from __future__ import annotations

import base64
import json
from typing import Any


def _safe_json_for_script_tag(payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, indent=2, ensure_ascii=False)
    return (
        raw.replace("</", "<\\/")
        .replace("<!--", "<\\!--")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def render_static_overlay_html(report: dict[str, Any], svg_bytes: bytes) -> str:
    """Render a self-contained static HTML overlay inspector."""
    embedded_json = _safe_json_for_script_tag(report)
    svg_b64 = base64.b64encode(svg_bytes).decode("ascii")
    img_data_uri = f"data:image/svg+xml;base64,{svg_b64}"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ocr-to-evidence — OCR Boundary &amp; Evidence Overlay</title>
<style>
  :root {{
    --bg: #f8fafc;
    --panel: #ffffff;
    --border: #cbd5e1;
    --text: #0f172a;
    --muted: #475569;
    --ok-bg: #dcfce7;
    --ok-border: #16a34a;
    --ok-text: #14532d;
    --warn-bg: #fef3c7;
    --warn-border: #d97706;
    --warn-text: #78350f;
    --fail-bg: #fee2e2;
    --fail-border: #dc2626;
    --fail-text: #7f1d1d;
    --neutral-bg: #e2e8f0;
    --neutral-border: #64748b;
    --neutral-text: #1e293b;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.45;
  }}
  header {{
    background: #0f172a;
    color: #f8fafc;
    padding: 14px 20px;
    border-bottom: 3px solid #334155;
  }}
  header h1 {{
    margin: 0 0 4px 0;
    font-size: 1.18rem;
  }}
  .banner {{
    display: inline-block;
    margin-top: 6px;
    padding: 3px 9px;
    border-radius: 4px;
    font-size: 0.82rem;
    font-weight: 700;
    background: var(--warn-bg);
    color: var(--warn-text);
    border: 1px solid var(--warn-border);
  }}
  .banner.live {{
    background: #dbeafe;
    color: #1e3a8a;
    border-color: #2563eb;
  }}
  .summary-strip {{
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 20px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
    font-size: 0.84rem;
  }}
  .pill {{
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
  }}
  .layout {{
    display: grid;
    grid-template-columns: 300px 1fr;
    min-height: calc(100vh - 135px);
  }}
  @media (max-width: 900px) {{
    .layout {{ grid-template-columns: 1fr; }}
  }}
  nav.case-list {{
    border-right: 1px solid var(--border);
    background: var(--panel);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }}
  .case-btn {{
    text-align: left;
    padding: 9px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg);
    cursor: pointer;
    color: var(--text);
  }}
  .case-btn.active {{
    border-color: #0f172a;
    box-shadow: 0 0 0 2px #0f172a22;
    background: #ffffff;
  }}
  .cid {{
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.76rem;
    color: var(--muted);
  }}
  .ctitle {{
    font-weight: 600;
    font-size: 0.86rem;
    margin: 2px 0 4px 0;
  }}
  .badge {{
    display: inline-block;
    font-size: 0.72rem;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid transparent;
  }}
  .badge.ok {{ background: var(--ok-bg); color: var(--ok-text); border-color: var(--ok-border); }}
  .badge.warn {{ background: var(--warn-bg); color: var(--warn-text); border-color: var(--warn-border); }}
  .badge.fail {{ background: var(--fail-bg); color: var(--fail-text); border-color: var(--fail-border); }}
  main {{
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }}
  .card {{
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 16px;
  }}
  .card h2 {{
    margin: 0 0 8px 0;
    font-size: 1rem;
  }}
  .verdict-grid {{
    display: grid;
    gap: 8px;
  }}
  .verdict-row {{
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 9px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    font-size: 0.88rem;
  }}
  .verdict-row.ok {{ background: var(--ok-bg); border-color: var(--ok-border); color: var(--ok-text); }}
  .verdict-row.warn {{ background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn-text); }}
  .verdict-row.fail {{ background: var(--fail-bg); border-color: var(--fail-border); color: var(--fail-text); }}
  .verdict-row.neutral {{ background: var(--neutral-bg); border-color: var(--neutral-border); color: var(--neutral-text); }}
  .split {{
    display: grid;
    grid-template-columns: 1fr 390px;
    gap: 14px;
    align-items: start;
  }}
  @media (max-width: 1120px) {{
    .split {{ grid-template-columns: 1fr; }}
  }}
  .stage-wrap {{
    position: relative;
    width: 100%;
    max-width: 390px;
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    background: #fbfaf5;
  }}
  .stage-wrap img {{
    display: block;
    width: 100%;
    height: auto;
  }}
  .stage-wrap svg.overlay-svg {{
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }}
  .text-box {{
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.84rem;
    white-space: pre-wrap;
    word-break: break-word;
    background: #f1f5f9;
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px;
    line-height: 1.55;
  }}
  mark.hl-ok {{
    background: #bbf7d0;
    border: 1px solid #16a34a;
    padding: 1px 2px;
    border-radius: 3px;
  }}
  mark.hl-warn {{
    background: #fde68a;
    border: 1px solid #d97706;
    padding: 1px 2px;
    border-radius: 3px;
  }}
  mark.hl-fail {{
    background: #fecaca;
    border: 1px solid #dc2626;
    padding: 1px 2px;
    border-radius: 3px;
  }}
  .kv-table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 0.84rem;
  }}
  .kv-table th, .kv-table td {{
    text-align: left;
    padding: 6px 8px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }}
  .kv-table th {{
    width: 205px;
    color: var(--muted);
    font-weight: 600;
  }}
  .mono {{
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.82rem;
  }}
</style>
</head>
<body>
<header>
  <h1>ocr-to-evidence — Where OCR Ends and Evidence Starts</h1>
  <div id="run-banner" class="banner"></div>
</header>

<section id="summary-strip" class="summary-strip"></section>

<div class="layout">
  <nav id="case-list" class="case-list" aria-label="Cases"></nav>
  <main id="detail-root"></main>
</div>

<script id="ocr-evidence-data" type="application/json">
{embedded_json}
</script>
<script>
(function () {{
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const IMG_URI = "{img_data_uri}";
  const report = JSON.parse(document.getElementById("ocr-evidence-data").textContent);
  const doc = report.document;
  let selectedIndex = 0;

  function el(tag, className, text) {{
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }}

  function clearNode(node) {{
    while (node.firstChild) {{
      node.removeChild(node.firstChild);
    }}
  }}

  function sliceByCodePoints(text, start, end) {{
    const cps = Array.from(text);
    return {{
      before: cps.slice(0, start).join(""),
      match: cps.slice(start, end).join(""),
      after: cps.slice(end).join(""),
    }};
  }}

  function renderHeader() {{
    const banner = document.getElementById("run-banner");
    if (report.live_run) {{
      banner.className = "banner live";
      banner.textContent = "LIVE RUN — model: " + (report.model || "unknown") + " (" + report.generated_at + ")";
    }} else {{
      banner.className = "banner";
      banner.textContent = "SYNTHETIC FIXTURE REPLAY — live not run (offline deterministic OCR + receipt fixture)";
    }}

    const s = report.summary;
    const strip = document.getElementById("summary-strip");
    clearNode(strip);
    const pills = [
      "Passed (gold): " + s.overall_passed_count + "/" + s.total_cases,
      "Valid OCR slices: " + s.valid_slice_count + "/" + s.cited_cases,
      "OCR upstream typos caught: " + s.ocr_upstream_typo_count,
      "Valid slice, WRONG field: " + s.valid_slice_wrong_evidence_count,
      "Exact boxes: " + s.exact_box_count,
      "Approximate boxes: " + s.approximate_box_count,
      "Unmapped (0 invented): " + s.unmapped_span_count,
    ];
    for (const p of pills) {{
      strip.appendChild(el("div", "pill", p));
    }}
  }}

  function renderCaseList() {{
    const nav = document.getElementById("case-list");
    clearNode(nav);
    report.cases.forEach((c, idx) => {{
      const btn = el("button", "case-btn" + (idx === selectedIndex ? " active" : ""));
      btn.type = "button";
      btn.addEventListener("click", () => {{
        selectedIndex = idx;
        renderCaseList();
        renderDetail();
      }});
      btn.appendChild(el("div", "cid", c.case_id));
      btn.appendChild(el("div", "ctitle", c.title));
      const cls = c.case_passed ? (c.location_status === "approximate" || c.location_status === "unmapped" ? "warn" : "ok") : "fail";
      btn.appendChild(el("span", "badge " + cls, (c.case_passed ? "PASS · " : "FAIL · ") + c.outcome));
      nav.appendChild(btn);
    }});
  }}

  function makeVerdict(label, cls, text) {{
    const row = el("div", "verdict-row " + cls);
    row.appendChild(el("strong", null, label));
    row.appendChild(el("span", null, text));
    return row;
  }}

  function buildReceiptStage(c, firstSpan) {{
    const wrap = el("div", "stage-wrap");
    const img = document.createElement("img");
    img.src = IMG_URI;
    img.alt = "Synthetic receipt fixture";
    wrap.appendChild(img);

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "overlay-svg");
    svg.setAttribute("viewBox", "0 0 " + doc.page_width + " " + doc.page_height);

    const mapping = firstSpan && firstSpan.ocr_mapping ? firstSpan.ocr_mapping : null;
    const boxes = mapping ? mapping.boxes : [];

    if (boxes.length > 0 && c.identity_valid && c.valid_span === true) {{
      const isApprox = mapping.location_status === "approximate";
      const isFail = !c.case_passed;
      const stroke = isFail ? "#dc2626" : (isApprox ? "#d97706" : "#16a34a");
      const fill = isFail ? "rgba(220,38,38,0.16)" : (isApprox ? "rgba(217,119,6,0.18)" : "rgba(22,163,74,0.18)");

      for (const b of boxes) {{
        const [x, y, w, h] = b.bbox;
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", String(x));
        rect.setAttribute("y", String(y));
        rect.setAttribute("width", String(w));
        rect.setAttribute("height", String(h));
        rect.setAttribute("rx", "4");
        rect.setAttribute("fill", fill);
        rect.setAttribute("stroke", stroke);
        rect.setAttribute("stroke-width", "3");
        if (isApprox) {{
          rect.setAttribute("stroke-dasharray", "8 4");
        }}
        svg.appendChild(rect);

        const tag = document.createElementNS(SVG_NS, "text");
        tag.setAttribute("x", String(x + 4));
        tag.setAttribute("y", String(Math.max(18, y - 6)));
        tag.setAttribute("fill", stroke);
        tag.setAttribute("font-size", "14");
        tag.setAttribute("font-weight", "700");
        tag.setAttribute("font-family", "ui-monospace, monospace");
        tag.textContent = b.block_id + " [" + mapping.location_status.toUpperCase() + "]";
        svg.appendChild(tag);
      }}
    }}

    wrap.appendChild(svg);
    return wrap;
  }}

  function renderDetail() {{
    const root = document.getElementById("detail-root");
    clearNode(root);
    const c = report.cases[selectedIndex];
    const receipt = c.receipt;
    const firstSpan = receipt.spans && receipt.spans.length > 0 ? receipt.spans[0] : null;
    const mapping = firstSpan ? firstSpan.ocr_mapping : null;

    // 1. Metadata card
    const metaCard = el("section", "card");
    metaCard.appendChild(el("h2", null, c.case_id + " — " + c.title));
    const tbl = el("table", "kv-table");
    const rows = [
      ["Question", c.question],
      ["Gold transcript answer", c.gold_answer === null ? "(unanswerable — expect abstention)" : c.gold_answer],
      ["Normalization policy", doc.normalization_policy],
      ["Byte / code-point boundary", "Raw OCR: " + doc.raw_total_codepoints + " cp / " + doc.raw_total_utf8_bytes + " B  ->  Submitted normalized: " + doc.normalized_codepoints + " cp / " + doc.normalized_utf8_bytes + " B"],
      ["Rubric note", c.label_notes],
    ];
    for (const [k, v] of rows) {{
      const tr = el("tr");
      tr.appendChild(el("th", null, k));
      tr.appendChild(el("td", null, v));
      tbl.appendChild(tr);
    }}
    metaCard.appendChild(tbl);
    root.appendChild(metaCard);

    // 2. Separate boundary verdicts
    const vCard = el("section", "card");
    vCard.appendChild(el("h2", null, "4-Stage Boundary Verification"));
    const grid = el("div", "verdict-grid");

    grid.appendChild(
      makeVerdict(
        "1. Submitted Normalized Text Identity",
        c.identity_valid ? "ok" : "fail",
        c.identity_valid
          ? "PASS — source_id and SHA-256 match (" + receipt.claimed_sha256.slice(0, 12) + "…)"
          : "REJECTED (" + c.identity_error + ") — no boxes mapped"
      )
    );

    if (c.valid_span === true && firstSpan) {{
      const lr = firstSpan.line_range;
      grid.appendChild(
        makeVerdict(
          "2. Normalized-Text Slice Invariant",
          "ok",
          "PASS — cp[" + firstSpan.start + ":" + firstSpan.end + "] bytes[" + firstSpan.utf8_byte_start + ":" + firstSpan.utf8_byte_end + "] L" + lr.start_line + ":C" + lr.start_col
        )
      );
    }} else if (c.valid_span === null) {{
      grid.appendChild(
        makeVerdict(
          "2. Normalized-Text Slice Invariant",
          "neutral",
          "N/A — abstained (0 spans, status=" + receipt.status + ")"
        )
      );
    }} else {{
      grid.appendChild(
        makeVerdict("2. Normalized-Text Slice Invariant", "fail", "FAIL — invalid slice or rejected identity")
      );
    }}

    if (mapping) {{
      const locCls = mapping.location_status === "exact" ? "ok" : (mapping.location_status === "approximate" ? "warn" : "warn");
      const rules = mapping.rules_applied.length ? " | rules: " + mapping.rules_applied.join(", ") : "";
      const boxNote = mapping.boxes.length === 0
        ? "UNMAPPED — 0 boxes returned (no geometry invented!)" + rules
        : mapping.location_status.toUpperCase() + " — " + mapping.boxes.length + " OCR block box(es)" + rules;
      grid.appendChild(makeVerdict("3. OCR Block & Page Box Translation", locCls, boxNote));
    }} else {{
      grid.appendChild(
        makeVerdict("3. OCR Block & Page Box Translation", "neutral", "N/A — no verified span to map (0 boxes drawn)")
      );
    }}

    if (c.outcome === "ocr_upstream_typo") {{
      grid.appendChild(
        makeVerdict(
          "4. Gold Transcript Evidence Verdict",
          "fail",
          "FAIL (OCR UPSTREAM TYPO) — cited " + JSON.stringify(firstSpan.actual_slice) + " matches OCR text, but scanned receipt prints " + JSON.stringify(c.gold_answer)
        )
      );
    }} else if (c.outcome === "valid_slice_wrong_evidence") {{
      grid.appendChild(
        makeVerdict(
          "4. Gold Transcript Evidence Verdict",
          "fail",
          "FAIL (VALID SLICE, WRONG FIELD) — cited " + JSON.stringify(firstSpan.actual_slice) + " is verbatim OCR text, but answers the wrong field (expected " + JSON.stringify(c.gold_answer) + ")"
        )
      );
    }} else if (c.outcome === "missed_answer") {{
      grid.appendChild(
        makeVerdict(
          "4. Gold Transcript Evidence Verdict",
          "fail",
          "FAIL (FALSE ABSTENTION) — answer " + JSON.stringify(c.gold_answer) + " is present; abstaining loses recall"
        )
      );
    }} else if (c.case_passed) {{
      grid.appendChild(
        makeVerdict("4. Gold Transcript Evidence Verdict", "ok", "PASS — " + c.outcome)
      );
    }} else {{
      grid.appendChild(
        makeVerdict("4. Gold Transcript Evidence Verdict", "fail", "FAIL — " + c.outcome)
      );
    }}

    vCard.appendChild(grid);
    root.appendChild(vCard);

    // 3. Split view: Submitted normalized text vs Synthetic receipt SVG overlay
    const split = el("div", "split");

    const leftCard = el("section", "card");
    leftCard.appendChild(el("h2", null, "Submitted Normalized Text (Extractor Input)"));
    const box = el("div", "text-box");
    if (firstSpan && c.identity_valid && c.valid_span === true) {{
      const parts = sliceByCodePoints(doc.text, firstSpan.start, firstSpan.end);
      box.appendChild(document.createTextNode(parts.before));
      const hlCls = !c.case_passed ? "hl-fail" : (mapping && mapping.location_status !== "exact" ? "hl-warn" : "hl-ok");
      box.appendChild(el("mark", hlCls, parts.match));
      box.appendChild(document.createTextNode(parts.after));
    }} else {{
      box.appendChild(document.createTextNode(doc.text));
    }}
    leftCard.appendChild(box);

    if (mapping && mapping.boxes.length > 0) {{
      leftCard.appendChild(el("h3", null, "Mapped OCR Block Details"));
      const btbl = el("table", "kv-table");
      for (const b of mapping.boxes) {{
        const tr = el("tr");
        tr.appendChild(el("th", "mono", b.block_id));
        const desc = "bbox=" + JSON.stringify(b.bbox) + " | conf=" + b.ocr_confidence + " | raw_slice=" + JSON.stringify(b.raw_slice) + (b.known_ocr_error ? " | NOTE: " + b.known_ocr_error : "");
        tr.appendChild(el("td", "mono", desc));
        btbl.appendChild(tr);
      }}
      leftCard.appendChild(btbl);
    }} else if (mapping && mapping.boxes.length === 0) {{
      leftCard.appendChild(
        el("p", "mono", "UNMAPPED GEOMETRY: 0 OCR bounding boxes available for this span (rules: " + mapping.rules_applied.join(", ") + "). No bounding box was invented.")
      );
    }}
    split.appendChild(leftCard);

    const rightCard = el("section", "card");
    rightCard.appendChild(el("h2", null, "Synthetic Receipt Image + OCR Box Overlay"));
    rightCard.appendChild(buildReceiptStage(c, firstSpan));
    split.appendChild(rightCard);

    root.appendChild(split);
  }}

  renderHeader();
  renderCaseList();
  renderDetail();
}})();
</script>
</body>
</html>
"""
