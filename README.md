# FyraX SDK — Official Open Integration Kit for FyraBase, FyraX-Web & FyraHarness

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**零授权公开获取、零外部运行时依赖、面向开发者与 AI 编程代理（Coding Agents）的 Fyra 全生态官方接入套件与跨团队协同仓库。**

| 公开镜像 | 地址 | 用途 |
| :--- | :--- | :--- |
| **GitLab（内网/公网主镜像）** | `https://git.bimcc.com/fyraopen/fyrax-sdk` | 源码、Issue 跨仓工单总线、NPM 公开包注册表（`fyraopen` Group） |
| **GitHub（公网镜像）** | `https://github.com/bimcc/fyrax-sdk` | 零授权公网 `git clone`、Go Module 直接拉取（`github.com/bimcc/fyrax-sdk/sdks/go`）、社区协作 |

---

## 1. 覆盖哪三大底座？各自怎么接？

| 生态底座 | 本仓库提供的公开能力 | 适用场景 |
| :--- | :--- | :--- |
| **FyraBase**（控制面 / IAM / RBAC / AI 网关） | `sdks/go`（Go 零依赖 SDK）、`sdks/ts`（TS/Node 同构 SDK）、`contracts/openapi-v2-core.yaml`（OpenAPI 3.1.0，146 paths / 100 schemas） | RS256/EdDSA 本地 JWKS 验签、HTTP/WS 鉴权与租户隔离中间件、OIDC PKCE、30s iframe 验票、二级模块同步、铃铛提醒推送、F2 AI 流式网关 |
| **FyraX-Web**（统一浏览器工作台与门户免登宿主，原 FyraBox） | `sdks/ts` 子入口 `@fyraopen/fyrax-sdk/embed` + `contracts/fyra-mfe-v1.schema.json` + `examples/web-fyrabox-embed` | 跨源 iframe `fyra.mfe.v1` 严格 Origin 握手、30s 票据透传后端验票、浅/深色主题实时同步、嵌入态去重顶栏 |
| **FyraHarness**（AI 智能体运行时，含 `FyraX-Desktop` 与独立 Server Mode） | `sdks/harness-plugin-kit`、`sdks/harness-web-sdk`（`@fyraopen/harness-web-sdk`）、`sdks/ai-chat-vue`（`@fyraopen/ai-chat-vue`）、`sdks/ai-chat-widget`（`@fyraopen/ai-chat-widget`）+ `contracts/harness-sse-v1.schema.json` + `examples/standalone-ai-chat-bff` | Streamable HTTP MCP 工具治理、DSH Cordis Bundle 合规校验、零依赖 `rafter.dsh.sse.v1` SSE 客户端、Vue 3 企业级 AI 对话组件库（会话侧栏/归档确认/附件/上下文选择器）、跨框架 `<fyra-ai-chat>` Web Component 与**脱离 FyraBase 独立部署模式** |

> 完整产品命名矩阵（`FyraBase`、`FyraX-Web`、`FyraX-Desktop`、`FyraHarness`、`FyraXCode Studio`、`FyraChat`、`FyraFileBox`、`FyraX SDK`）、端口速查与工程向后兼容边界，请参阅 **[品牌与产品术语表](docs/brand-and-product-glossary.md)**。

---

## 2. 30 秒快速开始

### Go 后端（零外部依赖，免 Token 直接拉取）

```bash
go get github.com/bimcc/fyrax-sdk/sdks/go@v1.0.0
```

完整最小可运行后端示例见 [examples/go-oidc-embed-bell/main.go](examples/go-oidc-embed-bell/main.go)，多语言（Go / Node / Spring Boot 3 / cURL）指南见 [docs/fyraxbase-backend-guide.md](docs/fyraxbase-backend-guide.md)。

### TypeScript / Node.js / 浏览器（含 FyraX-Web iframe 免登桥）

```bash
# 从 GitLab fyraopen 公开 npm 源安装（无需 Token）：
# npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyrax-sdk
```

```ts
import { createFyraEmbedBridge } from "@fyraopen/fyrax-sdk/embed";

const bridge = createFyraEmbedBridge({
  allowedHostOrigins: ["https://fyra.bimcc.com:8444"],
  async onInitContext(ctx) {
    // 严禁把 client_secret 放进浏览器！把 30s 票据交给你自己的后端验票：
    await fetch("/api/auth/embed-exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: ctx.ticket }),
    });
    document.documentElement.dataset.theme = ctx.theme;
  },
  onThemeChange(theme) {
    document.documentElement.dataset.theme = theme;
  },
});
```

### 独立 AI 对话组件与非 FyraBase 系统接入（Vue 3 / 跨框架 Web Component）

无需依赖 `FyraBase` 或 `FyraXCode Studio`，任何 Vue 3 / React / 原生 Web 系统都可直接消费统一 AI 对话套件（完整指南见 [docs/standalone-ai-integration-guide.md](docs/standalone-ai-integration-guide.md)，可运行 BFF 示例见 [examples/standalone-ai-chat-bff](examples/standalone-ai-chat-bff)）：

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
# Vue 3 应用（含会话列表、归档/删除确认、多模态附件、上下文选择器、自定义 transport）：
npm install @fyraopen/ai-chat-vue
# 任意前端框架 / 传统系统（Shadow DOM <fyra-ai-chat> 或单脚本 IIFE）：
npm install @fyraopen/ai-chat-widget
# 零依赖纯协议 SSE 客户端（浏览器 / Node.js）：
npm install @fyraopen/harness-web-sdk
```

### FyraHarness 插件包合规检查

```bash
node sdks/harness-plugin-kit/bin/verify-plugin.mjs examples/harness-plugin-minimal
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
# 一键跑通全仓全部门禁（Go SDK + 示例构建 + TS SDK 16 项单测 + Harness 插件工具包单测 + 安全扫描）
node scripts/verify-all.mjs
```

```text
fyrax-sdk/
├── contracts/                   # OpenAPI 3.1.0、fyra.mfe.v1、harness-sse-v1、Harness Manifest Schema、溯源清单
├── sdks/
│   ├── go/                      # Go 零依赖后端集成 SDK (github.com/bimcc/fyrax-sdk/sdks/go)
│   ├── ts/                      # TS/JS 同构 SDK + ./embed FyraX-Web iframe 桥 (@fyraopen/fyrax-sdk)
│   ├── harness-plugin-kit/      # FyraHarness 插件合规校验 CLI & MCP 配置助手 (@fyraopen/harness-plugin-kit)
│   ├── harness-web-sdk/         # 零依赖 rafter.dsh.sse.v1 同构 SSE 客户端与会话控制器 (@fyraopen/harness-web-sdk)
│   ├── ai-chat-vue/             # Vue 3 企业级 AI 对话组件库 (@fyraopen/ai-chat-vue，零 FyraBase 耦合)
│   └── ai-chat-widget/          # 跨框架 <fyra-ai-chat> Web Component 与独立 IIFE 包 (@fyraopen/ai-chat-widget)
├── examples/
│   ├── go-oidc-embed-bell/      # Go 后端：RS256 验签 + 租户防越权 + iframe 验票 + 模块同步
│   ├── web-fyrabox-embed/       # 浏览器：FyraX-Web iframe 免登与主题同步最小页（目录名保留兼容）
│   ├── harness-plugin-minimal/  # FyraHarness / FyraX-Desktop：最小自包含 Cordis Plugin Bundle
│   └── standalone-ai-chat-bff/  # 脱离 FyraBase 的独立系统 BFF（HMAC 签名）+ <fyra-ai-chat> 最小示例
├── docs/                        # 品牌与产品术语表、后端接入指南、独立 AI 接入架构指南与发布同步规范
│   ├── brand-and-product-glossary.md
│   ├── fyraxbase-backend-guide.md
│   ├── standalone-ai-integration-guide.md
│   └── release-and-sync.md
├── .agents/skills/              # 编程代理一键加载的 integrate-fyra-ecosystem 技能
├── .gitlab/issue_templates/     # GitLab 跨代理交接申请单与回执模板
└── .github/ISSUE_TEMPLATE/      # GitHub 对应工单模板
```

## License

[MIT](LICENSE)
