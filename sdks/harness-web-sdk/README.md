# `@fyraopen/harness-web-sdk`

Zero-runtime-dependency isomorphic TypeScript/JavaScript client SDK and framework-agnostic reactive session controller for **FyraHarness Server Mode** (`rafter.dsh.sse.v1` / `/api/dsh/v1/*`), supporting both **standalone (non-FyraBase)** and full **Fyra Suite** deployments.

## Highlights

- **Zero runtime dependencies** (`dependencies: {}`) — uses only standard Web Platform APIs (`fetch`, `Response`, `ReadableStream`, `TextDecoder`, `AbortController`, `URLSearchParams`). Runs cleanly in browsers, Electron renderers, and Node.js >= 20.
- **Standalone / Non-FyraBase Ready**:
  - Configurable `credentials` (`'include' | 'same-origin' | 'omit'`).
  - Optional `authHeaders` and async `getAuthHeaders()` for injecting host-app BFF/JWT headers without hardcoding FyraBase cookies — while unconditionally blocking raw LLM provider API keys (`x-deepseek-api-key`, `x-openai-api-key`, `x-anthropic-api-key`, `x-api-key`, `sk-...`).
  - Generic `scopeContext` (`scope_context`) alongside `workspaceContext` (`workspace_context`) and `activeAppContext` (`active_app_context`) for arbitrary business domains (ERP, CRM, ticketing, projects).
- **Wave 99 (`v2.0.0`) Protocol Coverage**:
  - `listModels()` (`GET /models`) for querying available models and governed deployments.
  - `patchSession(sessionId, { title?, archived?, pinned? })` & `archiveSession(sessionId, archived = true)` (`PATCH /sessions/:id`).
  - `listSessions({ includeArchived, archived })` and `model` / `deploymentRef` forwarding in `streamChat()` / `chatStream()` & `streamRun()`.
  - `signTrustedBffHeaders({ secret, actor, tenant, method, pathname, timestamp })` using standard WebCrypto (`crypto.subtle`, zero `node:*` imports; server-side BFF use only).
- **Incremental UTF-8 SSE Parser (`parseSseStream`)**: handles chunk-split multibyte CJK characters, CRLF/LF, multiline `data:`, keepalive comments, `[DONE]`, and `AbortSignal`.
- **Defense-in-Depth**: strict attachment validation (`validateAttachment`), forbidden browser header guards (`assertSafeBrowserHeaders`, `assertSafeAuthHeaders`), and read-only proposal clamping (`canApply: false`, `sandboxOnly: true`).

## Installation

```bash
# Public GitLab fyraopen registry (no token required):
# npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/harness-web-sdk
```

## Quick Start (Standalone / Non-FyraBase BFF)

```ts
import {
  createHarnessWebClient,
  createHarnessSessionController,
} from "@fyraopen/harness-web-sdk";

const client = createHarnessWebClient({
  baseUrl: "/api/dsh/v1",
  credentials: "same-origin",
  appId: "erp-workorder",
  async getAuthHeaders() {
    // Inject your own host app BFF/JWT token (raw LLM provider API keys are always blocked)
    return {
      Authorization: `Bearer ${await getMyAppJwt()}`,
      "X-My-Tenant": "acme-erp",
    };
  },
  scopeContext: {
    domain: "erp",
    module: "work-order",
    orderId: "WO-2026-0088",
  },
});

const controller = createHarnessSessionController({ client });
const unsubscribe = controller.subscribe((state) => {
  console.log(state.streaming, state.messages);
});

await controller.send("分析当前工单的备件缺口并给出采购建议");
unsubscribe();
```

## License

[MIT](LICENSE)
