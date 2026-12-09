"""Static HTML overlay safety, CLI smoke, and live-mode guardrail tests."""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
import subprocess
import sys
from unittest import mock
import urllib.error

from demo.live import extract_live
from demo.overlay import render_static_overlay_html
from demo.runner import load_fixtures, run_ocr_boundary


def test_static_overlay_html_is_offline_safe_and_uses_no_innerhtml() -> None:
    report, svg_bytes = run_ocr_boundary(mode="fixture")
    html = render_static_overlay_html(report, svg_bytes)

    assert html.startswith("<!DOCTYPE html>")
    assert "SYNTHETIC FIXTURE REPLAY" in html
    assert "live not run" in html
    assert "data:image/svg+xml;base64," in html
    assert "innerHTML" not in html
    assert "createElementNS" in html
    # Allow only the standard W3C SVG namespace URI string; zero external URLs
    without_svg_ns = html.replace("http://www.w3.org/2000/svg", "").replace(
        "https://www.w3.org/2000/svg", ""
    )
    assert "http://" not in without_svg_ns
    assert "https://" not in without_svg_ns


def test_cli_fixture_mode_runs_offline_and_writes_outputs(tmp_path: Path) -> None:
    json_out = tmp_path / "report.json"
    html_out = tmp_path / "overlay.html"
    env = {k: v for k, v in os.environ.items() if k != "LANIUS_API_KEY"}

    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "demo",
            "ocr-boundary",
            "--mode",
            "fixture",
            "--json-out",
            str(json_out),
            "--html-out",
            str(html_out),
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "SYNTHETIC FIXTURE REPLAY" in proc.stdout
    assert "live not run" in proc.stdout
    assert "ocr_upstream_typo" in proc.stdout
    assert "verified_unmapped_geometry" in proc.stdout
    assert json_out.exists()
    assert html_out.exists()


def test_cli_live_mode_fails_cleanly_without_api_key_and_never_falls_back() -> None:
    env = {k: v for k, v in os.environ.items() if k != "LANIUS_API_KEY"}
    proc = subprocess.run(
        [sys.executable, "-m", "demo", "ocr-boundary", "--mode", "live"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 2
    assert "LANIUS_API_KEY" in proc.stderr
    assert proc.stdout == ""


def test_cli_live_mode_enforces_max_calls_and_never_leaks_key() -> None:
    secret = "sk_lanius_secret_ocr_987654"
    env = dict(os.environ)
    env["LANIUS_API_KEY"] = secret
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "demo",
            "ocr-boundary",
            "--mode",
            "live",
            "--max-calls",
            "2",
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 2
    assert "--max-calls=2" in proc.stderr
    assert secret not in proc.stdout
    assert secret not in proc.stderr


def test_extract_live_mocked_request_and_error_redaction() -> None:
    doc, _, _, _, _, _ = load_fixtures()
    target = "INV-2026-0419"
    start = doc.text.index(target)
    end = start + len(target)

    mock_body = json.dumps(
        {
            "request_id": "req_ocr_1",
            "model": "osp-gen1",
            "lane": "short",
            "status": "answered",
            "uncertain": False,
            "confidence": 0.99,
            "spans": [
                {"source_id": doc.source_id, "start": start, "end": end, "text": target, "score": 0.99}
            ],
            "diagnostics": {"latency_ms": 38.4, "windows": 1, "windows_left_out": 0},
            "billing": {
                "input_tokens": 95,
                "nano_usd_per_token": 30,
                "amount_nano_usd": 2850,
                "price_version": "osp-gen1-v1",
                "status": "settled",
            },
        }
    ).encode("utf-8")

    captured = {}

    class _Resp:
        def __enter__(self) -> _Resp:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def read(self) -> bytes:
            return mock_body

    def _fake_open(req, timeout=30.0):
        captured["url"] = req.full_url
        captured["headers"] = dict(req.header_items())
        captured["payload"] = json.loads(req.data.decode("utf-8"))
        return _Resp()

    with mock.patch("urllib.request.urlopen", side_effect=_fake_open):
        res = extract_live(
            api_key="live-secret-token",
            api_base="https://api.lanius.ai",
            doc=doc,
            question="What is the invoice number?",
        )

    assert captured["url"] == "https://api.lanius.ai/v1/extract"
    assert captured["headers"]["Authorization"] == "Bearer live-secret-token"
    assert captured["payload"]["sources"][0]["text"] == doc.text
    assert captured["payload"]["return_evidence"] is True
    assert res.error is None
    assert res.input_uncached_tokens == 95
    assert res.measured_cost_usd == 0.00000285

    # Verify HTTP 401 error redacts secret
    secret = "sk_secret_401_token"
    err_body = json.dumps(
        {"request_id": "req_401", "error": {"code": "unauthorized", "message": f"invalid {secret}"}}
    ).encode("utf-8")
    err = urllib.error.HTTPError(
        url="https://api.lanius.ai/v1/extract",
        code=401,
        msg="Unauthorized",
        hdrs=None,
        fp=io.BytesIO(err_body),
    )
    with mock.patch("urllib.request.urlopen", side_effect=err):
        err_res = extract_live(
            api_key=secret,
            api_base="https://api.lanius.ai",
            doc=doc,
            question="test?",
        )
    assert err_res.error is not None
    assert secret not in err_res.error
    assert "[REDACTED]" in err_res.error


def test_extract_live_return_evidence_and_empty_with_trailing_span() -> None:
    from demo.receipt import verify_receipt
    from demo.scoring import score_case

    doc, _, _, cases, labels, _ = load_fixtures()
    docs = {doc.source_id: doc}
    case_by_id = {c["case_id"]: c for c in cases}

    # 1. status="empty" WITH a trailing low-confidence span -> gracefully abstained
    empty_tail_body = json.dumps(
        {
            "request_id": "req_ocr_empty_tail",
            "model": "osp-gen1",
            "status": "empty",
            "confidence": 0.02,
            "spans": [
                {
                    "source_id": doc.source_id,
                    "start": 0,
                    "end": 8,
                    "text": doc.text[0:8],
                    "score": 0.02,
                }
            ],
            "evidence": [],
            "diagnostics": {"latency_ms": 9.1},
            "billing": {"input_tokens": 130, "amount_nano_usd": 3900},
        }
    ).encode("utf-8")

    class _MockResp:
        def __init__(self, body: bytes) -> None:
            self._body = body

        def __enter__(self) -> _MockResp:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def read(self) -> bytes:
            return self._body

    with mock.patch("urllib.request.urlopen", return_value=_MockResp(empty_tail_body)):
        res = extract_live(
            api_key="test-key",
            api_base="https://api.lanius.ai",
            doc=doc,
            question="What is the PO approval manager's phone number?",
        )

    assert res.error is None
    assert res.receipt["status"] == "abstained"
    assert res.receipt["raw_api_status"] == "empty"
    assert res.receipt["spans"] == []
    assert res.receipt["diagnostics"]["ignored_low_confidence_span_count"] == 1

    ver = verify_receipt(res.receipt, docs, expected_source_id=doc.source_id)
    assert ver.abstained is True
    assert ver.valid_slice is None
    scored = score_case(
        case_by_id["case-08-correct-abstention"],
        labels["case-08-correct-abstention"],
        ver,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
    )
    assert scored.outcome == "correct_abstention"
    assert scored.case_passed is True

    # 2. status="answered" with 0 spans -> treated as error (NOT abstention)
    malformed_body = json.dumps(
        {
            "request_id": "req_ocr_malformed",
            "model": "osp-gen1",
            "status": "answered",
            "spans": [],
            "diagnostics": {"latency_ms": 8.0},
            "billing": {"input_tokens": 130, "amount_nano_usd": 3900},
        }
    ).encode("utf-8")

    with mock.patch("urllib.request.urlopen", return_value=_MockResp(malformed_body)):
        err_res = extract_live(
            api_key="test-key",
            api_base="https://api.lanius.ai",
            doc=doc,
            question="What is the invoice number?",
        )

    assert err_res.receipt["status"] == "error"
    assert err_res.error is not None and "0 spans" in err_res.error
    ver_err = verify_receipt(err_res.receipt, docs, expected_source_id=doc.source_id)
    scored_err = score_case(
        case_by_id["case-01-exact-invoice-id"],
        labels["case-01-exact-invoice-id"],
        ver_err,
        arm="lanius-live",
        mode="live",
        model="osp-gen1",
        version="0.1.0",
        error=err_res.error,
    )
    assert scored_err.outcome == "error"
    assert scored_err.abstained is False
