# `@fyraopen/doctor` (`fyra-doctor`)

Zero-dependency Node.js 20+ compliance diagnostic CLI (`v1.1.1`) for integrating external and first-party systems with **FyraBase**, **FyraX (`fyra.mfe.v1`)**, **FyraHarness Server Mode (`:8451`)**, and **Streamable HTTP MCP servers**.

## Installation

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install -g @fyraopen/doctor@1.1.1
# Or run on demand:
npx @fyraopen/doctor@1.1.1 --help
```

## Subcommands

```bash
# 1. Fail-closed business app compliance probe (P0 auth 401 gate, SPA HTML fallback detection, iframe headers, embed-exchange, MCP 401)
fyra-doctor check-app \
  --url https://your-app.bimcc.com \
  --api-path /api/files \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url https://your-app.bimcc.com/mcp \
  --host-origin https://fyrax.bimcc.com
# For pure local-first / OIDC-only apps without an embed-exchange endpoint:
fyra-doctor check-app \
  --url https://your-oidc-app.bimcc.com \
  --api-path /api/me \
  --embed-exchange none

# 2. Validate a fyra.app-manifest.v1 file
fyra-doctor manifest ./fyra-app.manifest.json

# 3. Probe FyraHarness Server Mode or Trusted-BFF (/healthz, CORS, HTTP 400 credential guard, SSE headers)
fyra-doctor harness \
  --url http://127.0.0.1:8451 \
  --origin https://app.example.com \
  --bff-secret "$HARNESS_BFF_HMAC_SECRET" \
  --actor doctor \
  --tenant default \
  --key-id k1

# 4. Probe a Streamable HTTP MCP server (fail-closed unauth 401 check + initialize + tools/list + canApply=false)
fyra-doctor mcp --url http://127.0.0.1:8795/mcp
# Or supply a signed assertion header to inspect tool schemas & annotations:
fyra-doctor mcp --url http://127.0.0.1:8795/mcp -H "X-Fyra-MCP-Assertion: <signed-assertion>"

# 5. Static security & anti-pattern scan (secrets, wildcard targetOrigin, hardcoded loopback/legacy ports, local-owner, hand-rolled embed-exchange)
fyra-doctor scan ./src

# 6. Run a unified compliance report (human-readable or --json)
fyra-doctor all \
  --manifest ./fyra-app.manifest.json \
  --app-url https://your-app.bimcc.com \
  --api-path /api/files \
  --host-origin https://fyrax.bimcc.com \
  --harness-url http://127.0.0.1:8451 \
  --mcp-url http://127.0.0.1:8795/mcp \
  --scan-dir ./src \
  --json
```

## Verification

```bash
npm test
```
