# Fyra Ecosystem Brand & Product Glossary (v2)

> **Single Source of Truth（唯一权威命名规范）**：适用于 Fyra 全生态所有面向开发者、企业管理员、终端用户及 AI 编程代理的文档、README、Skill、工单模板、页面标题、UI 文案、包描述与代码注释。

---

## 1. 标准产品矩阵（Canonical Product Matrix）

| 规范产品名 | 角色与职责 | 默认端口 / 入口 | 对应公开 SDK / 契约 | 历史曾用名（已废弃） |
| :--- | :--- | :--- | :--- | :--- |
| **`FyraBase`** | 控制面 / 统一身份认证（IAM & OIDC）/ RBAC / 多租户治理 / 混合模型治理 AI 网关 | 统一 HTTPS 443 入口 `https://fyrax.bimcc.com` (`/api/v1/*`) | `github.com/bimcc/fyrax-sdk/sdks/go`、`@fyraopen/fyrax-sdk`（含 `./server`）、`contracts/openapi-v2-core.yaml` | 原 Fyraxbase / FyraXBase |
| **`FyraX-Web`** | 统一浏览器工作台与门户免登宿主（iframe 宿主壳、二级模块导航、顶部铃铛通知中心） | 统一 HTTPS 443 入口 `https://fyrax.bimcc.com` | `@fyraopen/fyrax-sdk/embed`、`contracts/fyra-mfe-v1.schema.json`、`examples/web-fyrabox-embed` | 原 FyraBox |
| **`FyraX-Desktop`** | 统一桌面工作台（基于 `FyraHarness` / Electron 的跨平台桌面壳与本地工作台） | 桌面应用（内嵌本地网关与插件宿主，应用源 `dsh-app://app`） | `@fyraopen/harness-plugin-kit`、`contracts/harness-plugin-manifest.schema.json`、`examples/harness-plugin-minimal` | — |
| **`FyraX-Desktop-Lite`** | 轻量 PC 白标桌面壳（零 Node24/Python/本地 DSH 重型宿主，直连远程 `FyraBase` / `FyraX-Web` / `FyraHarness Server Mode`，OS 加密会话与 strict Origin 隔离） | 桌面应用（Electron 可选 `peerDependency` + `fyrax-desktop-lite` CLI） | `@fyraopen/desktop-shell@2.2.1`、`fyra.desktop-lite.config.v1`、`fyra.desktop-lite.v1` | 原 `@fyrax/desktop-shell` |
| **`FyraHarness`** / **`FyraHarness Server Mode`** | AI 智能体运行时与无头服务端（多轮会话持久化、Streamable HTTP MCP 工具编排、Cordis 插件体系、`rafter.dsh.sse.v1` SSE 协议） | 统一 Server Mode 端口 `:8451` (`/api/dsh/v1/*`) | `@fyraopen/harness-web-sdk@2.2.1`、`@fyraopen/harness-plugin-kit`、`contracts/harness-sse-v1.schema.json`、`contracts/golden-vectors.v1.json`、`examples/standalone-ai-chat-bff` | — |
| **`FyraXCode Studio`** | AI 低代码应用构建器与可视化画布工作台 | 经由 `FyraX-Web` 门户与统一入口路由接入 | `fyra.mfe.v1`、`rafter.dsh.sse.v1` | — |
| **`FyraChat`** | 企业级即时通讯（IM）、项目群协作与组织通讯录 | 业务子系统（OIDC + `FyraX-Web` iframe / 铃铛提醒集成） | `FyraX SDK`（OIDC / 模块同步 / 通知推送） | — |
| **`FyraFileBox`** | 企业云盘、工程图纸与文档知识库 | 业务子系统（OIDC + `FyraX-Web` + `FyraHarness` MCP 集成） | `FyraX SDK`（OIDC / AI Chat SDK / MCP） | — |
| **`FyraSLAM`** | 空间计算、BIM 稠密对齐、2DGS/3DGS 实景三维重建、全景漫游与 AR 定位包算力服务（15 项无项目强绑定能力与不可变产物/发布数据面） | 统一 HTTPS 入口 `https://fyraslam.bimcc.com`（`/api/v1/compute/*`、`/api/v1/openapi.json`、`/api/v1/ops/releases/*`） | `@fyraopen/fyraslam-sdk`、`fyraslam-sdk`、`contracts/openapi-fyraslam-v1.json`、`examples/fyraslam-client`、`docs/fyraslam-integration-guide.md` | — |
| **`FyraX SDK`** | 公开开源接入套件与跨团队契约总仓（本仓库 `fyrax-sdk`） | GitLab `fyraopen/fyrax-sdk` / GitHub `bimcc/fyrax-sdk` | 见下表全部公开包与契约 | — |

---

## 2. 公开包与注册表速查（`FyraX SDK` 统一目录）

| 包名 / Go Module | 当前版本 | 仓库路径 | 公开源 / 拉取方式 | 定位 |
| :--- | :---: | :--- | :--- | :--- |
| **`@fyraopen/fyrax-sdk`** | **`v2.8.0`** | `sdks/ts` | GitLab `fyraopen` 公开 npm 源（Group `693`，无需 Token） | 零依赖 TS/JS 同构 SDK（`FyraBase` 控制面 & AI 网关 + `./embed` `createFyraEmbedAuthController` + `./server` fail-closed 后端中间件与 `verifyMcpAssertion`） |
| **`@fyraopen/auth-kit`** | **`v1.2.0`** | `sdks/auth-kit` | GitLab `fyraopen` 公开 npm 源 | 业务应用前端认证套件（收敛至 `createFyraEmbedAuthController`，`/elements` 内置 Vue 零框架依赖） |
| **`@fyraopen/idp-login-ui`** | **`v1.1.0`** | `sdks/idp-login-ui` | GitLab `fyraopen` 公开 npm 源 | 第一方 IdP 与私有化 L3 同源白标登录套件 |
| **`@fyraopen/doctor`** | **`v1.1.0`** | `sdks/doctor-cli` | GitLab `fyraopen` 公开 npm 源 | 零依赖合规诊断 CLI（`check-app` / `harness` / `mcp` / `manifest` / `scan`） |
| **`@fyraopen/harness-plugin-kit`** | `v1.0.0` | `sdks/harness-plugin-kit` | GitLab `fyraopen` 公开 npm 源 | `FyraHarness` / `FyraX-Desktop` 自包含 Cordis 插件合规校验 CLI 与 MCP 配置助手 |
| **`@fyraopen/harness-web-sdk`** | **`v2.2.1`** | `sdks/harness-web-sdk` | GitLab `fyraopen` 公开 npm 源 | 零依赖 `rafter.dsh.sse.v1` 同构 SSE 客户端与响应式会话控制器（含 `listModels` / `patchSession` / `archiveSession` / `reasoning.delta` / `client_tools` / Track 2 HITL / v2 `signTrustedBffHeaders`） |
| **`@fyraopen/ai-chat-vue`** | **`v2.6.0`** | `sdks/ai-chat-vue` | GitLab `fyraopen` 公开 npm 源 | Vue 3 (`^3.3.0`) 企业级 AI 对话组件库（`FyraAiChatBox` / `FyraHarnessChat` / `FyraActiveModelPill` / `FyraMarkdownContent`，零 `FyraBase` 耦合） |
| **`@fyraopen/ai-chat-widget`** | **`v2.6.0`** | `sdks/ai-chat-widget` | GitLab `fyraopen` 公开 npm 源 | 跨框架 `<fyra-ai-chat>` Shadow DOM Web Component 与单脚本 IIFE 包（ESM/IIFE 均内置 Vue，零框架依赖） |
| **`@fyraopen/desktop-shell`** | **`v2.2.1`** | `sdks/desktop-shell` | GitLab `fyraopen` 公开 npm 源 | 轻量 PC 白标桌面壳 SDK（`FyraX-Desktop-Lite`），零运行时依赖、`electron` 可选 `peerDependency`，含 OS 加密会话存储、Origin 隔离、`fyrax-desktop-lite` CLI 与 `window.fyraDesktop` 桥接契约 |
| **`github.com/bimcc/fyrax-sdk/sdks/go`** | `v1.x` | `sdks/go` | GitHub 公开 Go Module（无需 Token） | 零依赖 Go 后端集成 SDK（RS256/EdDSA JWKS 验签、租户隔离、30s iframe 验票、模块同步、铃铛提醒、F2 AI SSE） |
| **`@fyraopen/fyraslam-sdk`** | `v1.0.0` | `sdks/fyraslam-ts` | GitLab `fyraopen` 公开 npm 源（Group `693`，无需 Token）或单文件拷贝 | 零依赖 TypeScript/ESM `FyraSLAM` 空间计算客户端 SDK（15 项能力作业生命周期、OpenAPI 3.1.0、产物/不可变发布下载与 HMAC-SHA256 Webhook 验签） |
| **`fyraslam-sdk`** | `v1.0.0` | `sdks/fyraslam-py` | `pip install` 仓库子目录（`sdks/fyraslam-py`）或单文件拷贝 `fyraslam_client.py` | 零第三方依赖 Python >= 3.11 `FyraSLAM` 空间计算客户端 SDK（标准库、`from_token_file`、原子流式产物/发布下载与 HMAC-SHA256 Webhook 验签） |

> **跨语言黄金契约向量**：[`contracts/golden-vectors.v1.json`](../contracts/golden-vectors.v1.json) 固化了 `trusted_bff_hmac`（HMAC-SHA256）、`rafter.dsh.sse.v1` 典型事件帧（含 `scope_context_read`）与 `session_archive_patch`（`PATCH /api/dsh/v1/sessions/:id`），并在 JS/TS、Go 与 Dart/Flutter 测试中交叉校验。

---

## 3. 命名书写与废弃词治理规则

1. **严格大小写**：文档、README、Skill、工单模板、UI 文案、HTML `<title>`、`package.json` `description` 与代码注释中，一律使用规范大小写：
   - `FyraBase`（禁止写作旧拼写）
   - `FyraX-Web`（禁止在新文档/UI/注释中继续使用旧称；历史曾用名仅保留于总仓 [README.md](../README.md) 与本术语表第 1 节首提处以便历史检索）
   - `FyraX-Desktop`、`FyraX-Desktop-Lite`、`FyraHarness` / `FyraHarness Server Mode`、`FyraXCode Studio`、`FyraChat`、`FyraFileBox`、`FyraX SDK`
2. **禁止臆造变体**：不混用无连字符或错误大小写变体，统一以第 1 节矩阵为准。

---

## 4. 工程不可变兼容边界（Engineering Immutability Boundaries）

品牌治理**严禁破坏**既有线上协议、二进制/API 兼容性、CI 路径与外部引用链接。以下工程标识符必须保持原样：

| 类别 | 必须保持原样的工程标识（严禁重命名） | 原因 |
| :--- | :--- | :--- |
| **包名与 Go Package** | `@fyraxbase/sdk`（历史内网包名）、Go `package fyraxbase`、`github.com/bimcc/fyrax-sdk/sdks/go` | 保证既有 `import` 与依赖解析 100% 兼容 |
| **代码类型与函数标识符** | `FyraxbaseClient`、`createFyraxbaseClient`、`createFyraxbaseExternalAppClient`、`FyraxbaseApiError`、`createFyraxbaseV3AuthPort`、`createFyraxbaseGovernedModelAdapter`、`isEmbeddedInFyraBox` | 避免破坏下游业务系统的编译与运行时调用 |
| **环境变量与配置前缀** | `FYRAXBASE_*`（如 `FYRAXBASE_TOKEN`）、Spring 配置前缀 `fyraxbase.*`、`HARNESS_*`、`FYRA_*` | 保证生产部署与容器编排配置零中断 |
| **在线协议与 HTTP 头** | `fyra.mfe.v1`、`rafter.dsh.sse.v1`、`fyra.desktop-lite.config.v1`、`fyra.desktop-lite.v1`、`fyra.desktop-lite.session.v1`、`fyrax-desktop-lite`（CLI 与 IPC 前缀 `fyraDesktop:*`）、`?embed=fyrabox`、`X-Fyraxbase-Tenant-Code`、`X-Fyraxbase-Session-Scope`、`fyraxbase-context-v2+jwt`、`fyraxbase-context-v3+jwt`、`fyraxbase.consumer-context.v3` | 跨服务与跨端线协议（Wire Contract）不可破坏 |
| **目录路径、文件名与仓库 Slug** | `examples/web-fyrabox-embed`、`docs/fyraxbase-backend-guide.md`、私有主仓名 `fyraxbase` / `fyrabox` / `fyraharness`、工单 YAML `target_base` 枚举、OpenAPI 路径与 Schema 名称 | 保持外部文档链接、CI 脚本与跨仓自动同步稳定 |
