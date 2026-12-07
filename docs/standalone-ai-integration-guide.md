# 独立接入与三档选型指南（Standalone & Full-Suite AI Integration Guide）

`@fyraopen/harness-web-sdk`、`@fyraopen/ai-chat-vue` 与 `@fyraopen/ai-chat-widget` 已完成彻底解耦：**零 `@fyraxbase/sdk` 依赖**，既可完全脱离 FyraBase 独立接入任何业务系统，也可平滑演进到完整的 Fyra 套件生态。

---

## 一、三档接入模式全景对比

| 维度 | Mode 1：仅接入商业级 AI 聊天 UI | Mode 2：独立部署 FyraHarness + AI Chat SDK（无 FyraBase） | Mode 3：全套 Fyra 套件（FyraBase + FyraX-Web + FyraHarness） |
| :--- | :--- | :--- | :--- |
| **需要 FyraBase？** | 不需要 | 不需要 | 需要 |
| **需要 FyraHarness？** | 不需要 | 需要（Server Mode） | 需要（Server Mode / FyraX-Desktop） |
| **后端 AI 引擎** | 你自己的任意后端（OpenAI / LangChain / Dify / 自研） | 独立 FyraHarness Server Mode + 任意 OpenAI 兼容模型 + 业务 MCP | FyraHarness + FyraBase R7 混合模型治理网关 |
| **前端接入包** | `@fyraopen/ai-chat-vue`（`transport`）或 `@fyraopen/ai-chat-widget` | `@fyraopen/ai-chat-vue` / `@fyraopen/ai-chat-widget` / `@fyraopen/harness-web-sdk` | 上述全部 + `@fyraopen/fyrax-sdk`（`./embed`）+ `FyraActiveModelPill` |
| **认证方式** | 复用宿主自身认证 | `HARNESS_AUTH_MODE=trusted-bff`（HMAC-SHA256）或外部 OIDC JWKS | FyraBase OIDC RS256 + 同源 HttpOnly Cookie / iframe 30s 票据 |
| **业务上下文传递** | `scopeContext` -> `transport(req)` | `scopeContext` -> `scope_context`（由宿主 BFF 服务端验权注入） | `workspace_context` + `active_app_context` + `scope_context` |
| **适用场景** | 已有成熟 AI 接口，只想立刻拥有商业级聊天体验 | 外部 ERP / CRM / 工单 / OA 系统快速拥有完整 Agent + MCP + 持久化会话能力 | 企业统一门户、多租户 RBAC、R7 计费治理与跨端云同步 |

---

## 二、Mode 1：仅接入商业级 AI 聊天 UI（自定义 `transport`，零 FyraBase / 零 Harness）

适合已有自研 AI 后端的团队：无需改动后端协议，直接获得完整商业级聊天交互（会话侧边栏、归档 vs 彻底删除确认弹窗、已归档标签与一键恢复、上下文范围选择器、多模态图片/文档附件、安全 Markdown 渲染、流式停止生成）。

### Vue 3 项目（`@fyraopen/ai-chat-vue`）

```vue
<template>
  <FyraHarnessChat
    mode="full"
    title="ERP 智能助手"
    :show-session-sidebar="true"
    :allow-archive="true"
    :scope-context="{ domain: 'erp', orderId: currentOrderId }"
    :transport="customTransport"
  />
</template>

<script setup lang="ts">
import { FyraHarnessChat, type HarnessCustomTransport } from "@fyraopen/ai-chat-vue";
import "@fyraopen/ai-chat-vue/style.css";

const currentOrderId = "WO-2026-0088";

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

  // 支持逐段流式输出（用户点击「停止」时 req.signal 会立即中止）
  const data = await res.json();
  req.emitDelta(data.answer);
  return { model: data.model, provider: "my-erp-llm" };
};
</script>
```

### 非 Vue / React / 原生 HTML 项目（`@fyraopen/ai-chat-widget`）

```html
<script src="fyra-ai-chat-widget.iife.js"></script>
<fyra-ai-chat id="chat" mode="drawer" show-trigger="true" allow-archive="true"></fyra-ai-chat>
<script>
  const el = document.getElementById("chat");
  el.scopeContext = { domain: "ticket", ticketId: "TK-4096" };
  el.transport = async (req) => ({
    text: `自定义后端回复（工单 ${req.scopeContext.ticketId}）：${req.prompt}`,
    model: "qwen-max",
    provider: "custom-backend",
  });
</script>
```

---

## 三、Mode 2：独立部署 FyraHarness + AI Chat SDK（无 FyraBase）

当你希望获得 **FyraHarness Server Mode 的完整多轮记忆、SQLite 持久化、MCP 工具编排、只读安全提案（`canApply: false`）与 SSE 协议**，但企业**不部署 FyraBase** 时，采用经典 **Trusted-BFF + HMAC-SHA256** 架构：

```text
Browser (<fyra-ai-chat> / FyraHarnessChat / harness-web-sdk)
   │  同源 Cookie 或宿主自有 JWT（经由 authHeaders / getAuthHeaders）
   │  严禁携带任何 LLM 供应商 API Key（SDK 强拦截 x-deepseek-api-key / sk-*）
   ▼
Host System BFF (你的 Go / Node / Java / Python 后端)
   │  1. 校验宿主自有登录态与业务权限
   │  2. 服务端注入权威 scope_context（防止客户端伪造）
   │  3. 使用 HARNESS_BFF_HMAC_SECRET 签发 X-Fyra-Actor / X-Fyra-Tenant / X-Fyra-Timestamp / X-Fyra-Signature
   ▼
FyraHarness Server Mode (HARNESS_AUTH_MODE=trusted-bff)
   ├─► 任意 OpenAI 兼容 LLM 供应商（DeepSeek / Qwen / Azure / vLLM / Ollama）
   └─► 你的业务 Streamable HTTP MCP Server（toolLoading: "on-demand"）
```

### 1. BFF HMAC-SHA256 签名规范

详见公开契约 [contracts/harness-sse-v1.schema.json](../contracts/harness-sse-v1.schema.json) 与可运行零依赖示例 [examples/standalone-ai-chat-bff/server.mjs](../examples/standalone-ai-chat-bff/server.mjs)：

- 请求头：
  - `X-Fyra-Actor`：宿主已验证的用户唯一标识（如 `alice.chen@acme-erp.local`）
  - `X-Fyra-Tenant`：宿主租户/组织标识（如 `acme-erp-cn`）
  - `X-Fyra-Timestamp`：Unix 秒级时间戳（建议防重放窗口 ±300 秒）
  - `X-Fyra-Signature`：`sha256=<HMAC-SHA256 Hex>`
- 签名原文（canonical string，与 `FyraHarness Server Mode` `signTrustedBffHeaders` 严格一致）：
  ```text
  ${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}
  ```
- 如果你的企业已有标准化外部 OIDC IdP（Keycloak / Azure AD / Okta / Authing），也可将 FyraHarness 配置为外部 OIDC JWKS 验签模式，前端通过 `getAuthHeaders()` 传入宿主自己的 OIDC Access Token（`Authorization: Bearer <host-jwt>`），无需 FyraBase。

### 2. 前端调用示例（`@fyraopen/harness-web-sdk` / `@fyraopen/ai-chat-vue`）

```ts
import { createHarnessClient } from "@fyraopen/ai-chat-vue";

const client = createHarnessClient({
  baseUrl: "/api/dsh/v1",
  credentials: "same-origin", // 非同源无 Cookie 场景可设为 'omit'
  async getAuthHeaders() {
    // 允许传入宿主 BFF/OIDC JWT；但 x-deepseek-api-key / x-openai-api-key / sk-* 仍会被 SDK 立即阻断
    return {
      Authorization: `Bearer ${await getHostSessionJwt()}`,
      "X-CSRF-Token": getCsrfToken(),
    };
  },
  scopeContext: {
    domain: "erp",
    module: "work-order",
    orderId: "WO-2026-0088",
  },
});
```

---

## 四、Mode 3：全套 Fyra 套件接入（FyraBase + FyraX-Web + FyraHarness）

在已部署 FyraBase 与 FyraX-Web 的企业环境中，所有能力开箱即用：

1. **身份与门户免登**：前端集成 `@fyraopen/fyrax-sdk/embed`（`fyra.mfe.v1`），后端集成 `sdks/go` 或 `@fyraopen/fyrax-sdk` 验证 30s 一次性票据并签发同源 HttpOnly Cookie；
2. **混合模型治理**：在 `<FyraHarnessChat :show-model-pill="true" model-api-base-url="/api/v1/ai-models" />` 中开启 `FyraActiveModelPill`，自动按租户 R7 供给策略展示平台托管 / 租户 BYOC / 个人 BYOK 三档模型切换；
3. **跨端会话同步与工作区上下文**：使用 `@fyraopen/harness-web-sdk` 的 `syncPush` / `syncPull` 与 `workspaceContext`，联动 FyraX-Desktop、FyraX-Web 与移动端的会话历史。

---

## 五、强制安全红线（所有模式通用）

1. **浏览器零供应商密钥**：任何模式下都严禁将 LLM 供应商 API Key 或 `HARNESS_BFF_HMAC_SECRET` 放入前端代码。`createHarnessClient` 与 `createHarnessWebClient` 会在发起 `fetch` 前强拦截 `x-deepseek-api-key`、`x-openai-api-key`、`x-anthropic-api-key`、`x-api-key` 及 `sk-*` 凭据值。
2. **权威上下文由服务端兜底**：客户端传入的 `scope_context` 仅作为业务视图提示，用户身份、租户归属与权限清单必须由宿主 BFF 在服务端校验并覆盖注入。
3. **只读提案不可自动落库**：所有 `proposal.ready` 事件在客户端均强制归一化为 `canApply: false`、`sandboxOnly: true`，任何写操作必须经用户人工确认后走业务系统自身受控 API 执行。
