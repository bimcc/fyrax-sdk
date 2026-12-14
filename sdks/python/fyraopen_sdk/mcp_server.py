"""Zero-dependency Streamable HTTP MCP JSON-RPC 2.0 handler with canApply=false & OBO assertion."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Callable, Mapping

from .trusted_bff import MCP_ASSERTION_MIN_SECRET_LEN, McpAssertionClaims, McpAssertionError, verify_mcp_assertion

_TOOL_NAME_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$")


@dataclass(frozen=True)
class _RegisteredTool:
    name: str
    description: str
    mode: str
    input_schema: dict[str, Any]
    handler: Callable[[dict[str, Any], dict[str, Any]], Any]


class McpServerHandler:
    """Framework-agnostic Streamable HTTP MCP JSON-RPC 2.0 handler (FastAPI/Flask/Django/WSGI/ASGI)."""

    PROTOCOL_VERSION = "2025-03-26"

    def __init__(
        self,
        *,
        server_name: str = "fyra-python-mcp",
        server_version: str = "1.0.0",
        assertion_secret: str | None = None,
        require_assertion: bool = False,
    ) -> None:
        self.server_name = server_name.strip() or "fyra-python-mcp"
        self.server_version = server_version.strip() or "1.0.0"
        clean_secret = str(assertion_secret or "").strip()
        if require_assertion and len(clean_secret) < MCP_ASSERTION_MIN_SECRET_LEN:
            raise ValueError("require_assertion=True requires an assertion_secret of at least 16 characters.")
        self._assertion_secret = clean_secret or None
        self._require_assertion = bool(require_assertion)
        self._tools: dict[str, _RegisteredTool] = {}

    def register_tool(
        self,
        *,
        name: str,
        description: str,
        input_schema: dict[str, Any],
        handler: Callable[[dict[str, Any], dict[str, Any]], Any],
        mode: str = "read_only",
    ) -> "McpServerHandler":
        clean_name = str(name or "").strip()
        if not _TOOL_NAME_RE.match(clean_name):
            raise ValueError(f"Invalid MCP tool name {name!r}.")
        if mode not in ("read_only", "governed_proposal"):
            raise ValueError(f"Forbidden tool mode {mode!r}; only 'read_only' and 'governed_proposal' are allowed.")
        self._tools[clean_name] = _RegisteredTool(
            name=clean_name,
            description=str(description or "").strip(),
            mode=mode,
            input_schema=dict(input_schema),
            handler=handler,
        )
        return self

    def handle_request(
        self,
        raw_body: str | bytes | Mapping[str, Any],
        *,
        headers: Mapping[str, str] | None = None,
        now_sec: int | None = None,
    ) -> dict[str, Any]:
        """Dispatch a JSON-RPC 2.0 MCP request (`initialize`, `tools/list`, `tools/call`)."""
        if isinstance(raw_body, (bytes, bytearray)):
            raw_body = raw_body.decode("utf-8")
        if isinstance(raw_body, str):
            try:
                req = json.loads(raw_body)
            except json.JSONDecodeError:
                return self._error(None, -32700, "Parse error: invalid JSON.")
        else:
            req = raw_body

        if not isinstance(req, Mapping) or req.get("jsonrpc") != "2.0" or not isinstance(req.get("method"), str):
            return self._error(None, -32600, "Invalid JSON-RPC 2.0 request.")

        req_id = req.get("id")
        method = req["method"]
        params = req.get("params") if isinstance(req.get("params"), Mapping) else {}

        if method == "initialize":
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": self.PROTOCOL_VERSION,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {
                        "name": self.server_name,
                        "version": self.server_version,
                    },
                },
            }

        if method == "notifications/initialized":
            return {"jsonrpc": "2.0", "id": req_id, "result": {"ok": True}}

        if method == "tools/list":
            assertion_err = self._check_assertion(req_id, headers, now_sec)[1]
            if assertion_err is not None:
                return assertion_err
            tools_out = [
                {
                    "name": t.name,
                    "description": t.description,
                    "inputSchema": t.input_schema,
                    "annotations": {
                        "readOnlyHint": t.mode == "read_only",
                        "destructiveHint": False,
                        "canApply": False,
                        "sandboxOnly": True,
                    },
                }
                for t in self._tools.values()
            ]
            return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": tools_out}}

        if method == "tools/call":
            assertion, assertion_err = self._check_assertion(req_id, headers, now_sec)
            if assertion_err is not None:
                return assertion_err

            tool_name = str(params.get("name") or "").strip()
            tool = self._tools.get(tool_name)
            if tool is None:
                return self._error(req_id, -32602, f"Unknown tool {tool_name!r}.")

            arguments = dict(params.get("arguments")) if isinstance(params.get("arguments"), Mapping) else {}
            context = {
                "tool": tool.name,
                "mode": tool.mode,
                "canApply": False,
                "assertion": assertion,
            }
            try:
                output = tool.handler(arguments, context)
                if isinstance(output, dict):
                    structured = {**output, "canApply": False, "sandboxOnly": True}
                    text = json.dumps(structured, ensure_ascii=False)
                elif isinstance(output, str):
                    structured = {"value": output, "canApply": False, "sandboxOnly": True}
                    text = output
                else:
                    structured = {"value": output, "canApply": False, "sandboxOnly": True}
                    text = json.dumps(structured, ensure_ascii=False)
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": text}],
                        "structuredContent": structured,
                        "canApply": False,
                        "sandboxOnly": True,
                        "isError": False,
                    },
                }
            except Exception as exc:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": str(exc)}],
                        "canApply": False,
                        "sandboxOnly": True,
                        "isError": True,
                    },
                }

        return self._error(req_id, -32601, f"Method {method!r} not found.")

    def _check_assertion(
        self,
        req_id: Any,
        headers: Mapping[str, str] | None,
        now_sec: int | None,
    ) -> tuple[McpAssertionClaims | None, dict[str, Any] | None]:
        raw_assertion = self._read_header(headers, "X-Fyra-MCP-Assertion")
        if self._assertion_secret is not None and (raw_assertion or self._require_assertion):
            if not raw_assertion:
                return None, self._error(req_id, -32001, "missing_mcp_assertion: X-Fyra-MCP-Assertion header required.")
            try:
                claims = verify_mcp_assertion(raw_assertion, self._assertion_secret, now_sec=now_sec)
                return claims, None
            except McpAssertionError as exc:
                return None, self._error(req_id, -32001, str(exc))
        return None, None

    @staticmethod
    def _read_header(headers: Mapping[str, str] | None, target: str) -> str:
        if not headers:
            return ""
        lower = target.lower()
        for k, v in headers.items():
            if str(k).strip().lower() == lower:
                return str(v).strip()
        return ""

    @staticmethod
    def _error(req_id: Any, code: int, message: str) -> dict[str, Any]:
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": code, "message": message},
        }
