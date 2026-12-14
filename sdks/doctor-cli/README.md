# `@fyraopen/doctor` (`fyra-doctor`)

Zero-dependency Node.js 20+ compliance diagnostic CLI for integrating external and first-party systems with FyraBase, FyraX (`fyra.mfe.v1`), FyraHarness Server Mode, and Streamable HTTP MCP servers.

## Subcommands

```bash
# 1. Validate a fyra.app-manifest.v1 file
fyra-doctor manifest ./fyra-app.manifest.json

# 2. Probe FyraHarness Server Mode or Trusted-BFF (/healthz, CORS, HTTP 400 credential guard, SSE headers)
fyra-doctor harness --url http://127.0.0.1:8788 --origin https://app.example.com --bff-secret "$HARNESS_BFF_HMAC_SECRET" --actor doctor --tenant default --key-id k1

# 3. Probe a Streamable HTTP MCP server (JSON-RPC initialize, tools/list, schema & read-only/canApply=false check)
fyra-doctor mcp --url http://127.0.0.1:8790/mcp

# 4. Run zero-secret & wildcard-origin static scan (API keys, client_secret, wildcard targetOrigin)
fyra-doctor scan ./src

# 5. Run a unified compliance report (human-readable or --json)
fyra-doctor all \
  --manifest ./fyra-app.manifest.json \
  --harness-url http://127.0.0.1:8788 \
  --mcp-url http://127.0.0.1:8790/mcp \
  --scan-dir ./src \
  --json
```

## Verification

```bash
npm test
```
