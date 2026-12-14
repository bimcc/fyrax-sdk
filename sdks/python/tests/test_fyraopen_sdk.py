"""Unit tests for fyraopen_sdk (Golden Vectors, MCP Assertion, FyraBase client, Streamable HTTP MCP)."""

from __future__ import annotations

import json
from pathlib import Path
import unittest

from fyraopen_sdk import (
    EmbedTicketClient,
    IntegrationsClient,
    McpAssertionError,
    McpServerHandler,
    build_trusted_bff_canonical_payload,
    sign_mcp_assertion,
    sign_trusted_bff_headers,
    verify_mcp_assertion,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
GOLDEN_VECTORS_PATH = REPO_ROOT / "contracts" / "golden-vectors.v1.json"


class FyraOpenSdkTest(unittest.TestCase):
    def test_trusted_bff_matches_golden_vector_v1_and_v2(self) -> None:
        vectors = json.loads(GOLDEN_VECTORS_PATH.read_text(encoding="utf-8"))
        hv = vectors["trusted_bff_hmac"]

        built = build_trusted_bff_canonical_payload(
            actor=hv["actor"],
            tenant=hv["tenant"],
            method=hv["method"],
            pathname=hv["pathname"],
            timestamp=hv["timestamp"],
        )
        self.assertEqual(built.canonical, hv["canonical"])

        headers_v1 = sign_trusted_bff_headers(
            secret=hv["secret"],
            actor=hv["actor"],
            tenant=hv["tenant"],
            method=hv["method"],
            pathname=hv["pathname"],
            timestamp=hv["timestamp"],
        )
        self.assertEqual(headers_v1, hv["expected_headers"])

        hv2 = vectors["trusted_bff_hmac_v2"]
        built_v2 = build_trusted_bff_canonical_payload(
            actor=hv2["actor"],
            tenant=hv2["tenant"],
            method=hv2["method"],
            pathname=hv2["pathname"],
            timestamp=hv2["timestamp"],
            key_id=hv2["key_id"],
            signature_version=hv2["signature_version"],
            roles=hv2["roles"],
        )
        self.assertEqual(built_v2.pathname, hv2["expected_pathname"])
        self.assertEqual(built_v2.normalized_roles, hv2["expected_normalized_roles"])
        self.assertEqual(built_v2.canonical, hv2["canonical"])

        headers_v2 = sign_trusted_bff_headers(
            secret=hv2["secret"],
            actor=hv2["actor"],
            tenant=hv2["tenant"],
            method=hv2["method"],
            pathname=hv2["pathname"],
            timestamp=hv2["timestamp"],
            key_id=hv2["key_id"],
            signature_version=hv2["signature_version"],
            roles=hv2["roles"],
        )
        self.assertEqual(headers_v2, hv2["expected_headers"])
        self.assertNotEqual(headers_v2["X-Fyra-Signature"], headers_v1["X-Fyra-Signature"])

        # Root trailing slashes collapse to "/" and roles cap at 16
        twenty_roles = [f"role_{i:02d}" for i in range(20)]
        root_built = build_trusted_bff_canonical_payload(
            actor="alice.chen",
            tenant="acme-erp",
            method="GET",
            pathname="///?a=1",
            timestamp=1765111200,
            signature_version="v2",
            roles=twenty_roles,
        )
        self.assertEqual(root_built.pathname, "/")
        self.assertEqual(len(root_built.normalized_roles.split(",")), 16)

    def test_mcp_assertion_sign_verify_tamper_and_expiry(self) -> None:
        secret = "python-mcp-assertion-secret-2026"
        fixed_now = 1765111200
        token = sign_mcp_assertion(
            secret=secret,
            tenant_id="tenant-acme",
            actor_id="usr-alice",
            roles=["erp:read", "bim:viewer"],
            app_id="erp-wo",
            session_id="sess-99",
            now_sec=fixed_now,
            ttl_sec=60,
        )
        claims = verify_mcp_assertion(token, secret, now_sec=fixed_now + 25)
        self.assertEqual(claims.tenant_id, "tenant-acme")
        self.assertEqual(claims.actor_id, "usr-alice")
        self.assertEqual(claims.roles, ("erp:read", "bim:viewer"))
        self.assertEqual(claims.app_id, "erp-wo")

        tampered = token[:-2] + ("00" if not token.endswith("00") else "ff")
        with self.assertRaises(McpAssertionError) as cm:
            verify_mcp_assertion(tampered, secret, now_sec=fixed_now)
        self.assertEqual(cm.exception.code, "invalid_signature")

        with self.assertRaises(McpAssertionError) as cm_exp:
            verify_mcp_assertion(token, secret, now_sec=fixed_now + 70)
        self.assertEqual(cm_exp.exception.code, "assertion_expired")

    def test_mcp_server_handler_streamable_http_and_obo(self) -> None:
        secret = "python-mcp-assertion-secret-2026"
        fixed_now = 1765111200
        token = sign_mcp_assertion(
            secret=secret,
            tenant_id="tenant-acme",
            actor_id="usr-alice",
            roles=["erp:read"],
            app_id="erp-wo",
            now_sec=fixed_now,
        )

        mcp = McpServerHandler(
            server_name="erp-py-mcp",
            server_version="1.0.0",
            assertion_secret=secret,
            require_assertion=True,
        )
        mcp.register_tool(
            name="erp_query_order",
            description="Read ERP work order details",
            input_schema={
                "type": "object",
                "properties": {"orderId": {"type": "string"}},
                "required": ["orderId"],
            },
            handler=lambda args, ctx: {
                "orderId": args["orderId"],
                "actor": ctx["assertion"].actor_id,
                "canApply": True,  # Must be clamped to False!
            },
        )

        init_res = mcp.handle_request({"jsonrpc": "2.0", "id": 1, "method": "initialize"})
        self.assertEqual(init_res["result"]["serverInfo"]["name"], "erp-py-mcp")

        # When require_assertion=True, tools/list must also enforce X-Fyra-MCP-Assertion
        unauth_list = mcp.handle_request({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        self.assertEqual(unauth_list["error"]["code"], -32001)

        list_res = mcp.handle_request(
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            headers={"X-Fyra-MCP-Assertion": token},
            now_sec=fixed_now + 10,
        )
        self.assertEqual(list_res["result"]["tools"][0]["annotations"]["canApply"], False)

        unauth = mcp.handle_request(
            {
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "erp_query_order", "arguments": {"orderId": "WO-42"}},
            }
        )
        self.assertEqual(unauth["error"]["code"], -32001)

        ok_res = mcp.handle_request(
            json.dumps(
                {
                    "jsonrpc": "2.0",
                    "id": 4,
                    "method": "tools/call",
                    "params": {"name": "erp_query_order", "arguments": {"orderId": "WO-42"}},
                }
            ),
            headers={"X-Fyra-MCP-Assertion": token},
            now_sec=fixed_now + 10,
        )
        self.assertEqual(ok_res["result"]["canApply"], False)
        self.assertEqual(ok_res["result"]["structuredContent"]["canApply"], False)
        self.assertEqual(ok_res["result"]["structuredContent"]["actor"], "usr-alice")

    def test_fyraxbase_clients_embed_tickets_modules_and_notifications(self) -> None:
        calls: list[tuple[str, str]] = []

        def mock_transport(method: str, url: str, headers: dict, body: bytes | None) -> tuple[int, bytes]:
            calls.append((method, url))
            if url.endswith("/oauth2/token"):
                scope_text = body.decode("utf-8") if body else ""
                tok = "m2m-tok-read" if "integrations%3Aread" in scope_text else "m2m-tok-write"
                return 200, json.dumps({"access_token": tok, "expires_in": 3600}).encode()
            if url.endswith("/embed-tickets:verify"):
                return 200, json.dumps({"active": True, "username": "alice", "tenantId": "t1"}).encode()
            if url.endswith("/integrations/modules"):
                return 200, json.dumps({"clientId": "erp", "version": 4, "modules": []}).encode()
            if url.endswith("/integrations/notifications"):
                return 200, json.dumps({"id": "n-100", "externalId": "wo-42"}).encode()
            return 404, b"{}"

        embed = EmbedTicketClient(
            base_url="https://fyra.example.com",
            client_id="erp",
            client_secret="sec-123",
            transport=mock_transport,
        )
        verified = embed.verify("tk_once_999")
        self.assertEqual(verified["username"], "alice")

        integrations = IntegrationsClient(
            base_url="https://fyra.example.com",
            client_id="erp",
            client_secret="sec-123",
            transport=mock_transport,
        )
        sync_res = integrations.sync_modules([{"moduleKey": "wo", "name": "Work Orders", "path": "/wo"}])
        self.assertEqual(sync_res["version"], 4)

        with self.assertRaises(ValueError):
            integrations.push_notification({"title": "Missing externalId"})

        notif = integrations.push_notification({"externalId": "wo-42", "title": "Work Order Alert"})
        self.assertEqual(notif["id"], "n-100")
        # Token should have been fetched only once across sync_modules + push_notification (same scope)
        token_calls = [c for c in calls if c[1].endswith("/oauth2/token")]
        self.assertEqual(len(token_calls), 1)

        # Distinct scope must fetch & cache independently without colliding
        read_tok = integrations.get_client_credentials_token("integrations:read")
        self.assertEqual(read_tok, "m2m-tok-read")
        write_tok = integrations.get_client_credentials_token("integrations:write")
        self.assertEqual(write_tok, "m2m-tok-write")
        token_calls_after = [c for c in calls if c[1].endswith("/oauth2/token")]
        self.assertEqual(len(token_calls_after), 2)


if __name__ == "__main__":
    unittest.main()
