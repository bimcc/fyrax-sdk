# FyraX Python Backend SDK (`fyraopen-sdk`)

Zero-dependency Python 3.11+ backend SDK (`fyraopen_sdk`) for integrating Python services (FastAPI, Django, Flask) with **FyraBase** and **FyraHarness Server Mode**.

## Installation

```bash
pip install -e ./sdks/python
# Or install directly from public git:
pip install "git+https://github.com/bimcc/fyrax-sdk.git#subdirectory=sdks/python"
```

## Modules

- `fyraopen_sdk.jwt_verifier`: `JwtJwksVerifier` — zero-dependency RS256 JWKS verifier (rejects `alg: none` & `id_token`, validates `exp`/`nbf`/`iat`/`iss`/`aud`/`tenant_id`/`sub`, caches JWKS with unknown-`kid` refresh cooldown).
- `fyraopen_sdk.fyraxbase_client`: `EmbedTicketClient` (`POST /api/v1/oauth2/embed-tickets:verify`) and `IntegrationsClient` (`PUT /api/v1/integrations/modules`, `POST /api/v1/integrations/notifications` with mandatory `externalId`).
- `fyraopen_sdk.trusted_bff`: `sign_trusted_bff_headers` (v1 & v2 sorted-roles + `X-Fyra-Key-Id`), `sign_mcp_assertion`, `verify_mcp_assertion`.
- `fyraopen_sdk.mcp_server`: `McpServerHandler` — **fail-closed by default (`require_assertion=True`)** Streamable HTTP MCP JSON-RPC 2.0 handler enforcing `canApply: false`, `sandboxOnly: true`, and `X-Fyra-MCP-Assertion` verification.

## Quickstart Examples

### 1. Local RS256 JWKS Verification (FastAPI / Flask Middleware)

```python
import os
from fyraopen_sdk import JwtJwksVerifier, JwtVerificationError

verifier = JwtJwksVerifier(
    jwks_url=f"{os.environ['FYRAXBASE_ORIGIN']}/.well-known/jwks.json",
    issuer=os.environ["FYRAXBASE_ORIGIN"],
    audience=os.environ["FYRA_CLIENT_ID"],
)

def authenticate_bearer(auth_header: str) -> dict:
    if not auth_header.startswith("Bearer "):
        raise PermissionError("Missing Bearer token")
    try:
        return verifier.verify(auth_header[7:].strip())
    except JwtVerificationError as exc:
        raise PermissionError(str(exc)) from exc
```

### 2. Atomic 30s Embed-Ticket Exchange (`POST /api/auth/embed-exchange`)

```python
import os
from fyraopen_sdk import EmbedTicketClient

embed_client = EmbedTicketClient(
    base_url=os.environ["FYRAXBASE_ORIGIN"],
    client_id=os.environ["FYRA_CLIENT_ID"],
    client_secret=os.environ["FYRA_CLIENT_SECRET"],
)

def handle_embed_exchange(body: dict) -> dict:
    ticket = str(body.get("ticket") or "").strip()
    if not ticket:
        raise PermissionError("Missing embed ticket")
    verified = embed_client.verify(ticket)
    # Mint your own HttpOnly; SameSite=None; Secure session cookie from `verified`
    return {"ok": True, "session": verified, "workspaceId": verified.get("workspaceId", "")}
```

### 3. Fail-Closed Streamable HTTP MCP Server (`require_assertion=True` by default)

```python
import os
from fyraopen_sdk import McpServerHandler

mcp = McpServerHandler(
    server_name="erp-py-mcp",
    server_version="1.0.0",
    assertion_secret=os.environ["FYRA_MCP_ASSERTION_SECRET"],  # required (>= 16 chars)
)

mcp.register_tool(
    name="erp_query_order",
    description="Read ERP work order status (read-only)",
    input_schema={
        "type": "object",
        "properties": {"orderId": {"type": "string"}},
        "required": ["orderId"],
    },
    handler=lambda args, ctx: {
        "orderId": args["orderId"],
        "tenantId": ctx["assertion"].tenant_id,
        "actorId": ctx["assertion"].actor_id,
        "status": "in_progress",
    },
)

# Inside your FastAPI/Flask POST /mcp route:
# response_json = mcp.handle_request(raw_body, headers=dict(request.headers))
```

### 4. Trusted-BFF v2 Signing for FyraHarness Server Mode

```python
import os
from fyraopen_sdk import sign_trusted_bff_headers

headers = sign_trusted_bff_headers(
    secret=os.environ["HARNESS_TRUSTED_BFF_SECRET"],
    actor="usr-alice",
    tenant="acme",
    method="POST",
    pathname="/api/dsh/v1/sessions/sess-1/chat",
    signature_version="v2",
    roles=["erp:read"],
    key_id="k2026-q1",
)
```

## Run Tests

```bash
python -m unittest discover -s tests -v
```
