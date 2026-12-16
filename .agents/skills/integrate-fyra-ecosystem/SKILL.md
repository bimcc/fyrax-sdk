---
name: integrate-fyra-ecosystem
description: "Guide an AI coding agent to integrate any business system with FyraBase (OIDC/RBAC/AI Gateway), FyraX-Web/Desktop/Mobile (unified fyra.mfe.v1 container, embed-ticket SSO, L1/L1.5/L2/L3 UI & shell kits), FyraHarness (MCP/Cordis plugin/Server Mode), and FyraSLAM using ADR-011 convergence principles and public fyrax-sdk contracts."
whenToUse: "Use whenever integrating an application or service into FyraBase, FyraX-Web, FyraX-Desktop, FyraX-Mobile, or FyraHarness, or coordinating cross-repo changes between an application agent and Fyra platform agents."
---

# Fyra 生态统一接入与收敛技能（`integrate-fyra-ecosystem` · ADR-011）

本技能随公开开源仓库 **`fyrax-sdk`**（`FyraX SDK`）分发：
- **GitLab 公开镜像**：`https://git.bimcc.com/fyraopen/fyrax-sdk`
- **GitHub 公开镜像**：`https://github.com/bimcc/fyrax-sdk`
- **公开 npm 注册表（免 Token）**：`npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/`
- **统一干净 HTTPS 443 入口**：`https://fyrax.bimcc.com`（各子产品独立干净 443 子域名，如 `https://chat.bimcc.com`、`https://filebox.bimcc.com`、`https://studio.bimcc.com`；**严禁使用旧端口 `:8444`–`:8447`**）。
- **权威文档索引**：
  - 全生态收敛总纲（ADR-011）：`docs/architecture-convergence-charter.md`
  - 应用作用域与三端投放（ADR-012）：`docs/architecture-app-scope-and-surfaces.md`
  - 文档型工具三态归属范式（ADR-013 v2）：`docs/architecture-document-tool-paradigm.md`
  - 外部系统零摩擦接入总纲（ADR-014/015）：`docs/external-system-integration-and-sdk-roadmap.md`
  - 前端认证双套件与桌面端登录强收敛（ADR-016/017）：`docs/architecture-auth-kit-and-idp-login.md`、`docs/architecture-desktop-login-convergence.md`、`docs/auth-ui-integration-guide.md`
  - 10 分钟快速部署与双轨指南：`docs/fyraharness-10min-quickstart.md`、`docs/standalone-ai-integration-guide.md`、`docs/product-architecture-and-integration-guide.md`、`docs/fyraxbase-backend-guide.md`
  - 权威产品术语表：`docs/brand-and-product-glossary.md`

---

## 1. 铁律与协作边界（ADR-011 不可违背红线）

1. **单仓写所有权**：只修改当前业务系统仓库的代码。除非操作者明确授权多仓推进，**严禁**越界直接修改其他仓库源码。
2. **默认 Fail-Closed（零匿名/零硬编码开发密钥）**：
   - 所有受保护业务 API、`/api/auth/embed-exchange`、Streamable HTTP MCP 服务端一律**默认 Fail-Closed**——未携带有效凭据或伪造票据/断言必须返回 HTTP **`401`/`403`**。
   - **严禁**任何 `local-owner` / `erp-sess-alice` 生产匿名回退，**严禁**硬编码默认 Session/HMAC 开发密钥。
3. **唯一登录页与桌面端无密收敛铁律**：**禁止**为接入 FyraBase（路线 B）的业务应用或桌面客户端渲染进程自绘密码/短信登录表单。独立 Web 域名走 **OIDC Authorization Code + PKCE (`S256`)** 跳转 `FyraBase` 唯一登录页；门户/桌面/移动端内嵌走 **30s 一次性 `embed-ticket`**；桌面客户端遵循 **ADR-017**，默认走 **RFC 8252 系统浏览器 PKCE（`/desktop-auth`）** + 可选纯 SVG 无密扫码（`/api/v1/auth/qr/challenges`），所有用户可见认证提示必须零黑话双语本地化。
4. **唯一嵌入式容器认证模式铁律**：
   - 宿主与内嵌子应用统一收敛到 **唯一超集协议 `fyra.mfe.v1`**（`fyra:mfe:ready` / `fyra:mfe:context` / `fyra:mfe:navigate` / `fyra:mfe:action` / `fyra:mfe:ack` / `fyra:mfe:event` / `fyra:mfe:resize`），**禁止发明新方言**，严禁 `targetOrigin: "*"`。
   - 前端内嵌免登统一使用 **`createFyraEmbedAuthController`**（`@fyraopen/fyrax-sdk/embed@2.8.0`）或已收敛至该控制器的 **`@fyraopen/auth-kit@1.2.0`**；**禁止**手写 `createFyraEmbedBridge` + `fetch("/api/auth/embed-exchange")`，也**禁止**在同一页面创建双桥（Double-Bridge 反模式）。
   - 宿主页白名单必须显式包含 **`https://fyrax.bimcc.com`** 与桌面宿主源 **`FYRA_DESKTOP_APP_ORIGIN`**（`dsh-app://app`），并监听 **`session.logout`** 事件广播以清理局部会话状态。
5. **硬壳安全不可变铁律**：AI 定制门户或调整外壳布局只允许输出受 Schema 校验的声明式 JSON（`fyra.portal-manifest.v1` + `FyraXCode PageIR v2`），严禁 `eval` 与自由脚本触碰鉴权或 Origin 沙箱。
6. **零前端密钥铁律**：严禁 `client_secret`、私钥、`sessionSecret`、`HARNESS_BFF_HMAC_SECRET` 或第三方大模型明文 API Key 进入前端构建产物、仓库或 Issue。
7. **只消费公开 SDK 与契约（最新版矩阵）**：
   - **TS / Node / 浏览器核心套件**：`@fyraopen/fyrax-sdk@2.8.0`（`sdks/ts`）
     - 主入口：FyraBase 控制面、OIDC PKCE、AI 网关流；
     - `./embed`：**`createFyraEmbedAuthController`**（唯一推荐嵌入式免登、防重入单飞刷票、工作区切换、`session.logout`、`FYRA_DESKTOP_APP_ORIGIN`）+ `createFyraEmbedBridge` / `createFyraHostBridge`；
     - `./server`：**零外部依赖 Fail-Closed Node 后端鉴权中间件**（`createFyraServerAuth`、本地 RS256/ES256 JWKS 验签、live introspection、HMAC-SHA256 `embed-session` Cookie + `X-Fyra-Embed-Session`、`handleEmbedExchange`、`createNodeMiddleware`、`authenticateWebRequest`、`requireAction`、`requirePermission`、`requireWorkspace`、`verifyMcpAssertion`）。
   - **业务应用前端认证套件**：`@fyraopen/auth-kit@1.2.0`（`sdks/auth-kit`；已收敛至 `createFyraEmbedAuthController`，支持 `session.logout` 与 `isDirty` 工作区保护；`/elements` 内置 Vue 零外部 `"vue"` 依赖；Vue 入口 `peerDependency: "vue": "^3.3.0"`）。
   - **第一方 IdP & L3 同源白标登录套件**：`@fyraopen/idp-login-ui@1.1.0`（`sdks/idp-login-ui`；内置 ADR-011 同源护栏）。
   - **AI 对话组件与协议客户端**：
     - `@fyraopen/ai-chat-vue@2.6.0`（Vue 3 `^3.3.0`，零 FyraBase 耦合）；
     - `@fyraopen/ai-chat-widget@2.6.0`（跨框架 Shadow DOM `<fyra-ai-chat>`；**ESM 与 IIFE 均内置 Vue，零外部 `"vue"` 依赖**；接口地址属性为 **`api-base`**，非 `base-url`）；
     - `@fyraopen/harness-web-sdk@2.2.1`（零依赖 `rafter.dsh.sse.v1` SSE 客户端 + v2 `signTrustedBffHeaders`）。
   - **L1.5 轻量化样式令牌**：`@fyraopen/theme-tokens@1.0.0`（零框架绑定 `--fyra-*` CSS 变量）。
   - **L3 轻量 PC 白标桌面壳**：`@fyraopen/desktop-shell@2.2.1`（默认 `https://fyrax.bimcc.com`，ADR-017 RFC 8252 PKCE + SVG 扫码）。
   - **多语言后端 SDK & 零编码 Sidecar**：
     - **Go**：`github.com/bimcc/fyrax-sdk/sdks/go`（RS256/EdDSA JWKS、`EmbedExchangeHandler`、`RequireWorkspaceMatch`、`RequireAction`、`SignTrustedBffHeaders`、`VerifyMcpAssertion`）；
     - **Python**：`sdks/python`（`JwtJwksVerifier` RS256 JWKS 验签、`TrustedBffSigner`、`EmbedTicketClient`、**默认 Fail-Closed `McpServerHandler(require_assertion=True)`**）；
     - **PHP**：`sdks/php`（`JwtJwksVerifier`、`TrustedBffSigner`、`EmbedTicketClient`、**默认 Fail-Closed `McpServerHandler($requireAssertion = true)`**）；
     - **Connector Sidecar**：`sdks/connector-sidecar`（语言无关单二进制 Go 代理 `:8790`，自动签 HMAC v2 + 零缓冲 SSE + `/local/*`）。
   - **合规诊断与开发工具**：
     - **`@fyraopen/doctor@1.1.0`**（`fyra-doctor check-app / harness / mcp / manifest / scan / all`）；
     - `@fyraopen/harness-plugin-kit@1.0.0`（Cordis 插件校验）；
     - `examples/mfe-host-sandbox`（免部署宿主模拟器）与 `examples/mcp-server-minimal/server.mjs`（~60 行零依赖可运行 Node MCP 示例）。
   - **FyraSLAM 空间计算**：`fyraslam-sdk`（Python）、`@fyraopen/fyraslam-sdk@1.0.0`（TS）。
   - **公开契约**：`contracts/openapi-v2-core.yaml`、`contracts/fyra-app-manifest-v1.schema.json`、`contracts/fyra-mfe-v1.schema.json`、`contracts/harness-sse-v1.schema.json`、`contracts/openapi-fyraslam-v1.json`。
8. **跨仓需求统一在 `fyrax-sdk` 提交 Issue 工单**：使用 `.gitlab/issue_templates/agent_integration_request.md`（或 GitHub 对应模板）发单（标签 `agent-handoff, integration`）。

---

## 2. 标准接入流程（三正交轴选型 → 分层落地）

### Step 0：先判定路线（是否使用 FyraBase）
- **路线 A（不使用 FyraBase — 独立 AI / 算力输出）**：客户保留自有账号体系，**禁止**强行引入 FyraBase：
  - **路线 A1（仅 AI 聊天 UI）**：安装 `@fyraopen/ai-chat-vue@2.6.0` 或 `@fyraopen/ai-chat-widget@2.6.0`（属性 `api-base` 或自定义 `transport` 回调）对接客户现有 AI 接口；
  - **路线 A2（独立智能体引擎 + UI）**：
    - **推荐制品获取（250 KiB 零依赖直下，免 Docker / 免私仓）**：通过 FyraRelease 拉取 `https://fyrax.bimcc.com/api/v1/latest/fyraharness-server/linux/universal/beta`（仅需 Node 24+），或使用 `examples/fyraharness-standalone-deploy/` Docker Compose 模板。
    - **规范环境变量（统一端口 `:8451`）**：`FYRAHARNESS_HOST=127.0.0.1`、`FYRAHARNESS_PORT=8451`、`FYRAHARNESS_SESSION_STORAGE=sqlite`、`FYRAHARNESS_SESSION_DIR`、`FYRAHARNESS_SQLITE_FILE`、`HARNESS_AUTH_MODE=trusted-bff|oidc`、`HARNESS_BFF_HMAC_SECRET`、`HARNESS_LLM_MODE=openai-compatible`。
    - **工具自动发现与 OBO 鉴权**：业务后端参考 `examples/mcp-server-minimal/server.mjs` 暴露 Streamable HTTP MCP，使用 `@fyraopen/fyrax-sdk/server`（`verifyMcpAssertion`）或 Go/Python/PHP SDK 强制校验 `X-Fyra-MCP-Assertion`（无签名或非法一律 401）；调用 `POST /api/dsh/v1/tools/discover-mcp` 时经由本机 **Connector Sidecar `:8790`**（附 `X-Sidecar-Actor/Tenant/Roles`）或带 HMAC v2 签名头发送，严禁无签名直调 `:8451`。
- **路线 B（使用 FyraBase 全家桶）**：按三正交轴选型后执行 Step 1–5。

### Step 1：三正交轴选型（路线 B）
- **轴 A（身份认证，唯一收口）**：
  - 独立 Web 域名 = OIDC RS256 + PKCE S256（前端推荐使用 `@fyraopen/auth-kit@1.2.0`）；
  - 宿主内嵌 = 30s `embed-ticket` + `createFyraEmbedAuthController`（`@fyraopen/fyrax-sdk/embed@2.8.0` 或 `@fyraopen/auth-kit@1.2.0`）；
  - 桌面端 = ADR-017 系统浏览器 PKCE `/desktop-auth` + 可选纯 SVG 无密扫码（`@fyraopen/desktop-shell@2.2.1`）；
  - 移动端 WebView = 会话 Cookie 同步 + `embed-ticket` + 静默 OIDC 放行；
  - 第一方控制面或私有化同源白标 IdP 登录页 = `@fyraopen/idp-login-ui@1.1.0`。
- **轴 B（UI 与壳层，4 档按需选）**：
  - `L1`：保留自有 UI，仅接协议 SDK（`@fyraopen/fyrax-sdk` + `@fyraopen/harness-web-sdk`）；
  - `L1.5`：不用我们的壳但要统一视觉风格 → 引入 `@fyraopen/theme-tokens@1.0.0`（`--fyra-*` CSS 变量）；
  - `L2`：开箱复用双态认证、标准头像菜单与 AI 对话组件 → 引入 `@fyraopen/auth-kit@1.2.0` + `@fyraopen/fyrax-sdk/embed@2.8.0`（`isEmbedded` 自动脱壳防套娃）+ `@fyraopen/ai-chat-{vue,widget}@2.6.0`；
  - `L3`：私有化单品 / AI 定制门户 → 配置 `FyraX-Web` `singleAppMode` + `fyra.portal-manifest.v1`（`PageIR v2`）或 `@fyraopen/desktop-shell@2.2.1`。
- **轴 C（能力治理深度）**：按需启用模块上报、铃铛提醒、AI 网关、MCP/Cordis 插件与 FyraSLAM。

### Step 2：接入 FyraBase 后端（Fail-Closed 鉴权 + 租户/工作区隔离）
- **Node.js 后端首选 `@fyraopen/fyrax-sdk/server@2.8.0`**：
  - `createFyraServerAuth({ baseUrl, clientId, clientSecret, sessionSecret, allowedOrigins })`（`sessionSecret` 必须 ≥ 32 字节，无硬编码兜底）；
  - `POST /api/auth/embed-exchange` → `auth.handleEmbedExchange(req, res)`（校验 Origin、`POST /api/v1/oauth2/embed-tickets:verify`，签发 `HttpOnly; SameSite=None; Secure` `embed-session` Cookie，非法/缺失票据严格 `401`）；
  - 受保护路由挂 `auth.createNodeMiddleware()`（或 Fetch API `auth.authenticateWebRequest(req)`）+ `requireAction(...)` / `requirePermission(...)` / `requireWorkspace()`（未鉴权一律 `401`，零匿名回退）。
- **Go 后端首选 `github.com/bimcc/fyrax-sdk/sdks/go`**：`NewOIDCVerifier` + `RequireAuth` + `RequirePermission` / `RequireAction` + `RequireTenantMatch` / `RequireWorkspaceMatch` + `EmbedExchangeHandler`。
- **Python / PHP / 其他语言**：使用 `sdks/python`（含 `JwtJwksVerifier`）、`sdks/php` 或零编码 `sdks/connector-sidecar`（`:8790`）。
- **令牌铁律**：严格校验 `alg == "RS256"` / `"ES256"`（严拒 `alg: none`）、`token_use == "access_token"`（严拒 `id_token`）、`aud == clientId`、`tenant_id` 与 `workspace_id` 一致。
- **声明式一键纳管（推荐）**：编写 `fyra.app-manifest.v1` JSON（经 `fyra-doctor manifest` 校验），调用 `POST /api/v1/platform/app-deployments/from-manifest` 或 `POST /api/v1/tenant/apps/from-manifest` 原子创建部署、OIDC Client 与二级菜单模块。
- **二级模块 & 铃铛通知**：`PUT /api/v1/integrations/modules`、`POST /api/v1/integrations/notifications`（必填幂等键 `externalId`）。

### Step 3：接入统一宿主容器协议（`fyra.mfe.v1`）
- **唯一推荐模式**：使用 `createFyraEmbedAuthController`（`@fyraopen/fyrax-sdk/embed@2.8.0`）或 `@fyraopen/auth-kit@1.2.0`（内部已统一委托该控制器）：
  - `allowedHostOrigins: ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN]`（严禁 `"*"` 与旧端口 `:8444`–`:8447`）；
  - 收到 30s `ticket` 后交由**自身后端** `POST /api/auth/embed-exchange`（`credentials: "include"`）原子换取会话；
  - 配置 `onSessionLogout()` 响应宿主 `session.logout` 广播清理本地登录态；
  - 嵌入态隐藏重复顶栏/侧栏（脱壳呈现），联动亮/暗主题与 `--fyra-*` 强调色；
  - 确保目标应用 HTML 响应头允许被 `https://fyrax.bimcc.com` 嵌入（不得返回 `X-Frame-Options: DENY` / 跨源 `SAMEORIGIN`，应使用精准 `Content-Security-Policy: frame-ancestors 'self' https://fyrax.bimcc.com`）；
  - 开发期可用 `examples/mfe-host-sandbox/index.html` 本地免部署联调。

### Step 4：按需接入 FyraHarness（三端统一 AI 智能体）
- **UI 组件**：Vue 3 用 `@fyraopen/ai-chat-vue@2.6.0`；React/Angular/原生/老系统用 `@fyraopen/ai-chat-widget@2.6.0`（`<fyra-ai-chat api-base="/api/ai">` — ESM 与 IIFE 均内置 Vue，零外部 `"vue"` 导入）。
- **工具治理**：优先暴露 Streamable HTTP MCP Server（参考 `examples/mcp-server-minimal/server.mjs`），在所有后端 SDK 中默认强制校验 `X-Fyra-MCP-Assertion`（无签名返回 `401`）并保持 `canApply: false` 只读提案原则；深度桌面插件使用 `@fyraopen/harness-plugin-kit@1.0.0` 校验零 `workspace:*` 的 Cordis Bundle。

### Step 5：按需接入 FyraSLAM（空间计算 / 3D 重建 / BIM 对齐 / AR 包）
- 参考 `docs/fyraslam-integration-guide.md` 与 `contracts/openapi-fyraslam-v1.json`（公网 `https://fyraslam.bimcc.com`），Python 用 `fyraslam-sdk`、TS 用 `@fyraopen/fyraslam-sdk@1.0.0`，通过 `POST /api/v1/compute/jobs`（带 `Idempotency-Key`）与 HMAC-SHA256 Webhook 验签对接。

---

## 3. 交卷前必跑自检（`@fyraopen/doctor@1.1.0`）

```bash
# 1. 应用全栈 Fail-Closed 验收（受保护 API 401、iframe 嵌入头、embed-exchange 拒绝伪造票据、MCP 未鉴权 401）
npx @fyraopen/doctor@1.1.0 check-app \
  --url https://app.example.com \
  --api-path /api/orders \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url http://127.0.0.1:9100/mcp \
  --host-origin https://fyrax.bimcc.com

# 2. 源码合规扫描（零密钥、零 targetOrigin:"*"、零硬编码回环/旧 :8444-:8447 端口、零 local-owner 回退、零手写 embed-exchange 桥）
npx @fyraopen/doctor@1.1.0 scan ./src

# 3. 契约、Harness Server Mode 与 MCP 专项检查
npx @fyraopen/doctor@1.1.0 manifest ./fyra-app.manifest.json
npx @fyraopen/doctor@1.1.0 harness --url http://127.0.0.1:8451 --origin https://app.example.com --bff-secret "$HARNESS_BFF_HMAC_SECRET"
npx @fyraopen/doctor@1.1.0 mcp --url http://127.0.0.1:9100/mcp
```

同时确认：
1. 前端产物与仓库零 `client_secret`、零明文模型 API Key、零硬编码 `sessionSecret`；
2. 伪造 `alg: none`、用 `id_token` 调业务 API、跨租户/跨工作区访问、未鉴权 MCP 调用均被准确拒绝（`401`/`403`）；
3. 同一 `embed-ticket` 第二次消费被拒，宿主 `session.logout` 正确清态，无 `targetOrigin: "*"`；
4. `externalId` 重复推通知具备幂等性；
5. 本仓库全部 typecheck / build / unit test / 集成测试通过。
