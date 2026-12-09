# Data License and Fixture Provenance

All synthetic receipt artwork, captured synthetic OCR blocks, gold human
transcripts, evaluation questions, labels, and synthetic replay artifacts in
`fixtures/` and `examples/` are original synthetic works created specifically
for this repository.

## License (CC0 1.0 Universal)

To the extent possible under law, the author has waived all copyright and
related or neighboring rights to the original synthetic fixtures in `fixtures/`
and synthetic replay artifacts in `examples/` under **CC0 1.0 Universal (Public
Domain Dedication)**:

- SPDX identifier: `CC0-1.0`
- Full legal text: https://creativecommons.org/publicdomain/zero/1.0/legalcode

## Provenance

| Path | Origin | Third-party data | License |
| --- | --- | --- | --- |
| `fixtures/synthetic_receipt.svg` | Original authored synthetic lab-supply receipt graphic (`600x760` px coordinate grid) | None | CC0-1.0 |
| `fixtures/gold_transcript.json` | Original gold human transcript of `synthetic_receipt.svg` (true values before OCR errors) | None | CC0-1.0 |
| `fixtures/ocr_blocks.json` | Original declared synthetic OCR block output with per-block bounding boxes, ligature/hyphenation artifacts, one deliberate digit OCR typo (`$485.00` -> `$435.00`), and one null-geometry footer block | None | CC0-1.0 |
| `fixtures/inputs.json` | Original synthetic evaluation questions (separated from ground-truth labels) | None | CC0-1.0 |
| `fixtures/labels.json` | Original hand-labelled expected OCR-text spans, gold-transcript answers, and expected abstentions | None | CC0-1.0 |
| `fixtures/synthetic_receipts.json` | Original synthetic fixture replay receipts (not live model output) | None | CC0-1.0 |
| `examples/*` | Captured outputs generated offline from the synthetic fixtures above | None | CC0-1.0 |

No customer documents, real invoices, third-party OCR datasets, or credentials
are included in this repository.
