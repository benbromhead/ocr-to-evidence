"""CLI entry point for `python -m demo ocr-boundary --mode fixture|live`."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys

from demo.live import DEFAULT_EFFORT, DEFAULT_MAX_CALLS, DEFAULT_MODEL, LiveConfigError
from demo.runner import format_terminal_report, run_ocr_boundary, write_outputs


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m demo",
        description="Explicit OCR-to-normalized-text evidence boundary verifier and static HTML overlay.",
    )
    sub = parser.add_subparsers(dest="variant", required=True)

    p_ocr = sub.add_parser(
        "ocr-boundary",
        help="Verify normalized OCR span receipts, map back to OCR blocks without inventing boxes, and compare against gold transcript.",
    )
    p_ocr.add_argument(
        "--mode",
        choices=["fixture", "live"],
        default="fixture",
        help="Execution mode: 'fixture' (offline synthetic replay, default) or 'live' (explicit opt-in via LANIUS_API_KEY).",
    )
    p_ocr.add_argument(
        "--fixtures-dir",
        type=Path,
        default=None,
        help="Optional path to a custom fixtures directory.",
    )
    p_ocr.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write the full JSON verification report.",
    )
    p_ocr.add_argument(
        "--html-out",
        type=Path,
        default=None,
        help="Optional path to write the HTTP-free static HTML receipt overlay.",
    )
    p_ocr.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"Lanius model for --mode live (default: {DEFAULT_MODEL}). Ignored in fixture mode.",
    )
    p_ocr.add_argument(
        "--effort",
        choices=["fast", "auto", "max"],
        default=DEFAULT_EFFORT,
        help=f"Lanius effort setting for --mode live (default: {DEFAULT_EFFORT}).",
    )
    p_ocr.add_argument(
        "--max-calls",
        type=int,
        default=DEFAULT_MAX_CALLS,
        help=f"Maximum number of live API requests permitted in --mode live (default: {DEFAULT_MAX_CALLS}).",
    )
    p_ocr.add_argument(
        "--api-base",
        default=None,
        help="Optional override for Lanius API base URL in --mode live (defaults to LANIUS_API_BASE or https://api.lanius.ai).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.variant == "ocr-boundary":
        try:
            report, svg_bytes = run_ocr_boundary(
                mode=args.mode,
                fixtures_dir=args.fixtures_dir,
                model=args.model,
                effort=args.effort,
                max_calls=args.max_calls,
                api_base=args.api_base,
            )
        except LiveConfigError as exc:
            print(f"ERROR (--mode live): {exc}", file=sys.stderr)
            return 2

        write_outputs(report, svg_bytes, json_out=args.json_out, html_out=args.html_out)
        sys.stdout.write(format_terminal_report(report))
        return 0

    parser.error(f"Unknown variant: {args.variant}")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
