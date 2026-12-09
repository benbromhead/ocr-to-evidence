# ocr-to-evidence

A zero-runtime-dependency Python verifier and interactive static web workbench showing the exact provenance boundary between scanned OCR blocks, normalized text sent to an extractor, and gold human transcripts.

**Live Static Demo:** <https://benbromhead.github.io/ocr-to-evidence/> — interactive receipt overlay and normalization playground featuring the archived live `osp-gen1` run with a toggle to the offline synthetic fixture replay (no backend or browser API calls).

## How `osp-gen1` is used

`ocr-to-evidence` places `osp-gen1` directly after deterministic OCR text normalization and before bounding-box projection so every citation stays auditable across OCR quirks:

1. **Input (normalized OCR text):** Raw OCR blocks are normalized deterministically—expanding ligatures (`ﬁ` → `fi`), joining line-wrapped hyphens (`Sub-\ntotal` → `Subtotal`), and inserting `[PAGE 1]` markers—while keeping a character-level map back to each original OCR block.
2. **Extraction (`osp-gen1`):** Each question and the normalized text are sent to `POST /v1/extract` (`model=osp-gen1`, `return_evidence=true`). `osp-gen1` returns exact character offsets (`[start, end)`) for verbatim answer and supporting evidence spans, or explicitly abstains when the requested field is missing.
3. **Verified bounding-box mapping:** Every returned span is verified against the normalized text's SHA-256 digest and exact code-point slice, translated back to OCR bounding boxes labeled `exact`, `approximate`, or `unmapped` (never inventing geometry when `bbox: null`), and scored separately against OCR text and the gold human transcript.

## Measured `osp-gen1` performance (2026-12-09)

Measured results from `python -m demo ocr-boundary --mode live --max-calls 12` against Lanius `osp-gen1`, directly backed by [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json), [`examples/live_osp_gen1_output.txt`](examples/live_osp_gen1_output.txt), and [`examples/live_osp_gen1_overlay.html`](examples/live_osp_gen1_overlay.html):

| Metric | Measured Live `osp-gen1` Result |
| --- | --- |
| Endpoint & calls | `POST /v1/extract` (`model=osp-gen1`, `return_evidence=true`) · **9** calls (`8` answerable + `1` unanswerable) |
| Overall passed (gold transcript) | **8/9** (`9/9` SHA-256 identity valid, `0` rejected) |
| OCR-text vs. gold recall | **8/8 (100%)** OCR-text recall · **7/8 (87.5%)** gold recall (`case-04` faithfully extracts `$435.00` from OCR, keeping the intentional `$435.00` vs `$485.00` upstream OCR typo visibly flagged) |
| Valid-span rate | **8/8 (100%)** cited cases verified verbatim (`0` wrong-field citations) + **1/1** abstention (`case-08`) |
| OCR box translation | `exact=5`, `approximate=2` (`case-02` ligature + `case-03` dehyphenated `Subtotal: $420.00`), `unmapped=1` (`case-05`, missing `bbox: null`) · **0 boxes invented** |
| Input tokens | **1,220** total (`152.5` tokens / passed case) |
| Measured USD cost | **$0.000037** total across 9 calls |
| Provider compute latency | **28.3 ms** avg (`16.0 ms` median; `13.9–56.6 ms` range; `254.4 ms` total) |
| End-to-end client latency | **1,012 ms** (`1.01 s`) avg (`1,009 ms` median; `976–1,062 ms` range; `9.10 s` total) |

## What It Checks

1. **Normalized-text span validity:** verifies `source_id`, UTF-8 `text_sha256`, half-open Unicode code-point offsets (`text[start:end] == span.text`), UTF-8 byte offsets, and 1-based line ranges against the exact submitted text.
2. **Explicit OCR box translation:** maps each normalized code point back through deterministic normalization rules (`ligature_expansion`, `dehyphenation`, injected page/block markers), labeling spans as `exact`, `approximate`, or `unmapped` — never inventing a bounding box when OCR geometry is missing (`bbox: null`).
3. **OCR-text vs. gold-transcript scoring:** keeps upstream OCR errors visible (`$435.00` in OCR vs. `$485.00` printed on the receipt) and separates verbatim slice validity from right evidence and abstention.

## Quickstart (Offline)

Requires Python 3.11+ (zero third-party runtime dependencies).

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# Run the offline synthetic fixture replay and write JSON + static HTML overlay
python -m demo ocr-boundary --mode fixture --json-out /tmp/report.json --html-out /tmp/overlay.html

# Run tests
python -m pytest -q
```

You can also open [`examples/overlay.html`](examples/overlay.html) directly in a browser via `file://` without a web server.

### Interactive Web Workbench

A pre-built static bundle lives in `web/dist/` and can be served locally with any static server, or rebuilt with Node 22+:

```bash
python3 -m http.server 8000 --directory web/dist

# Or rebuild from source
cd web && npm ci && npm run build
```

### Optional Live Mode

`--mode live` is opt-in and sends `POST /v1/extract` to the [Lanius extraction API](https://api.lanius.ai/docs) using the normalized OCR text:

```bash
export LANIUS_API_KEY="your-key-here"
python -m demo ocr-boundary --mode live --max-calls 10 --json-out /tmp/live_report.json --html-out /tmp/live_overlay.html
```

Missing `LANIUS_API_KEY` or exceeding `--max-calls` exits with code `2` without falling back to fixture mode.

## Sample Output (Offline Synthetic Fixture Replay)

The transcript below is an **offline synthetic fixture replay** (`live not run`; not a live model or OCR benchmark). Full outputs are in [`examples/fixture_replay.txt`](examples/fixture_replay.txt), [`examples/fixture_report.json`](examples/fixture_report.json), and [`examples/overlay.html`](examples/overlay.html).

```text
ocr-to-evidence :: ocr-boundary :: SYNTHETIC FIXTURE REPLAY (live not run)
Source: receipt-northstar-0419 v1.0.0 | sha256=c568a4f137bffa91... | raw OCR=263 cp (267 B) -> normalized=279 cp (281 B)

CASE ID                        ID   SLICE OCR_EV GOLD  BOX_MAP      BOXES VERDICT
--------------------------------------------------------------------------------------------------------
case-01-exact-invoice-id       YES  YES   YES    YES   exact        1     PASS verified_exact_box
case-02-approx-ligature        YES  YES   YES    YES   approximate  1     PASS verified_approximate_box
case-03-approx-dehyphenation   YES  YES   YES    YES   approximate  1     PASS verified_approximate_box
case-04-ocr-typo-visible       YES  YES   YES    NO    exact        1     FAIL ocr_upstream_typo
case-05-unmapped-missing-box   YES  YES   YES    YES   unmapped     0     PASS verified_unmapped_geometry
case-06-wrong-field-verbatim   YES  YES   NO     NO    exact        1     FAIL valid_slice_wrong_evidence
case-07-digest-mismatch        NO   NO    NO     NO    n/a          0     FAIL identity_mismatch
case-08-correct-abstention     YES  n/a   n/a    n/a   n/a          0     PASS correct_abstention
case-09-false-abstention       YES  n/a   NO     NO    n/a          0     FAIL missed_answer

Summary:
  Overall passed (gold)    : 5/9 (identity valid: 8/9, rejected: 1)
  OCR-text vs Gold recall  : OCR-text 5/8 | Gold transcript 4/8 (upstream OCR typos: 1, false abstentions: 1)
  OCR box translation      : exact=3, approximate=2, unmapped=1 (0 boxes invented)
```

| Normalization Rule | Raw OCR | Normalized Text | Mapping Status |
| --- | --- | --- | --- |
| Page/block markers | *(none)* | `[PAGE 1]\n`, `\n` | `unmapped` |
| Ligature expansion | `ﬁ` (`U+FB01`) | `fi` | `approximate` |
| Line-wrap dehyphenation | `Sub-\ntotal` | `Subtotal` | `approximate` |
| Missing box geometry | `bbox: null` | verbatim text | `unmapped` (`0` boxes) |

## License

- **Code:** MIT ([`LICENSE`](LICENSE))
- **Sample fixtures & replay outputs:** CC0 1.0 Universal ([`DATA_LICENSE.md`](DATA_LICENSE.md))
- Inspired by public parsed-document OCR pipeline work (such as [Chandra](https://www.datalab.to/blog/introducing-chandra)).
