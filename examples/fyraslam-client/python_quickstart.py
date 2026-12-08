#!/usr/bin/env python3
"""Minimal runnable Python quickstart for the FyraSLAM zero-dependency SDK.

Usage:
    FYRASLAM_TOKEN=... python examples/fyraslam-client/python_quickstart.py
    # or with a secret file:
    FYRASLAM_TOKEN_FILE=/etc/fyraslam/operate.token python examples/fyraslam-client/python_quickstart.py
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import time

# Allow running directly from the fyrax-sdk repository without pip-installing first.
_REPO_PY_SDK = Path(__file__).resolve().parents[2] / "sdks" / "fyraslam-py"
if _REPO_PY_SDK.is_dir() and str(_REPO_PY_SDK) not in sys.path:
    sys.path.insert(0, str(_REPO_PY_SDK))

from fyraslam_client import (  # noqa: E402
    KNOWN_CAPABILITY_IDS,
    FyraSlamApiError,
    FyraSlamClient,
    verify_webhook_signature,
)


def demo_webhook_verification() -> None:
    """Self-contained demonstration of X-FyraSlam-Signature HMAC-SHA256 verification."""
    secret = "whsec_demo_replace_with_real_secret"
    timestamp = str(int(time.time()))
    raw_body = json.dumps({"event": "job.finished", "jobId": "cmp-demo-001", "state": "finished"}).encode("utf-8")
    digest = hmac.new(secret.encode("utf-8"), f"{timestamp}.".encode("utf-8") + raw_body, hashlib.sha256).hexdigest()
    signature = f"sha256={digest}"

    ok = verify_webhook_signature(secret, timestamp, raw_body, signature, max_skew_seconds=300)
    tampered = verify_webhook_signature(secret, timestamp, raw_body + b" ", signature, max_skew_seconds=300)
    print(f"[webhook] valid={ok}, tampered={tampered}")
    assert ok is True and tampered is False


def build_client() -> FyraSlamClient:
    base_url = os.environ.get("FYRASLAM_BASE_URL", "https://fyraslam.bimcc.com")
    token_file = os.environ.get("FYRASLAM_TOKEN_FILE", "").strip()
    if token_file:
        return FyraSlamClient.from_token_file(base_url, token_file, timeout_seconds=30.0)
    token = os.environ.get("FYRASLAM_TOKEN", "").strip()
    if not token:
        raise SystemExit("Set FYRASLAM_TOKEN or FYRASLAM_TOKEN_FILE before calling the live FyraSLAM API.")
    return FyraSlamClient(base_url, token, timeout_seconds=30.0)


def main() -> None:
    # 1. Local webhook verification check (works even offline)
    demo_webhook_verification()

    client = build_client()

    # 2. Readiness, session, OpenAPI 3.1.0 contract & 15-capability catalog
    ready = client.health_ready()
    session = client.session()
    spec = client.openapi()
    caps = client.capabilities()
    print(
        f"[probe] ready={ready.get('ready')} actor={session.get('actor')} "
        f"openapi={spec.get('openapi')} capabilities={len(caps.get('capabilities', []))}/{len(KNOWN_CAPABILITY_IDS)}"
    )

    # 3. Submit spatial.inspect (if FYRASLAM_INSPECT_ASSET is provided) or zero-side-effect pipeline.plan
    inspect_asset = os.environ.get("FYRASLAM_INSPECT_ASSET", "").strip()
    inspect_sha256 = os.environ.get("FYRASLAM_INSPECT_SHA256", "").strip()
    out_dir = Path(os.environ.get("FYRASLAM_OUT_DIR", "./fyraslam-quickstart-out"))

    try:
        if inspect_asset:
            checksums = {"assetPath": inspect_sha256} if inspect_sha256 else None
            job = client.run_job(
                "spatial.inspect",
                inputs={"assetPath": inspect_asset},
                options={"maxSamplePoints": 200_000, "renderOverview": True},
                input_checksums=checksums,
                labels={"projectId": "quickstart-demo", "callerSystem": "fyrax-sdk-example"},
                poll_interval=2.0,
                timeout=300.0,
                on_progress=lambda snap: print(f"[job {snap['id']}] {snap['state']}/{snap['stage']} ({snap['progress']}%)"),
            )
        else:
            job = client.run_job(
                "pipeline.plan",
                inputs={},
                options={"qualityTier": "L2-balanced-2dgs"},
                labels={"projectId": "quickstart-demo", "callerSystem": "fyrax-sdk-example"},
                poll_interval=1.0,
                timeout=120.0,
                on_progress=lambda snap: print(f"[job {snap['id']}] {snap['state']}/{snap['stage']} ({snap['progress']}%)"),
            )
    except FyraSlamApiError as exc:
        print(f"[error] HTTP {exc.status} [{exc.code}]: {exc.message}", file=sys.stderr)
        raise

    print(f"[done] jobId={job['id']} state={job['state']} capability={job['capability']}")

    # 4. List & download produced artifacts (if any)
    if job["state"] == "finished":
        artifacts = client.list_job_artifacts(job["id"], include_sha256=True)
        files = artifacts.get("files", [])
        print(f"[artifacts] count={len(files)} totalBytes={artifacts.get('totalBytes', 0)}")
        for item in files:
            rel_path = item["relPath"]
            saved = client.download_job_artifact(job["id"], rel_path, out_dir / job["id"] / rel_path)
            print(f"  downloaded -> {saved} ({item.get('sizeBytes', 0)} bytes)")


if __name__ == "__main__":
    main()
