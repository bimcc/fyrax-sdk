# FyraX SDK — Official Open Integration Kit for FyraBase, FyraX-Web & FyraHarness

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**零授权公开获取、零外部运行时依赖、面向开发者与 AI 编程代理（Coding Agents）的 Fyra 全生态官方接入套件与跨团队协同仓库。**

> **仓库收敛提示**：原 `fyraopen/fyra-ai-sdk` 已退役并永久删除，所有 `@fyraopen/*` AI 与平台 SDK 均已唯一统一至本仓库 `fyraopen/fyrax-sdk`。想 10 分钟跑通 FyraHarness 部署与接入？直达 **[《FyraHarness 10 分钟快速部署与开放接入指南》](docs/fyraharness-10min-quickstart.md)** 与 **[一键独立部署模板](examples/fyraharness-standalone-deploy/README.md)**。

| 公开镜像 | 地址 | 用途 |
| :--- | :--- | :--- |
| **GitLab（内网/公网主镜像）** | `https://git.bimcc.com/fyraopen/fyrax-sdk` | 源码、Issue 跨仓工单总线、NPM 公开包注册表（`fyraopen` Group） |
| **GitHub（公网镜像）** | `https://github.com/bimcc/fyrax-sdk` | 零授权公网 `git clone`、Go Module 直接拉取（`github.com/bimcc/fyrax-sdk/sdks/go`）、社区协作 |

---

## 生态架构总览（四层解耦 × `@fyraopen/*` 接缝包）

```text
+========================================================================================+
| Layer 4 · 领域业务应用与 MCP 生态 (ERP / OA / CRM / FyraChat / FyraFileBox / FyraSLAM)  |
|   接缝包 : sdks/go · sdks/php · sdks/python · sdks/connector-sidecar (:8790)           |
|            @fyraopen/fyrax-sdk/server@2.8.0 · @fyraopen/doctor@1.1.0 (check-app CLI)   |
+===========================================+============================================+
                                            | Streamable HTTP MCP (OBO) / OIDC / REST
                                            v
+========================================================================================+
| Layer 3 · FyraX-Web / FyraX-Desktop / FyraX-Desktop-Lite / Mobile（统一工作台与轻壳）   |
|   接缝包 : @fyraopen/fyrax-sdk@2.8.0 (./embed fyra.mfe.v1) · @fyraopen/auth-kit@1.2.0  |
|            @fyraopen/idp-login-ui@1.1.0 · @fyraopen/desktop-shell@2.2.1                |
|            @fyraopen/theme-tokens@1.0.0 · sdks/flutter                                 |
+============================+======================================+====================+
                             | rafter.dsh.sse.v1 (SSE)              | OIDC / Embed Ticket
                             v                                      v
+----------------------------------------------+   +-------------------------------------+
| Layer 2 · FyraHarness (AI 智能体运行时 :8451) |   | Layer 1 · FyraBase (控制面 · 可选)   |
|  - Server Mode (可独立零 FyraBase 部署)       |   |  - 唯一 IAM/OIDC IdP & 多租户 RBAC   |
|  - Local 内核 (内嵌于 FyraX-Desktop)          |   |  - 应用商店 & fyra.app-manifest.v1   |
|  接缝包: @fyraopen/harness-web-sdk@2.2.1      |   |  - R7 混合 AI 网关 & 计量账本         |
|          @fyraopen/ai-chat-vue@2.6.0          |   |  统一入口: https://fyrax.bimcc.com   |
|          @fyraopen/ai-chat-widget@2.6.0       |   |  接缝包: @fyraopen/fyrax-sdk@2.8.0   |
|          @fyraopen/harness-plugin-kit@1.0.0   |   |          sdks/go · php · python    |
+----------------------------------------------+   +-------------------------------------+
```

> **必读权威文档**：
> - **10 分钟快速部署与接入**：**[《FyraHarness 10 分钟快速部署与开放接入指南》](docs/fyraharness-10min-quickstart.md)** · **[Docker / Sidecar / Nginx 一键部署模板](examples/fyraharness-standalone-deploy/README.md)**
> - **产品总体架构与全栈集成权威指南**（面向业务/架构师/全端开发者）：**[《Fyra 生态产品总体架构与全栈集成权威指南》](docs/product-architecture-and-integration-guide.md)**
> - **架构收敛总纲（ADR-011 / ADR-017）**：**[《Fyra 全生态统一身份、宿主容器协议、分级壳体与 AI 智能体收敛总纲（ADR-011）》](docs/architecture-convergence-charter.md)** 与 **[《桌面端登录强收敛与人性化认证错误治理规范（ADR-017）》](docs/architecture-desktop-login-convergence.md)**

---

## 10 分钟快速安装与集成速查表

```bash
# 第一步（全局仅需一次）：配置 GitLab fyraopen 公开 npm 注册表（免 Token 直接拉取）
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
```

| 集成需求 | 推荐包 / 模板 | 最新版本 | 一行命令 / 入口 |
| :--- | :--- | :---: | :--- |
| **下载独立 FyraHarness 服务端（推荐 · 免 Docker / 免私仓）** | `fyraharness-server`（FyraRelease + 腾讯 COS 直下，250 KiB 零依赖） | **`0.3.0-rc.2`** | `curl -fL "https://fyrax.bimcc.com/api/v1/latest/fyraharness-server/linux/universal/beta" -o fyraharness-server.tar.gz && tar -xzf fyraharness-server.tar.gz` |
| **独立部署 FyraHarness（Docker / Sidecar 模板）** | `examples/fyraharness-standalone-deploy` | `0.3.0-rc.2` | `cd examples/fyraharness-standalone-deploy && cp .env.example .env && docker compose up -d` |
| **Vue 3 企业级 AI 聊天组件** | `@fyraopen/ai-chat-vue` | **`2.6.0`** | `npm i @fyraopen/ai-chat-vue@2.6.0` |
| **跨框架 `<fyra-ai-chat>` 微件（零 Vue 依赖）** | `@fyraopen/ai-chat-widget` | **`2.6.0`** | `npm i @fyraopen/ai-chat-widget@2.6.0` |
| **零依赖 SSE 协议客户端** | `@fyraopen/harness-web-sdk` | **`2.2.1`** | `npm i @fyraopen/harness-web-sdk@2.2.1` |
| **FyraBase + `./embed` 容器桥 + `./server` 后端中间件** | `@fyraopen/fyrax-sdk` | **`2.8.0`** | `npm i @fyraopen/fyrax-sdk@2.8.0` |
| **业务前端 OIDC / Embed 登录组件** | `@fyraopen/auth-kit` | **`1.2.0`** | `npm i @fyraopen/auth-kit@1.2.0` |
| **第一方 / L3 白标同源登录页** | `@fyraopen/idp-login-ui` | **`1.1.0`** | `npm i @fyraopen/idp-login-ui@1.1.0` |
| **轻量 PC 白标桌面壳** | `@fyraopen/desktop-shell` | **`2.2.1`** | `npm i @fyraopen/desktop-shell@2.2.1` |
| **L1.5 CSS 变量主题规范** | `@fyraopen/theme-tokens` | **`1.0.0`** | `npm i @fyraopen/theme-tokens@1.0.0` |
| **合规诊断 CLI (`fyra-doctor` / `check-app`)** | `@fyraopen/doctor` | **`1.1.0`** | `npx @fyraopen/doctor@1.1.0 check-app --url https://app.example.com` |
| **FyraHarness 插件校验工具** | `@fyraopen/harness-plugin-kit` | **`1.0.0`** | `node sdks/harness-plugin-kit/bin/verify-plugin.mjs examples/harness-plugin-minimal` |
| **FyraSLAM 空间计算 TS SDK** | `@fyraopen/fyraslam-sdk` | **`1.0.0`** | `npm i @fyraopen/fyraslam-sdk@1.0.0` |
| **多语言后端 & 零编码 Sidecar** | `sdks/go` · `php` · `python` · `connector-sidecar` | `1.x` | `go get github.com/bimcc/fyrax-sdk/sdks/go` · `docker compose --profile sidecar up -d` |

---

## 1. 先选接入路线：有 FyraBase 还是无需 FyraBase？

无论你的系统**是否使用 FyraBase 底座**，都可以直接按需消费本仓库公开套件（完整对比、环境变量清单、多语言签名与部署步骤见 **[FyraHarness 10 分钟快速指南](docs/fyraharness-10min-quickstart.md)** 与 **[AI 能力双轨接入权威指南](docs/standalone-ai-integration-guide.md)**）：

| 你的场景 | 是否需要 FyraBase | 是否需要 FyraHarness | 推荐消费包与核心文档 |
| :--- | :---: | :---: | :--- |
| **路线 A1：只要商业级 AI 聊天前端**（对接你自己的 AI 接口/工作流） | **不需要** | **不需要** | `@fyraopen/ai-chat-vue@2.6.0`（Vue 3，传入 `transport`）或 `@fyraopen/ai-chat-widget@2.6.0`（跨框架 `<fyra-ai-chat>`，内置 Vue 零框架依赖）→ [指南第二节](docs/standalone-ai-integration-guide.md#二路线-a1仅接入商业级-ai-聊天-ui无需-fyrabase--无需-fyraharness) |
| **路线 A2：要完整 AI 智能体引擎 + 聊天组件**（保留客户自有账号体系与模型） | **不需要** | **需要**（独立 Server Mode） | 独立部署 `FyraHarness Server Mode`（`HARNESS_AUTH_MODE=trusted-bff` 或 `oidc` + `HARNESS_LLM_MODE=openai-compatible`）+ `Connector Sidecar` / 业务 MCP（见 [最小可运行 MCP 示例](examples/mcp-server-minimal/server.mjs)）+ `@fyraopen/ai-chat-{vue,widget}@2.6.0` → **[一键部署模板](examples/fyraharness-standalone-deploy/README.md)** · [指南第三节](docs/standalone-ai-integration-guide.md#三路线-a2独立部署-fyraharness--ai-组件无需-fyrabase) · [可运行 BFF 示例](examples/standalone-ai-chat-bff) |
| **路线 B：完整 Fyra 全家桶生态接入**（统一 SSO/组织/工作区/门户/模型计费/AI） | **需要** | **需要**（共享或托管） | `@fyraopen/fyrax-sdk@2.8.0`（`./embed` + `./server`）/ `sdks/go` + **`@fyraopen/auth-kit@1.2.0`** + `@fyraopen/ai-chat-{vue,widget}@2.6.0` + `@fyraopen/desktop-shell@2.2.1` + `@fyraopen/doctor@1.1.0` → [后端接入指南](docs/fyraxbase-backend-guide.md) · [前端认证套件指南](docs/auth-ui-integration-guide.md) · [桌面端登录收敛规范（ADR-017）](docs/architecture-desktop-login-convergence.md) · [指南第四节](docs/standalone-ai-integration-guide.md#四路线-b有-fyrabase完整-fyra-套件接入) |

### 核心生态底座与统一 SDK 目录总览

桌面客户端接入 **[统一软件更新与在线模块权益（试点）](sdks/software-delivery/README.md)**：公开查更新无需登录；登录免费、每日签到、邀请和积分兑换复用 FyraBase，离线试用沿用本地许可。见 [只读接入示例](examples/software-delivery)。

| 生态底座 | 本仓库提供的公开能力 | 适用场景 |
| :--- | :--- | :--- |
| **FyraBase**（控制面 / IAM / RBAC / AI 网关） | `sdks/go`（Go 零依赖 SDK，含 `EmbedExchangeHandler` / `RequireWorkspaceMatch` / `RequireAction` / `SignTrustedBffHeaders` / `VerifyMcpAssertion`）、**`sdks/connector-sidecar`**（语言无关单二进制接入代理）、**`sdks/php`**（PHP 8.1+ 零依赖薄 SDK，默认 fail-closed MCP 验签）、**`sdks/python`**（Python 3.11+ 零依赖薄 SDK，含 RS256 JWKS 验签与默认 fail-closed MCP 验签）、`sdks/ts`（`@fyraopen/fyrax-sdk@2.8.0`，含 `./server` fail-closed Node 后端鉴权中间件与 `verifyMcpAssertion`）、`contracts/openapi-v2-core.yaml`、**`contracts/fyra-app-manifest-v1.schema.json`** | RS256/ES256 本地 JWKS 验签、HTTP/WS 鉴权与租户/工作区隔离中间件、OIDC PKCE、30s iframe 验票、`fyra.app-manifest.v1` 一键纳管、二级模块同步、铃铛提醒推送、F2 AI 流式网关、任意后端语言 1 小时零摩擦接通 |
| **FyraX-Web & FyraX-Desktop-Lite**（统一浏览器工作台、前端认证套件、轻量视觉套件与白标 PC 桌面壳） | `sdks/ts` 子入口 `@fyraopen/fyrax-sdk/embed`（`2.8.0`，唯一推荐 `createFyraEmbedAuthController` 含 `FYRA_DESKTOP_APP_ORIGIN`、`session.logout` 联动与防竞态刷票 + Host `createFyraHostBridge`）+ **`sdks/auth-kit`（`@fyraopen/auth-kit@1.2.0`，已收敛至 `createFyraEmbedAuthController`，`/elements` 自带 Vue 零框架依赖）** + **`sdks/idp-login-ui`（`@fyraopen/idp-login-ui@1.1.0`）** + **`sdks/theme-tokens`（`@fyraopen/theme-tokens@1.0.0`）** + **`sdks/desktop-shell`（`@fyraopen/desktop-shell@2.2.1`）** + `contracts/fyra-mfe-v1.schema.json` + `examples/web-fyrabox-embed` + **`examples/mfe-host-sandbox`** | 统一五支柱 `fyra.mfe.v1` 严格 Origin 容器桥、零密码输入框 Hosted OIDC PKCE + `embed-ticket` 双态认证与标准头像菜单 `<FyraUserMenu>`、第一方/L3 白标同源登录页 `<FyraIdpLogin>`（含风险图形验证码/扫码/企业微信/两步验证与 ADR-017 全双语零黑话错误本地化）、免部署浏览器宿主模拟器、L1.5 CSS 变量与轻量 PC 白标桌面壳 |
| **FyraHarness**（AI 智能体运行时，含 `FyraX-Desktop` 与独立 Server Mode） | `sdks/harness-plugin-kit`（`@fyraopen/harness-plugin-kit@1.0.0`）、**`sdks/doctor-cli`（`@fyraopen/doctor@1.1.0` 含 `check-app` fail-closed 全栈诊断 CLI）**、**`sdks/harness-web-sdk`（`@fyraopen/harness-web-sdk@2.2.1`）**、**`sdks/ai-chat-vue`（`@fyraopen/ai-chat-vue@2.6.0`）**、**`sdks/ai-chat-widget`（`@fyraopen/ai-chat-widget@2.6.0`）** + `contracts/harness-sse-v1.schema.json` + `contracts/golden-vectors.v1.json` + `examples/standalone-ai-chat-bff` + **`examples/mcp-server-minimal`** + **`examples/fyraharness-standalone-deploy`** | Streamable HTTP MCP 自动发现与 OBO 验签、DSH Cordis Bundle 与 `fyra-doctor` 合规校验、零依赖 `rafter.dsh.sse.v1` SSE 客户端（`reasoning.delta` / `reasoningEffort` / FyraAIx v0.3 `/models` / `client_tools` / Track 2 HITL / `forkSession` / v2 `signTrustedBffHeaders`）、Vue 3 企业级 AI 对话组件库与跨框架 `<fyra-ai-chat>` |
| **FyraSLAM**（空间计算、BIM 稠密对齐、3DGS 重建与全景漫游/AR 算力服务） | **`sdks/fyraslam-ts`（`@fyraopen/fyraslam-sdk@1.0.0`）**、**`sdks/fyraslam-py`（`fyraslam-sdk@1.0.0`）**、`contracts/openapi-fyraslam-v1.json`（OpenAPI 3.1.0，15 项无项目强绑定算力能力）+ `examples/fyraslam-client` + `docs/fyraslam-integration-guide.md` | 360° 全景透视抽帧、SVF/网格 BIM 楼层提取、零先验/1-Click BIM 稠密对齐、2DGS/3DGS 实景三维重建、`panorama-tour/1` 全景漫游与 `ar-pack/1` AR 定位包烘焙、通用 3D 资产体检（预签名 OSS URL + SHA-256 核验 + 不可变产物/发布下载 + HMAC-SHA256 Webhook） |

> 完整产品命名矩阵（`FyraBase`、`FyraX-Web`、`FyraX-Desktop`、`FyraX-Desktop-Lite`、`FyraHarness`、`FyraXCode Studio`、`FyraChat`、`FyraFileBox`、`FyraX SDK`）、端口速查与工程向后兼容边界，请参阅 **[品牌与产品术语表](docs/brand-and-product-glossary.md)**。

---

## 2. 30 秒快速开始

### Go 后端（零外部依赖，免 Token 直接拉取）

```bash
go get github.com/bimcc/fyrax-sdk/sdks/go@v1.1.0
```

完整最小可运行后端示例见 [examples/go-oidc-embed-bell/main.go](examples/go-oidc-embed-bell/main.go)，多语言（Go / Node / Spring Boot 3 / PHP / Python / Sidecar / cURL）指南见 [docs/fyraxbase-backend-guide.md](docs/fyraxbase-backend-guide.md)。

### TypeScript / Node.js / 浏览器（含唯一推荐嵌入式认证控制器 + Fail-Closed 后端中间件，`@fyraopen/fyrax-sdk@2.8.0`）

```bash
# 从 GitLab fyraopen 公开 npm 源安装（无需 Token）：
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyrax-sdk@2.8.0
```

```ts
import {
  createFyraEmbedAuthController,
  FYRA_DESKTOP_APP_ORIGIN,
} from "@fyraopen/fyrax-sdk/embed";

// 唯一推荐模式：统一处理 URL ?ticket=、postMessage 握手、单飞防重入、工作区切换与 session.logout
const embedAuth = createFyraEmbedAuthController({
  allowedHostOrigins: ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN],
  async exchangeTicket(ticket, ctx) {
    // 严禁把 client_secret 放进浏览器！把 30s 票据交给你自己的后端验票：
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
    // 宿主广播全局登出：清理本地会话状态
    window.location.reload();
  },
});

await embedAuth.bootstrap();
```

Node.js 后端配套使用 `@fyraopen/fyrax-sdk/server`（零外部依赖、fail-closed 401，详见 [sdks/ts/README.md](sdks/ts/README.md)）：

```ts
import { createFyraServerAuth, requireAction } from "@fyraopen/fyrax-sdk/server";

const auth = createFyraServerAuth({
  baseUrl: process.env.FYRA_BASE_URL!,
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  sessionSecret: process.env.FYRA_SESSION_SECRET!, // >= 32 字节，严禁硬编码
  allowedOrigins: ["https://fyrax.bimcc.com", "dsh-app://app"],
});

app.post("/api/auth/embed-exchange", (req, res) => auth.handleEmbedExchange(req, res));
app.use("/api", auth.createNodeMiddleware()); // 未鉴权默认 401，零匿名兜底
app.post("/api/orders/approve", requireAction("orders:approve"), approveOrderHandler);
```

### 前端认证套件与第一方白标登录页（ADR-016 / ADR-017：`@fyraopen/auth-kit@1.2.0` & `@fyraopen/idp-login-ui@1.1.0`）

业务系统严禁自绘密码登录页——接入 FyraBase 前端直接安装 `@fyraopen/auth-kit`；第一方控制面或私有化 L3 同源白标门户安装 `@fyraopen/idp-login-ui`（完整文档见 [docs/architecture-auth-kit-and-idp-login.md](docs/architecture-auth-kit-and-idp-login.md)、[docs/architecture-desktop-login-convergence.md](docs/architecture-desktop-login-convergence.md) 与 [docs/auth-ui-integration-guide.md](docs/auth-ui-integration-guide.md)）：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
# 所有业务应用（Vue 3 / 零 Vue core / 自带 Vue 零框架依赖 Shadow DOM /elements / IIFE）：
npm install @fyraopen/auth-kit@1.2.0
# 第一方 IdP 与私有化 L3 同源白标登录页（内置 ADR-011 同源护栏 + 图形验证码 + 扫码/短信/企业微信/TOTP）：
npm install @fyraopen/idp-login-ui@1.1.0
```

### 独立 AI 对话组件与非 FyraBase 系统接入（`2.6.0` / `2.2.1`：Vue 3 / 跨框架 Web Component / 纯协议 SDK）

无需依赖 `FyraBase` 或 `FyraXCode Studio`，任何 Vue 3 / React / 原生 Web 系统都可直接消费统一 AI 对话套件（10 分钟快速部署见 **[docs/fyraharness-10min-quickstart.md](docs/fyraharness-10min-quickstart.md)**，完整指南见 [docs/standalone-ai-integration-guide.md](docs/standalone-ai-integration-guide.md)，一键容器模板见 [examples/fyraharness-standalone-deploy](examples/fyraharness-standalone-deploy)，可运行 BFF 示例见 [examples/standalone-ai-chat-bff](examples/standalone-ai-chat-bff)）：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
# Vue 3 应用（兼容 Vue ^3.3.0，含会话列表、归档/置顶/删除确认、思考流、多模态附件、上下文选择器、模型路由、自定义 transport）：
npm install @fyraopen/ai-chat-vue@2.6.0
# 任意前端框架 / 传统系统（ESM 与 IIFE 均内置 Vue，零 "vue" 外部依赖；Shadow DOM <fyra-ai-chat>）：
npm install @fyraopen/ai-chat-widget@2.6.0
# 零依赖纯协议 SSE 客户端（浏览器 / Node.js，含 v0.3 /models / reasoning.delta / client_tools / Track 2 HITL / v2 HMAC）：
npm install @fyraopen/harness-web-sdk@2.2.1
```

### 轻量 PC 白标桌面壳 SDK（`FyraX-Desktop-Lite` / `@fyraopen/desktop-shell@2.2.1`）

无需打包 350MB 本地 Node 24 / Python / DSH 重型宿主，用 15 行 `fyra.desktop-lite.config.v1` JSON 即可生成原生 PC 客户端（遵循 [ADR-017 桌面端登录强收敛规范](docs/architecture-desktop-login-convergence.md)：默认 RFC 8252 系统浏览器 PKCE `/desktop-auth` + 可选应用内纯 SVG 无密扫码 + 可选内网隔离窗口、OS `safeStorage` 加密持久化、strict Origin 隔离、`fyra.desktop-lite.v1` 预加载桥与远程 FyraHarness AI 接入，详见 [sdks/desktop-shell/README.md](sdks/desktop-shell/README.md)）：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/desktop-shell@2.2.1
# 一键脚手架初始化并 fail-closed 校验白标 PC 桌面端配置：
npx fyrax-desktop-lite init ./my-erp-desktop --brand "星云项目管理系统 PC 轻量版"
npx fyrax-desktop-lite validate --config ./my-erp-desktop/fyrax-desktop.config.json
```

### FyraHarness 插件包与集成合规检查

```bash
# 校验 Cordis 插件包合规性：
node sdks/harness-plugin-kit/bin/verify-plugin.mjs examples/harness-plugin-minimal
# 使用 fyra-doctor 一键做应用全栈 fail-closed 合规诊断（鉴权 401、iframe 嵌入头、embed-exchange、MCP 未鉴权 401）：
npx @fyraopen/doctor@1.1.0 check-app \
  --url https://app.example.com \
  --api-path /api/orders \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url http://127.0.0.1:9100/mcp \
  --host-origin https://fyrax.bimcc.com
# 探测 Harness Server Mode 与扫描源码：
npx @fyraopen/doctor@1.1.0 harness --url http://127.0.0.1:8451
npx @fyraopen/doctor@1.1.0 scan ./src
```

### FyraSLAM 空间计算与三维重建接入（Python / TypeScript / OpenAPI 3.1）

底层仅需**最小权限服务级 Bearer Token 密钥 + 标准 HTTPS JSON API**（Java / Go / C# 可直接按 [contracts/openapi-fyraslam-v1.json](contracts/openapi-fyraslam-v1.json) 直调 REST 接口），官方另提供零依赖 Python / TypeScript 可选 SDK（完整 15 项能力参数、预签名 URL + `inputChecksums`、产物/发布下载与 HMAC-SHA256 Webhook 验签见 [docs/fyraslam-integration-guide.md](docs/fyraslam-integration-guide.md)，可运行示例见 [examples/fyraslam-client](examples/fyraslam-client)）：

```bash
# TypeScript / Node.js >= 20（零运行时依赖）：
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyraslam-sdk@1.0.0

# Python >= 3.11（零第三方依赖，亦支持单文件拷贝 sdks/fyraslam-py/fyraslam_client.py）：
pip install "git+https://github.com/bimcc/fyrax-sdk.git#subdirectory=sdks/fyraslam-py"
```

---

## 3. 给 AI 编程代理（Agent-to-Agent）的规范协作模式

本仓库内置了可直接加载的 Agent Skill：[.agents/skills/integrate-fyra-ecosystem/SKILL.md](.agents/skills/integrate-fyra-ecosystem/SKILL.md)。

- **单仓写边界**：业务系统代理只改业务仓库，**严禁跨机 SSH 读写底座私有主仓**。
- **跨仓需求走本仓库 Issue 工单**：
  - 需要底座开 OAuth2 Client、补 API、登记门户卡片或上架插件市场时，在本仓库用 **[Agent Integration Request](.gitlab/issue_templates/agent_integration_request.md)** 模板提 Issue（标签 `agent-handoff, integration`）。
  - 底座代理在私有主仓完成实现、通过 3 道门禁并自动同步新版本到本仓库后，在同一 Issue 下回复 **[Agent Integration Receipt](.gitlab/issue_templates/agent_integration_receipt.md)** 闭环。

---

## 4. 仓库结构与本地验证

```bash
# 一键跑通全仓全部门禁（Go SDK + Connector Sidecar + TS SDK + Plugin Kit + Harness Web SDK + AI Chat Vue/Widget + Auth Kit + Desktop Shell + Doctor CLI + PHP/Python + 黄金契约向量 + 密钥扫描）
node scripts/verify-all.mjs
```

```text
fyrax-sdk/
├── contracts/                         # OpenAPI 3.1.0（FyraBase & FyraSLAM）、fyra.mfe.v1、fyra.app-manifest.v1、harness-sse-v1、golden-vectors.v1、Harness Manifest Schema、溯源清单
├── sdks/
│   ├── go/                            # Go 零依赖后端集成 SDK (github.com/bimcc/fyrax-sdk/sdks/go)
│   ├── connector-sidecar/             # 语言无关单二进制 Go 接入代理（:8790，自动签 HMAC v1/v2 + 零缓冲 SSE + FyraBase /local/*，含 Dockerfile）
│   ├── php/                           # PHP 8.1+ 零依赖 PSR-4 后端薄 SDK (fyraopen/fyrax-sdk)
│   ├── python/                        # Python 3.11+ 零依赖后端薄 SDK (fyraopen-sdk@1.0.0)
│   ├── ts/                            # TS/JS 同构 SDK + ./embed (createFyraEmbedAuthController) + ./server fail-closed 后端中间件 (@fyraopen/fyrax-sdk@2.8.0)
│   ├── auth-kit/                      # ADR-016/017 业务应用前端认证套件（收敛至 createFyraEmbedAuthController，/elements 内置 Vue，@fyraopen/auth-kit@1.2.0）
│   ├── idp-login-ui/                  # ADR-016/017 第一方 IdP & L3 白标登录套件：同源护栏 + 图形验证码 + 短信/扫码/企微/两步验证 (@fyraopen/idp-login-ui@1.1.0)
│   ├── software-delivery/             # 桌面查更新与在线模块权益（试点，源码接入）
│   ├── theme-tokens/                  # ADR-011 L1.5 轻量 UI 视觉规范套件：CSS Variables + 暗黑/品牌色同步 (@fyraopen/theme-tokens@1.0.0)
│   ├── doctor-cli/                    # 零依赖全生态合规诊断 CLI fyra-doctor（含 check-app / mcp 未鉴权 401 检测，@fyraopen/doctor@1.1.0）
│   ├── fyraslam-ts/                   # FyraSLAM 零依赖 TS/ESM 空间计算 SDK (@fyraopen/fyraslam-sdk@1.0.0)
│   ├── fyraslam-py/                   # FyraSLAM 零依赖 Python 空间计算 SDK (fyraslam-sdk@1.0.0)
│   ├── harness-plugin-kit/            # FyraHarness 插件合规校验 CLI & MCP 配置助手 (@fyraopen/harness-plugin-kit@1.0.0)
│   ├── harness-web-sdk/               # 零依赖 rafter.dsh.sse.v1 同构 SSE 客户端与会话控制器 (@fyraopen/harness-web-sdk@2.2.1)
│   ├── ai-chat-vue/                   # Vue 3 (^3.3.0) 企业级 AI 对话组件库 (@fyraopen/ai-chat-vue@2.6.0，零 FyraBase 耦合)
│   ├── ai-chat-widget/                # 跨框架 <fyra-ai-chat> Web Component 与独立 IIFE 包（内置 Vue 零外部依赖，@fyraopen/ai-chat-widget@2.6.0）
│   ├── desktop-shell/                 # 轻量 PC 白标桌面壳 SDK FyraX-Desktop-Lite (@fyraopen/desktop-shell@2.2.1，零运行时依赖)
│   └── flutter/                       # 移动端 Flutter/Dart 公开套件 (fyra_core_sdk + fyra_copilot_module，零硬件依赖)
├── examples/
│   ├── fyraharness-standalone-deploy/ # 一键独立部署模板：docker-compose.yml（含可选 Sidecar）、.env.example（5 大 LLM 预设）与 Nginx SSE 配置
│   ├── standalone-ai-chat-bff/        # 脱离 FyraBase 的独立系统 BFF（fail-closed + HMAC v2 签名）+ <fyra-ai-chat> 最小示例（支持 MOCK_HARNESS=1）
│   ├── mcp-server-minimal/            # ~60 行零外部依赖可运行 Node Streamable HTTP MCP Server（使用 verifyMcpAssertion fail-closed 验签）
│   ├── mfe-host-sandbox/              # 免部署浏览器宿主联调模拟器（fyra.mfe.v1 / embed-ticket / 主题 / navigate / set-dirty）
│   ├── go-oidc-embed-bell/            # Go 后端：RS256 验签 + 租户防越权 + iframe 验票 + 模块同步
│   ├── software-delivery/             # 匿名查询更新、已登录用户查询在线模块权益
│   ├── web-fyrabox-embed/             # 浏览器：FyraX-Web iframe 免登与主题同步最小页（目录名保留兼容）
│   ├── harness-plugin-minimal/        # FyraHarness / FyraX-Desktop：最小自包含 Cordis Plugin Bundle
│   └── fyraslam-client/               # FyraSLAM 最小可运行接入示例（Python + Node.js ESM + Webhook 验签）
├── docs/                              # 快速指南、产品总体架构权威指南、ADR-011~017、品牌术语表、后端/认证 UI/FyraSLAM/独立 AI 接入指南与发布同步规范
│   ├── fyraharness-10min-quickstart.md
│   ├── product-architecture-and-integration-guide.md
│   ├── architecture-convergence-charter.md
│   ├── architecture-app-scope-and-surfaces.md
│   ├── architecture-document-tool-paradigm.md
│   ├── external-system-integration-and-sdk-roadmap.md
│   ├── architecture-auth-kit-and-idp-login.md
│   ├── architecture-desktop-login-convergence.md
│   ├── auth-ui-integration-guide.md
│   ├── brand-and-product-glossary.md
│   ├── fyraxbase-backend-guide.md
│   ├── fyraslam-integration-guide.md
│   ├── standalone-ai-integration-guide.md
│   └── release-and-sync.md
├── .agents/skills/                    # 编程代理一键加载的 integrate-fyra-ecosystem 技能
├── .gitlab/issue_templates/           # GitLab 跨代理交接申请单与回执模板
└── .github/ISSUE_TEMPLATE/            # GitHub 对应工单模板
```

## License

[MIT](LICENSE)
