# Minimal Fail-Closed Streamable HTTP MCP Server (Node.js)

A ~100-line zero-dependency Node.js Streamable HTTP MCP Server demonstrating `verifyMcpAssertion` from `@fyraopen/fyrax-sdk/server` with:
- Fail-closed startup guard (`FYRA_MCP_ASSERTION_SECRET >= 16 chars`),
- Strict `X-Fyra-MCP-Assertion` HMAC-SHA256 verification on `tools/list` and `tools/call` (HTTP 401 when missing or invalid),
- Mandatory `canApply: false` and `sandboxOnly: true` governance invariants.

## Run

```bash
export FYRA_MCP_ASSERTION_SECRET="$(openssl rand -hex 24)"
node examples/mcp-server-minimal/server.mjs
```

## Verify with `fyra-doctor`

```bash
npx @fyraopen/doctor mcp --url http://127.0.0.1:8795/mcp
```
