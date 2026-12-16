# `@fyraopen/fyrax-sdk`

Zero-runtime-dependency TypeScript / ESM SDK (`v2.8.0`) for **FyraBase v2 Core** (IAM / OIDC / RBAC / AI Gateway), **FyraX Unified Container (`fyra.mfe.v1`)**, and **Fail-Closed Node.js Backend Auth & MCP Middleware** (**Browser & Node.js >= 20**).

## Entrypoints

| Subpath | Runtime | Purpose |
| --- | --- | --- |
| `@fyraopen/fyrax-sdk` | Browser + Node.js | `createFyraxbaseClient`, `createFyraxbaseExternalAppClient`, QR/TOTP helpers, personal purchase links, OpenAPI 3.1.0 generated types |
| `@fyraopen/fyrax-sdk/embed` | Browser | `createFyraEmbedAuthController` (canonical SSO state machine), `createFyraEmbedBridge`, `createFyraHostBridge`, `FYRA_DESKTOP_APP_ORIGIN` (`dsh-app://app`), `session.logout` handling |
| `@fyraopen/fyrax-sdk/server` | Node.js >= 20 | `createFyraServerAuth`, `createNodeMiddleware`, `authenticateWebRequest`, `requireAction`, `requirePermission`, `requireWorkspace`, `verifyMcpAssertion`, `signMcpAssertion` |
| `@fyraopen/fyrax-sdk/document` | Browser + Node.js | ADR-013 v2 4-tier document origin badges, lineage reconcile, scope transition guards, FileBox deep links |

## Installation

Configure the public `@fyraopen` npm registry (no auth token required):

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyrax-sdk@2.8.0
```

> **Other backend stacks?**
> - **Go 1.23+**: `go get github.com/bimcc/fyrax-sdk/sdks/go` ([`sdks/go`](../go/README.md))
> - **Python 3.11+**: [`sdks/python`](../python/README.md) (`JwtJwksVerifier`, `EmbedTicketClient`, fail-closed `McpServerHandler`)
> - **PHP 8.1+**: [`sdks/php`](../php/README.md) (`JwtJwksVerifier`, `EmbedTicketClient`, fail-closed `McpServerHandler`)
> - **Java / .NET / Any language**: [`sdks/connector-sidecar`](../connector-sidecar/README.md) & [`docs/fyraxbase-backend-guide.md`](../../docs/fyraxbase-backend-guide.md)

## Quick Start

### 1. Canonical Embedded Frontend SSO (`@fyraopen/fyrax-sdk/embed`)

Always pair `createFyraEmbedBridge` with `createFyraEmbedAuthController` — never hand-roll `embed-exchange` calls inside `onInitContext` (which causes bootstrap races, duplicate 30s ticket consumption, and leaked abort errors).

```ts
import {
  createFyraEmbedBridge,
  createFyraEmbedAuthController,
  FYRA_DESKTOP_APP_ORIGIN,
} from "@fyraopen/fyrax-sdk/embed";

const bridge = createFyraEmbedBridge({
  allowedHostOrigins: [
    "https://fyrax.bimcc.com",
    FYRA_DESKTOP_APP_ORIGIN, // "dsh-app://app"
  ],
  autoReady: false,
  onContext(ctx, origin) {
    return auth.handleHostContext(ctx, origin);
  },
});

const auth = createFyraEmbedAuthController({
  bridge,
  appId: "my-app",
  isDirty: () => hasUnsavedEdits(),
  onDeferredWorkspaceSwitch: (ctx) => showSavePromptBeforeSwitching(ctx.workspaceId),
  onSessionLogout: () => redirectOrShowSignedOutBanner(),
  async exchangeTicket(ticket, { workspaceId, signal }) {
    const res = await fetch("/api/auth/embed-exchange", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, workspaceId }),
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.session;
  },
});

// Reserve ?ticket= synchronously before sendReady() so early host messages never race
const urlTicket = new URLSearchParams(location.search).get("ticket");
const boot = auth.bootstrap({
  urlTicket,
  restore: async (signal) => {
    const res = await fetch("/api/auth/me", { credentials: "include", signal });
    return res.ok ? (await res.json()).session : null;
  },
});
bridge.sendReady({ capabilities: ["spa-navigate"] });
await boot;
```

### 2. Fail-Closed Node.js Backend Auth Middleware (`@fyraopen/fyrax-sdk/server`)

Zero external runtime dependencies (`node:crypto` + `fetch`). Enforces fail-closed `401 UNAUTHENTICATED` with zero anonymous fallback and requires a high-entropy `sessionSecret` (>= 32 bytes).

```ts
import express from "express";
import {
  createFyraServerAuth,
  requireAction,
  requirePermission,
  requireWorkspace,
  verifyMcpAssertion,
} from "@fyraopen/fyrax-sdk/server";

const auth = createFyraServerAuth({
  baseUrl: process.env.FYRAXBASE_ORIGIN || "https://fyrax.bimcc.com",
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  sessionSecret: process.env.FYRA_EMBED_SESSION_SECRET!, // required >= 32 bytes
  allowedOrigins: ["https://fyrax.bimcc.com", "dsh-app://app"],
  allowLoopback: process.env.NODE_ENV !== "production",
});

const app = express();
app.use(express.json());

// 1. Atomic 30s single-use embed-ticket exchange -> sets HttpOnly; SameSite=None; Secure cookie
app.post("/api/auth/embed-exchange", (req, res) => auth.handleEmbedExchange(req, res));

// 2. Protect ALL business routes fail-closed (signed embed-session -> Bearer JWKS -> Cookie introspect -> 401)
app.use("/api", auth.createNodeMiddleware({ skipPaths: ["/api/auth/embed-exchange"] }));

app.get(
  "/api/documents",
  requireWorkspace(),
  requirePermission("docs:read"),
  (req, res) => {
    res.json({ ok: true, workspaceId: req.fyraSession!.workspaceId, user: req.fyraSession!.username });
  }
);

app.delete(
  "/api/documents/:id",
  requireWorkspace(),
  requireAction("doc.delete"),
  (req, res) => res.json({ ok: true })
);

// 3. Verify incoming X-Fyra-MCP-Assertion on Node MCP endpoints (fail-closed)
app.post("/mcp", (req, res) => {
  try {
    const claims = verifyMcpAssertion(req, process.env.FYRA_MCP_ASSERTION_SECRET!);
    // claims: { tenant_id, user_id, actor_id, workspace_id, tool_name, roles, exp }
    res.json({ jsonrpc: "2.0", id: req.body?.id ?? null, result: { actor: claims.user_id, canApply: false } });
  } catch (err: any) {
    res.status(err.status || 401).json({ ok: false, code: err.code || "invalid_mcp_assertion" });
  }
});
```

For Fetch API frameworks (Fastify, Hono, Next.js Route Handlers), use `auth.authenticateWebRequest(request)` and `auth.handleEmbedExchangeWeb(request)`.

### 3. External App Server-to-Server Integration (`createFyraxbaseExternalAppClient`)

```ts
import { createFyraxbaseExternalAppClient } from "@fyraopen/fyrax-sdk";

const integration = createFyraxbaseExternalAppClient({
  baseUrl: "https://fyrax.bimcc.com",
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  redirectUri: "https://erp.example.com/auth/callback",
});

// Sync secondary modules displayed in FyraX-Web portal (filtered by RBAC)
await integration.syncModules([
  {
    moduleKey: "orders",
    name: "工单中心",
    path: "/orders",
    embedMode: "iframe",
    requiredPermission: "orders:read",
  },
]);

// Push an idempotent notification to the FyraX-Web top-bar bell
await integration.pushNotification({
  tenantId: "tenant-uuid",
  targetUsername: "alice",
  externalId: "order-approval-1001",
  title: "待审批工单",
  summary: "工单 #1001 等待您复核",
  severity: "info",
  category: "approval",
  actionUrl: "/orders/1001",
  moduleKey: "orders",
});
```

### 4. Personal Subscriptions (`buildPersonalPurchaseUrl`)

```ts
import { buildPersonalPurchaseUrl } from "@fyraopen/fyrax-sdk";

link.href = buildPersonalPurchaseUrl("https://fyrax.bimcc.com", {
  appKey: "fyrafilebox",
  tenantId,
  userId,
  workspaceId,
});
```
