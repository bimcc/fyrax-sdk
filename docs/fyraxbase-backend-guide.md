# FyraBase v2 Core 外部与业务系统后端接入指南

Status: `active` (v2 Core)  
Updated: 2026-12-16

本指南面向需要与 **FyraBase v2 Core** 集成的业务后端（如团队聊天 / IM、文件管理、ERP、OA、BI、AI 工作台与微前端子应用），覆盖 **Node.js / TypeScript（`@fyraopen/fyrax-sdk/server`）**、**Go（`sdks/go`）**、**Python（`sdks/python`）**、**PHP（`sdks/php`）**、**Java / Spring Boot 3** 与 **零语言限制 Sidecar（`sdks/connector-sidecar`）**。

---

## 1. 多语言后端 SDK 选型矩阵（零重复造轮子）

| 技术栈 | 官方零依赖包 / 路径 | 覆盖能力 |
| --- | --- | --- |
| **Node.js >= 20 / TS** | [`@fyraopen/fyrax-sdk/server`](../sdks/ts/README.md) (`v2.8.0`) | Fail-Closed 认证中间件、本地 RS256/ES256 JWKS 验签、`handleEmbedExchange`、签名 `embed-session` Cookie、`requireAction`/`requirePermission`/`requireWorkspace`、`verifyMcpAssertion` |
| **Go 1.23+** | [`sdks/go`](../sdks/go/README.md) (`github.com/bimcc/fyrax-sdk/sdks/go`) | 本地 RS256/EdDSA JWKS 验签、`RequireAuth`/`RequirePermission`/`RequireAction`/`RequireTenantMatch`/`RequireWorkspaceMatch`、`EmbedExchangeHandler`、二级模块同步、铃铛提醒、AI F2 SSE 长流 |
| **Python 3.11+** | [`sdks/python`](../sdks/python/README.md) (`fyraopen_sdk`) | 零依赖 `JwtJwksVerifier` (RS256 JWKS)、`EmbedTicketClient`、`IntegrationsClient`、Trusted-BFF v2 签名、默认 Fail-Closed 的 `McpServerHandler` |
| **PHP 8.1+** | [`sdks/php`](../sdks/php/README.md) (`fyraopen/fyrax-sdk`) | 原生 OpenSSL `JwtJwksVerifier`、`EmbedTicketClient`、`IntegrationsClient`、`TrustedBffSigner` v2、默认 Fail-Closed 的 `McpServerHandler` |
| **Java / .NET / Ruby / 任意语言** | [`sdks/connector-sidecar`](../sdks/connector-sidecar/README.md) 或 Spring Security OAuth2 | 独立零入侵 HTTP 边车（自动签发 Trusted-BFF v2 / 校验 MCP Assertion / 验票），或标准 OIDC/JWKS Resource Server |

> **治理原则**：所有业务后端路由必须遵循 **Fail-Closed（默认拒绝）** 原则：未携带有效凭据一律返回 `HTTP 401 UNAUTHENTICATED`，严禁回落到 `local-owner` 或匿名演示用户。

---

## 2. 令牌与身份模式速查（避免混用）

| 令牌类型 | 签发端点 | 签名算法 | 后端校验方式 | 典型场景 |
| --- | --- | --- | --- | --- |
| **OIDC `access_token`** | `POST /api/v1/oauth2/token` | **RS256 / ES256** | 本地查缓存 JWKS（`/.well-known/jwks.json` 或 `/api/v1/oauth2/jwks`），拒绝 `alg: none` 与 `id_token` | 外部应用 / 独立服务 REST & WebSocket 鉴权 |
| **Consumer Context JWT** | `POST /api/v1/auth/consumer-context` | **EdDSA (Ed25519)** | 本地查缓存 JWKS（`/api/v1/auth/consumer-context/jwks`），校验 `typ` (`fyraxbase-context-v3+jwt`) | 内部深度治理应用（工作区与模块级授权） |
| **30s iframe Embed Ticket** | 宿主调 `POST /api/v1/oauth2/embed-tickets` | 一次性随机票据 | 子系统后端在 `POST /api/auth/embed-exchange` 中调 `POST /api/v1/oauth2/embed-tickets:verify` 原子消费并签发签名 `HttpOnly; SameSite=None; Secure` Cookie | 嵌入 `FyraX-Web` / `FyraX-Desktop` iframe 的业务页 |
| **原生浏览器会话（Cookie / Bearer）** | `POST /api/v1/auth/login` | 平台内部会话 | 调 `GET /api/v1/tenant/current` + `GET /api/v1/auth/me` 实时校验（透传 `Authorization` / `Cookie` / `X-Workspace-Id`） | 同域 BFF 透传 FyraX-Web 会话 |
| **`X-Fyra-MCP-Assertion`** | FyraHarness / Connector Sidecar | **HMAC-SHA256** | `verifyMcpAssertion` 常量时间验签，校验 `exp`、`tenant_id`、`user_id`/`actor_id`、`workspace_id`、`tool_name` | Streamable HTTP MCP Server OBO 行级权限 |

---

## 3. Node.js / TypeScript 后端接入（`@fyraopen/fyrax-sdk/server`）

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyrax-sdk@2.8.0
```

```ts
import express from "express";
import {
  createFyraServerAuth,
  requireAction,
  requirePermission,
  requireWorkspace,
  verifyMcpAssertion,
} from "@fyraopen/fyrax-sdk/server";

const auth = createFyraServerAuth({
  baseUrl: process.env.FYRAXBASE_ORIGIN || "https://fyrax.bimcc.com",
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  sessionSecret: process.env.FYRA_EMBED_SESSION_SECRET!, // 必填 >= 32 字节，严禁硬编码
  allowedOrigins: ["https://fyrax.bimcc.com", "dsh-app://app"],
  allowLoopback: process.env.NODE_ENV !== "production",
});

const app = express();
app.use(express.json());

// 1. iframe 30s 一次性票据原子兑换（POST JSON body，绝不信任 URL ?ticket=）
app.post("/api/auth/embed-exchange", (req, res) => auth.handleEmbedExchange(req, res));

// 2. 全量业务 API Fail-Closed 保护（embed-session -> Bearer JWKS -> Cookie introspect -> 401）
app.use("/api", auth.createNodeMiddleware({ skipPaths: ["/api/auth/embed-exchange"] }));

app.get("/api/files", requireWorkspace(), requirePermission("files:read"), (req, res) => {
  res.json({ ok: true, workspaceId: req.fyraSession!.workspaceId, user: req.fyraSession!.username });
});

app.delete("/api/files/:id", requireWorkspace(), requireAction("file.delete"), (req, res) => {
  res.json({ ok: true });
});

// 3. Streamable HTTP MCP 服务端 OBO 验签（未带合法 X-Fyra-MCP-Assertion 一律 401）
app.post("/mcp", (req, res) => {
  try {
    const claims = verifyMcpAssertion(req, process.env.FYRA_MCP_ASSERTION_SECRET!);
    res.json({ jsonrpc: "2.0", id: req.body?.id ?? null, result: { actor: claims.user_id, canApply: false } });
  } catch (err: any) {
    res.status(err.status || 401).json({ ok: false, code: err.code || "invalid_mcp_assertion" });
  }
});
```

> 使用 Hono / Fastify / Next.js Route Handlers 时，直接调用 `auth.authenticateWebRequest(request)` 与 `auth.handleEmbedExchangeWeb(request)`。完整可运行 MCP Server 示例见 [`examples/mcp-server-minimal/server.mjs`](../examples/mcp-server-minimal/server.mjs)。

---

## 4. Go 后端接入（`sdks/go`）

`sdks/go` 仅依赖 Go 标准库，公开可直接 `go get`（无需私有仓库凭证）：

```bash
go get github.com/bimcc/fyrax-sdk/sdks/go
```

```go
verifier, _ := fyraxbase.NewOIDCVerifier(
    "https://fyrax.bimcc.com",
    fyraxbase.WithIssuer("https://fyrax.bimcc.com"),
    fyraxbase.WithAudience(os.Getenv("FYRA_CLIENT_ID")),
)

client, _ := fyraxbase.NewClient(fyraxbase.Config{
    BaseURL:      "https://fyrax.bimcc.com",
    ClientID:     os.Getenv("FYRA_CLIENT_ID"),
    ClientSecret: os.Getenv("FYRA_CLIENT_SECRET"),
})

// 1. iframe 30s 一次性票据原子兑换（POST JSON body + 签名 HttpOnly Cookie）
mux.Handle("/api/auth/embed-exchange", fyraxbase.EmbedExchangeHandler(client, fyraxbase.EmbedExchangeConfig{
    AllowedOrigins: []string{"https://fyrax.bimcc.com"},
    SessionSecret:  os.Getenv("FYRA_EMBED_SESSION_SECRET"), // >= 32 bytes
}))

// 2. REST API：本地 RS256 验签 + 跨工作区隔离 + 动作/权限校验
mux.Handle("/api/workspaces/{wsId}/export",
    fyraxbase.RequireAuth(verifier)(
        fyraxbase.RequireWorkspaceMatch(func(r *http.Request) string {
            return r.PathValue("wsId")
        })(
            fyraxbase.RequireAction("doc.export")(exportHandler),
        ),
    ),
)
```

更多 WebSocket 握手鉴权、二级模块同步、铃铛通知推送与 AI F2 SSE 流式调用见 [`sdks/go/README.md`](../sdks/go/README.md)。

---

## 5. Python 与 PHP 后端接入

- **Python (`sdks/python`)**：零外部依赖提供 `JwtJwksVerifier`（RS256 JWKS 本地验签）、`EmbedTicketClient`、`IntegrationsClient`、`sign_trusted_bff_headers`（v2 角色签名）以及**默认 Fail-Closed (`require_assertion=True`)** 的 `McpServerHandler`。完整代码见 [`sdks/python/README.md`](../sdks/python/README.md)。
- **PHP (`sdks/php`)**：零外部依赖提供 OpenSSL `JwtJwksVerifier`、`EmbedTicketClient`、`IntegrationsClient`、`TrustedBffSigner` 以及**默认 Fail-Closed (`$requireAssertion = true`)** 的 `McpServerHandler`。完整代码见 [`sdks/php/README.md`](../sdks/php/README.md)。

---

## 6. Java / Spring Boot 3 与 Connector Sidecar

Java 团队可直接使用 Spring Security OAuth2 Resource Server 校验 `https://fyrax.bimcc.com/.well-known/jwks.json`（强制校验 `token_use == "access_token"` 与 `aud`），并用 Spring 6 `RestClient` 调用 `POST /api/v1/oauth2/embed-tickets:verify`；或者直接旁挂零语言限制的 [`sdks/connector-sidecar`](../sdks/connector-sidecar/README.md) 统一托管 Trusted-BFF v2 签名、MCP 发现代理与 OBO 断言签发。

---

## 7. cURL 联调速查

```bash
# 1. 查看 OIDC Discovery 与 JWKS
curl -sS https://fyrax.bimcc.com/.well-known/openid-configuration | jq .
curl -sS https://fyrax.bimcc.com/.well-known/jwks.json | jq .

# 2. 原子消费 30s iframe 免登票据（服务端调用）
curl -sS -X POST https://fyrax.bimcc.com/api/v1/oauth2/embed-tickets:verify \
  -u "${FYRA_CLIENT_ID}:${FYRA_CLIENT_SECRET}" \
  -H "Content-Type: application/json" \
  -d '{"ticket":"<one-time-ticket>"}'

# 3. 上线前一键 Fail-Closed 合规验收（检查 401 门禁、iframe 头、embed-exchange、MCP 鉴权）
npx @fyraopen/doctor check-app \
  --url https://your-app.bimcc.com \
  --api-path /api/files \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url https://your-app.bimcc.com/mcp \
  --host-origin https://fyrax.bimcc.com
```

---

## 8. 安全核对清单（上线前必检）

1. **零匿名回落（Fail-Closed）**：未认证访问受保护 API 或无效票据访问 `/api/auth/embed-exchange` 必须严格返回 `401`。
2. **`client_secret` 与 `sessionSecret` 严禁进入浏览器或硬编码**：`sessionSecret` 必须来自环境变量且 `>= 32` 字节。
3. **严格校验 `alg`（仅 RS256/ES256）与 `token_use`（拒绝 `id_token`）**，防止算法混淆和令牌混用。
4. **强制校验 `tenant_id` 与 `workspace_id` 隔离**：防止跨租户 / 跨工作区水平越权（IDOR）。
5. **iframe 响应头合规**：禁止 `X-Frame-Options: DENY` / 跨源 `SAMEORIGIN`，显式配置 `Content-Security-Policy: frame-ancestors 'self' https://fyrax.bimcc.com`。
6. **MCP Server 强制验签**：`tools/list` 与 `tools/call` 未携带有效 `X-Fyra-MCP-Assertion` 一律拒绝，且工具结果锁定 `canApply: false`。
