"""Unit and loopback HTTP tests for the standalone fyraslam-sdk Python client."""

from __future__ import annotations

import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
import urllib.parse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fyraslam_client import (  # noqa: E402
    KNOWN_CAPABILITY_IDS,
    TERMINAL_JOB_STATES,
    FyraSlamApiError,
    FyraSlamClient,
    verify_webhook_signature,
)


def _sign_webhook(secret: str, timestamp: str, body: bytes) -> str:
    mac = hmac.new(
        secret.encode("utf-8"),
        f"{timestamp}.".encode("utf-8") + body,
        hashlib.sha256,
    ).hexdigest()
    return f"sha256={mac}"


class _MockServiceState:
    def __init__(self, token: str) -> None:
        self.token = token
        self.lock = threading.Lock()
        self.requests: list[dict] = []
        self.jobs: dict[str, dict] = {}
        self.idempotency: dict[str, tuple[str, str]] = {}
        self.poll_counts: dict[str, int] = {}
        self.job_seq = 0

        # > 512 KiB deterministic payload to exercise 256 KiB chunked streaming
        self.large_blob = bytes((i * 29 + 11) & 0xFF for i in range(520 * 1024 + 37))
        self.job_artifacts: dict[str, dict[str, tuple[str, bytes]]] = {
            "cmp-art-1": {
                "nested/report.json": ("application/json", b'{"ok":true,"stations":12}'),
                "models/scene.spz": ("application/octet-stream", self.large_blob),
            }
        }
        self.release_files: dict[tuple[str, str], dict[str, tuple[str, bytes]]] = {
            ("office-lobby-tour", "20261208-v1"): {
                "tour.json": ("application/json", b'{"schema":"panorama-tour/1","id":"office-lobby-tour"}'),
                "stations/st 01.jpg": ("image/jpeg", b"\xff\xd8\xff\xe0MOCK\xff\xd9"),
            }
        }

    def record(self, method: str, path: str, query: dict, headers: dict, body: bytes) -> None:
        with self.lock:
            self.requests.append(
                {
                    "method": method,
                    "path": path,
                    "query": query,
                    "headers": {k.lower(): v for k, v in headers.items()},
                    "body": body,
                }
            )


def _make_handler(state: _MockServiceState):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args) -> None:  # noqa: A002
            return

        def _send_json(self, status: int, obj: dict, extra_headers: dict[str, str] | None = None) -> None:
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(raw)

        def _send_bytes(self, status: int, content_type: str, payload: bytes) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)

        def _check_auth(self) -> bool:
            auth = self.headers.get("Authorization", "")
            if not hmac.compare_digest(auth, f"Bearer {state.token}"):
                self._send_json(
                    401,
                    {"error": {"code": "unauthorized", "message": "Bearer token required"}},
                    extra_headers={"WWW-Authenticate": "Bearer"},
                )
                return False
            return True

        def do_GET(self) -> None:
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)
            state.record("GET", path, query, dict(self.headers), b"")

            if not self._check_auth():
                return

            if path == "/health/ready":
                self._send_json(200, {"ready": True})
                return

            if path == "/api/v1/session":
                self._send_json(200, {"actor": "ai-dataset-svc", "permissions": ["read", "operate"]})
                return

            if path == "/api/v1/openapi.json":
                self._send_json(
                    200,
                    {
                        "openapi": "3.1.0",
                        "info": {"title": "fyraslam Compute & Spatial Intelligence API", "version": "1.0.0"},
                        "servers": [{"url": "https://fyraslam.bimcc.com"}],
                        "paths": {"/api/v1/compute/jobs": {}},
                    },
                )
                return

            if path == "/api/v1/compute/capabilities":
                self._send_json(
                    200,
                    {
                        "schema": "fyraslam-compute-capabilities/1",
                        "qualityTiers": ["L1-fast-loc", "L2-balanced-2dgs", "L3-hq-3dgs"],
                        "activeProviders": {"multimodal_llm": None},
                        "capabilities": [{"id": cid, "requiresGpu": cid == "reconstruct.run"} for cid in KNOWN_CAPABILITY_IDS],
                    },
                )
                return

            if path.startswith("/api/v1/compute/jobs/"):
                parts = path[len("/api/v1/compute/jobs/") :].split("/")
                job_id = urllib.parse.unquote(parts[0])
                if len(parts) == 1:
                    with state.lock:
                        job = state.jobs.get(job_id)
                        if job is None:
                            self._send_json(404, {"error": {"code": "job-not-found", "message": f"Unknown job {job_id}"}})
                            return
                        if job["state"] not in TERMINAL_JOB_STATES:
                            polls = state.poll_counts.get(job_id, 0) + 1
                            state.poll_counts[job_id] = polls
                            if polls == 1:
                                job["state"] = "running"
                                job["stage"] = "processing"
                                job["progress"] = 50
                            else:
                                job["state"] = "finished"
                                job["stage"] = "complete"
                                job["progress"] = 100
                                job["result"] = {"ok": True}
                        snapshot = json.loads(json.dumps(job))
                    self._send_json(200, snapshot)
                    return

                if len(parts) == 2 and parts[1] == "artifacts":
                    files_map = state.job_artifacts.get(job_id)
                    if files_map is None:
                        self._send_json(404, {"error": {"code": "job-not-found", "message": "No artifacts"}})
                        return
                    include_sha = (query.get("includeSha256") or ["false"])[0].lower() == "true"
                    files = []
                    total_bytes = 0
                    for rel_p, (ct, blob) in files_map.items():
                        total_bytes += len(blob)
                        entry = {
                            "relPath": rel_p,
                            "sizeBytes": len(blob),
                            "contentType": ct,
                            "href": f"/api/v1/compute/jobs/{job_id}/artifacts/{rel_p}",
                        }
                        if include_sha:
                            entry["sha256"] = hashlib.sha256(blob).hexdigest()
                        files.append(entry)
                    self._send_json(
                        200,
                        {
                            "schema": "fyraslam-compute-artifacts/1",
                            "jobId": job_id,
                            "totalFiles": len(files),
                            "totalBytes": total_bytes,
                            "truncated": False,
                            "files": files,
                        },
                    )
                    return

                if len(parts) >= 3 and parts[1] == "artifacts":
                    rel_p = "/".join(urllib.parse.unquote(seg) for seg in parts[2:])
                    item = (state.job_artifacts.get(job_id) or {}).get(rel_p)
                    if item is None:
                        self._send_json(404, {"error": {"code": "not-found", "message": "Artifact not found"}})
                        return
                    self._send_bytes(200, item[0], item[1])
                    return

            if path == "/api/v1/ops/releases":
                self._send_json(
                    200,
                    {
                        "schema": "fyraslam-releases-catalog/1",
                        "releases": [
                            {
                                "assetId": "office-lobby-tour",
                                "version": "20261208-v1",
                                "path": "office-lobby-tour/20261208-v1",
                                "integrityState": "verified-snapshot",
                            }
                        ],
                        "issues": [],
                    },
                )
                return

            if path.startswith("/api/v1/ops/releases/"):
                parts = path[len("/api/v1/ops/releases/") :].split("/")
                if len(parts) >= 3 and parts[2] == "files":
                    key = (urllib.parse.unquote(parts[0]), urllib.parse.unquote(parts[1]))
                    rel_map = state.release_files.get(key)
                    if rel_map is None:
                        self._send_json(404, {"error": {"code": "not-found", "message": "Release not found"}})
                        return
                    if len(parts) == 3:
                        files = [
                            {
                                "relPath": rel_p,
                                "sizeBytes": len(blob),
                                "contentType": ct,
                                "href": f"/api/v1/ops/releases/{key[0]}/{key[1]}/files/{rel_p}",
                            }
                            for rel_p, (ct, blob) in rel_map.items()
                        ]
                        self._send_json(
                            200,
                            {
                                "schema": "fyraslam-release-files/1",
                                "assetId": key[0],
                                "version": key[1],
                                "totalFiles": len(files),
                                "totalBytes": sum(len(b) for _, b in rel_map.values()),
                                "truncated": False,
                                "files": files,
                            },
                        )
                        return
                    rel_p = "/".join(urllib.parse.unquote(seg) for seg in parts[3:])
                    item = rel_map.get(rel_p)
                    if item is None:
                        self._send_json(404, {"error": {"code": "not-found", "message": "Release file not found"}})
                        return
                    self._send_bytes(200, item[0], item[1])
                    return

            self._send_json(404, {"error": {"code": "not-found", "message": f"Unhandled GET {path}"}})

        def do_POST(self) -> None:
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            if not self._check_auth():
                return

            ct = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if ct != "application/json":
                self._send_json(415, {"error": {"code": "content-type", "message": "Use application/json"}})
                return

            length = int(self.headers.get("Content-Length", "0") or "0")
            raw = self.rfile.read(length) if length > 0 else b""
            state.record("POST", path, urllib.parse.parse_qs(parsed.query), dict(self.headers), raw)
            body = json.loads(raw.decode("utf-8")) if raw else {}

            if path == "/api/v1/compute/jobs":
                cap = body.get("capability")
                if cap == "invalid.cap":
                    self._send_json(
                        422,
                        {"error": {"code": "unsupported-capability", "message": f"Unsupported capability {cap!r}"}},
                    )
                    return

                idem_key = self.headers.get("Idempotency-Key")
                body_hash = hashlib.sha256(raw).hexdigest()
                with state.lock:
                    if idem_key and idem_key in state.idempotency:
                        prev_id, prev_hash = state.idempotency[idem_key]
                        if prev_hash != body_hash:
                            self._send_json(
                                409,
                                {"error": {"code": "idempotency-conflict", "message": "Idempotency key reused with different payload"}},
                            )
                            return
                        self._send_json(200, state.jobs[prev_id])
                        return

                    state.job_seq += 1
                    job_id = f"cmp-py-{state.job_seq}"
                    job = {
                        "schema": "fyraslam-compute-job/1",
                        "id": job_id,
                        "capability": cap,
                        "state": "queued",
                        "stage": "queued",
                        "progress": 0,
                        "inputs": body.get("inputs") or {},
                        "options": body.get("options") or {},
                        "labels": body.get("labels") or {},
                        "idempotencyKey": idem_key,
                        "requestSha256": body_hash,
                        "result": None,
                        "error": None,
                    }
                    state.jobs[job_id] = job
                    if idem_key:
                        state.idempotency[idem_key] = (job_id, body_hash)
                self._send_json(202, job, extra_headers={"Location": f"/api/v1/compute/jobs/{job_id}"})
                return

            self._send_json(404, {"error": {"code": "not-found", "message": f"Unhandled POST {path}"}})

    return Handler


class FyraSlamClientTests(unittest.TestCase):
    def setUp(self) -> None:
        self.token = "fyraslam_py_test_token_0123456789"
        self.state = _MockServiceState(self.token)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), _make_handler(self.state))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        host, port = self.server.server_address
        self.base_url = f"http://{host}:{port}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2.0)

    def test_known_capabilities_count(self) -> None:
        self.assertEqual(len(KNOWN_CAPABILITY_IDS), 15)
        self.assertEqual(len(set(KNOWN_CAPABILITY_IDS)), 15)
        for cap in (
            "media.probe",
            "media.extract-views",
            "bim.floor-extract",
            "alignment.dense-bim",
            "spatial.inspect",
            "tour.build",
            "reconstruct.run",
            "pipeline.plan",
        ):
            self.assertIn(cap, KNOWN_CAPABILITY_IDS)

    def test_loopback_lifecycle_and_downloads(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            token_path = Path(td) / "service.token"
            token_path.write_text(f"{self.token}\n", encoding="utf-8")
            client = FyraSlamClient.from_token_file(self.base_url, token_path, timeout_seconds=5.0)

            self.assertTrue(client.health_ready()["ready"])
            self.assertEqual(client.session()["actor"], "ai-dataset-svc")

            spec = client.openapi()
            self.assertEqual(spec["openapi"], "3.1.0")
            self.assertEqual(spec["servers"][0]["url"], "https://fyraslam.bimcc.com")

            caps = client.capabilities()
            self.assertEqual(len(caps["capabilities"]), 15)

            seen_states: list[str] = []
            job = client.run_job(
                "pipeline.plan",
                inputs={"mediaPath": "https://oss.example.com/clip.mp4"},
                options={"qualityTier": "L2-balanced-2dgs"},
                labels={"projectId": "site-a"},
                input_checksums={"mediaPath": "a" * 64},
                idempotency_key="py-test-idem-1",
                poll_interval=0.01,
                timeout=5.0,
                on_progress=lambda snap: seen_states.append(snap["state"]),
            )
            self.assertEqual(job["state"], "finished")
            self.assertEqual(seen_states, ["running", "finished"])

            # Idempotent replay
            replay = client.submit_job(
                "pipeline.plan",
                inputs={"mediaPath": "https://oss.example.com/clip.mp4"},
                options={"qualityTier": "L2-balanced-2dgs"},
                labels={"projectId": "site-a"},
                input_checksums={"mediaPath": "a" * 64},
                idempotency_key="py-test-idem-1",
            )
            self.assertEqual(replay["id"], job["id"])

            # Artifacts listing + in-memory & atomic disk download
            manifest = client.list_job_artifacts("cmp-art-1", include_sha256=True)
            self.assertEqual(manifest["totalFiles"], 2)
            raw_json = client.download_job_artifact("cmp-art-1", "nested/report.json")
            self.assertEqual(json.loads(raw_json.decode("utf-8")), {"ok": True, "stations": 12})

            dest_spz = Path(td) / "out" / "scene.spz"
            saved_path = client.download_job_artifact("cmp-art-1", "models/scene.spz", dest_spz)
            self.assertEqual(saved_path, dest_spz)
            self.assertEqual(dest_spz.read_bytes(), self.state.large_blob)

            # Releases listing + URL-encoded file download
            catalog = client.list_releases()
            self.assertEqual(catalog["releases"][0]["assetId"], "office-lobby-tour")
            rel_files = client.list_release_files("office-lobby-tour", "20261208-v1")
            self.assertEqual(rel_files["totalFiles"], 2)
            jpg_bytes = client.download_release_file("office-lobby-tour", "20261208-v1", "stations/st 01.jpg")
            self.assertEqual(jpg_bytes, b"\xff\xd8\xff\xe0MOCK\xff\xd9")

    def test_error_mapping_and_path_traversal_guard(self) -> None:
        bad_client = FyraSlamClient(self.base_url, "wrong_token")
        with self.assertRaises(FyraSlamApiError) as ctx401:
            bad_client.health_ready()
        self.assertEqual(ctx401.exception.status, 401)
        self.assertEqual(ctx401.exception.code, "unauthorized")

        client = FyraSlamClient(self.base_url, self.token)
        with self.assertRaises(FyraSlamApiError) as ctx422:
            client.submit_job("invalid.cap")
        self.assertEqual(ctx422.exception.status, 422)
        self.assertEqual(ctx422.exception.code, "unsupported-capability")

        for bad_path in ("../secret.txt", "a/../../etc/passwd", "/abs/path", "a\\b.json", "./a.json", ""):
            with self.assertRaises(ValueError):
                client.download_job_artifact("cmp-1", bad_path)
            with self.assertRaises(ValueError):
                client.download_release_file("asset-1", "v1", bad_path)

        for bad_seg in ("../bad", "a/b", "job..1", "", "bad space"):
            with self.assertRaises(ValueError):
                client.get_job(bad_seg)

    def test_verify_webhook_signature(self) -> None:
        secret = "whsec_py_test_secret_12345"
        now_unix = 1_765_000_000
        ts = str(now_unix - 15)
        body = b'{"event":"job.finished","jobId":"cmp-1"}'
        sig = _sign_webhook(secret, ts, body)

        self.assertTrue(verify_webhook_signature(secret, ts, body, sig, max_skew_seconds=300, now_unix=now_unix))
        # Expired
        old_ts = str(now_unix - 301)
        self.assertFalse(
            verify_webhook_signature(secret, old_ts, body, _sign_webhook(secret, old_ts, body), max_skew_seconds=300, now_unix=now_unix)
        )
        # Tampered body
        self.assertFalse(verify_webhook_signature(secret, ts, body + b" ", sig, max_skew_seconds=300, now_unix=now_unix))
        # Wrong secret
        self.assertFalse(verify_webhook_signature("whsec_wrong", ts, body, sig, max_skew_seconds=300, now_unix=now_unix))
        # Malformed signature
        self.assertFalse(verify_webhook_signature(secret, ts, body, "sha256=bad", max_skew_seconds=300, now_unix=now_unix))


if __name__ == "__main__":
    unittest.main()
