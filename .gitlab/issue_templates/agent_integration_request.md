---
name: Agent 跨仓接入申请单 (Agent Integration Request)
about: 业务系统编程代理向 FyraBase / FyraX-Web（原 FyraBox）/ FyraHarness 发起的标准化跨仓协同工单（禁止跨仓直接写源码）
labels: agent-handoff, integration
---

<!-- 
使用说明：
1. 本模板供业务系统侧 AI 编程代理（或开发者）向底座仓库发起变更/配置申请。
2. 请务必填写下方 YAML 契约头与可执行验收命令，底座代理将据此自动化实现并回贴回执。
-->

```yaml
schema: fyra.agent-handoff.request.v1
requester_repo: "<your-org>/<your-app-repo>"
requester_branch: "feat/fyra-integration"
target_base: "fyraxbase" # fyraxbase | fyrabox | fyraharness
request_type: "oauth_client_provision" # oauth_client_provision | api_gap | portal_register | harness_catalog_or_market | bug_fix
priority: "normal" # blocker | high | normal
app_key: "<your-app-key>"
tech_stack: "Go 1.24 / Vue 3" # 填写实际语言与前端框架
```

### 1. 业务背景与目标
<!-- 简述你的系统需要对接什么能力（例如：接入 FyraBase OIDC SSO + FyraX-Web iframe 免登 + 铃铛待办推送） -->

### 2. 需要底座侧提供的变更 / 配置清单
- [ ] **FyraBase OAuth2 Client 登记**（如适用）
  - `clientName`:
  - `launchUrl`:
  - `redirectUris`:
  - `allowedOrigins`:
  - `embedMode`: `iframe` | `redirect`
  - `scopes`: `openid profile email integrations:write`
- [ ] **FyraBase OpenAPI / SDK 能力补充**（如适用）
  - 期望接口与字段契约：
- [ ] **FyraX-Web 静态门户登记**（仅核心一线应用需要，普通外部应用请直接走 `PUT /api/v1/integrations/modules`）
  - `allowedRedirectOrigins` / `portal-apps.prod.json` 卡片信息：
- [ ] **FyraHarness 插件市场上架 / Application Catalog v2 登记**（如适用）
  - 插件包名（如 `@fyrax/plugin-<app>`）或 MCP 端点说明：

### 3. 安全与多租户边界声明
- `client_secret` 仅存放在业务后端环境变量：是 / 否
- 业务 API 是否强制校验 `token_use == "access_token"` 与 `tenant_id` 一致性：是 / 否
- 是否使用 `externalId` 幂等键推送通知：是 / 否

### 4. 可自动执行的验收标准（Verification Command）
```bash
# 底座代理交付后，能够验证本申请已完成的具体命令或预期 HTTP 响应
```
