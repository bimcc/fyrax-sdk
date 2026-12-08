"""Zero-dependency Python client SDK for the fyraslam capability-first compute service.

Standard library only — safe to import from ``fyraslam_client`` (or ``fyraslam.client``) or vendor directly into
external services (AI Dataset, CubeSite, automation workers, etc.).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import ssl
import time
from typing import Any, Callable, overload
import urllib.error
import urllib.parse
import urllib.request
import uuid

__all__ = [
    "DEFAULT_DOWNLOAD_CHUNK_BYTES",
    "KNOWN_CAPABILITY_IDS",
    "TERMINAL_JOB_STATES",
    "FyraSlamApiError",
    "FyraSlamClient",
    "verify_webhook_signature",
]

DEFAULT_DOWNLOAD_CHUNK_BYTES = 256 * 1024  # 256 KiB
TERMINAL_JOB_STATES: frozenset[str] = frozenset({"finished", "failed", "cancelled", "interrupted"})
KNOWN_CAPABILITY_IDS: tuple[str, ...] = (
    "media.probe",
    "media.extract-views",
    "bim.floor-extract",
    "tour.build",
    "tour.verify",
    "ar-pack.bake",
    "ar-pack.verify",
    "reconstruct.verify",
    "splat.ablation-compare",
    "pipeline.plan",
    "llm.vision-inspect",
    "trajectory.sfm",
    "reconstruct.run",
    "alignment.dense-bim",
    "spatial.inspect",
)

_ASCII_DIGITS_RE = re.compile(r"^[0-9]+$")
_HEX_64_RE = re.compile(r"^[0-9a-fA-F]{64}$")
_SAFE_SEGMENT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_USER_AGENT = "fyraslam-python-sdk/1"


class FyraSlamApiError(RuntimeError):
    """Structured error raised when the fyraslam HTTP API returns a non-2xx status."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        payload: dict[str, Any] | None = None,
    ) -> None:
        self.status: int = int(status)
        self.code: str = str(code)
        self.message: str = str(message)
        self.payload: dict[str, Any] | None = payload
        super().__init__(f"HTTP {self.status} [{self.code}]: {self.message}")


def verify_webhook_signature(
    secret: str,
    timestamp: str,
    body_bytes: bytes,
    signature: str,
    *,
    max_skew_seconds: int = 300,
    now_unix: int | None = None,
) -> bool:
    """Verify a fyraslam webhook ``X-FyraSlam-Signature`` header in constant time.

    Signature contract:
      - ``X-FyraSlam-Timestamp``: ASCII Unix epoch seconds.
      - ``X-FyraSlam-Signature``: ``sha256=<64-hex-chars>``.
      - HMAC-SHA256 key: ``secret.encode("utf-8")``.
      - HMAC-SHA256 message: ``f"{timestamp}.".encode("utf-8") + body_bytes``.
    """
    if not isinstance(secret, str) or not secret:
        return False
    if not isinstance(timestamp, str) or not _ASCII_DIGITS_RE.fullmatch(timestamp):
        return False
    if not isinstance(body_bytes, (bytes, bytearray, memoryview)):
        raise TypeError("body_bytes must be bytes-like")
    if not isinstance(signature, str) or not signature.startswith("sha256="):
        return False

    hex_digest = signature[7:]
    if not _HEX_64_RE.fullmatch(hex_digest):
        return False

    try:
        ts_unix = int(timestamp)
    except ValueError:
        return False

    if max_skew_seconds is not None and max_skew_seconds >= 0:
        now = int(time.time()) if now_unix is None else int(now_unix)
        if abs(now - ts_unix) > max_skew_seconds:
            return False

    provided = bytes.fromhex(hex_digest)
    message = f"{timestamp}.".encode("utf-8") + bytes(body_bytes)
    expected = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).digest()
    return hmac.compare_digest(expected, provided)


def _validate_path_segment(value: str, field_name: str) -> str:
    if (
        not isinstance(value, str)
        or not _SAFE_SEGMENT_RE.fullmatch(value)
        or ".." in value
    ):
        raise ValueError(f"Invalid {field_name}: {value!r}")
    return urllib.parse.quote(value, safe="")


def _validate_and_encode_rel_path(rel_path: str) -> str:
    """Validate a relative POSIX artifact/release path client-side and URL-encode segments."""
    if not isinstance(rel_path, str) or not rel_path:
        raise ValueError("rel_path must be a non-empty relative path")
    if rel_path.startswith("/") or rel_path.startswith("\\"):
        raise ValueError(f"rel_path must not start with a path separator: {rel_path!r}")
    if "\\" in rel_path:
        raise ValueError(f"rel_path must use '/' separators and must not contain '\\\\': {rel_path!r}")
    if any(ord(ch) < 32 for ch in rel_path):
        raise ValueError("rel_path must not contain control characters")

    segments = rel_path.split("/")
    encoded_segments: list[str] = []
    for seg in segments:
        if not seg or seg in (".", ".."):
            raise ValueError(f"rel_path contains forbidden segment {seg!r}: {rel_path!r}")
        encoded_segments.append(urllib.parse.quote(seg, safe=""))
    return "/".join(encoded_segments)


def _parse_api_error(status: int, reason: str, raw_body: bytes) -> FyraSlamApiError:
    payload: dict[str, Any] | None = None
    code = f"http-{status}"
    message = reason or f"HTTP {status}"

    if raw_body:
        text = raw_body.decode("utf-8", errors="replace").strip()
        if text:
            try:
                parsed = json.loads(text)
            except ValueError:
                message = text[:512]
            else:
                if isinstance(parsed, dict):
                    payload = parsed
                    err = parsed.get("error")
                    if isinstance(err, dict):
                        if isinstance(err.get("code"), str) and err["code"]:
                            code = err["code"]
                        if isinstance(err.get("message"), str) and err["message"]:
                            message = err["message"]
                    else:
                        if isinstance(parsed.get("code"), str) and parsed["code"]:
                            code = parsed["code"]
                        if isinstance(parsed.get("message"), str) and parsed["message"]:
                            message = parsed["message"]
                        elif isinstance(parsed.get("detail"), str) and parsed["detail"]:
                            message = parsed["detail"]
                        elif "ready" in parsed and parsed["ready"] is False:
                            code = "service-not-ready"
                            message = "Service is not ready"
                else:
                    message = text[:512]

    return FyraSlamApiError(status=status, code=code, message=message, payload=payload)


class FyraSlamClient:
    """Zero-dependency HTTP client for fyraslam's capability-first compute and release APIs."""

    def __init__(
        self,
        base_url: str,
        token: str,
        *,
        timeout_seconds: float = 30.0,
        ssl_context: ssl.SSLContext | None = None,
    ) -> None:
        if not isinstance(base_url, str) or not base_url.strip():
            raise ValueError("base_url must be a non-empty HTTP(S) URL")
        cleaned_url = base_url.strip().rstrip("/")
        parsed = urllib.parse.urlsplit(cleaned_url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError(f"base_url must be a valid http:// or https:// URL: {base_url!r}")

        if not isinstance(token, str) or not token.strip():
            raise ValueError("token must be a non-empty Bearer token")
        cleaned_token = token.strip()
        if any(ord(ch) < 32 for ch in cleaned_token):
            raise ValueError("token must not contain control or newline characters")

        timeout_val = float(timeout_seconds)
        if timeout_val <= 0:
            raise ValueError("timeout_seconds must be positive")

        self.base_url: str = cleaned_url
        self._token: str = cleaned_token
        self.timeout_seconds: float = timeout_val
        self._ssl_context: ssl.SSLContext | None = ssl_context

    @classmethod
    def from_token_file(
        cls,
        base_url: str,
        token_file: str | Path,
        **kwargs: Any,
    ) -> FyraSlamClient:
        """Construct a client by reading a Bearer token from a local file."""
        token_path = Path(token_file)
        token = token_path.read_text(encoding="utf-8-sig").strip()
        if not token:
            raise ValueError(f"Token file is empty: {token_path}")
        return cls(base_url, token, **kwargs)

    def _build_url(self, path: str, query: dict[str, str] | None = None) -> str:
        url = f"{self.base_url}{path}"
        if query:
            url = f"{url}?{urllib.parse.urlencode(query)}"
        return url

    def _default_headers(
        self,
        *,
        accept: str = "application/json",
        extra: dict[str, str] | None = None,
    ) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": accept,
            "User-Agent": _USER_AGENT,
        }
        if extra:
            headers.update(extra)
        return headers

    def _open(self, request: urllib.request.Request) -> Any:
        try:
            if self._ssl_context is not None:
                return urllib.request.urlopen(
                    request,
                    timeout=self.timeout_seconds,
                    context=self._ssl_context,
                )
            return urllib.request.urlopen(request, timeout=self.timeout_seconds)
        except urllib.error.HTTPError as exc:
            try:
                raw = exc.read()
            finally:
                exc.close()
            raise _parse_api_error(exc.code, str(exc.reason or ""), raw) from None

    def _request_json(
        self,
        method: str,
        path: str,
        *,
        query: dict[str, str] | None = None,
        json_body: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        req_headers = self._default_headers(accept="application/json", extra=headers)
        data: bytes | None = None
        if method in ("POST", "PUT", "PATCH"):
            payload = {} if json_body is None else json_body
            data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
            req_headers["Content-Type"] = "application/json"

        req = urllib.request.Request(
            self._build_url(path, query=query),
            data=data,
            headers=req_headers,
            method=method,
        )
        with self._open(req) as resp:
            raw = resp.read()
            status = getattr(resp, "status", 200)
        if not raw:
            return {}
        try:
            decoded = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise FyraSlamApiError(
                status=status,
                code="invalid-response-json",
                message=f"Server returned non-JSON response: {exc}",
            ) from exc
        if not isinstance(decoded, dict):
            raise FyraSlamApiError(
                status=status,
                code="invalid-response-json",
                message=f"Expected JSON object response, got {type(decoded).__name__}",
            )
        return decoded

    def _download_binary(
        self,
        path: str,
        dest_path: str | Path | None = None,
    ) -> bytes | Path:
        req = urllib.request.Request(
            self._build_url(path),
            headers=self._default_headers(accept="*/*"),
            method="GET",
        )
        with self._open(req) as resp:
            if dest_path is None:
                chunks: list[bytes] = []
                while True:
                    block = resp.read(DEFAULT_DOWNLOAD_CHUNK_BYTES)
                    if not block:
                        break
                    chunks.append(block)
                return b"".join(chunks)

            target = Path(dest_path)
            target.parent.mkdir(parents=True, exist_ok=True)
            part_path = target.parent / f".{target.name}.{uuid.uuid4().hex[:8]}.part"
            try:
                with part_path.open("wb") as out_fh:
                    while True:
                        block = resp.read(DEFAULT_DOWNLOAD_CHUNK_BYTES)
                        if not block:
                            break
                        out_fh.write(block)
                    out_fh.flush()
                os.replace(part_path, target)
            except BaseException:
                try:
                    part_path.unlink(missing_ok=True)
                except OSError:
                    pass
                raise
            return target

    # ---- Health, session, capabilities & worker pool ----

    def health_ready(self) -> dict[str, Any]:
        """Call ``GET /health/ready``."""
        return self._request_json("GET", "/health/ready")

    def session(self) -> dict[str, Any]:
        """Call ``GET /api/v1/session``."""
        return self._request_json("GET", "/api/v1/session")

    def capabilities(self) -> dict[str, Any]:
        """Call ``GET /api/v1/compute/capabilities``.

        Returns the live catalog of stateless compute capabilities (15 built-in
        capabilities; see ``KNOWN_CAPABILITY_IDS``).
        """
        return self._request_json("GET", "/api/v1/compute/capabilities")

    def openapi(self) -> dict[str, Any]:
        """Call ``GET /api/v1/openapi.json`` to fetch the live OpenAPI 3.1.0 contract."""
        return self._request_json("GET", "/api/v1/openapi.json")

    def workers(self) -> dict[str, Any]:
        """Call ``GET /api/v1/compute/workers``."""
        return self._request_json("GET", "/api/v1/compute/workers")

    def probe_workers(self) -> dict[str, Any]:
        """Call ``POST /api/v1/compute/workers/probe`` with an empty JSON object."""
        return self._request_json("POST", "/api/v1/compute/workers/probe", json_body={})

    # ---- Stateless compute jobs ----

    def submit_job(
        self,
        capability: str,
        inputs: dict[str, Any] | None = None,
        options: dict[str, Any] | None = None,
        *,
        labels: dict[str, Any] | None = None,
        preferred_worker_id: str | None = None,
        input_checksums: dict[str, str] | None = None,
        webhook: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        """Submit a capability-first compute job via ``POST /api/v1/compute/jobs``.

        Built-in capabilities (see ``KNOWN_CAPABILITY_IDS``, 15 total): ``media.probe``,
        ``media.extract-views``, ``bim.floor-extract``, ``tour.build``, ``tour.verify``,
        ``ar-pack.bake``, ``ar-pack.verify``, ``reconstruct.verify``,
        ``splat.ablation-compare``, ``pipeline.plan``, ``llm.vision-inspect``,
        ``trajectory.sfm``, ``reconstruct.run``, ``alignment.dense-bim``, and
        ``spatial.inspect``.

        Automatically generates an ``Idempotency-Key`` (``sdk-<uuid4>``) when omitted.
        Returns the created (HTTP 202) or replayed (HTTP 200) job receipt.
        """
        key = idempotency_key if idempotency_key is not None else f"sdk-{uuid.uuid4()}"
        body: dict[str, Any] = {
            "capability": capability,
            "inputs": dict(inputs) if inputs is not None else {},
            "options": dict(options) if options is not None else {},
        }
        if labels is not None:
            body["labels"] = dict(labels)
        if preferred_worker_id is not None:
            body["preferredWorkerId"] = preferred_worker_id
        if input_checksums is not None:
            body["inputChecksums"] = dict(input_checksums)
        if webhook is not None:
            body["webhook"] = dict(webhook)

        return self._request_json(
            "POST",
            "/api/v1/compute/jobs",
            json_body=body,
            headers={"Idempotency-Key": key},
        )

    def list_jobs(
        self,
        *,
        capability: str | None = None,
        state: str | None = None,
        project_id: str | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        """List compute jobs via ``GET /api/v1/compute/jobs``."""
        query: dict[str, str] = {"limit": str(int(limit))}
        if capability is not None:
            query["capability"] = capability
        if state is not None:
            query["state"] = state
        if project_id is not None:
            query["projectId"] = project_id
        return self._request_json("GET", "/api/v1/compute/jobs", query=query)

    def get_job(self, job_id: str) -> dict[str, Any]:
        """Fetch a single compute job receipt via ``GET /api/v1/compute/jobs/{jobId}``."""
        seg = _validate_path_segment(job_id, "job_id")
        return self._request_json("GET", f"/api/v1/compute/jobs/{seg}")

    def wait_for_job(
        self,
        job_id: str,
        *,
        poll_interval: float = 2.0,
        timeout: float = 600.0,
        on_progress: Callable[[dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Poll ``get_job`` until the job reaches a terminal state or ``timeout`` expires."""
        interval = max(0.0, float(poll_interval))
        timeout_val = max(0.0, float(timeout))
        deadline = time.monotonic() + timeout_val

        while True:
            job = self.get_job(job_id)
            if on_progress is not None:
                on_progress(job)
            if job.get("state") in TERMINAL_JOB_STATES:
                return job
            remaining = deadline - time.monotonic()
            if remaining <= 0.0:
                raise TimeoutError(
                    f"Compute job {job_id!r} did not reach a terminal state within {timeout_val}s "
                    f"(last state={job.get('state')!r}, stage={job.get('stage')!r})"
                )
            time.sleep(min(interval, remaining))

    def run_job(
        self,
        capability: str,
        inputs: dict[str, Any] | None = None,
        options: dict[str, Any] | None = None,
        *,
        labels: dict[str, Any] | None = None,
        preferred_worker_id: str | None = None,
        input_checksums: dict[str, str] | None = None,
        webhook: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
        poll_interval: float = 2.0,
        timeout: float = 600.0,
        on_progress: Callable[[dict[str, Any]], None] | None = None,
    ) -> dict[str, Any]:
        """Convenience wrapper combining ``submit_job`` and ``wait_for_job``."""
        job = self.submit_job(
            capability,
            inputs=inputs,
            options=options,
            labels=labels,
            preferred_worker_id=preferred_worker_id,
            input_checksums=input_checksums,
            webhook=webhook,
            idempotency_key=idempotency_key,
        )
        if job.get("state") in TERMINAL_JOB_STATES:
            if on_progress is not None:
                on_progress(job)
            return job
        return self.wait_for_job(
            job["id"],
            poll_interval=poll_interval,
            timeout=timeout,
            on_progress=on_progress,
        )

    def cancel_job(self, job_id: str) -> dict[str, Any]:
        """Request cancellation of a compute job via ``POST /api/v1/compute/jobs/{jobId}/cancel``."""
        seg = _validate_path_segment(job_id, "job_id")
        return self._request_json("POST", f"/api/v1/compute/jobs/{seg}/cancel", json_body={})

    # ---- Job artifact downloads ----

    def list_job_artifacts(
        self,
        job_id: str,
        *,
        include_sha256: bool = False,
    ) -> dict[str, Any]:
        """List downloadable output files for a compute job."""
        seg = _validate_path_segment(job_id, "job_id")
        query = {"includeSha256": "true" if include_sha256 else "false"}
        return self._request_json("GET", f"/api/v1/compute/jobs/{seg}/artifacts", query=query)

    @overload
    def download_job_artifact(
        self,
        job_id: str,
        rel_path: str,
        dest_path: None = None,
    ) -> bytes: ...

    @overload
    def download_job_artifact(
        self,
        job_id: str,
        rel_path: str,
        dest_path: str | Path,
    ) -> Path: ...

    def download_job_artifact(
        self,
        job_id: str,
        rel_path: str,
        dest_path: str | Path | None = None,
    ) -> bytes | Path:
        """Download a single artifact file from a compute job.

        When ``dest_path`` is provided, streams in 256 KiB chunks to a sibling ``.part``
        file and atomically replaces ``dest_path`` on completion.
        """
        job_seg = _validate_path_segment(job_id, "job_id")
        rel_encoded = _validate_and_encode_rel_path(rel_path)
        return self._download_binary(
            f"/api/v1/compute/jobs/{job_seg}/artifacts/{rel_encoded}",
            dest_path=dest_path,
        )

    # ---- Immutable release downloads ----

    def list_releases(self) -> dict[str, Any]:
        """List immutable verified releases via ``GET /api/v1/ops/releases``."""
        return self._request_json("GET", "/api/v1/ops/releases")

    def list_release_files(self, asset_id: str, version: str) -> dict[str, Any]:
        """List files inside an immutable release via ``GET /api/v1/ops/releases/{assetId}/{version}/files``."""
        asset_seg = _validate_path_segment(asset_id, "asset_id")
        ver_seg = _validate_path_segment(version, "version")
        return self._request_json("GET", f"/api/v1/ops/releases/{asset_seg}/{ver_seg}/files")

    @overload
    def download_release_file(
        self,
        asset_id: str,
        version: str,
        rel_path: str,
        dest_path: None = None,
    ) -> bytes: ...

    @overload
    def download_release_file(
        self,
        asset_id: str,
        version: str,
        rel_path: str,
        dest_path: str | Path,
    ) -> Path: ...

    def download_release_file(
        self,
        asset_id: str,
        version: str,
        rel_path: str,
        dest_path: str | Path | None = None,
    ) -> bytes | Path:
        """Download a single file from an immutable release.

        When ``dest_path`` is provided, streams in 256 KiB chunks to a sibling ``.part``
        file and atomically replaces ``dest_path`` on completion.
        """
        asset_seg = _validate_path_segment(asset_id, "asset_id")
        ver_seg = _validate_path_segment(version, "version")
        rel_encoded = _validate_and_encode_rel_path(rel_path)
        return self._download_binary(
            f"/api/v1/ops/releases/{asset_seg}/{ver_seg}/files/{rel_encoded}",
            dest_path=dest_path,
        )
