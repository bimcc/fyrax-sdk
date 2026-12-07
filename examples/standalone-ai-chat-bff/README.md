# Standalone Non-FyraBase AI Chat BFF Example

一个**零外部依赖、零 FyraBase 依赖、零前端框架**的可运行 Node.js BFF 示例，演示外部业务系统（ERP / 工单 / CRM / OA）如何：

1. 使用**自身已有的用户认证体系**（Cookie / Session / JWT，不依赖 FyraBase）；
2. 在服务端 BFF 对请求签发 `HARNESS_AUTH_MODE=trusted-bff` 的 HMAC-SHA256 身份头（`X-Fyra-Actor`、`X-Fyra-Tenant`、`X-Fyra-Timestamp`、`X-Fyra-Signature`），**浏览器永远不接触模型 API Key 或签名密钥**；
3. 在服务端注入可信业务上下文 `scope_context`（防止前端伪造身份或权限）；
4. 用一行 `<script src="/assets/fyra-ai-chat-widget.iife.js"></script>` 嵌入商业级 `<fyra-ai-chat>` Web Component（含流式输出、停止生成、会话侧边栏、归档/彻底删除确认弹窗、附件上传、Markdown 安全渲染）。

## 30 秒快速启动

### 前置构建（首次运行）

```bash
# 在仓库根目录构建一次 @fyraopen/ai-chat-vue 与 @fyraopen/ai-chat-widget
(cd sdks/ai-chat-vue && pnpm install --prefer-offline && pnpm run build)
(cd sdks/ai-chat-widget && pnpm install --prefer-offline && pnpm run build)
```

### 方式 A：5 秒本地零后端体验（内置 `rafter.dsh.sse.v1` 模拟流）

```bash
MOCK_HARNESS=1 node examples/standalone-ai-chat-bff/server.mjs
```

打开浏览器访问 `http://127.0.0.1:4310`，切换左上角工单并发送消息，即可体验完整的 `scope_context` 动态切换、流式 SSE 与归档/删除弹窗。

### 方式 B：对接真实 FyraHarness Server Mode（`HARNESS_AUTH_MODE=trusted-bff`）

```bash
HARNESS_UPSTREAM_URL=http://127.0.0.1:8787 \
HARNESS_BFF_HMAC_SECRET=replace-with-shared-secret \
node examples/standalone-ai-chat-bff/server.mjs
```

> 签名契约定义见 [contracts/harness-sse-v1.schema.json](../../contracts/harness-sse-v1.schema.json)，完整三档选型指南见 [docs/standalone-ai-integration-guide.md](../../docs/standalone-ai-integration-guide.md)。
