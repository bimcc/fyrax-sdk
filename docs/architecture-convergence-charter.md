# Fyra 全生态统一身份、宿主容器协议、分级壳体与 AI 智能体收敛总纲（ADR-011 公开镜像）

- **Status**: `accepted`（全生态最高优先级接入与收敛基线 / Single Source of Truth）
- **Date**: 2026-12-09
- **Authoritative Source**: `fyraxbase/docs/architecture/ADR-011-unified-identity-container-shell-convergence.md`
- **Target Audience**: 全部内部自研应用团队、外部合作接入方、私有化交付团队及 AI 编程代理（Coding Agents）

> **阅读指引**：接入 Fyra 生态前请先阅读本文。任何新旧系统接入都必须遵守本文的**「三正交轴模型」**、**「唯一 `fyra.mfe.v1` 容器协议」**与**「八条工程铁律」**，禁止再自绘分叉登录页或发明新的嵌入式通信方言。

---

## 1. 一张图看懂 Fyra 四层积木架构（三正交轴解耦）

接入 Fyra 时只需在 **3 个彼此正交的维度**做选型，不再混淆概念：

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ ④ 平台能力与治理总线（按需接入：后端 REST / OpenAPI / MCP）                   │
│    模块注册 · 铃铛通知 · 权限字典同步(规划) · 存量账号映射(规划) · AI/SLAM   │
├─────────────────────────────────────────────────────────────────────────────┤
│ ③ 分级 UI 与壳体套件（4 档按需选，不强绑框架）                               │
│    • L1   无 UI 协议底座：@fyraopen/fyrax-sdk / sdks/go（完全保留自有 UI）   │
│    • L1.5 轻量样式令牌：@fyraopen/theme-tokens（纯 --fyra-* CSS 变量同步）   │
│    • L2   开箱即用组件：@fyraopen/auth-kit + @fyraopen/ai-chat-{vue,widget}  │
│    • L3   AI/声明式整壳：fyra.portal-manifest.v1 + FyraXCode PageIR v2       │
├─────────────────────────────────────────────────────────────────────────────┤
│ ② 统一宿主容器能力协议（唯一超集 fyra.mfe.v1，按需能力协商）                  │
│    生命周期与自适应高度 · 上下文与主题同步 · 宿主 RPC 动作(通知/跳转/标题/    │
│    面包屑/未保存拦截/刷票) · 跨应用事件总线 · 移动端硬件扩展(AR/网盘/协同)    │
├─────────────────────────────────────────────────────────────────────────────┤
│ ① 唯一身份认证底座（强收敛，全生态仅 1 套登录页）                             │
│    • 独立域名打开 → 标准 OIDC + PKCE（跳唯一 FyraBase 登录页，已登静默免登） │
│    • 宿主内嵌打开 → 30s 一次性 embed-ticket（移动端同步 WebView 会话防跳登）  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 轴 A：唯一身份认证协议（覆盖独立域名 + 门户/移动端内嵌）

1. **全生态只有 1 套登录页**：统一由 `FyraBase` 提供（SaaS：`https://fyrax.bimcc.com/login`；私有化白标部署通过配置换 Logo/名称/配色）。**所有自研应用禁止自绘第二套密码登录表单或“连接门禁页”**。
2. **独立域名访问**：走标准 **OIDC Authorization Code + PKCE (`S256`)**。用户直接访问 `https://<app>.bimcc.com` 时跳去唯一登录页，登录完自动跳回该独立域名；若已在其他 Fyra 应用登录过，OIDC 自动静默回跳，无感知免登。
3. **宿主内嵌访问（Web iframe / Desktop / Mobile WebView）**：走 **30s 一次性 `embed-ticket` + `fyra.mfe.v1`**。子应用后端用 `client_id + client_secret` 调用 `POST /api/v1/oauth2/embed-tickets:verify` 原子验票（二次重放必拒，严禁 `client_secret` 进前端）。
4. **移动端 WebView 免登**：`FyraX-Mobile` 打开子应用前必须同步 `fyra_session` 会话 Cookie、下发 `?ticket=` 与 `fyra.mfe.v1` 上下文，并放行受信任 IdP 静默 OIDC 回调，严禁把已登录移动端用户踢回 PC 登录页。

---

## 3. 轴 B：4 档分级 UI 套件与 AI 安全生成壳体

| 档位 | 制品 | 适用场景 | 核心行为 |
| :--- | :--- | :--- | :--- |
| **L1：无 UI 协议底座** | `@fyraopen/fyrax-sdk`、`sdks/go`、`@fyraopen/harness-web-sdk` | 已有完整独立设计体系的外部系统 | 仅对接鉴权/嵌入协议/AI 流，完全保留自有 UI |
| **L1.5：轻量样式令牌** | `@fyraopen/theme-tokens`（纯 `--fyra-*` CSS 变量 + 主题同步） | **第三方系统不用我们的壳，但希望统一 UI 视觉风格** | 零框架绑定（Vue/React/原生通用），自动响应宿主亮/暗主题与强调色 |
| **L2：开箱即用认证与 AI 组件** | `@fyraopen/auth-kit` + `@fyraopen/fyrax-sdk/embed` + `@fyraopen/ai-chat-{vue,widget}` | **自研核心业务应用**（专注业务画布，开箱复用双态认证、头像菜单、脱壳协同与 AI 对话） | **独立域名**展示完整自有导航/认证头像/AI 边栏；**嵌入门户/移动端**通过 `isEmbedded` 自动脱壳隐藏重复导航防套娃 |
| **L3：声明式与 AI 生成整壳** | `fyra.portal-manifest.v1`（含 `shellLayout`/`themeTokens`）+ `FyraXCode PageIR v2` | 私有化单品白标交付、集团定制门户、AI 对话动态调整布局与皮肤 | **安全硬壳不可变**，AI 仅生成受 Schema 校验的 JSON 清单与 `PageIR v2`（零 `eval`、零自由 JS、可预览与回滚） |

---

## 4. 统一宿主容器能力协议（唯一超集 `fyra.mfe.v1`）

`FyraX-Web`、`FyraXCode Studio`、`FyraX-Desktop`、`FyraX-Mobile` 四端宿主统一实现同一份 `fyra.mfe.v1` 超集协议（详见 [contracts/fyra-mfe-v1.schema.json](../contracts/fyra-mfe-v1.schema.json)），子应用按需取用任意子集：

1. **生命周期与自适应高度**：`fyra:mfe:ready`（兼容 `MFE_READY`）、`fyra:mfe:resize`
2. **上下文与视觉同步**：`fyra:mfe:context`（兼容 `MFE_INIT_CONTEXT` / `MFE_THEME_CHANGE` / URL `?ticket=`）—— 下发 `ticket`、`clientId`、`moduleKey`、`tenantId`、`workspaceId`、`theme`、`accentColor`、`themeTokens`、`locale`、`verifyEndpoint`、`platform`、`hostCapabilities`
3. **宿主动作 RPC（带 `requestId` Promise 回执）**：`fyra:mfe:action` → `fyra:mfe:ack` —— 支持 `refresh-ticket`（兼容 `fyrax:request-embed-ticket`）、`notify`、`navigate`、`set-title`、`set-breadcrumb`、`set-dirty`、`nav.close`
4. **跨应用事件总线（Pub/Sub）**：`fyra:mfe:event`（`topic` + `payload`）
5. **移动端原生硬件扩展（按 `hostCapabilities` 协商）**：`ar.open`、`filebox.pick`、`chat.shareCard`、`device.info`（兼容 `window.FyraMobileBridge`）

**安全约束**：所有 `postMessage` 与 JSBridge 强制校验精确 Origin 白名单，严禁 `targetOrigin: "*"`。

---

## 5. 六大业务场景选型速查表

| 场景 | 认证（轴 A） | 壳体/UI（轴 B） | 能力深度（轴 C） |
| :--- | :--- | :--- | :--- |
| **自研核心应用（独立域名 + 门户双态）** | OIDC PKCE + `embed-ticket` | L2 自动脱壳标准壳 | 全托管（IAM/RBAC/工作区/存储/AI/通知/MCP） |
| **单品私有化 / 客户白标交付** | 唯一登录页按配置换肤 | L3 `singleAppMode` / `Desktop-Lite` | 按采购模块裁剪 |
| **深度合作外部系统（双向联邦）** | OIDC PKCE + `embed-ticket` | L1 或 L1.5 样式令牌 | 上浮模块/通知/MCP/权限字典（[permission-manifest-v1.schema.json](../contracts/permission-manifest-v1.schema.json)）与 SCIM 2.0（`/api/v1/scim/v2/*`）；下沉消费 AI/存储 |
| **浅层外部系统 / 第三方 SaaS** | 标准 OIDC（免 SDK）或外链 | `redirect` 或受控 iframe | 门户卡片可见性 + 单点免登跳转 |
| **移动端原生 + Web 混合应用** | 原生登录 + WebView 会话同步 | Flutter 原生 Tab + `UniversalWebView` | FyraBase + FyraHarness + AR/相机/离线库 |
| **无 FyraBase 客户（纯 AI / 算力）** | `trusted-bff` HMAC / 服务 Token | `@fyraopen/ai-chat-{vue,widget}` | 独立 `FyraHarness Server Mode` 或 `FyraSLAM`（见 [standalone-ai-integration-guide.md](standalone-ai-integration-guide.md)） |

---

## 6. 八条工程铁律（全生态人机共守）

1. **禁止自绘第二套密码登录页**：独立域名应用一律走 OIDC PKCE 跳转唯一 FyraBase 登录页。
2. **禁止新增容器协议方言**：统一使用 `fyra.mfe.v1` 超集（宿主兼容旧消息名，子应用按需消费）。
3. **硬壳安全不可变**：AI 只能通过受控 JSON 清单与 `PageIR v2` 定制门户/布局，严禁 `eval` 与自由脚本触碰鉴权/沙箱。
4. **严禁前端与公开仓泄露密钥**：零 `client_secret`、零第三方模型明文 API Key。
5. **移动端 WebView 严禁跳 PC 登录页**：必须同步会话 Cookie + 30s `embed-ticket` + 放行可信 IdP 静默回调。
6. **门户应用全量 OAuth2 登记**：禁止依赖同主域多端口 Cookie 巧合共享。
7. **三端与 AR 共用唯一 AI 管线**：移动端 AR 与其他页面均接入统一 `FyraHarness` / `FyraBase AI Gateway`。
8. **文档唯一索引**：新规范必须挂入总索引，历史兼容模式显式标注 `Superseded`。
