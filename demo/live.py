"""Explicit opt-in live client for the Lanius extraction API (`POST /v1/extract`).

Verified against https://api.lanius.ai/docs and /openapi.json:
- Auth: `Authorization: Bearer $LANIUS_API_KEY`
- Endpoint: `POST /v1/extract`
- Never silently falls back to fixture mode.
- Never prints or embeds `LANIUS_API_KEY` in errors, logs, or reports.
- Enforces an explicit `--max-calls` cap before issuing any HTTP request.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
import time
from typing import Any
import urllib.error
import urllib.request

from demo.normalizer import NormalizedOcrDocument
from demo.receipt import compute_text_sha256

DEFAULT_API_BASE = "https://api.lanius.ai"
DEFAULT_MODEL = "osp-gen1"
DEFAULT_EFFORT = "auto"
DEFAULT_MAX_CALLS = 10
DEFAULT_TIMEOUT_SECONDS = 30.0


class LiveConfigError(RuntimeError):
    """Raised when live mode configuration or guardrails prevent execution."""


@dataclass(frozen=True)
class LiveExtractionResponse:
    receipt: dict[str, Any]
    request_id: str | None
    model: str | None
    end_to_end_ms: float
    provider_latency_ms: float | None
    input_uncached_tokens: int | None
    measured_cost_usd: float | None
    error: str | None


def redact_secret(text: str, secret: str) -> str:
    if secret and secret in text:
        return text.replace(secret, "[REDACTED]")
    return text


def resolve_live_config(
    *,
    num_requests: int,
    max_calls: int,
    api_base: str | None = None,
) -> tuple[str, str]:
    api_key = os.environ.get("LANIUS_API_KEY", "").strip()
    if not api_key:
        raise LiveConfigError(
            "LANIUS_API_KEY is not set or is empty. "
            "Live mode requires explicit opt-in via LANIUS_API_KEY in the environment "
            "and never falls back to fixture mode. Run with --mode fixture for offline replay."
        )
    if max_calls < 1:
        raise LiveConfigError(f"--max-calls must be >= 1 (got {max_calls}).")
    if num_requests > max_calls:
        raise LiveConfigError(
            f"Refusing to dispatch {num_requests} live API calls: exceeds --max-calls={max_calls}. "
            "Raise --max-calls explicitly if you intend to issue more requests."
        )
    resolved_base = (api_base or os.environ.get("LANIUS_API_BASE") or DEFAULT_API_BASE).rstrip("/")
    return api_key, resolved_base


def extract_live(
    *,
    api_key: str,
    api_base: str,
    doc: NormalizedOcrDocument,
    question: str,
    model: str = DEFAULT_MODEL,
    effort: str = DEFAULT_EFFORT,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
) -> LiveExtractionResponse:
    """Issue a single `POST /v1/extract` call against the normalized OCR text."""
    url = f"{api_base}/v1/extract"
    payload = {
        "question": question,
        "sources": [
            {
                "source_id": doc.source_id,
                "name": doc.name,
                "text": doc.text,
            }
        ],
        "model": model,
        "effort": effort,
        "return_evidence": True,
    }
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "ocr-to-evidence/0.1.0",
        },
    )

    submitted_sha = compute_text_sha256(doc.text)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            raw_bytes = resp.read()
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            data = json.loads(raw_bytes.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        err_detail = f"HTTP {exc.code}"
        req_id: str | None = None
        try:
            err_body = exc.read().decode("utf-8", errors="replace")
            parsed = json.loads(err_body)
            req_id = parsed.get("request_id")
            err_obj = parsed.get("error") or {}
            code = err_obj.get("code")
            msg = err_obj.get("message")
            if code or msg:
                err_detail = f"HTTP {exc.code} ({code}): {msg}"
        except Exception:
            pass
        return LiveExtractionResponse(
            receipt={
                "source_id": doc.source_id,
                "text_sha256": submitted_sha,
                "status": "error",
                "confidence": None,
                "spans": [],
            },
            request_id=req_id,
            model=model,
            end_to_end_ms=elapsed_ms,
            provider_latency_ms=None,
            input_uncached_tokens=None,
            measured_cost_usd=None,
            error=redact_secret(err_detail, api_key),
        )
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return LiveExtractionResponse(
            receipt={
                "source_id": doc.source_id,
                "text_sha256": submitted_sha,
                "status": "error",
                "confidence": None,
                "spans": [],
            },
            request_id=None,
            model=model,
            end_to_end_ms=elapsed_ms,
            provider_latency_ms=None,
            input_uncached_tokens=None,
            measured_cost_usd=None,
            error=redact_secret(f"{type(exc).__name__}: {exc}", api_key),
        )

    diagnostics = data.get("diagnostics") or {}
    billing = data.get("billing") or {}
    input_tokens = billing.get("input_tokens")
    amount_nano = billing.get("amount_nano_usd")
    measured_cost = round(amount_nano / 1e9, 9) if isinstance(amount_nano, (int, float)) else None
    provider_latency = diagnostics.get("latency_ms")

    api_status = str(data.get("status", "unknown"))
    raw_spans = list(data.get("spans") or [])
    raw_evidence = list(data.get("evidence") or [])
    req_id = data.get("request_id")
    diag_notes: dict[str, Any] = {"raw_api_status": api_status}
    error_msg: str | None = None

    if api_status in {"empty", "insufficient", "abstained"}:
        norm_status = "abstained"
        if raw_spans:
            diag_notes["note"] = (
                f"API returned status={api_status!r} with {len(raw_spans)} trailing "
                "low-confidence span(s); treated as abstained."
            )
            diag_notes["ignored_low_confidence_span_count"] = len(raw_spans)
        answer_spans: list[dict[str, Any]] = []
    elif api_status in {"answered", "partial"}:
        if not raw_spans:
            norm_status = "error"
            answer_spans = []
            error_msg = (
                f"Unexpected API status={api_status!r} with 0 spans (request_id={req_id})"
            )
        else:
            norm_status = api_status
            answer_spans = raw_spans
    else:
        norm_status = "error"
        answer_spans = []
        error_msg = f"Unexpected API status={api_status!r} (request_id={req_id})"

    receipt = {
        "source_id": doc.source_id,
        "text_sha256": submitted_sha,
        "status": norm_status,
        "raw_api_status": api_status,
        "confidence": data.get("confidence"),
        "spans": answer_spans,
        "evidence_spans": raw_evidence,
        "diagnostics": diag_notes,
    }
    return LiveExtractionResponse(
        receipt=receipt,
        request_id=req_id,
        model=data.get("model", model),
        end_to_end_ms=elapsed_ms,
        provider_latency_ms=float(provider_latency) if isinstance(provider_latency, (int, float)) else None,
        input_uncached_tokens=int(input_tokens) if isinstance(input_tokens, int) else None,
        measured_cost_usd=measured_cost,
        error=error_msg,
    )
