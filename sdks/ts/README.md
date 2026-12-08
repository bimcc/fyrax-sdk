# `@fyraxbase/sdk`

Zero-runtime-dependency TypeScript / ESM isomorphic SDK for **Fyraxbase v2 Core** (**Browser & Node.js >= 20**).

- **Isomorphic (Browser + Node.js Server/BFF)** (`fetch`, `ReadableStream`, `AsyncGenerator`, Web Crypto `crypto.subtle`)
- **Zero runtime dependencies** (`dependencies: {}`)
- **Single-Source-of-Truth (SSOT) contract**: Generated TypeScript path & schema definitions synced directly from `backend/contracts/openapi-v2-core.yaml` (OpenAPI 3.1.0, 129 `/api/v1/*` paths, 164 operations, 85 schemas)
- **Built-in Rafter Pro AI anti-corruption seam bridges**:
  - `toRafterConsumerContextV3` → feeds `createFyraxbaseV3AuthPort` (`rafter.ai.auth-context.v1`)
  - `createRafterGovernedModelBridge` → feeds `createFyraxbaseGovernedModelAdapter` (`rafter.ai.model-route.v1`)
- **Built-in External App & Server-to-Server Integration Client (`createFyraxbaseExternalAppClient`)**:
  - OIDC / OAuth2 PKCE S256 login flow (`generatePkce`, `buildAuthorizeUrl`, `exchangeAuthorizationCode`, `refreshToken`, `getUserInfo`)
  - **Node.js Server-Only** confidential client operations (`verifyEmbedTicket` for 30s single-use `fyra.mfe.v1` iframe tickets, cached `getClientCredentialsToken`, `syncModules`, `pushNotification`)

> **Need Go or Java backend integration?**
> - **Go backends**: Use the zero-dependency Go Integration SDK `git.bimcc.com/liao/fyraxbase/sdk/go@v1.0.0` (`sdk/go`).
> - **Java / Spring Boot & other stacks**: Follow `docs/integration/backend-integration-guide.md`.

## Installation

Configure the private GitLab npm registry (group-level `liao` or project `473`) in `.npmrc`:

```ini
@fyraxbase:registry=https://git.bimcc.com/api/v4/groups/588/-/packages/npm/
//git.bimcc.com/api/v4/groups/588/-/packages/npm/:_authToken=${GITLAB_NPM_TOKEN}
```

Then install:

```bash
npm install @fyraxbase/sdk@2.0.0
```

## Quick Start

### Personal subscriptions from an application

Use the configured console URL and the signed-in application's verified tenant and user IDs. FileBox also requires the workspace receiving the quota.

```ts
import { buildPersonalPurchaseUrl } from "@fyraxbase/sdk";

link.href = buildPersonalPurchaseUrl(consoleUrl, { appKey: "fyrafilebox", tenantId, userId, workspaceId });
link.target = "_blank";
link.rel = "noopener noreferrer";
```

Use `fyrachron` or `fyraxcode` with just the tenant and user IDs for a personal seat. The buyer reviews the terms and confirms in the console. When the user returns, read their current entitlement before the next business action.

### 1. Control Plane & AI Gateway (`createFyraxbaseClient`, Browser & Node.js)

```ts
import {
  createFyraxbaseClient,
  toRafterConsumerContextV3,
  createRafterGovernedModelBridge,
} from "@fyraxbase/sdk";

const client = createFyraxbaseClient({
  baseUrl: "https://control-plane.example.com",
  token: process.env.FYRAXBASE_TOKEN,
});

// 1. IAM Core -> rafter.ai.auth-context.v1 (consumer-context v3 projection)
const current = await client.iam.getCurrentTenant();
const v3Projection = toRafterConsumerContextV3(current, {
  workspaceId: "ws-uuid",
  sessionEpoch: "epoch-1",
});

// 2. Resource & AI Gateway -> rafter.ai.model-route.v1 bridge
const bridge = createRafterGovernedModelBridge(client, {
  declarationKey: "assistant",
});

// Plug directly into @rafter/ai-control-plane/seams:
// const adapter = createFyraxbaseGovernedModelAdapter({
//   fetchCatalog: bridge.fetchCatalog,
//   streamInference: bridge.streamInference,
//   declarationKey: "assistant",
// });
```

### 2. External App Server-to-Server Integration (`createFyraxbaseExternalAppClient`, Node.js Backend)

> Never expose `clientSecret` to browsers. Call `verifyEmbedTicket`, `syncModules`, and `pushNotification` strictly from your backend / BFF.

```ts
import { createFyraxbaseExternalAppClient } from "@fyraxbase/sdk";

const integration = createFyraxbaseExternalAppClient({
  baseUrl: "https://fyra.example.com",
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  redirectUri: "https://erp.example.com/auth/callback",
});

// Verify a 30s single-use FyraBox / Studio iframe ticket
const identity = await integration.verifyEmbedTicket(ticketFromIframe);

// Sync secondary modules displayed in FyraBox portal (filtered by RBAC)
await integration.syncModules([
  {
    moduleKey: "chat",
    name: "团队聊天",
    path: "/chat",
    embedMode: "iframe",
    requiredPermission: "chat:access",
  },
]);

// Push an idempotent notification to the FyraBox top-bar bell
await integration.pushNotification({
  tenantId: identity.tenantId,
  targetUsername: identity.username,
  externalId: "msg-mention-1001",
  title: "收到新消息提醒",
  summary: "张三在研发群中 @ 了你",
  severity: "info",
  category: "chat",
  actionUrl: "/chat/rooms/dev",
  moduleKey: "chat",
});
```

## Capabilities

1. **IAM Core (`client.iam`)**: login/logout (username/email/phone + native SMS OTP), email/SMS password reset, personal profile & password self-service (`updatePersonalProfile`, `changePersonalPassword`), current tenant, consumer context, browser session listing & revoke-others, native desktop OAuth2 S256 PKCE, ADR-003 registration policies / domain rules / invitations / Home+Guest tenant switching, platform tenants/accounts/roles/permissions & capability grants, tenant users/roles/permissions lifecycle, workspaces, organization structures & units, and filtered audit events.
2. **External App & OIDC Integration (`createFyraxbaseExternalAppClient`)**: OIDC PKCE S256 (`generatePkce`, `buildAuthorizeUrl`, `exchangeAuthorizationCode`, `refreshToken`, `getUserInfo`), 30s single-use iframe ticket verification (`verifyEmbedTicket`), cached `client_credentials` token acquisition (`getClientCredentialsToken`), portal secondary module sync (`syncModules`), and idempotent portal bell notifications (`pushNotification`).
3. **App & Action Registry (`client.apps`)**: current apps, platform runtime manifest listing/detail/idempotent admission (`Idempotency-Key`), workspace app enablement, tenant/workspace CAS module configurations, and action authorization explain diagnostics.
4. **Resource & AI Gateway (`client.ai`)**: tenant & platform provider types/instances (draft creation, CAS update, write-only `secretRefs`, health diagnostics, connectivity test, CAS activate/disable), provider bindings (create/update/delete with CAS & PG18 409 conflict protection), workspace app resource binding overrides, R7 unified hybrid resource supply governance (`getTenantAppResourcePolicy`, `replaceTenantAppResourcePolicy`, `getTenantAppResourceManagementSummary` supporting `platform_provided` | `platform_or_tenant` | `tenant`, `allowPersonalByok`, and billing attribution `platform_billable` | `byoc_tenant` | `personal_byok`), platform/tenant usage reports, authorized model deployments (`listModelDeployments` / `listModelRoutes`), and F2 SSE streaming inference (`streamInference`) with automatic `Idempotency-Key` generation, keepalive handling, `function_tools` streaming, and workload anti-spoofing header stripping.
