# Fyra AI 能力双轨接入权威指南（无需 FyraBase vs 完整 FyraBase 套件）

> **10 分钟快速上手 & 一键部署模板**：
> - 首次部署与全套包版本安装速查，请先阅读 **[《FyraHarness 10 分钟快速部署与开放接入指南》](fyraharness-10min-quickstart.md)**；
> - 开箱即用的 Docker Compose / Connector Sidecar / `.env.example` / Nginx SSE 生产配置见 **[`examples/fyraharness-standalone-deploy/`](../examples/fyraharness-standalone-deploy/README.md)**；
> - 原 `fyraopen/fyra-ai-sdk` 已退役并永久下线，当前最新版本为 `@fyraopen/harness-web-sdk@2.2.1`、`@fyraopen/ai-chat-vue@2.6.0`、`@fyraopen/ai-chat-widget@2.6.0`（统一由 `fyraopen/fyrax-sdk` 发布）。

`@fyraopen/harness-web-sdk`、`@fyraopen/ai-chat-vue` 与 `@fyraopen/ai-chat-widget` 已彻底解耦：**零 `FyraBase` 底座与 `@fyraopen/fyrax-sdk` 运行时依赖**。无论你的业务系统**不使用 FyraBase**（保留自有账号、权限与大模型），还是已经接入 **完整 FyraBase 底座与 FyraX-Web 门户**，都可以通过同一套前端组件与协议快速落地，并且支持后续零重写平滑演进。

---

## 一、30 秒选型决策树与全景对比

```text
你的业务系统是否已经 / 计划使用 FyraBase 作为统一身份、组织架构与计费底座？
 ├── 否（保留自有账号系统，如自有 Session / JWT / LDAP / Keycloak / 企微自建）
 │    ├── 已有成熟 AI 接口，只需要商业级聊天 UI？
 │    │    └──► 路线 A1（Mode 1）：仅安装 @fyraopen/ai-chat-vue 或 <fyra-ai-chat>，注入 transport 回调
 │    └── 需要完整多轮记忆、SQLite 持久化、业务上下文注入与 MCP 工具编排？
 │         └──► 路线 A2（Mode 2）：独立部署 FyraHarness Server Mode（trusted-bff / oidc + openai-compatible）+ 组件 + 业务 MCP
 └── 是（统一使用 FyraBase + FyraX-Web / FyraX-Desktop）
      └──► 路线 B（Mode 3）：全套 Fyra 套件接入，SSO、工作区实时上下文、R7 模型配额、跨端同步全自动闭环
```

| 对比维度 | 路线 A1（Mode 1）：仅 AI 聊天 UI | 路线 A2（Mode 2）：独立 FyraHarness + 组件（**无 FyraBase**） | 路线 B（Mode 3）：完整 Fyra 套件（**有 FyraBase**） |
| :--- | :--- | :--- | :--- |
| **是否需要 FyraBase** | **不需要** | **不需要** | **需要** |
| **是否需要 FyraHarness** | **不需要** | **需要**（独立无头 Server Mode，单 Node 24 进程 + SQLite） | **需要**（Server Mode + 可选 FyraX-Desktop） |
| **登录认证与用户隔离** | 复用宿主自身认证 | `HARNESS_AUTH_MODE=trusted-bff`（宿主 BFF 签 HMAC-SHA256）或 `oidc`（外部标准 OIDC JWKS） | FyraBase OIDC RS256 + 同源 `HttpOnly` Cookie / `FyraX-Web` 30s iframe 免登票据 |
| **大模型供给与计费** | 宿主自己的后端管理 | `HARNESS_LLM_MODE=openai-compatible` 直连 DeepSeek / 百炼 / Azure / 私有 vLLM / Ollama | FyraBase R7 混合模型治理网关（平台托管 / 租户 BYOC / 个人 BYOK + Token 包 HTTP 402 透传） |
| **业务上下文注入** | 前端 `scopeContext` 传入 `transport(req)` | 宿主 BFF 服务端注入权威 `scope_context`（工单/项目/合同/自定义属性） | 自动携带 `workspace_context` + 服务端用 Cookie 实时拉取 FyraBase `/api/v1/tenant/current` & `/api/v1/workspaces` |
| **业务系统数据联动** | 宿主自行处理 | 客户后端暴露标准 **Streamable HTTP MCP Server**（复用客户原有 RBAC） | 业务 MCP Server + FyraChat/FyraFileBox 生态桥接 + DSH Cordis Plugin |
| **多轮记忆与跨端同步** | 宿主后端维护 | FyraHarness 内置 SQLite WAL 持久化 + 会话列表/归档/删除 | SQLite WAL 持久化 + FyraX-Web / FyraX-Desktop 跨端云同步（`/sync/push` & `/sync/pull`） |
| **前端安装包（免 Token）** | `@fyraopen/ai-chat-vue` 或 `@fyraopen/ai-chat-widget` | `@fyraopen/ai-chat-vue` / `@fyraopen/ai-chat-widget` / `@fyraopen/harness-web-sdk` | 上述全部 + `@fyraopen/fyrax-sdk`（`./embed`）+ `sdks/go` + `@fyraopen/harness-plugin-kit` |

> **统一公开 npm 源配置（所有路线通用，免 Token 直接安装）**：
> ```bash
> npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
> ```

---

## 二、路线 A1：仅接入商业级 AI 聊天 UI（无需 FyraBase / 无需 FyraHarness）

适合已有自研 AI 后端（如 OpenAI / Dify / LangChain / FastAPI / Spring AI）的团队：不改后端协议，直接获得完整的企业级对话交互（左侧会话管理、归档 vs 彻底删除二次确认弹窗、已归档恢复、上下文范围选择器、图片/截图/文档附件、安全 Markdown 与代码高亮、流式打断）。

### 1. Vue 3 项目（`@fyraopen/ai-chat-vue`）

```bash
npm install @fyraopen/ai-chat-vue
```

```vue
<template>
  <FyraHarnessChat
    mode="full"
    title="ERP 智能助手"
    :show-session-sidebar="true"
    :allow-archive="true"
    :context-scopes="scopes"
    :scope-context="{ scope_kind: 'order', scope_id: currentOrderId, scope_title: '3号装配线检修工单' }"
    :transport="customTransport"
  />
</template>

<script setup lang="ts">
import { FyraHarnessChat, type HarnessCustomTransport } from "@fyraopen/ai-chat-vue";
import "@fyraopen/ai-chat-vue/style.css";

const currentOrderId = "WO-2026-0088";
const scopes = [
  { id: "erp-order", label: "生产工单", group: "业务模块" },
  { id: "erp-stock", label: "备件库存", group: "业务模块" },
];

const customTransport: HarnessCustomTransport = async (req) => {
  const res = await fetch("/my-erp-ai/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: req.sessionId,
      prompt: req.prompt,
      scope: req.scopeContext,
      attachments: req.attachments,
    }),
    signal: req.signal,
  });

  // 支持多次调用 req.emitDelta(...) 实现流式打字机效果；点击「停止」时 req.signal 自动中止请求
  const data = await res.json();
  req.emitDelta(data.answer);
  return { model: data.model, provider: "my-erp-llm" };
};
</script>
```

### 2. 非 Vue / React / Angular / JSP / 原生 HTML 项目（`@fyraopen/ai-chat-widget`）

```html
<!-- 单脚本 Shadow DOM 封装，零样式污染老系统 -->
<script src="/assets/fyra-ai-chat-widget.iife.js"></script>
<fyra-ai-chat id="chat" mode="drawer" show-trigger="true" allow-archive="true"></fyra-ai-chat>
<script>
  const el = document.getElementById("chat");
  el.scopeContext = { scope_kind: "ticket", scope_id: "TK-4096", scope_title: "核心交换机告警工单" };
  el.transport = async (req) => ({
    text: `自定义后端回复（工单 ${req.scopeContext.scope_id}）：${req.prompt}`,
    model: "qwen-max",
    provider: "custom-backend",
  });
</script>
```

---

## 三、路线 A2：独立部署 FyraHarness + AI 组件（无需 FyraBase）

当你希望获得 **FyraHarness Server Mode 的多轮会话持久化、记忆摘要、附件解析、只读变更提案审阅（`canApply: false`）与 MCP 工具编排**，但企业**不部署 FyraBase** 时，采用「三适配器独立模式」：

```text
Browser (@fyraopen/ai-chat-vue / <fyra-ai-chat> / @fyraopen/harness-web-sdk)
   │  携带客户自有登录 Cookie 或自有 JWT（严禁携带任何模型 API Key / HMAC 密钥）
   ▼
Host System BFF（客户后端：Java / Go / Node / Python，约 50 行转发代理）
   │  1. 用客户原有认证体系校验当前用户身份与业务权限
   │  2. 服务端覆盖注入权威 scope_context（防浏览器伪造）
   │  3. 使用 HARNESS_BFF_HMAC_SECRET 签发 X-Fyra-* 断言头，无缓冲透传 SSE
   ▼
FyraHarness Server Mode（HARNESS_AUTH_MODE=trusted-bff 或 oidc）
   ├─► HARNESS_LLM_MODE=openai-compatible → DeepSeek / 百炼 / Azure / 私有 vLLM / Ollama
   └─► 客户业务 Streamable HTTP MCP Server（复用客户原有 RBAC，toolLoading: "on-demand"）
```

### 3.1 启动独立版 FyraHarness Server Mode（完整环境变量清单）

| 环境变量 | 推荐值 / 示例 | 说明 |
| :--- | :--- | :--- |
| `HARNESS_AUTH_MODE` | `trusted-bff` 或 `oidc` | `trusted-bff` 适合自有账号+后端 BFF；`oidc` 适合已有 Keycloak/Azure AD/Auth0 等标准 IdP（不设时默认为 `fyraxbase`） |
| `HARNESS_BFF_HMAC_SECRET` | 至少 16 位高熵随机字符串 | `trusted-bff` 模式下必填；未配置时受保护接口 fail-closed 返回 HTTP `503 bff_auth_misconfigured` |
| `HARNESS_OIDC_JWKS_URL` | `https://idp.example.com/.well-known/jwks.json` | `oidc` 模式下用于原生 RS256/ES256 本地缓存验签（严拒 `alg=none`） |
| `HARNESS_OIDC_ISSUER` / `HARNESS_OIDC_AUDIENCE` | IdP 的 `iss` 与 `aud` | `oidc` 模式下可选强校验 |
| `HARNESS_LLM_MODE` | `openai-compatible` | 脱离 FyraBase 直连任意 OpenAI 兼容模型（默认 `auto` 会依次尝试受控桥 → FyraBase 网关 → OpenAI-Compatible → 本地记忆兜底） |
| `HARNESS_LLM_BASE_URL` | `https://api.deepseek.com` / `http://127.0.0.1:11434/v1` / `http://vllm:8000/v1` | 自动兼容带或不带 `/v1` 尾缀 |
| `HARNESS_LLM_API_KEY` | 供应商 API Key（本地无鉴权 Ollama/vLLM 可留空） | 仅保存在服务端环境变量，绝不进入前端与日志 |
| `HARNESS_LLM_MODEL` | `deepseek-chat` / `qwen-plus` / `llama3.3` | 目标模型名称 |
| `FYRAHARNESS_SESSION_STORAGE` | `sqlite` | 开启本地 SQLite WAL 会话与记忆持久化 |
| `FYRAHARNESS_SESSION_DIR` / `FYRAHARNESS_SQLITE_FILE` | `/data/sessions` / `/data/sessions.sqlite` | 会话目录与 SQLite 文件持久化路径 |
| `FYRAHARNESS_PORT` / `FYRAHARNESS_HOST` | `8451` / `127.0.0.1` | 统一监听端口 `:8451`，建议仅监听内网地址，由客户 BFF 或 Nginx 反代 |

启动验收：访问 `GET http://127.0.0.1:8451/api/dsh/v1/healthz`，确认返回：

```json
{
  "status": "ok",
  "standalone_mode": {
    "auth_mode": "trusted-bff",
    "llm_mode": "openai-compatible",
    "standalone_ready": true
  }
}
```

### 3.2 客户后端 BFF 转发与 HMAC-SHA256 签名规范

详见契约 [contracts/harness-sse-v1.schema.json](../contracts/harness-sse-v1.schema.json) 与零依赖可运行示例 [examples/standalone-ai-chat-bff/server.mjs](../examples/standalone-ai-chat-bff/server.mjs)（运行 `MOCK_HARNESS=1 node examples/standalone-ai-chat-bff/server.mjs` 即可 10 秒体验）。

- **必须附带的 4 个签名请求头**：
  - `X-Fyra-Actor`：客户后端已鉴权的用户唯一标识（如 `alice.chen@acme-erp.local`）
  - `X-Fyra-Tenant`：客户租户/组织标识（无多租户时固定传 `default`）
  - `X-Fyra-Timestamp`：Unix 秒级时间戳（允许 ±300 秒时钟偏差防重放）
  - `X-Fyra-Signature`：`sha256=<HMAC-SHA256 Hex>`
- **签名原文（canonical string，各语言统一严格遵守）**：
  ```text
  ${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}
  ```
  - 示例：`1765111200.acme-erp.alice.chen.POST./api/dsh/v1/sessions/sess-01/chat`
  - 注意：`pathname` 取不含查询字符串的规范路径（以 `/` 开头），`METHOD` 大写。

#### 多语言签名参考

```js
// Node.js (crypto)
const canonical = `${timestamp}.${tenant}.${actor}.${method.toUpperCase()}.${pathname}`;
const sig = "sha256=" + crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
```

```go
// Go (crypto/hmac + crypto/sha256)
canonical := fmt.Sprintf("%d.%s.%s.%s.%s", ts, tenant, actor, strings.ToUpper(method), pathname)
mac := hmac.New(sha256.New, []byte(secret))
mac.Write([]byte(canonical))
sig := "sha256=" + hex.EncodeToString(mac.Sum(nil))
```

```java
// Java (javax.crypto.Mac / HmacSHA256)
String canonical = ts + "." + tenant + "." + actor + "." + method.toUpperCase() + "." + pathname;
Mac mac = Mac.getInstance("HmacSHA256");
mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
String sig = "sha256=" + HexFormat.of().formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8)));
```

#### Nginx 反代 SSE 必备配置（防止流式回复卡成一整段）

```nginx
location /api/ai/ {
    proxy_pass http://127.0.0.1:4310/api/dsh/v1/;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    chunked_transfer_encoding on;
    proxy_read_timeout 300s;
    add_header X-Accel-Buffering no;
}
```

### 3.3 通用非 FyraBase 业务上下文（`scope_context`）规范

在 `POST /api/dsh/v1/sessions/:id/chat` 请求体中，由客户 BFF 服务端注入 `scope_context`（无需 FyraBase Workspace），FyraHarness 会自动执行 XSS/密钥/原型污染净化、写入 `systemPrompt` 并向前端下发 `scope_context_read` 工具事件：

```json
{
  "prompt": "结合当前工单状态，帮我列出最紧迫的 3 项跟进动作",
  "stream": true,
  "scope_context": {
    "scope_kind": "order",
    "scope_id": "WO-2026-0088",
    "scope_code": "LINE3-MAINT-88",
    "scope_title": "3号装配线主轴检修工单",
    "organization_name": "智能制造事业部",
    "description": "主轴温升异常，待更换 SKF 轴承备件",
    "attributes": {
      "负责人": "陈晓敏",
      "计划完工": "2026-12-10",
      "当前状态": "待备件",
      "优先级": "P1"
    },
    "enabled_capabilities": ["工单查询", "备件库存核对", "检修SOP检索"]
  }
}
```

### 3.4 前端调用示例（指向客户自己的 BFF `/api/ai` 或 OIDC 网关）

```ts
import { createHarnessClient } from "@fyraopen/ai-chat-vue";

// 方式 1：对接客户 Trusted-BFF（浏览器只带客户原有 Cookie，不碰 HMAC 密钥）
const bffClient = createHarnessClient({
  baseUrl: "/api/ai",
  credentials: "same-origin",
  scopeContext: { scope_kind: "order", scope_id: "WO-2026-0088", scope_title: "3号装配线检修工单" },
});

// 方式 2：直连外部 OIDC 模式 FyraHarness（HARNESS_AUTH_MODE=oidc）
const oidcClient = createHarnessClient({
  baseUrl: "https://ai.customer.internal/api/dsh/v1",
  credentials: "omit",
  async getAuthHeaders() {
    // 仅传宿主自有 OIDC Access Token；供应商 API Key（x-deepseek-api-key / sk-*）仍会被 SDK 强拦截
    return { Authorization: `Bearer ${await getHostOidcAccessToken()}` };
  },
  scopeContext: { scope_kind: "project", scope_id: "PRJ-2026-01", scope_title: "智慧工厂二期" },
});
```

### 3.5 让 AI 实时读写客户业务数据（标准 MCP，不依赖 FyraBase）

- 不需要将客户业务数据同步给任何外部底座；
- 客户后端暴露一个 **Streamable HTTP MCP Server**（按需加载 `toolLoading: "on-demand"`），工具执行内部复用客户自身 RBAC 与领域服务；
- 涉及写操作时遵循 `canApply: false` 只读提案审阅原则，由人工在聊天卡片确认后再调用客户业务 API 落库。

---

## 四、路线 B：有 FyraBase（完整 Fyra 套件接入）

当企业已部署 **FyraBase + FyraX-Web（统一入口 `https://fyrax.bimcc.com`）+ FyraHarness（`:8451`）** 时，在路线 A2 全部能力基础上**自动解锁全套企业治理与生态联动**：

| 额外获得的平台级能力 | 实现机制 | 接入方式 |
| :--- | :--- | :--- |
| **统一企业身份、组织架构与多租户 RBAC** | FyraBase OIDC RS256 + PKCE、企业微信/飞书/短信多通道登录 | 后端接 [`sdks/go`](../sdks/go/README.md) 或 [`@fyraopen/fyrax-sdk`](../sdks/ts/README.md)，详见 [FyraBase 后端接入指南](fyraxbase-backend-guide.md) |
| **FyraX-Web 门户动态挂载与 30s iframe 免登** | `PUT /api/v1/integrations/modules` + `fyra.mfe.v1` 握手 + `embed-tickets:verify` | 前端使用 `@fyraopen/fyrax-sdk/embed`，参考 [`examples/web-fyrabox-embed`](../examples/web-fyrabox-embed/index.html) |
| **R7 四级混合模型治理与配额计费** | FyraHarness `FYRAXBASE_AI_GATEWAY_URL` 自动用同域 Cookie 走 FyraBase AI 网关并透传 HTTP 402 算力/Token 包提示 | 前端开启 `<FyraHarnessChat :show-model-pill="true" model-api-base-url="/api/v1/ai-models" />` |
| **工作区与项目实时权威上下文** | FyraHarness 用同域 Cookie 实时拉取 FyraBase `/api/v1/tenant/current` + `/api/v1/workspaces` 注入 `systemPrompt` | 零额外代码，用户在对话底部选中工作区即生效 |
| **FyraX-Web / FyraX-Desktop 跨端会话云同步** | `POST /api/dsh/v1/sync/push` & `GET /api/dsh/v1/sync/pull`（租户+用户双隔离 + DLP 脱敏） | 启用 `show-cloud-sync="true"` 自动打通浏览器端与桌面端历史 |
| **FyraChat / FyraFileBox / 铃铛提醒生态联动** | 群聊摘要一键转 AI、网盘文件引用直传 AI、`POST /api/v1/integrations/notifications`（`externalId` 幂等） | 开箱集成于 FyraX-Web 与 FyraX-Desktop |

### 完整套件服务端启动要点（对比独立模式）

```bash
# 认证与模型默认即走 FyraBase 模式（无需配置 BFF HMAC 密钥或直连模型 Key）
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

---

## 五、从「无 FyraBase」平滑演进到「有 FyraBase」

由于全系列组件均面向同一套协议与抽象接口设计，先按**路线 A2** 独立上线、后续再引入 FyraBase 时：
1. **前端对话组件零重写**：保留 `@fyraopen/ai-chat-vue` / `@fyraopen/ai-chat-widget` 与现有 UI；
2. **服务端仅切 2 个环境变量**：`HARNESS_AUTH_MODE=fyraxbase`、`FYRAXBASE_AI_GATEWAY_URL=...`，下线临时 BFF 签名层；
3. **按需开启套件增量特性**：打开 `:show-model-pill="true"` 启用 R7 混合模型切换，接入 `@fyraopen/fyrax-sdk/embed` 挂载到 FyraX-Web 门户。

---

## 六、通用安全红线与常见问题排查（FAQ）

### 强制安全红线（所有路线必须遵守）
1. **浏览器零供应商密钥**：任何路线下都严禁将 LLM API Key、`client_secret` 或 `HARNESS_BFF_HMAC_SECRET` 放入前端代码。`@fyraopen/harness-web-sdk` 与 `@fyraopen/ai-chat-vue` 会在发起请求前强拦截 `x-deepseek-api-key`、`x-openai-api-key`、`x-anthropic-api-key`、`x-api-key` 及 `sk-*` 凭据值。
2. **身份与上下文由服务端兜底**：浏览器传入的 `scope_context` 仅作视图提示，真实用户身份、租户归属与可访问资源必须由宿主 BFF（路线 A2）或 FyraBase Cookie/OIDC（路线 B）在服务端权威核验。
3. **只读提案防越权落库**：所有 `proposal.ready` 变更建议在客户端强制归一化为 `canApply: false`、`sandboxOnly: true`，任何写库操作必须经用户人工确认后通过业务系统自身受控 API 执行。

### 常见接入排查

| 现象 / 错误码 | 常见原因 | 解决方法 |
| :--- | :--- | :--- |
| HTTP `401 invalid_bff_signature` | `trusted-bff` 签名原文拼接顺序错误、服务器时钟偏差超 ±300s 或 `pathname` 带了 query string | 严格核对原文 `${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}`，确保不含 `?query`，同步宿主机 NTP |
| HTTP `503 bff_auth_misconfigured` | 启用了 `HARNESS_AUTH_MODE=trusted-bff` 但未配置 ≥16 字符的 `HARNESS_BFF_HMAC_SECRET` | 注入高熵随机密钥并重启服务 |
| HTTP `400 forbidden_credential_header` | 在 `fyraxbase` / `trusted-bff` 模式下把 `Authorization` 或供应商 API Key 头透传给了网关 | `Authorization: Bearer` 仅在 `HARNESS_AUTH_MODE=oidc` 下允许；`trusted-bff` 应在 BFF 层去掉宿主 `Authorization` 后换签 `X-Fyra-*` 头 |
| HTTP `401 invalid_oidc_token` | Token 过期、`alg=none`、签名不匹配或 `iss`/`aud` 不一致 | 确认传入的是外部 IdP 签发的 `access_token`（非 `id_token`），核对 `HARNESS_OIDC_JWKS_URL` 与 `iss`/`aud` |
| 流式回复长时间无响应后一次性蹦出全部文字 | Nginx / 反向代理默认开启了 `proxy_buffering` | 在对应 `location` 增加 `proxy_buffering off; proxy_cache off; add_header X-Accel-Buffering no;` |
| 仅接入路线 A2 时 AI 说“看不到当前项目” | 请求未携带 `scope_context` 或误只传了 `active_app_context`（后者仅识别注册目录应用） | 在请求体传入结构化 `scope_context`（如 3.3 节示例），并检查 SSE 是否出现 `scope_context_read` 事件 |
