# FyraX SDK — Official Open Integration Kit for Fyraxbase, FyraBox & FyraHarness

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
| **Fyraxbase**（身份/RBAC/AI 网关） | `sdks/go`（Go 零依赖 SDK）、`sdks/ts`（TS/Node 同构 SDK）、`contracts/openapi-v2-core.yaml`（OpenAPI 3.1.0，146 paths / 100 schemas） | RS256/EdDSA 本地 JWKS 验签、HTTP/WS 鉴权与租户隔离中间件、OIDC PKCE、30s iframe 验票、二级模块同步、铃铛提醒推送、F2 AI 流式网关 |
| **FyraBox**（统一门户与免登宿主） | `sdks/ts` 子入口 `@fyraopen/fyrax-sdk/embed` + `contracts/fyra-mfe-v1.schema.json` + `examples/web-fyrabox-embed` | 跨源 iframe `fyra.mfe.v1` 严格 Origin 握手、30s 票据透传后端验票、浅/深色主题实时同步、嵌入态去重顶栏 |
| **FyraHarness**（AI 智能体 & 桌面宿主） | `sdks/harness-plugin-kit` + `contracts/harness-plugin-manifest.schema.json` + `examples/harness-plugin-minimal` | Streamable HTTP MCP 按需工具配置生成、自包含 DSH Cordis Plugin Bundle 合规校验（零 `workspace:*`、零密钥泄露） |

---

## 2. 30 秒快速开始

### Go 后端（零外部依赖，免 Token 直接拉取）

```bash
go get github.com/bimcc/fyrax-sdk/sdks/go@v1.0.0
```

完整最小可运行后端示例见 [examples/go-oidc-embed-bell/main.go](examples/go-oidc-embed-bell/main.go)，多语言（Go / Node / Spring Boot 3 / cURL）指南见 [docs/fyraxbase-backend-guide.md](docs/fyraxbase-backend-guide.md)。

### TypeScript / Node.js / 浏览器（含 FyraBox iframe 免登桥）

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
├── contracts/                   # OpenAPI 3.1.0、fyra.mfe.v1 Schema、Harness Manifest Schema、同步溯源清单
├── sdks/
│   ├── go/                      # Go 零依赖后端集成 SDK (github.com/bimcc/fyrax-sdk/sdks/go)
│   ├── ts/                      # TS/JS 同构 SDK + ./embed FyraBox iframe 桥 (@fyraopen/fyrax-sdk)
│   └── harness-plugin-kit/      # FyraHarness 插件合规校验 CLI & MCP 配置助手
├── examples/
│   ├── go-oidc-embed-bell/      # Go 后端：RS256 验签 + 租户防越权 + iframe 验票 + 模块同步
│   ├── web-fyrabox-embed/       # 浏览器：FyraBox iframe 免登与主题同步最小页
│   └── harness-plugin-minimal/  # FyraHarness：最小自包含 Cordis Plugin Bundle
├── docs/                        # 接入指南与三端规范
├── .agents/skills/              # 编程代理一键加载的 integrate-fyra-ecosystem 技能
├── .gitlab/issue_templates/     # GitLab 跨代理交接申请单与回执模板
└── .github/ISSUE_TEMPLATE/      # GitHub 对应工单模板
```

## License

[MIT](LICENSE)
