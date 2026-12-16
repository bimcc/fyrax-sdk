"""Zero-dependency RS256 JWKS JWT verifier for FyraBase OIDC access tokens (Python 3.11+ stdlib only).

Security invariants:
- Strictly enforces ``alg == "RS256"`` (rejects ``none``, ``HS256``, and algorithm confusion).
- Strictly enforces ``token_use == "access_token"`` by default (rejects ``id_token`` on API routes).
- Verifies RSA PKCS#1 v1.5 SHA-256 signatures using RFC 8017 full-length constant-time DigestInfo comparison.
- Validates ``exp``, ``nbf``, ``iat`` (bounded skew), ``iss``, ``aud``, ``tenant_id``, and ``sub``.
- Caches JWKS with TTL and enforces unknown-``kid`` refresh cooldown to prevent JWKS DoS amplification.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable, Mapping, Sequence

# RFC 8017 Section 9.2 DigestInfo DER prefix for SHA-256
_SHA256_DIGEST_INFO_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")


class JwtVerificationError(ValueError):
    """Raised when RS256 JWT verification fails."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code


@dataclass(frozen=True)
class _RsaPublicKey:
    kid: str
    n: int
    e: int
    k_bytes: int


def _b64url_decode(encoded: str) -> bytes:
    cleaned = str(encoded or "").strip()
    if not cleaned:
        raise JwtVerificationError("invalid_token", "Empty base64url segment.")
    padding = "=" * ((4 - len(cleaned) % 4) % 4)
    try:
        return base64.urlsafe_b64decode((cleaned + padding).encode("ascii"))
    except Exception as exc:
        raise JwtVerificationError("invalid_token", f"Malformed base64url segment: {exc}") from exc


def _parse_rsa_jwk(jwk: Mapping[str, Any]) -> _RsaPublicKey | None:
    if str(jwk.get("kty") or "").strip() != "RSA":
        return None
    use = str(jwk.get("use") or "").strip()
    if use and use != "sig":
        return None
    alg = str(jwk.get("alg") or "").strip()
    if alg and alg != "RS256":
        return None
    kid = str(jwk.get("kid") or "").strip()
    n_b64 = str(jwk.get("n") or "").strip()
    e_b64 = str(jwk.get("e") or "").strip()
    if not kid or not n_b64 or not e_b64:
        return None
    try:
        n_bytes = _b64url_decode(n_b64)
        e_bytes = _b64url_decode(e_b64)
    except JwtVerificationError:
        return None
    n = int.from_bytes(n_bytes, "big")
    e = int.from_bytes(e_bytes, "big")
    if n.bit_length() < 1024 or e < 3 or (e & 1) == 0:
        return None
    k_bytes = (n.bit_length() + 7) // 8
    return _RsaPublicKey(kid=kid, n=n, e=e, k_bytes=k_bytes)


def verify_rs256_signature(signing_input: bytes, signature: bytes, n: int, e: int) -> bool:
    """Verify an RSASSA-PKCS1-v1_5 SHA-256 signature per RFC 8017 Section 8.2.2."""
    k = (n.bit_length() + 7) // 8
    if n.bit_length() < 1024 or e < 3 or (e & 1) == 0:
        return False
    if len(signature) != k:
        return False
    s = int.from_bytes(signature, "big")
    if s >= n:
        return False
    m = pow(s, e, n)
    em = m.to_bytes(k, "big")

    digest_info = _SHA256_DIGEST_INFO_PREFIX + hashlib.sha256(signing_input).digest()
    ps_len = k - len(digest_info) - 3
    if ps_len < 8:
        return False
    expected_em = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + digest_info
    return hmac.compare_digest(em, expected_em)


class JwtJwksVerifier:
    """Zero-dependency RS256 JWKS verifier for FyraBase OIDC access tokens."""

    def __init__(
        self,
        *,
        jwks_url: str,
        issuer: str | None = None,
        audience: str | None = None,
        expected_tenant_id: str | None = None,
        allowed_token_uses: Sequence[str] = ("access_token",),
        clock_skew_sec: int = 30,
        cache_ttl_sec: int = 300,
        unknown_kid_cooldown_sec: int = 30,
        timeout_sec: float = 10.0,
        http_get: Callable[[str], tuple[int, bytes]] | None = None,
        now_provider: Callable[[], int] | None = None,
    ) -> None:
        clean_url = str(jwks_url or "").strip()
        if not clean_url.startswith(("http://", "https://")):
            raise ValueError("JwtJwksVerifier requires a valid http(s) jwks_url.")
        self._jwks_url = clean_url
        self._issuer = str(issuer).strip().rstrip("/") if issuer and str(issuer).strip() else None
        self._audience = str(audience).strip() if audience and str(audience).strip() else None
        self._expected_tenant_id = (
            str(expected_tenant_id).strip() if expected_tenant_id and str(expected_tenant_id).strip() else None
        )
        self._allowed_token_uses = tuple(str(u).strip() for u in allowed_token_uses if str(u).strip())
        self._clock_skew_sec = max(0, int(clock_skew_sec))
        self._cache_ttl_sec = max(1, int(cache_ttl_sec))
        self._unknown_kid_cooldown_sec = max(0, int(unknown_kid_cooldown_sec))
        self._timeout_sec = float(timeout_sec)
        self._http_get = http_get or self._default_http_get
        self._now_provider = now_provider or (lambda: int(time.time()))

        self._keys: dict[str, _RsaPublicKey] = {}
        self._fetched_at: int = 0
        self._last_refresh_attempt: int = 0

    def verify(self, raw_token: str, *, tenant_id_override: str | None = None) -> dict[str, Any]:
        """Verify an RS256 JWT locally against cached JWKS and return validated claims."""
        trimmed = str(raw_token or "").strip()
        parts = trimmed.split(".")
        if len(parts) != 3 or not parts[0] or not parts[1] or not parts[2]:
            raise JwtVerificationError("invalid_token", "JWT must contain three non-empty base64url segments.")
        header_b64, payload_b64, sig_b64 = parts

        try:
            header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        except JwtVerificationError:
            raise
        except Exception as exc:
            raise JwtVerificationError("invalid_token", f"Malformed JWT header: {exc}") from exc

        if not isinstance(header, Mapping):
            raise JwtVerificationError("invalid_token", "JWT header must be a JSON object.")

        alg = str(header.get("alg") or "").strip()
        if alg != "RS256":
            raise JwtVerificationError("invalid_algorithm", f"Unsupported JWT alg {alg!r}; only RS256 is accepted.")

        kid = str(header.get("kid") or "").strip()
        if not kid:
            raise JwtVerificationError("unknown_kid", "JWT header missing kid.")

        pub_key = self._resolve_key(kid)
        sig_bytes = _b64url_decode(sig_b64)
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        if not verify_rs256_signature(signing_input, sig_bytes, pub_key.n, pub_key.e):
            raise JwtVerificationError("invalid_signature", "RSA RS256 signature verification failed.")

        try:
            claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        except JwtVerificationError:
            raise
        except Exception as exc:
            raise JwtVerificationError("invalid_token", f"Malformed JWT payload: {exc}") from exc

        if not isinstance(claims, dict):
            raise JwtVerificationError("invalid_token", "JWT payload must be a JSON object.")

        now = int(self._now_provider())
        exp = claims.get("exp")
        if not isinstance(exp, int) or isinstance(exp, bool) or exp <= 0 or (now - self._clock_skew_sec) >= exp:
            raise JwtVerificationError("token_expired", "JWT exp claim is missing or expired.")

        nbf = claims.get("nbf")
        if nbf is not None:
            if not isinstance(nbf, int) or isinstance(nbf, bool) or (now + self._clock_skew_sec) < nbf:
                raise JwtVerificationError("token_not_yet_valid", "JWT nbf claim is in the future.")

        iat = claims.get("iat")
        if iat is not None:
            if not isinstance(iat, int) or isinstance(iat, bool) or iat > (now + self._clock_skew_sec):
                raise JwtVerificationError("token_not_yet_valid", "JWT iat claim is in the future.")

        token_use = str(claims.get("token_use") or "").strip()
        if token_use == "id_token":
            raise JwtVerificationError("invalid_token_use", "OIDC id_token is forbidden on API routes.")
        if self._allowed_token_uses and token_use not in self._allowed_token_uses:
            raise JwtVerificationError("invalid_token_use", f"token_use {token_use!r} is not permitted.")

        if self._issuer is not None:
            iss = str(claims.get("iss") or "").strip().rstrip("/")
            if iss != self._issuer:
                raise JwtVerificationError("invalid_issuer", "JWT iss claim mismatch.")

        if self._audience is not None:
            aud = claims.get("aud")
            aud_matched = (
                aud == self._audience
                if isinstance(aud, str)
                else isinstance(aud, list) and self._audience in aud
            )
            if not aud_matched:
                raise JwtVerificationError("invalid_audience", "JWT aud claim mismatch.")

        required_tenant = (
            str(tenant_id_override).strip()
            if tenant_id_override is not None and str(tenant_id_override).strip()
            else self._expected_tenant_id
        )
        if required_tenant is not None:
            claim_tenant = str(claims.get("tenant_id") or "").strip()
            if claim_tenant != required_tenant:
                raise JwtVerificationError("tenant_mismatch", "JWT tenant_id does not match expected tenant.")

        sub = str(claims.get("sub") or "").strip()
        if not sub:
            raise JwtVerificationError("invalid_token", "JWT sub claim is required.")

        return claims

    def refresh(self) -> None:
        """Fetch and update the local JWKS key cache."""
        status, body = self._http_get(self._jwks_url)
        if status != 200:
            raise JwtVerificationError("jwks_fetch_failed", f"JWKS endpoint returned HTTP {status}.")
        try:
            decoded = json.loads(body.decode("utf-8"))
        except Exception as exc:
            raise JwtVerificationError("jwks_invalid", f"Invalid JWKS JSON: {exc}") from exc
        if not isinstance(decoded, Mapping) or not isinstance(decoded.get("keys"), list):
            raise JwtVerificationError("jwks_invalid", "JWKS response missing keys array.")
        next_keys: dict[str, _RsaPublicKey] = {}
        for item in decoded["keys"]:
            if not isinstance(item, Mapping):
                continue
            parsed = _parse_rsa_jwk(item)
            if parsed is not None:
                next_keys[parsed.kid] = parsed
        self._keys = next_keys
        self._fetched_at = int(self._now_provider())

    def _resolve_key(self, kid: str) -> _RsaPublicKey:
        now = int(self._now_provider())
        fresh = bool(self._keys) and (now - self._fetched_at) < self._cache_ttl_sec
        if fresh and kid in self._keys:
            return self._keys[kid]

        if (
            fresh
            and self._last_refresh_attempt > 0
            and (now - self._last_refresh_attempt) < self._unknown_kid_cooldown_sec
        ):
            raise JwtVerificationError(
                "unknown_kid",
                f"Key {kid!r} not found in JWKS (refresh cooldown active).",
            )

        self._last_refresh_attempt = now
        self.refresh()
        if kid not in self._keys:
            raise JwtVerificationError("unknown_kid", f"Key {kid!r} not found in JWKS.")
        return self._keys[kid]

    def _default_http_get(self, url: str) -> tuple[int, bytes]:
        req = urllib.request.Request(
            url,
            method="GET",
            headers={"Accept": "application/json", "User-Agent": "fyraopen-python-sdk/1.1"},
        )
        try:
            with urllib.request.urlopen(req, timeout=self._timeout_sec) as resp:
                return int(resp.status), resp.read()
        except urllib.error.HTTPError as err:
            return int(err.code), err.read()
