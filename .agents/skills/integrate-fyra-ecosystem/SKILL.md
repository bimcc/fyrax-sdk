---
name: integrate-fyra-ecosystem
description: "Guide an AI coding agent to integrate any business system with FyraBase (OIDC/RBAC/AI Gateway), FyraX-Web/Desktop/Mobile (unified fyra.mfe.v1 container, embed-ticket SSO, L1/L1.5/L2/L3 UI & shell kits), FyraHarness (MCP/Cordis plugin/Server Mode), and FyraSLAM using ADR-011 convergence principles and public fyrax-sdk contracts."
whenToUse: "Use whenever integrating an application or service into FyraBase, FyraX-Web, FyraX-Desktop, FyraX-Mobile, or FyraHarness, or coordinating cross-repo changes between an application agent and Fyra platform agents."
---

# Fyra 生态统一接入与收敛技能（`integrate-fyra-ecosystem` · ADR-011）

本技能随公开开源仓库 **`fyrax-sdk`**（`FyraX SDK`）分发：
- **GitLab 公开镜像**：`https://git.bimcc.com/fyraopen/fyrax-sdk`
- **GitHub 公开镜像**：`https://github.com/bimcc/fyrax-sdk`
- **全生态最高权威总纲（必读第一篇）**：`docs/architecture-convergence-charter.md`（对应 `fyraxbase` 主仓 `ADR-011`）
- **应用作用域与多端投放契约（必读第二篇）**：`docs/architecture-app-scope-and-surfaces.md`（对应 `fyraxbase` 主仓 `ADR-012`：`not_required / optional / required` 三态作用域 + `surfaces.mobile` 移动端投放策略）
- **文档型工具应用「同工具双形态」与统一界面范式（文档/工具类必读）**：`docs/architecture-document-tool-paradigm.md`（对应 `fyraxbase` 主仓 `ADR-013 v2`：`file_backed` 自由文档 vs `domain_governed` 工作区受控业务实体、FileBox 工作区 1:1 切片与定版成果自动投影归档、`contracts/document-paradigm-v1.schema.json`、`@fyraopen/fyrax-sdk/document` 与 `--fyra-tier-*` 统一归属胶囊规范）
- **权威产品术语表**：`docs/brand-and-product-glossary.md`

## 1. 铁律与协作边界（ADR-011 不可违背红线）

1. **单仓写所有权**：只修改当前业务系统仓库的代码。除非操作者明确授权多仓推进，**严禁**越界直接修改其他仓库源码。
2. **唯一登录页铁律**：**禁止**为接入 FyraBase（路线 B）的业务应用自绘第二套密码登录页或“连接门禁页”。独立域名统一走 **OIDC Authorization Code + PKCE (`S256`)** 跳转 `FyraBase` 唯一登录页；门户/移动端内嵌统一走 **30s 一次性 `embed-ticket`**。
3. **唯一容器协议铁律**：宿主与内嵌子应用统一收敛到 **唯一超集协议 `fyra.mfe.v1`**（`fyra:mfe:ready` / `fyra:mfe:context` / `fyra:mfe:action` / `fyra:mfe:ack` / `fyra:mfe:event` / `fyra:mfe:resize`，宿主向后兼容 `MFE_READY` / `MFE_INIT_CONTEXT` / `MFE_THEME_CHANGE` / `?ticket=` 与移动端 `window.FyraMobileBridge`），**禁止发明新方言**，严禁 `targetOrigin: "*"`。
4. **硬壳安全不可变铁律**：AI 定制门户或调整外壳布局只允许输出受 Schema 校验的声明式 JSON（`fyra.portal-manifest.v1` 含 `shellLayout`/`themeTokens` + `FyraXCode PageIR v2`），严禁 `eval` 与自由脚本触碰鉴权或 Origin 沙箱。
5. **零前端密钥铁律**：严禁 `client_secret`、私钥或第三方大模型明文 API Key 进入前端构建产物、仓库或 Issue。
6. **只消费公开 SDK 与契约**：
   - **Go 后端**（零依赖）：`go get github.com/bimcc/fyrax-sdk/sdks/go@v1.1.0`
   - **TS / Node / 浏览器**（零依赖，含统一 `./embed` 容器桥）：`@fyraopen/fyrax-sdk`
   - **L1.5 轻量化样式令牌（零框架绑定 `--fyra-*` CSS）**：`@fyraopen/theme-tokens`
   - **L2 标准脱壳工作台壳 & AI 对话组件**：`@fyrax/web-shell-vue`、`@fyraopen/ai-chat-vue`、`@fyraopen/ai-chat-widget`
   - **L3 轻量 PC 白标桌面壳**：`@fyraopen/desktop-shell`
   - **FyraHarness SSE 客户端与插件自检**：`@fyraopen/harness-web-sdk`、`@fyraopen/harness-plugin-kit`
   - **FyraSLAM 空间计算**：`fyraslam-sdk`（Python）、`@fyraopen/fyraslam-sdk`（TS）
   - **公开契约**：`contracts/openapi-v2-core.yaml`、`contracts/fyra-mfe-v1.schema.json`、`contracts/harness-sse-v1.schema.json`、`contracts/openapi-fyraslam-v1.json`
7. **跨仓需求统一在 `fyrax-sdk` 提交 Issue 工单**：使用 `.gitlab/issue_templates/agent_integration_request.md`（或 GitHub 对应模板）发单（标签 `agent-handoff, integration`）。

## 2. 标准接入流程（三正交轴选型 → 分层落地）

### Step 0：先判定路线（是否使用 FyraBase）
- **路线 A（不使用 FyraBase — 独立 AI / 算力输出）**：客户保留自有账号体系，**禁止**强行引入 FyraBase：
  - **路线 A1（仅 AI 聊天 UI）**：安装 `@fyraopen/ai-chat-vue` 或 `@fyraopen/ai-chat-widget`，通过 `transport` 回调对接客户现有 AI 接口；
  - **路线 A2（独立智能体引擎 + UI）**：按 `docs/standalone-ai-integration-guide.md` 与 `examples/standalone-ai-chat-bff` 部署独立 `FyraHarness Server Mode`（`HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 或 `oidc` + `HARNESS_LLM_MODE=openai-compatible`），业务工具走 Streamable HTTP MCP。
- **路线 B（使用 FyraBase 全家桶）**：按三正交轴选型后执行 Step 1–5。

### Step 1：三正交轴选型（路线 B）
- **轴 A（身份认证，唯一收口）**：独立域名 = OIDC RS256 + PKCE S256；内嵌 = 30s `embed-ticket` + `fyra.mfe.v1`；移动端 WebView = 会话 Cookie 同步 + `embed-ticket` + 静默 OIDC 放行。
- **轴 B（UI 与壳层，4 档按需选）**：
  - `L1`：保留自有 UI，仅接协议 SDK；
  - `L1.5`：不用我们的壳但要统一视觉风格 → 引入 `@fyraopen/theme-tokens`（`--fyra-*` CSS 变量 + 响应宿主亮暗主题）；
  - `L2`：自研业务只画中间画布 → 引入 `@fyrax/web-shell-vue`（独立域名自动带顶栏/侧栏/AI，嵌入态自动脱壳防套娃）；
  - `L3`：私有化单品 / AI 定制门户 → 配置 `fyra.portal-manifest.v1`（`single_app` / `fyraxcode_portal` / `shellLayout` / `themeTokens`）或 `@fyraopen/desktop-shell`。
- **轴 C（能力治理深度）**：按需启用模块上报、铃铛提醒、AI 网关、MCP/Cordis 插件与 FyraSLAM。

### Step 2：接入 FyraBase（身份 + RBAC + 租户隔离 + AI 网关）
- 所有受保护 API / WebSocket 严格校验 `alg == "RS256"`、`token_use == "access_token"`、`aud == clientId`，并强校验路由租户与 Token 中的 `tenant_id` 一致（严禁用 `id_token` 调业务 API）。
- 服务端持 `client_credentials`（`scope=integrations:write`）：
  - 启动同步二级模块菜单：`PUT /api/v1/integrations/modules`；
  - 待办/告警推铃铛：`POST /api/v1/integrations/notifications`（必填幂等键 `externalId`）。
- AI 推理走受治理 AI 网关 F2 SSE（`ListAIModelDeployments` + `StreamAIInference`）。

### Step 3：接入统一宿主容器协议（`fyra.mfe.v1`）
- 前端使用 `@fyraopen/fyrax-sdk/embed`（支持完整 5 支柱按需调用：生命周期/自适应高度、上下文/票据/主题、宿主 RPC 动作 `notify/navigate/set-title/set-breadcrumb/set-dirty/refresh-ticket`、跨应用事件总线、以及移动端硬件扩展 `ar.open/filebox.pick/chat.shareCard`）：
  - 显式配置可信 `allowedHostOrigins`（如 `["https://fyrax.bimcc.com", "https://fyra.bimcc.com:8444"]`，严禁 `"*"`）；
  - 收到 30s `ticket` 后交由**自身后端**持 `client_id + client_secret` 调 `POST /api/v1/oauth2/embed-tickets:verify` 原子换取局部会话；
  - 嵌入态隐藏重复顶栏/侧栏，联动亮/暗主题与 `--fyra-*` 强调色。

### Step 4：按需接入 FyraHarness（三端统一 AI 智能体）
- **UI 组件**：Vue 3 用 `@fyraopen/ai-chat-vue`，跨框架用 `@fyraopen/ai-chat-widget`（`<fyra-ai-chat>`）；移动端（含 AR 现场页）统一走 `CopilotController` → `FyraHarness Server Mode` → `FyraBase AI Gateway`。
- **工具治理**：优先暴露 Streamable HTTP MCP Server（`toolLoading: "on-demand"`），复用用户权限与业务领域层；深度桌面工作台按 `examples/harness-plugin-minimal` 构建零 `workspace:*` 的 Cordis Bundle 并用 `@fyraopen/harness-plugin-kit` 校验。

### Step 5：按需接入 FyraSLAM（空间计算 / 3D 重建 / BIM 对齐 / AR 包）
- 参考 `docs/fyraslam-integration-guide.md` 与 `contracts/openapi-fyraslam-v1.json`（公网 `https://fyraslam.bimcc.com`），Python 用 `fyraslam-sdk`、TS 用 `@fyraopen/fyraslam-sdk`，通过 `POST /api/v1/compute/jobs`（带 `Idempotency-Key`）与 HMAC-SHA256 Webhook 验签对接。

### 交卷前必跑自检
1. 前端产物与仓库零 `client_secret`、零明文模型 API Key；
2. 伪造 `alg: none`、用 `id_token` 调业务 API、跨租户访问均被准确拒绝（401/403）；
3. 同一 `embed-ticket` 第二次消费被拒，无 `targetOrigin: "*"`；
4. `externalId` 重复推通知具备幂等性；
5. 本仓库全部 typecheck / build / unit test / 集成测试通过。
