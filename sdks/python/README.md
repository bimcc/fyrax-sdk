# FyraX Python Backend SDK (`fyraopen-sdk`)

Zero-dependency Python 3.11+ backend SDK (`fyraopen_sdk`) for integrating Python services (FastAPI, Django, Flask) with **FyraBase** and **FyraHarness Server Mode**.

## Modules

- `fyraopen_sdk.trusted_bff`: `sign_trusted_bff_headers` (v1 golden-vector compatible & v2 sorted-roles + `X-Fyra-Key-Id`), `sign_mcp_assertion`, `verify_mcp_assertion`.
- `fyraopen_sdk.mcp_server`: `McpServerHandler` for Streamable HTTP MCP JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`) with `canApply: false` enforcement and optional `X-Fyra-MCP-Assertion` OBO verification.
- `fyraopen_sdk.fyraxbase_client`: `EmbedTicketClient` (`POST /api/v1/oauth2/embed-tickets:verify`) and `IntegrationsClient` (`PUT /api/v1/integrations/modules`, `POST /api/v1/integrations/notifications` with mandatory `externalId`).

## Run Tests

```bash
python -m unittest discover -s tests -v
```
