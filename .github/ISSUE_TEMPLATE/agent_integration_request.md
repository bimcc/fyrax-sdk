---
name: Agent Integration Request (跨仓接入申请单)
about: Submit a structured cross-repo integration request from an application coding agent or developer to FyraBase / FyraX-Web / FyraHarness.
title: "[Integration] <app-key>: <brief summary>"
labels: ["agent-handoff", "integration"]
---

```yaml
schema: fyra.agent-handoff.request.v1
requester_repo: "<org/repo>"
requester_branch: "feat/fyra-integration"
target_base: "fyraxbase" # fyraxbase | fyrabox | fyraharness
request_type: "oauth_client_provision" # oauth_client_provision | api_gap | portal_register | harness_catalog_or_market | bug_fix
priority: "normal" # blocker | high | normal
app_key: "<your-app-key>"
tech_stack: "Go 1.24 / Vue 3"
```

### 1. Goal & Context
<!-- Briefly describe what capabilities you are integrating -->

### 2. Requested Platform Changes / Provisioning
- [ ] **FyraBase OAuth2 Client**: `clientName`, `launchUrl`, `redirectUris`, `allowedOrigins`, `embedMode` (`iframe` | `redirect`), `scopes`
- [ ] **FyraBase OpenAPI / SDK Gap**: expected endpoint & schema
- [ ] **FyraX-Web Static Portal Card** (core first-party apps only; external apps should call `PUT /api/v1/integrations/modules`)
- [ ] **FyraHarness Plugin Market / Application Catalog v2**: package name / MCP endpoint

### 3. Security Checklist
- `client_secret` kept strictly server-side: Yes / No
- Backend enforces `token_use == "access_token"`, `alg == "RS256"`, and `tenant_id` match: Yes / No
- Notifications use deterministic `externalId` idempotency key: Yes / No

### 4. Executable Verification Command
```bash
# Exact command / expected HTTP status that proves this handoff is complete
```
