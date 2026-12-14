"""Trusted-BFF HMAC-SHA256 signing (v1/v2 + kid) and X-Fyra-MCP-Assertion OBO verification."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
from dataclasses import dataclass
from typing import Iterable, Mapping, Sequence

MCP_ASSERTION_MIN_SECRET_LEN = 16
MCP_ASSERTION_MAX_TOKEN_LEN = 4096
MCP_ASSERTION_DEFAULT_CLOCK_SKEW_SEC = 5
TRUSTED_BFF_MAX_ROLES = 16

_SAFE_TRUSTED_BFF_ROLE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$")
_BASE64URL_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_HEX64_RE = re.compile(r"^[0-9a-fA-F]{64}$")


class McpAssertionError(ValueError):
    """Raised when X-Fyra-MCP-Assertion verification fails."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code


@dataclass(frozen=True)
class TrustedBffCanonicalPayload:
    canonical: str
    actor: str
    tenant: str
    method: str
    pathname: str
    timestamp: str
    signature_version: str
    normalized_roles: str
    key_id: str | None = None


@dataclass(frozen=True)
class McpAssertionClaims:
    v: int
    tenant_id: str
    actor_id: str
    roles: tuple[str, ...]
    app_id: str
    session_id: str
    iat: int
    exp: int


def normalize_trusted_bff_roles(roles: Sequence[str] | str | None) -> str:
    """Filter against ^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$, dedupe, cap at 16, sort, and join with ','."""
    if roles is None:
        return ""
    raw_items: Iterable[str] = roles.split(",") if isinstance(roles, str) else roles
    unique: list[str] = []
    seen: set[str] = set()
    for entry in raw_items:
        for part in str(entry).split(","):
            if len(unique) >= TRUSTED_BFF_MAX_ROLES:
                break
            clean = part.strip()
            if not clean or not _SAFE_TRUSTED_BFF_ROLE_RE.match(clean) or clean in seen:
                continue
            seen.add(clean)
            unique.append(clean)
        if len(unique) >= TRUSTED_BFF_MAX_ROLES:
            break
    return ",".join(sorted(unique))


def build_trusted_bff_canonical_payload(
    *,
    actor: str,
    method: str,
    pathname: str,
    tenant: str = "default",
    timestamp: int | str | None = None,
    key_id: str | None = None,
    signature_version: str = "v1",
    roles: Sequence[str] | str | None = None,
) -> TrustedBffCanonicalPayload:
    """Build deterministic v1 or v2 Trusted-BFF canonical signing payload."""
    clean_actor = str(actor or "").strip()
    if not clean_actor:
        raise ValueError("sign_trusted_bff_headers requires a non-empty actor.")

    clean_tenant = str(tenant or "").strip() or "default"
    clean_method = str(method or "GET").strip().upper() or "GET"

    raw_path = str(pathname or "/").strip()
    raw_path = raw_path.split("?", 1)[0].split("#", 1)[0].strip()
    if not raw_path:
        clean_path = "/"
    else:
        with_leading = raw_path if raw_path.startswith("/") else "/" + raw_path
        clean_path = with_leading.rstrip("/") or "/"

    if timestamp is not None and str(timestamp).strip():
        ts_str = str(timestamp).strip()
    else:
        ts_str = str(int(time.time()))

    ver = str(signature_version or "v1").strip().lower() or "v1"
    if ver not in ("v1", "v2"):
        raise ValueError(f"Unsupported signature_version {signature_version!r}; expected 'v1' or 'v2'.")

    clean_kid = str(key_id).strip() if key_id is not None and str(key_id).strip() else None
    norm_roles = normalize_trusted_bff_roles(roles)

    if ver == "v2":
        canonical = f"{ts_str}.{clean_tenant}.{clean_actor}.{norm_roles}.{clean_method}.{clean_path}"
    else:
        canonical = f"{ts_str}.{clean_tenant}.{clean_actor}.{clean_method}.{clean_path}"

    return TrustedBffCanonicalPayload(
        canonical=canonical,
        actor=clean_actor,
        tenant=clean_tenant,
        method=clean_method,
        pathname=clean_path,
        timestamp=ts_str,
        signature_version=ver,
        normalized_roles=norm_roles,
        key_id=clean_kid,
    )


def sign_trusted_bff_headers(
    *,
    secret: str,
    actor: str,
    method: str,
    pathname: str,
    tenant: str = "default",
    timestamp: int | str | None = None,
    key_id: str | None = None,
    signature_version: str = "v1",
    roles: Sequence[str] | str | None = None,
) -> dict[str, str]:
    """Compute server-to-server HARNESS_AUTH_MODE=trusted-bff HMAC-SHA256 headers."""
    if not isinstance(secret, str) or len(secret) == 0:
        raise ValueError("sign_trusted_bff_headers requires a non-empty secret.")

    built = build_trusted_bff_canonical_payload(
        actor=actor,
        method=method,
        pathname=pathname,
        tenant=tenant,
        timestamp=timestamp,
        key_id=key_id,
        signature_version=signature_version,
        roles=roles,
    )
    digest = hmac.new(
        secret.encode("utf-8"),
        built.canonical.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    headers: dict[str, str] = {
        "X-Fyra-Actor": built.actor,
        "X-Fyra-Tenant": built.tenant,
        "X-Fyra-Timestamp": built.timestamp,
        "X-Fyra-Signature": f"sha256={digest}",
    }
    if built.key_id:
        headers["X-Fyra-Key-Id"] = built.key_id
    if built.signature_version == "v2":
        headers["X-Fyra-Signature-Version"] = "v2"
    if built.normalized_roles:
        headers["X-Fyra-Roles"] = built.normalized_roles
    return headers


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * ((4 - len(encoded) % 4) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def sign_mcp_assertion(
    *,
    secret: str,
    tenant_id: str,
    actor_id: str,
    roles: Sequence[str] = (),
    app_id: str = "",
    session_id: str = "",
    iat: int | None = None,
    ttl_sec: int = 60,
    now_sec: int | None = None,
) -> str:
    """Sign an X-Fyra-MCP-Assertion token (`<base64url(JSON)>.<hex(HMAC-SHA256)>`)."""
    clean_secret = str(secret or "").strip()
    if len(clean_secret) < MCP_ASSERTION_MIN_SECRET_LEN:
        raise ValueError(f"sign_mcp_assertion requires a secret of length >= {MCP_ASSERTION_MIN_SECRET_LEN}.")
    clean_tenant = str(tenant_id or "").strip()
    clean_actor = str(actor_id or "").strip()
    if not clean_tenant or not clean_actor:
        raise ValueError("sign_mcp_assertion requires non-empty tenant_id and actor_id.")

    issued_at = iat if isinstance(iat, int) and iat > 0 else (now_sec if now_sec is not None else int(time.time()))
    effective_ttl = max(1, min(300, int(ttl_sec)))
    safe_roles = [str(r).strip() for r in roles if str(r).strip()][:16]

    payload = {
        "v": 1,
        "tenant_id": clean_tenant,
        "actor_id": clean_actor,
        "roles": safe_roles,
        "app_id": str(app_id or "").strip(),
        "session_id": str(session_id or "").strip(),
        "iat": issued_at,
        "exp": issued_at + effective_ttl,
    }
    raw_json = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    payload_b64 = _b64url_encode(raw_json)
    sig_hex = hmac.new(clean_secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{sig_hex}"


def verify_mcp_assertion(
    token: str,
    secret: str,
    *,
    now_sec: int | None = None,
    clock_skew_sec: int = MCP_ASSERTION_DEFAULT_CLOCK_SKEW_SEC,
) -> McpAssertionClaims:
    """Verify an incoming X-Fyra-MCP-Assertion token using constant-time HMAC comparison."""
    clean_secret = str(secret or "").strip()
    if len(clean_secret) < MCP_ASSERTION_MIN_SECRET_LEN:
        raise McpAssertionError("invalid_secret", "Secret must be at least 16 characters.")

    trimmed = str(token or "").strip()
    if not trimmed or len(trimmed) > MCP_ASSERTION_MAX_TOKEN_LEN:
        raise McpAssertionError("invalid_token_format", "Token is empty or exceeds max length.")

    parts = trimmed.split(".")
    if len(parts) != 2:
        raise McpAssertionError("invalid_token_format", "Expected <base64url>.<hex> format.")
    payload_b64, sig_hex = parts
    if not _BASE64URL_RE.match(payload_b64) or not _HEX64_RE.match(sig_hex):
        raise McpAssertionError("invalid_token_format", "Invalid base64url or hex signature.")

    expected_hex = hmac.new(clean_secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hex, sig_hex.lower()):
        raise McpAssertionError("invalid_signature", "X-Fyra-MCP-Assertion HMAC mismatch.")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise McpAssertionError("invalid_payload_json", f"Invalid JSON payload: {exc}") from exc

    if not isinstance(payload, Mapping):
        raise McpAssertionError("invalid_payload", "Payload must be a JSON object.")

    version = payload.get("v")
    tenant_id = str(payload.get("tenant_id") or "").strip()
    actor_id = str(payload.get("actor_id") or "").strip()
    iat = payload.get("iat")
    exp = payload.get("exp")
    if (
        version != 1
        or not tenant_id
        or not actor_id
        or not isinstance(iat, int)
        or isinstance(iat, bool)
        or not isinstance(exp, int)
        or isinstance(exp, bool)
    ):
        raise McpAssertionError("invalid_payload_claims", "Missing or invalid required claims.")

    now = now_sec if now_sec is not None else int(time.time())
    skew = max(0, int(clock_skew_sec))
    if now > exp + skew:
        raise McpAssertionError("assertion_expired", "X-Fyra-MCP-Assertion has expired.")
    if iat > now + skew:
        raise McpAssertionError("assertion_not_yet_valid", "X-Fyra-MCP-Assertion iat is in the future.")

    raw_roles = payload.get("roles")
    safe_roles = (
        tuple(str(r).strip() for r in raw_roles if str(r).strip())[:16]
        if isinstance(raw_roles, list)
        else ()
    )
    return McpAssertionClaims(
        v=1,
        tenant_id=tenant_id,
        actor_id=actor_id,
        roles=safe_roles,
        app_id=str(payload.get("app_id") or "").strip(),
        session_id=str(payload.get("session_id") or "").strip(),
        iat=iat,
        exp=exp,
    )
