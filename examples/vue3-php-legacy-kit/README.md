# Vue 3 + PHP Legacy External System Reference Kit

A compact, zero-secret reference kit showing how an existing **Vue 3 + PHP** business system (e.g., Construction Quality & Safety Inspection) integrates cleanly with **both**:

1. **FyraX Platform Mode (`fyra.mfe.v1` + FyraBase OIDC/Embed-Ticket SSO)**
   - Secondary-module iframe embedding (`?embed=1&module=quality` or `?embed=1&module=safety`) with automatic topbar/sidebar chrome hiding.
   - `createFyraEmbedAuthController` (`@fyraopen/fyrax-sdk/embed`) serialized ticket exchange + `onSessionLogout` local session teardown.
   - Fail-closed PHP `backend/embed-exchange.php` verifying 30-second one-shot embed tickets via `FyraOpen\FyraxSdk\EmbedTicketClient` and setting `HttpOnly; Secure; SameSite=None` session cookies.
   - Fail-closed PHP `backend/mcp.php` (`FyraOpen\FyraxSdk\McpServerHandler`) verifying `X-Fyra-MCP-Assertion` HMAC-SHA256 OBO caller identity and exposing read-only domain tool `quality_list_inspections` (`canApply: false`, `sandboxOnly: true`).
2. **Standalone FyraHarness Server Mode (Zero-FyraBase)**
   - `<FyraHarnessChat>` from `@fyraopen/ai-chat-vue@2.6.0` wired to the legacy PHP backend proxy (`frontend/src/components/QualityAiAssistant.vue`).
   - Fail-closed PHP `backend/harness-bff-proxy.php` authenticating the host PHP session cookie, injecting server-verified `scope_context`, signing **Trusted-BFF HMAC v2** headers via `FyraOpen\FyraxSdk\TrustedBffSigner`, and streaming SSE frames directly from FyraHarness Server Mode (`:8451`).

## Directory Structure

```text
examples/vue3-php-legacy-kit/
├── README.md
├── fyra-app.manifest.json                    # Canonical fyra.app-manifest.v1 (modules: quality, safety)
├── frontend/src/
│   ├── fyraEmbed.ts                          # createFyraEmbedAuthController + onSessionLogout + chrome hiding
│   └── components/
│       └── QualityAiAssistant.vue            # @fyraopen/ai-chat-vue@2.6.0 dual-mode AI sidecar
└── backend/
    ├── embed-exchange.php                    # Fail-closed POST /api/fyra/embed-exchange (SameSite=None; Secure)
    ├── mcp.php                               # Fail-closed Streamable HTTP MCP (quality_list_inspections)
    └── harness-bff-proxy.php                 # Fail-closed Trusted-BFF HMAC v2 SSE proxy -> FyraHarness :8451
```

## Required Environment Variables (PHP Backend)

Never hardcode secrets in source code. Configure via your PHP-FPM / Nginx / Docker environment:

```bash
# Mode A: FyraX Platform Embed-Ticket + MCP
FYRAXBASE_BASE_URL=https://fyrax.bimcc.com
FYRA_OIDC_CLIENT_ID=legacy-quality-php
FYRA_OIDC_CLIENT_SECRET=<from-fyrabase-console>
FYRA_MCP_ASSERTION_SECRET=<shared-hmac-secret-at-least-16-chars>

# Mode B: Standalone FyraHarness Server Mode (HARNESS_AUTH_MODE=trusted-bff)
HARNESS_UPSTREAM_URL=http://127.0.0.1:8451
HARNESS_BFF_HMAC_SECRET=<shared-bff-hmac-secret-at-least-16-chars>
HARNESS_BFF_KEY_ID=legacy-php-k1
```

## Dual-Mode Wiring Summary

| Capability | Platform Embedded (`?embed=1&module=quality`) | Standalone Mode |
| :--- | :--- | :--- |
| **Auth** | Host sends one-shot embed ticket → `POST /api/fyra/embed-exchange` → `SameSite=None; Secure` cookie | Existing PHP login session cookie |
| **Chrome** | `resolveEmbedLayoutState()` hides legacy topbar & left menu when `?embed=1` | Full legacy navigation shown |
| **Logout** | Host `session.logout` triggers `POST /api/fyra/logout` & clears Vue store | Standard PHP logout |
| **AI Chat** | `<QualityAiAssistant mode="embedded" />` forwarding active `workspaceId` & `moduleKey` | `<QualityAiAssistant mode="standalone" />` via `harness-bff-proxy.php` |
| **Domain Tools** | FyraHarness calls `POST /api/mcp.php` with `X-Fyra-MCP-Assertion` | Same `mcp.php` registered in FyraHarness Server Mode |

## Compliance Verification

```bash
npx @fyraopen/doctor manifest examples/vue3-php-legacy-kit/fyra-app.manifest.json
npx @fyraopen/doctor scan examples/vue3-php-legacy-kit
```
