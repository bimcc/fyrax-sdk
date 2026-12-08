---
name: integrate-fyra-ecosystem
description: "Guide an AI coding agent to integrate any business system with FyraBase (OIDC/RBAC/AI Gateway), FyraX-Web (portal/iframe SSO/notifications), and FyraHarness (MCP/Cordis plugin/Server Mode) using public fyrax-sdk contracts and GitLab/GitHub agent-handoff issues."
whenToUse: "Use whenever integrating an application or service into FyraBase, FyraX-Web, FyraX-Desktop, or FyraHarness, or coordinating cross-repo changes between an application agent and Fyra platform agents."
---

# Fyra 生态三端接入技能（`integrate-fyra-ecosystem`）

本技能随公开开源仓库 **`fyrax-sdk`**（`FyraX SDK`）分发：
- **GitLab 公开镜像**：`https://git.bimcc.com/fyraopen/fyrax-sdk`
- **GitHub 公开镜像**：`https://github.com/bimcc/fyrax-sdk`
- **权威产品术语表**：`docs/brand-and-product-glossary.md`

## 1. 铁律与协作边界

1. **单仓写所有权**：只修改当前业务系统仓库的代码。**严禁**跨机 SSH 或直接修改 `fyraxbase`、`fyrabox`、`fyraharness` 私有主仓源码。
2. **只消费公开 SDK 与契约**：
   - **Go 后端**（零依赖）：`go get github.com/bimcc/fyrax-sdk/sdks/go@v1.0.0`
   - **TypeScript / Node / 浏览器**（零依赖，含 FyraX-Web `./embed` 桥）：`sdks/ts`（`@fyraopen/fyrax-sdk`）
   - **FyraHarness 插件自检与 MCP 规范**：`sdks/harness-plugin-kit`（`npx fyrax-verify-plugin <dir>`）
   - **FyraHarness Web SSE 客户端（零依赖）**：`sdks/harness-web-sdk`（`@fyraopen/harness-web-sdk`）
   - **统一 AI 对话组件（Vue 3 / 跨框架 Web Component，零 FyraBase 耦合）**：`sdks/ai-chat-vue`（`@fyraopen/ai-chat-vue`）与 `sdks/ai-chat-widget`（`@fyraopen/ai-chat-widget`）
   - **OpenAPI 3.1.0 唯一契约**：`contracts/openapi-v2-core.yaml`
   - **FyraX-Web iframe 协议契约**：`contracts/fyra-mfe-v1.schema.json`
   - **FyraHarness SSE 协议契约**：`contracts/harness-sse-v1.schema.json`
   - **FyraSLAM 空间计算与三维重建（零依赖 SDK + OpenAPI 3.1.0）**：`sdks/fyraslam-py`（`fyraslam-sdk`）、`sdks/fyraslam-ts`（`@fyraopen/fyraslam-sdk`）、`contracts/openapi-fyraslam-v1.json`、`docs/fyraslam-integration-guide.md`、`examples/fyraslam-client/`
3. **跨仓需求统一在 `fyrax-sdk` 提交 Issue 工单**：
   - 使用 `.gitlab/issue_templates/agent_integration_request.md`（或 `.github/ISSUE_TEMPLATE/agent_integration_request.md`）按 `fyra.agent-handoff.request.v1` 模板发单（标签 `agent-handoff, integration`）。
   - 严禁在 Issue、代码或前端构建产物中粘贴任何 `client_secret`、私钥或 API Key。

## 2. 标准接入流程（先分路线，再实施）

### Step 0：先确认目标系统是否使用 FyraBase（双轨判定）
- **路线 A（不使用 FyraBase — 独立 AI 赋能）**：客户保留自有账号/权限体系与大模型，**禁止**强行引入 `@fyraxbase/sdk` 或要求客户部署 FyraBase：
  - **仅要 AI 聊天 UI（路线 A1）**：安装 `@fyraopen/ai-chat-vue` 或 `@fyraopen/ai-chat-widget`，通过 `transport` 回调对接客户现有 AI 接口；
  - **要完整 AI 引擎 + 组件（路线 A2）**：按 `docs/standalone-ai-integration-guide.md` 与 `examples/standalone-ai-chat-bff` 部署独立 `FyraHarness Server Mode`（`HARNESS_AUTH_MODE=trusted-bff` 或 `oidc` + `HARNESS_LLM_MODE=openai-compatible`），后端 BFF 签发 `X-Fyra-*` HMAC-SHA256 断言头（原文 `${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}`）并注入权威 `scope_context`，业务操作通过标准 Streamable HTTP MCP 暴露。
- **路线 B（使用 FyraBase — 完整 Fyra 套件接入）**：按下方 Step 1–4 依次完成 FyraBase + FyraX-Web + FyraHarness 闭环集成。

### Step 1：选型与盘点（路线 B）
- 识别目标业务系统的语言栈（Go / Node / Java / Python）与嵌入形态（独立 Web / FyraX-Web iframe / FyraHarness MCP 或 Cordis Bundle）。
- 默认选择 **OIDC RS256 + PKCE S256**，切勿把 `id_token` 当作业务 API Bearer Token。

### Step 2：接入 FyraBase（身份 + RBAC + 租户隔离 + AI 网关）
- 所有受保护 API / WebSocket 路由校验 `alg == "RS256"`、`token_use == "access_token"`、`aud == clientId`，并强制比对路由目标租户与 Token 中的 `tenant_id`。
- 服务端持 `client_credentials`（`scope=integrations:write`）完成：
  - 启动同步二级模块菜单：`PUT /api/v1/integrations/modules`；
  - 关键待办/审批推铃铛：`POST /api/v1/integrations/notifications`（必填幂等键 `externalId`）。
- 需要 AI 能力时调用受治理 AI 网关 F2 SSE（`ListAIModelDeployments` + `StreamAIInference`）。

### Step 3：接入 FyraX-Web（门户免登 + 主题同步）
- 前端使用 `createFyraEmbedBridge`（`@fyraopen/fyrax-sdk/embed`）：
  - 必须显式配置 `allowedHostOrigins: ["https://fyra.bimcc.com:8444"]`（禁止 `"*"`）；
  - 收到 `MFE_INIT_CONTEXT` 后把 30s 一次性 `ticket` 发往**自身后端**，由自身后端持 `client_id + client_secret` 调 `POST /api/v1/oauth2/embed-tickets:verify` 原子消费；
  - 监听 `onThemeChange` 同步亮/暗主题，嵌入模式隐藏重复顶栏/侧栏。

### Step 4：按需接入 FyraHarness（AI 对话组件 / MCP / Cordis Bundle / 脱离 FyraBase 独立模式）
- **AI 对话 UI 组件**：Vue 3 应用直接安装 `@fyraopen/ai-chat-vue`，非 Vue / React / 老系统直接嵌入 `@fyraopen/ai-chat-widget`（`<fyra-ai-chat>`）。
- **不使用 FyraBase 的独立系统**：按 `docs/standalone-ai-integration-guide.md` 与 `examples/standalone-ai-chat-bff` 实现薄 BFF 代理，后端使用 `HARNESS_AUTH_MODE=trusted-bff`（HMAC-SHA256 断言头）或 `oidc`（自有 JWKS），模型出口配 `HARNESS_LLM_MODE=openai-compatible`，业务数据通过标准 Streamable HTTP MCP 暴露。
- **优先档**：暴露 Streamable HTTP MCP Server，权限复用用户 Token + 业务领域鉴权，强制 `toolLoading: "on-demand"`。
- **深度桌面工作台（FyraX-Desktop）**：按 `examples/harness-plugin-minimal` 编写自包含 Cordis Bundle，并用 `sdks/harness-plugin-kit` 校验零 `workspace:*` 依赖、清单完整且无明文密钥。
- 提交前跑通业务仓库全部测试及安全核对清单（无前端密钥、防重放、防跨租户越权、幂等通知）。

### Step 5：按需接入 FyraSLAM（空间计算 / 3D 重建 / BIM 对齐 / 全景漫游）
- **权威文档与契约**：优先阅读 `docs/fyraslam-integration-guide.md` 与 `contracts/openapi-fyraslam-v1.json`（公网实例 `https://fyraslam.bimcc.com`，实时契约 `GET /api/v1/openapi.json`）。
- **鉴权与 SDK 选型**：底层只需**最小权限服务级 Bearer Token 密钥 + HTTPS JSON API**（Java / Go / C# 等可直接按 OpenAPI 3.1.0 调 REST 接口）；Python 后端使用零依赖 `sdks/fyraslam-py`（`fyraslam-sdk`，推荐 `FyraSlamClient.from_token_file`），TypeScript / Node 20+ 后端使用零依赖 `sdks/fyraslam-ts`（`@fyraopen/fyraslam-sdk`），参考最小示例 `examples/fyraslam-client/`。
- **跨机数据面与安全护栏**：15 项无项目强绑定能力（含 `alignment.dense-bim`、`bim.floor-extract`、`media.extract-views`、`spatial.inspect`、`tour.build`、`reconstruct.run` 等）均通过 `POST /api/v1/compute/jobs`（附 `Idempotency-Key` 与 `Content-Type: application/json`）提交；大文件输入优先使用预签名 OSS/S3 URL + `inputChecksums`（SHA-256），产物与不可变发布文件通过数据面流式下载，Webhook 回调必须使用 `verify_webhook_signature` / `verifyWebhookSignature` 做恒定时间 HMAC-SHA256 验签与时间窗校验。严禁将 Bearer 写令牌暴露到浏览器前端。
