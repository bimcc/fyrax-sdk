# FyraHarness 10 分钟快速部署与开放接入指南

> **重要变更公告（仓库统一收敛）**：原旧仓库 `fyraopen/fyra-ai-sdk` **已正式退役并永久下线删除**。所有 `@fyraopen/*` AI 对话组件、协议客户端、桌面壳、认证套件、诊断工具及多语言后端 SDK 均已**唯一收敛至本公开仓库 `fyraopen/fyrax-sdk`**（GitLab：`https://git.bimcc.com/fyraopen/fyrax-sdk` · GitHub：`https://github.com/bimcc/fyrax-sdk`），统一通过下方公开 npm 注册表免 Token 拉取。

---

## 1. 架构全景图（10 秒看懂各层与 SDK 边界）

```text
+======================================================================================+
| 1. 业务前端 / 客户端交互层（零供应商密钥 · 零 FyraBase 强耦合）                        |
|   - Vue 3 应用         : @fyraopen/ai-chat-vue@2.6.0  (<FyraHarnessChat>)            |
|   - 跨框架 / 老系统    : @fyraopen/ai-chat-widget@2.6.0 (<fyra-ai-chat> Shadow DOM)  |
|   - 纯协议 / 无头集成  : @fyraopen/harness-web-sdk@2.2.1 (rafter.dsh.sse.v1 SSE)     |
|   - 门户/认证/桌面壳   : @fyraopen/fyrax-sdk@2.8.0 (./embed + ./server) · auth-kit   |
|                          @fyraopen/desktop-shell@2.2.1 · @fyraopen/theme-tokens      |
+==========================================+===========================================+
                                           | HTTPS + SSE (Nginx: proxy_buffering off)
                                           v
+======================================================================================+
| 2. 宿主 BFF / Connector Sidecar 层（认证边界 · 权威上下文注入 · HMAC v1/v2 签名）      |
|   - 自建 BFF (Node/Go/PHP/Python) : sdks/ts · sdks/go · sdks/php · sdks/python       |
|   - 零编码单二进制代理 (:8790)     : sdks/connector-sidecar (自动剥离敏感头 + SSE 零缓冲)|
+==========================================+===========================================+
                                           | X-Fyra-Actor/Tenant/Roles/Timestamp/Signature
                                           | 或外部 OIDC Bearer JWT (HARNESS_AUTH_MODE=oidc)
                                           | 或 FyraBase 同域 Cookie (HARNESS_AUTH_MODE=fyraxbase)
                                           v
+======================================================================================+
| 3. FyraHarness Server Mode (:8451 · 纯 Node 24 ESM · SQLite WAL 持久化)               |
|   - Track 1 (Fast Gateway)      : 流式问答 / reasoning.delta / /models / client_tools |
|   - Track 2 (受限 Cordis 池)     : plan-mode / subagent / agent-team / HITL 审批提问  |
|   - 安全护栏                     : canApply=false · SSRF 拦截 · 凭据头 HTTP 400 硬拒   |
+=====================+========================================+=======================+
                      |                                        |
        LLM 适配器     |                                        | 业务工具适配器 (OBO)
                      v                                        v
+--------------------------------------+   +-------------------------------------------+
| 4A. 大模型供给层                      |   | 4B. 业务 Streamable HTTP MCP Server        |
| - 独立模式 (openai-compatible):       |   | - POST /api/dsh/v1/tools/discover-mcp     |
|   DeepSeek / 百炼 / Azure /          |   | - 携带 60s 签名 X-Fyra-MCP-Assertion 头    |
|   本地 Ollama / 私有 vLLM             |   | - 100% 复用业务原有 RBAC，写操作仅返提案   |
| - 套件模式 (fyraxbase-gateway):       |   +-------------------------------------------+
|   FyraBase R7 混合治理网关 + 402 透传 |
+--------------------------------------+

                       ^ 可选脱敏增量云同步 (/sync/push & /sync/pull)
                       |
+======================================================================================+
| 5. FyraX-Desktop（旗舰桌面端 · 本地 FyraHarness Local 内核）                           |
|   - 本地文件/终端/CAD/Page Bridge (data-fyra-*) + 自包含 Cordis 插件                  |
|   - 插件脚手架与合规门禁 : @fyraopen/harness-plugin-kit@1.0.0                         |
+======================================================================================+
```

> **全链路合规验收工具**：`@fyraopen/doctor@1.1.0`（`fyra-doctor`）可一键执行 **`check-app`**（未鉴权 401、iframe 嵌入头、`embed-exchange` 拒绝伪造票据、MCP 未鉴权 401）以及 `harness` / `mcp` / `manifest` / `scan` 自动化验收。

---

## 2. 统一公开安装源与最新包版本矩阵

所有公开 npm 包均托管在 GitLab `fyraopen` 公开注册表（**免 Token 直接拉取**），执行一次配置即可全局生效：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
```

| 包名 / 模块 | 最新版本 | 仓库路径 | 适用语言 / 场景 | 安装命令 |
| :--- | :---: | :--- | :--- | :--- |
| **`@fyraopen/harness-web-sdk`** | `2.2.1` | `sdks/harness-web-sdk` | TS/JS 浏览器 & Node 20+（零依赖 SSE 协议客户端、`reasoning.delta`、`/models`、`client_tools`、HITL、`forkSession`、v2 HMAC） | `npm i @fyraopen/harness-web-sdk@2.2.1` |
| **`@fyraopen/ai-chat-vue`** | `2.6.0` | `sdks/ai-chat-vue` | Vue 3 (`^3.3.0`) 商业级 AI 对话组件库（会话管理、归档/置顶、思考流、多模态附件、自定义 `transport`） | `npm i @fyraopen/ai-chat-vue@2.6.0` |
| **`@fyraopen/ai-chat-widget`** | `2.6.0` | `sdks/ai-chat-widget` | 跨框架 Shadow DOM `<fyra-ai-chat>` Web Component 与单脚本 IIFE（ESM/IIFE 均内置 Vue，零框架依赖） | `npm i @fyraopen/ai-chat-widget@2.6.0` |
| **`@fyraopen/fyrax-sdk`** | `2.8.0` | `sdks/ts` | TS/Node/浏览器同构 SDK（FyraBase 控制面 + `./embed` `createFyraEmbedAuthController` + `./server` fail-closed 后端鉴权与 `verifyMcpAssertion`） | `npm i @fyraopen/fyrax-sdk@2.8.0` |
| **`@fyraopen/auth-kit`** | `1.2.0` | `sdks/auth-kit` | 业务前端认证套件（收敛至 `createFyraEmbedAuthController`，`/elements` 内置 Vue，Hosted OIDC PKCE + `embed-ticket` + `<FyraUserMenu>`） | `npm i @fyraopen/auth-kit@1.2.0` |
| **`@fyraopen/idp-login-ui`** | `1.1.0` | `sdks/idp-login-ui` | 第一方 IdP 与私有化 L3 同源白标登录页（扫码/企微/图形验证码/TOTP + 双语零黑话错误） | `npm i @fyraopen/idp-login-ui@1.1.0` |
| **`@fyraopen/desktop-shell`** | `2.2.1` | `sdks/desktop-shell` | 轻量 PC 白标桌面壳 `FyraX-Desktop-Lite`（RFC 8252 PKCE + SVG 扫码 + OS 加密会话） | `npm i @fyraopen/desktop-shell@2.2.1` |
| **`@fyraopen/theme-tokens`** | `1.0.0` | `sdks/theme-tokens` | ADR-011 L1.5 CSS 变量视觉规范（亮/暗主题与品牌色同步） | `npm i @fyraopen/theme-tokens@1.0.0` |
| **`@fyraopen/doctor`** | `1.1.0` | `sdks/doctor-cli` | 零依赖合规诊断 CLI（`fyra-doctor check-app / manifest / harness / mcp / scan / all`） | `npx @fyraopen/doctor@1.1.0 --help` |
| **`@fyraopen/harness-plugin-kit`** | `1.0.0` | `sdks/harness-plugin-kit` | FyraHarness / FyraX-Desktop 自包含 Cordis 插件合规校验 CLI 与 MCP 助手 | `npm i -D @fyraopen/harness-plugin-kit@1.0.0` |
| **`@fyraopen/fyraslam-sdk`** | `1.0.0` | `sdks/fyraslam-ts` | FyraSLAM 空间计算与 3DGS 重建零依赖 TS SDK | `npm i @fyraopen/fyraslam-sdk@1.0.0` |
| **`sdks/go`** | `v1.x` | `sdks/go` | Go 1.23+ 零依赖后端 SDK（OIDC JWKS、Embed Ticket、Trusted-BFF HMAC v1/v2、MCP OBO） | `go get github.com/bimcc/fyrax-sdk/sdks/go` |
| **`sdks/php`** | `1.x` | `sdks/php` | PHP 8.1+ 零依赖 PSR-4 薄 SDK（`fyraopen/fyrax-sdk`） | Composer Path/VCS 或拷贝 `sdks/php/src` |
| **`sdks/python`** | `1.0.0` | `sdks/python` | Python 3.11+ 零依赖标准库 SDK（`fyraopen-sdk`） | `pip install "git+https://github.com/bimcc/fyrax-sdk.git#subdirectory=sdks/python"` |
| **`sdks/connector-sidecar`** | `1.0.0` | `sdks/connector-sidecar` | 语言无关单二进制 Go 代理（`:8790`：自动签 HMAC + 零缓冲 SSE + `/local/*`） | `go build` 或 `docker compose --profile sidecar` |

---

## 3. 按场景 10 分钟上手（3 种接入模式）

### Mode 1：仅接入商业级 AI 聊天 UI（2 分钟 · 无 FyraBase · 无 FyraHarness）

适合已有自研大模型接口（Dify / LangChain / FastAPI / Spring AI / OpenAI）的团队，直接注入 `transport` 回调即可复用全部前端交互能力：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/ai-chat-vue@2.6.0
# 或跨框架零 Vue 依赖 Web Component：
npm install @fyraopen/ai-chat-widget@2.6.0
```

**Vue 3 示例**：

```vue
<template>
  <FyraHarnessChat
    mode="full"
    title="智能业务助手"
    :show-session-sidebar="true"
    :allow-archive="true"
    :scope-context="{ scope_kind: 'order', scope_id: 'WO-2026-0088', scope_title: '设备巡检工单' }"
    :transport="customTransport"
  />
</template>

<script setup lang="ts">
import { FyraHarnessChat, type HarnessCustomTransport } from "@fyraopen/ai-chat-vue";
import "@fyraopen/ai-chat-vue/style.css";

const customTransport: HarnessCustomTransport = async (req) => {
  const res = await fetch("/api/my-ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: req.prompt, sessionId: req.sessionId, scope: req.scopeContext }),
    signal: req.signal,
  });
  const data = await res.json();
  req.emitDelta(data.answer);
  return { model: data.model ?? "custom-llm", provider: "my-backend" };
};
</script>
```

**原生 HTML / React / 老系统单脚本示例**：

```html
<script src="/assets/fyra-ai-chat-widget.iife.js"></script>
<fyra-ai-chat id="ai" mode="drawer" show-trigger="true" allow-archive="true"></fyra-ai-chat>
<script>
  const el = document.getElementById("ai");
  el.transport = async (req) => ({ text: "自定义回复：" + req.prompt, model: "qwen-plus", provider: "custom" });
</script>
```

---

### Mode 2：独立部署 FyraHarness Server Mode（10 分钟 · 无 FyraBase）

保留企业自有账号体系与任意大模型（DeepSeek / 阿里云百炼 / Azure OpenAI / 本地 Ollama / 私有 vLLM），同时获得完整多轮 SQLite 持久化、思考流、多模态、只读提案与业务 MCP 工具编排。

#### Step 1：获取并启动独立 FyraHarness Server Mode（二选一）

**方式 A（最简 · 推荐）：直接从 FyraRelease / 腾讯 COS 下载 250 KiB 零依赖独立制品包（免 Docker / 免私有仓权限）**

只需宿主机具备 Node.js 24+（零 `npm install`，内置 `node:sqlite` + systemd 模板 + SHA-256 校验清单）：

```bash
# 1) 一键下载最新公开发布包（302 自动跳转腾讯 COS 签名直链，约 250 KiB）
curl -fL "https://fyrax.bimcc.com/api/v1/latest/fyraharness-server/linux/universal/beta" \
  -o fyraharness-server.tar.gz
tar -xzf fyraharness-server.tar.gz
cd fyraharness-server-*

# 2) 配置高熵 HMAC 密钥与模型供应商（DeepSeek / 百炼 / Azure / vLLM / Ollama）
cp .env.standalone.example .env.standalone
openssl rand -hex 32   # 填入 .env.standalone 的 HARNESS_BFF_HMAC_SECRET

# 3) 直接启动（或按包内 fyraharness-server.service.example 托管给 systemd）
node --env-file=.env.standalone products/fyrax/server-mode/dsh-server-gateway.mjs
```

> 检查是否有更新版本：`curl -s "https://fyrax.bimcc.com/api/v1/updates/check?package=fyraharness-server&platform=linux&arch=universal&channel=beta&version=0.3.0-rc.2"`。

**方式 B：Docker Compose 一键部署模板**（完整配置与可选 Go Connector Sidecar 见 [`examples/fyraharness-standalone-deploy/`](../examples/fyraharness-standalone-deploy/README.md)）

```bash
git clone https://github.com/bimcc/fyrax-sdk.git
cd fyrax-sdk/examples/fyraharness-standalone-deploy
cp .env.example .env

# 1) 生成高熵 HMAC 密钥填入 .env 的 HARNESS_BFF_HMAC_SECRET，并填写 LLM 配置
openssl rand -hex 32

# 2) 启动 FyraHarness Server Mode (:8451, SQLite 持久化到 fyraharness_data:/data)
docker compose up -d

# 3) 若后端是 Java / PHP / .NET / 老系统，追加 --profile sidecar 同时拉起免编码 Go Sidecar (:8790)
docker compose --profile sidecar up -d
```

#### Step 2：接通宿主 BFF（或 Connector Sidecar）与 Nginx SSE

- **零编码路线（Connector Sidecar `:8790`）**：你的业务后端验证用户登录态后，只需把请求转发到本机 `http://127.0.0.1:8790/api/dsh/v1/*`，并在服务端附加 `X-Sidecar-Actor`、`X-Sidecar-Tenant`、`X-Sidecar-Roles`，Sidecar 自动签发 v2 HMAC 并以 `FlushInterval: -1` 零缓冲透传 SSE。
- **代码集成路线（Go / Node / Python / PHP）**：直接调用对应 SDK 的 `TrustedBffSigner`（或在 Node 端参考 [`examples/standalone-ai-chat-bff/server.mjs`](../examples/standalone-ai-chat-bff/server.mjs)，支持 `MOCK_HARNESS=1` 零后端 10 秒体验）。
- **Nginx 反代必备**：参考 [`examples/fyraharness-standalone-deploy/nginx-sse.conf.example`](../examples/fyraharness-standalone-deploy/nginx-sse.conf.example)，确保开启 `proxy_http_version 1.1`、`proxy_buffering off`、`proxy_cache off`、`add_header X-Accel-Buffering no always`、`proxy_read_timeout 300s`。

#### Step 3：接入前端 AI 组件并自动发现业务 MCP 工具

```ts
import { createHarnessWebClient } from "@fyraopen/harness-web-sdk";

const client = createHarnessWebClient({
  baseUrl: "/api/ai", // 指向你的宿主 BFF（浏览器严禁持有任何 API Key 或 HMAC 密钥）
  credentials: "same-origin",
  appId: "acme-erp",
  scopeContext: { scope_kind: "order", scope_id: "WO-2026-0088", scope_title: "主轴检修工单" },
});
const models = await client.listModels(); // FyraAIx v0.3 /models 能力发现
```

若要让 AI 按当前用户权限实时查询你的业务库，暴露一个标准 **Streamable HTTP MCP Server**（可参考 ~60 行零依赖可运行示例 [`examples/mcp-server-minimal/server.mjs`](../examples/mcp-server-minimal/server.mjs)，使用 `@fyraopen/fyrax-sdk/server` 的 `verifyMcpAssertion` fail-closed 验签；并在 `.env` 加入 `HARNESS_ALLOWED_MCP_ENDPOINTS` 与 `HARNESS_MCP_ASSERTION_SECRET`），然后通过 **Connector Sidecar `:8790`（自动签发 HMAC v2）** 或带 HMAC 签名的 BFF 发起一键自动发现（注意：在 `trusted-bff` 模式下直接无签名 curl `:8451` 会被安全拦截返回 HTTP `401`）：

```bash
# 方式 1（推荐）：经由本机 Connector Sidecar (:8790) 自动签发 HMAC v2 调用 discover-mcp
curl -X POST http://127.0.0.1:8790/api/dsh/v1/tools/discover-mcp \
  -H "Content-Type: application/json" \
  -H "X-Sidecar-Actor: admin" \
  -H "X-Sidecar-Tenant: default" \
  -H "X-Sidecar-Roles: tenant_admin" \
  -d '{"appId": "acme-erp", "mcpEndpoint": "http://127.0.0.1:9100/mcp"}'

# 方式 2（无 Sidecar）：使用 HMAC v2 签名直调 :8451（Node 端亦可使用 signTrustedBffHeaders）
TS=$(date +%s)
CANONICAL="${TS}.default.admin.tenant_admin.POST./api/dsh/v1/tools/discover-mcp"
SIG="sha256=$(printf '%s' "$CANONICAL" | openssl dgst -sha256 -hmac "$HARNESS_BFF_HMAC_SECRET" | awk '{print $2}')"
curl -X POST http://127.0.0.1:8451/api/dsh/v1/tools/discover-mcp \
  -H "Content-Type: application/json" \
  -H "X-Fyra-Actor: admin" -H "X-Fyra-Tenant: default" -H "X-Fyra-Roles: tenant_admin" \
  -H "X-Fyra-Timestamp: $TS" -H "X-Fyra-Signature-Version: v2" -H "X-Fyra-Signature: $SIG" \
  -d '{"appId": "acme-erp", "mcpEndpoint": "http://127.0.0.1:9100/mcp"}'
```

> 业务 MCP 服务端使用 `@fyraopen/fyrax-sdk/server`（`verifyMcpAssertion`）、`sdks/go`、`sdks/python` 或 `sdks/php` 校验 60 秒短期签名头 `X-Fyra-MCP-Assertion`（未携带或验签失败一律返回 HTTP `401`），100% 复用自有 RBAC；任何写库操作必须返回只读提案（`canApply: false`）。

#### Step 4：用 `curl` 与 `fyra-doctor` 完成端到端验收

```bash
# 1. 验证健康与独立模式就绪（返回 status: "ok" 且 standalone_ready: true）
curl -s http://127.0.0.1:8451/api/dsh/v1/healthz

# 2. 一键合规诊断（健康、CORS、浏览器凭据头硬拦截、Trusted-BFF 签名、SSE 头）
npx @fyraopen/doctor@1.1.0 harness \
  --url http://127.0.0.1:8451 \
  --origin https://app.example.com \
  --bff-secret "$HARNESS_BFF_HMAC_SECRET" \
  --actor doctor \
  --tenant default

# 3. 业务应用全栈 fail-closed 合规诊断（受保护 API 401、iframe 嵌入头、embed-exchange、MCP 未鉴权 401）
npx @fyraopen/doctor@1.1.0 check-app \
  --url https://app.example.com \
  --api-path /api/orders \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url http://127.0.0.1:9100/mcp \
  --host-origin https://fyrax.bimcc.com

# 4. 如有业务 MCP 端点与前端源码，一并校验合规与零密钥
npx @fyraopen/doctor@1.1.0 mcp --url http://127.0.0.1:9100/mcp
npx @fyraopen/doctor@1.1.0 scan ./src
```

---

### Mode 3：完整 FyraBase 全家桶 + `embed-ticket` + Cordis 插件

当你已部署或升级至 **FyraBase + FyraX-Web（`https://fyrax.bimcc.com`）+ FyraX-Desktop** 时，**前端 AI 组件零重写**，按以下 3 步解锁统一身份、工作区实时上下文、R7 模型配额计费与跨端云同步：

#### Step 1：切换 FyraHarness 服务端为 FyraBase 套件模式

```bash
export FYRAHARNESS_HOST=127.0.0.1
export FYRAHARNESS_PORT=8451
export HARNESS_AUTH_MODE=fyraxbase
export HARNESS_LLM_MODE=auto
export FYRAXBASE_AI_GATEWAY_URL="http://127.0.0.1:15430"
export FYRAHARNESS_SESSION_STORAGE=sqlite
export FYRAHARNESS_SESSION_DIR="/var/lib/fyraharness/sessions"
export FYRAHARNESS_SQLITE_FILE="/var/lib/fyraharness/sessions.sqlite"
node products/fyrax/server-mode/dsh-server-gateway.mjs
```

#### Step 2：接入 `FyraX-Web` / `FyraX-Desktop` 30s `embed-ticket` 免登控制器与前端认证套件

```bash
npm install @fyraopen/fyrax-sdk@2.8.0 @fyraopen/auth-kit@1.2.0 @fyraopen/ai-chat-vue@2.6.0
```

```ts
import {
  createFyraEmbedAuthController,
  FYRA_DESKTOP_APP_ORIGIN,
} from "@fyraopen/fyrax-sdk/embed";

// 唯一推荐模式（切勿手写 createFyraEmbedBridge + fetch("/api/auth/embed-exchange")）：
const embedAuth = createFyraEmbedAuthController({
  allowedHostOrigins: ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN],
  async exchangeTicket(ticket, ctx) {
    // 将 30s 单次票据交给后端（可用 @fyraopen/fyrax-sdk/server 或 sdks/go）调用 embed-tickets:verify 换取本地会话
    const res = await fetch("/api/auth/embed-exchange", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, workspaceId: ctx?.workspaceId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  onThemeChange(theme) {
    document.documentElement.dataset.theme = theme;
  },
  onSessionLogout() {
    window.location.reload();
  },
});

await embedAuth.bootstrap();
```

前端 `<FyraHarnessChat>` 只需开启 `:show-model-pill="true"` 与 `:show-cloud-sync="true"`，即可自动接入 R7 模型路由（含 HTTP 402 配额指引）与桌面/Web 跨端会话同步。开发期无需部署 FyraBase，可直接用浏览器打开 [`examples/mfe-host-sandbox/index.html`](../examples/mfe-host-sandbox/index.html) 本地联调。

#### Step 3：开发并验收 `FyraX-Desktop` 自包含 Cordis 插件

```bash
# 参考最小自包含插件示例 examples/harness-plugin-minimal，并在打包上架前运行合规门禁：
npx @fyraopen/harness-plugin-kit@1.0.0 verify ./my-cordis-plugin
# 或直接在本仓库校验示例包：
node sdks/harness-plugin-kit/bin/verify-plugin.mjs examples/harness-plugin-minimal
```

---

## 4. 下一步深入阅读

- **一键独立部署模板**：[`examples/fyraharness-standalone-deploy/`](../examples/fyraharness-standalone-deploy/README.md)（`docker-compose.yml` / `.env.example` / `nginx-sse.conf.example`）
- **可运行独立 BFF 演示**：[`examples/standalone-ai-chat-bff/`](../examples/standalone-ai-chat-bff/server.mjs)（`MOCK_HARNESS=1` 10 秒本地运行）
- **双轨接入详解与排错 FAQ**：[`docs/standalone-ai-integration-guide.md`](standalone-ai-integration-guide.md)
- **产品总体架构与全栈集成权威指南**：[`docs/product-architecture-and-integration-guide.md`](product-architecture-and-integration-guide.md)
- **FyraBase 多语言后端与 OIDC 接入指南**：[`docs/fyraxbase-backend-guide.md`](fyraxbase-backend-guide.md)
