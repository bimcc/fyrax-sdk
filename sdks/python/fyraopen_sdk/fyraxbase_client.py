"""Zero-dependency FyraBase backend helpers for embed-tickets, module sync & notifications."""

from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Mapping, Sequence

HttpTransport = Callable[[str, str, Mapping[str, str], bytes | None], tuple[int, bytes]]


class FyraHttpError(RuntimeError):
    """Raised on non-2xx HTTP responses from FyraBase control-plane endpoints."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(f"FyraBase HTTP {status}: {message}")
        self.status = status


def _default_transport(
    method: str,
    url: str,
    headers: Mapping[str, str],
    body: bytes | None,
) -> tuple[int, bytes]:
    req = urllib.request.Request(
        url,
        data=body,
        headers={"User-Agent": "fyraopen-python-sdk/1.0", **dict(headers)},
        method=method.upper(),
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return int(resp.status), resp.read()
    except urllib.error.HTTPError as exc:
        return int(exc.code), exc.read()


def _basic_auth_header(client_id: str, client_secret: str) -> str:
    raw = f"{client_id}:{client_secret}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


class EmbedTicketClient:
    """Verifies 30s single-use `fyra.mfe.v1` embed tickets via POST /api/v1/oauth2/embed-tickets:verify."""

    def __init__(
        self,
        *,
        base_url: str,
        client_id: str,
        client_secret: str,
        transport: HttpTransport | None = None,
    ) -> None:
        clean_base = str(base_url or "").strip().rstrip("/")
        if not clean_base.startswith(("http://", "https://")):
            raise ValueError("EmbedTicketClient requires an http(s) base_url.")
        if not str(client_id or "").strip() or not str(client_secret or "").strip():
            raise ValueError("EmbedTicketClient requires non-empty client_id and client_secret.")
        self._base_url = clean_base
        self._client_id = client_id.strip()
        self._client_secret = client_secret.strip()
        self._transport = transport or _default_transport

    def verify(self, ticket: str) -> dict[str, Any]:
        clean_ticket = str(ticket or "").strip()
        if not clean_ticket:
            raise ValueError("ticket must be a non-empty string.")
        status, raw = self._transport(
            "POST",
            f"{self._base_url}/api/v1/oauth2/embed-tickets:verify",
            {
                "Authorization": _basic_auth_header(self._client_id, self._client_secret),
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json.dumps({"ticket": clean_ticket}).encode("utf-8"),
        )
        data = json.loads(raw.decode("utf-8")) if raw else {}
        if status < 200 or status >= 300:
            msg = data.get("message") or data.get("error") or f"HTTP {status}"
            raise FyraHttpError(status, str(msg))
        return data


class IntegrationsClient:
    """Manages M2M `client_credentials` token caching for module sync & idempotent notifications."""

    DEFAULT_SCOPE = "integrations:write"

    def __init__(
        self,
        *,
        base_url: str,
        client_id: str,
        client_secret: str,
        transport: HttpTransport | None = None,
        now_fn: Callable[[], float] | None = None,
    ) -> None:
        clean_base = str(base_url or "").strip().rstrip("/")
        if not clean_base.startswith(("http://", "https://")):
            raise ValueError("IntegrationsClient requires an http(s) base_url.")
        if not str(client_id or "").strip() or not str(client_secret or "").strip():
            raise ValueError("IntegrationsClient requires non-empty client_id and client_secret.")
        self._base_url = clean_base
        self._client_id = client_id.strip()
        self._client_secret = client_secret.strip()
        self._transport = transport or _default_transport
        self._now = now_fn or time.time
        self._token_cache: dict[str, tuple[str, float]] = {}

    @classmethod
    def _normalize_scope(cls, scope: str | None) -> str:
        tokens = sorted({part for part in str(scope or "").split() if part})
        return " ".join(tokens) if tokens else cls.DEFAULT_SCOPE

    def get_client_credentials_token(self, scope: str = DEFAULT_SCOPE) -> str:
        norm_scope = self._normalize_scope(scope)
        now = self._now()
        cached = self._token_cache.get(norm_scope)
        if cached and (cached[1] - 30.0) > now:
            return cached[0]
        form = urllib.parse.urlencode(
            {"grant_type": "client_credentials", "scope": norm_scope}
        ).encode("utf-8")
        status, raw = self._transport(
            "POST",
            f"{self._base_url}/api/v1/oauth2/token",
            {
                "Authorization": _basic_auth_header(self._client_id, self._client_secret),
                "Content-Type": "application/x-www-form-urlencoded",
                "Accept": "application/json",
            },
            form,
        )
        data = json.loads(raw.decode("utf-8")) if raw else {}
        if status < 200 or status >= 300 or not data.get("access_token"):
            raise FyraHttpError(status, str(data.get("message") or data.get("error") or "token exchange failed"))
        token = str(data["access_token"])
        expires_in = int(data.get("expires_in") or 1800)
        self._token_cache[norm_scope] = (token, now + max(60, expires_in))
        return token

    def sync_modules(self, modules: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
        token = self.get_client_credentials_token()
        status, raw = self._transport(
            "PUT",
            f"{self._base_url}/api/v1/integrations/modules",
            {
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json.dumps({"modules": [dict(m) for m in modules]}).encode("utf-8"),
        )
        data = json.loads(raw.decode("utf-8")) if raw else {}
        if status < 200 or status >= 300:
            raise FyraHttpError(status, str(data.get("message") or data.get("error") or "sync modules failed"))
        return data

    def push_notification(self, notification: Mapping[str, Any]) -> dict[str, Any]:
        external_id = str(notification.get("externalId") or "").strip()
        title = str(notification.get("title") or "").strip()
        if not external_id:
            raise ValueError("push_notification requires a non-empty externalId for idempotency.")
        if not title:
            raise ValueError("push_notification requires a non-empty title.")
        token = self.get_client_credentials_token()
        status, raw = self._transport(
            "POST",
            f"{self._base_url}/api/v1/integrations/notifications",
            {
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json.dumps(dict(notification)).encode("utf-8"),
        )
        data = json.loads(raw.decode("utf-8")) if raw else {}
        if status < 200 or status >= 300:
            raise FyraHttpError(status, str(data.get("message") or data.get("error") or "push notification failed"))
        return data
