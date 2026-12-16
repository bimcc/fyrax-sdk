"""Unit tests for fyraopen_sdk (Golden Vectors, MCP Assertion, FyraBase client, Streamable HTTP MCP)."""

from __future__ import annotations

import json
from pathlib import Path
import unittest

from fyraopen_sdk import (
    EmbedTicketClient,
    IntegrationsClient,
    JwtJwksVerifier,
    JwtVerificationError,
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

        # Default require_assertion=True is fail-closed: missing secret raises ValueError
        with self.assertRaises(ValueError):
            McpServerHandler(server_name="unconfigured-mcp")

        mcp = McpServerHandler(
            server_name="erp-py-mcp",
            server_version="1.0.0",
            assertion_secret=secret,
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

    def test_jwt_jwks_verifier_rs256_security_guards_and_cooldown(self) -> None:
        import base64
        import hashlib
        import secrets

        def is_probable_prime(n: int) -> bool:
            if n < 2:
                return False
            for small in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37):
                if n == small:
                    return True
                if n % small == 0:
                    return False
            d = n - 1
            s = 0
            while d % 2 == 0:
                d //= 2
                s += 1
            for a in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29):
                x = pow(a, d, n)
                if x == 1 or x == n - 1:
                    continue
                for _ in range(s - 1):
                    x = pow(x, 2, n)
                    if x == n - 1:
                        break
                else:
                    return False
            return True

        def gen_prime(bits: int) -> int:
            while True:
                cand = secrets.randbits(bits) | (3 << (bits - 2)) | 1
                if is_probable_prime(cand):
                    return cand

        e = 65537
        while True:
            p = gen_prime(512)
            q = gen_prime(512)
            if p != q and (p - 1) % e != 0 and (q - 1) % e != 0:
                break
        n = p * q
        phi = (p - 1) * (q - 1)
        d = pow(e, -1, phi)
        k = (n.bit_length() + 7) // 8

        def b64u(raw: bytes) -> str:
            return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")

        def sign_rs256(header: dict, payload: dict) -> str:
            h = b64u(json.dumps(header, separators=(",", ":")).encode("utf-8"))
            p_b64 = b64u(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
            digest_info = bytes.fromhex("3031300d060960864801650304020105000420") + hashlib.sha256(
                f"{h}.{p_b64}".encode("ascii")
            ).digest()
            em = b"\x00\x01" + (b"\xff" * (k - len(digest_info) - 3)) + b"\x00" + digest_info
            sig_int = pow(int.from_bytes(em, "big"), d, n)
            return f"{h}.{p_b64}.{b64u(sig_int.to_bytes(k, 'big'))}"

        jwk = {
            "kty": "RSA",
            "use": "sig",
            "alg": "RS256",
            "kid": "py-rsa-1",
            "n": b64u(n.to_bytes(k, "big")),
            "e": b64u(e.to_bytes((e.bit_length() + 7) // 8, "big")),
        }
        fixed_now = 1765111200
        fetch_count = 0

        def mock_http_get(_url: str) -> tuple[int, bytes]:
            nonlocal fetch_count
            fetch_count += 1
            return 200, json.dumps({"keys": [jwk]}).encode("utf-8")

        verifier = JwtJwksVerifier(
            jwks_url="https://fyrax.example.com/.well-known/jwks.json",
            issuer="https://fyrax.example.com",
            audience="erp-py",
            expected_tenant_id="t-acme",
            http_get=mock_http_get,
            now_provider=lambda: fixed_now,
        )

        # 1. Valid RS256 access_token
        valid_tok = sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "py-rsa-1"},
            {
                "iss": "https://fyrax.example.com",
                "sub": "u-alice",
                "aud": "erp-py",
                "token_use": "access_token",
                "tenant_id": "t-acme",
                "iat": fixed_now - 10,
                "nbf": fixed_now - 10,
                "exp": fixed_now + 300,
            },
        )
        claims = verifier.verify(valid_tok)
        self.assertEqual(claims["sub"], "u-alice")
        self.assertEqual(fetch_count, 1)

        # 2. Unknown kid honors cooldown without refetching JWKS
        unknown_kid_tok = sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "unknown-99"},
            {
                "iss": "https://fyrax.example.com",
                "sub": "u-alice",
                "aud": "erp-py",
                "token_use": "access_token",
                "tenant_id": "t-acme",
                "exp": fixed_now + 300,
            },
        )
        with self.assertRaises(JwtVerificationError) as cm_kid:
            verifier.verify(unknown_kid_tok)
        self.assertEqual(cm_kid.exception.code, "unknown_kid")
        self.assertEqual(fetch_count, 1)

        # 3. Reject alg: none
        none_tok = (
            b64u(json.dumps({"alg": "none", "kid": "py-rsa-1"}).encode())
            + "."
            + b64u(json.dumps({"iss": "https://fyrax.example.com", "sub": "u-alice", "exp": fixed_now + 300}).encode())
            + ".sig"
        )
        with self.assertRaises(JwtVerificationError) as cm_alg:
            verifier.verify(none_tok)
        self.assertEqual(cm_alg.exception.code, "invalid_algorithm")

        # 4. Reject id_token
        id_tok = sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "py-rsa-1"},
            {
                "iss": "https://fyrax.example.com",
                "sub": "u-alice",
                "aud": "erp-py",
                "token_use": "id_token",
                "tenant_id": "t-acme",
                "exp": fixed_now + 300,
            },
        )
        with self.assertRaises(JwtVerificationError) as cm_use:
            verifier.verify(id_tok)
        self.assertEqual(cm_use.exception.code, "invalid_token_use")

        # 5. Reject tampered payload
        t_parts = valid_tok.split(".")
        tampered_payload = b64u(
            json.dumps(
                {
                    "iss": "https://fyrax.example.com",
                    "sub": "u-admin",
                    "aud": "erp-py",
                    "token_use": "access_token",
                    "tenant_id": "t-acme",
                    "exp": fixed_now + 300,
                }
            ).encode()
        )
        with self.assertRaises(JwtVerificationError) as cm_sig:
            verifier.verify(f"{t_parts[0]}.{tampered_payload}.{t_parts[2]}")
        self.assertEqual(cm_sig.exception.code, "invalid_signature")

        # 6. Reject expired
        expired_tok = sign_rs256(
            {"alg": "RS256", "typ": "JWT", "kid": "py-rsa-1"},
            {
                "iss": "https://fyrax.example.com",
                "sub": "u-alice",
                "aud": "erp-py",
                "token_use": "access_token",
                "tenant_id": "t-acme",
                "exp": fixed_now - 60,
            },
        )
        with self.assertRaises(JwtVerificationError) as cm_exp:
            verifier.verify(expired_tok)
        self.assertEqual(cm_exp.exception.code, "token_expired")

        # 7. Reject tenant mismatch
        with self.assertRaises(JwtVerificationError) as cm_tenant:
            verifier.verify(valid_tok, tenant_id_override="t-other")
        self.assertEqual(cm_tenant.exception.code, "tenant_mismatch")


if __name__ == "__main__":
    unittest.main()
