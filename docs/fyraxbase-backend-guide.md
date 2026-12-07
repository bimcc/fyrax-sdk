# FyraBase v2 Core 外部与业务系统后端接入指南

Status: `active` (v2 Core)
Updated: 2026-12-07

本指南面向需要与 **FyraBase v2 Core** 集成的业务后端（如团队聊天 / IM、ERP、OA、BI、AI 工作台与微前端子应用），覆盖 **Go（官方零依赖 SDK `sdk/go`）**、**Node.js / TypeScript（官方同构 SDK `@fyraxbase/sdk` / `@fyraopen/fyrax-sdk`）**、**Java / Spring Boot 3** 与 **cURL** 最小可运行范式。

---

## 1. SDK 选型矩阵（先选对模式，不造重复轮子）

| 技术栈 | 推荐接入方式 | 适用场景 |
| --- | --- | --- |
| **Go 1.23+** | 官方零依赖集成 SDK [`sdk/go`](../../sdk/go/README.md) (`git.bimcc.com/liao/fyraxbase/sdk/go`) | HTTP/WebSocket 本地 RS256/EdDSA JWKS 验签、RBAC 与多租户中间件、30s iframe 验票、二级模块同步、铃铛提醒推送、AI 网关 F2 SSE 长流 |
| **Node.js >= 20 / TS / 浏览器** | 官方零依赖同构 SDK [`packages/fyraxbase-sdk`](../../packages/fyraxbase-sdk/README.md) (`@fyraxbase/sdk`) | 前端 SPA + Node.js BFF（`createFyraxbaseClient` + `createFyraxbaseExternalAppClient`） |
| **Java / Spring Boot 3** | Spring Security OAuth2 Resource Server（标准 OIDC/JWKS 验签）+ `RestClient` 薄封装（见下文 §5） | 政企 ERP / OA / 审批流接入 FyraX-Web SSO、iframe 免登与站内提醒 |
| **其他语言（Python / .NET / PHP）** | 标准 OIDC 库 + 基于 [`openapi-v2-core.yaml`](../../backend/contracts/openapi-v2-core.yaml) 的极薄 HTTP 调用（见下文 §6） | 按需接入 4 个核心扩展端点即可 |

> **治理原则**：不要在多语言后端手写封装 129 个管理台 CRUD 接口；后端集成只需聚焦以下 **4 块高价值闭环**。

---

## 2. 令牌与身份模式速查（避免混用！）

| 令牌类型 | 签发端点 | 签名算法 | 后端推荐校验方式 | 典型场景 |
| --- | --- | --- | --- | --- |
| **OIDC `access_token`** | `POST /api/v1/oauth2/token` | **RS256** | 本地查缓存 JWKS（`GET /api/v1/oauth2/jwks`），校验 `token_use == "access_token"` | 外部应用 / 独立服务（含聊天 REST API & WebSocket 握手） |
| **Consumer Context JWT** | `POST /api/v1/auth/consumer-context` | **EdDSA (Ed25519)** | 本地查缓存 JWKS（`GET /api/v1/auth/consumer-context/jwks`），严格校验 `typ` (`fyraxbase-context-v3+jwt`) | 内部深度治理应用（工作区与模块级授权） |
| **30s iframe Embed Ticket** | 宿主调 `POST /api/v1/oauth2/embed-tickets` | 一次性随机票据 | 子系统后端持 `client_secret` 调 `POST /api/v1/oauth2/embed-tickets:verify` 原子消费 | 嵌入 FyraX-Web / FyraXCode Studio iframe 的业务页 |
| **原生浏览器会话（Cookie / Bearer）** | `POST /api/v1/auth/login` | 平台内部 HS256 | 调 `GET /api/v1/auth/me` 或 `GET /api/v1/tenant/current` 实时校验（勿自行解签） | 同域 BFF 透传 FyraX-Web 会话 |

---

## 3. Go 后端接入（推荐：使用 `sdk/go`）

`sdk/go` 仅依赖 Go 标准库（零第三方依赖），直接覆盖 **REST + WebSocket 鉴权、多租户隔离、iframe 验票、二级模块同步、铃铛提醒推送、AI 网关流式推理**。

```bash
go env -w GOPRIVATE=git.bimcc.com
go get git.bimcc.com/liao/fyraxbase/sdk/go@v1.0.0
```

### 3.1 本地 RS256 验签 + HTTP & WebSocket 中间件（典型：聊天/实时业务后端）

```go
verifier, err := fyraxbase.NewOIDCVerifier(
    "https://fyra.example.com",
    fyraxbase.WithIssuer("https://fyra.example.com"),
    fyraxbase.WithAudience("chat-client-id"),
    // 默认仅接受 token_use="access_token"，自动拒绝把 id_token 拿来调业务 API
)

// REST 路由：Bearer 鉴权 + 精确权限 + 跨租户防越权
mux.Handle("/api/tenants/{tenantId}/rooms",
    fyraxbase.RequireAuth(verifier)(
        fyraxbase.RequirePermission("chat:read")(
            fyraxbase.RequireTenantMatch(func(r *http.Request) string {
                return r.PathValue("tenantId")
            })(listRoomsHandler),
        ),
    ),
)

// WebSocket 握手：优先读 Authorization: Bearer，浏览器 WS 回退读 ?token=
wsAuth := fyraxbase.RequireAuth(verifier, fyraxbase.WithTokenExtractor(
    fyraxbase.ChainTokenExtractors(
        fyraxbase.BearerTokenExtractor,
        fyraxbase.QueryTokenExtractor("token"),
    ),
))
mux.Handle("/ws/chat", wsAuth(wsUpgradeHandler))
```

若聊天服务与 FyraX-Web 同域复用原生浏览器会话 Cookie，可直接调用 `client.GetMeWithCookie(ctx, r.Header.Get("Cookie"))` 获取当前登录用户及 Home/Guest 租户身份。

### 3.2 iframe 免登验票 + 门户模块注册 + 铃铛消息提醒

```go
client, err := fyraxbase.NewClient(fyraxbase.Config{
    BaseURL:      "https://fyra.example.com",
    ClientID:     os.Getenv("FYRA_CLIENT_ID"),
    ClientSecret: os.Getenv("FYRA_CLIENT_SECRET"), // 严禁下发到前端！
})

// 1. iframe 30s 一次性免登票据原子验票（二次消费自动失败）
identity, err := client.VerifyEmbedTicket(ctx, ticketFromPostMessage)

// 2. 启动时同步二级菜单到 FyraX-Web（门户按 RBAC 自动过滤可见性）
_, err = client.SyncModules(ctx, []fyraxbase.ExternalModule{
    {
        ModuleKey:          "team-chat",
        Name:               "团队聊天",
        Path:               "/chat",
        EmbedMode:          fyraxbase.EmbedModeIframe,
        RequiredPermission: "chat:access",
    },
})

// 3. 聊天 @提及 / 离线消息 / 审批待办推送到 FyraX-Web 顶部铃铛（带 externalId 幂等键）
_, err = client.PushNotification(ctx, fyraxbase.PushNotificationInput{
    TenantID:       identity.TenantID,
    TargetUsername: "bob",
    ExternalID:     "chat-mention-msg-99102",
    Title:          "收到新 @ 提醒",
    Summary:        "Alice 在项目群提到了你：请确认今日发布清单",
    Severity:       "info",
    Category:       "chat",
    ActionURL:      "/chat/rooms/release",
    ModuleKey:      "team-chat",
})
```

### 3.3 调用 AI 网关 F2 SSE 流式推理（聊天 `@AI` / 摘要 / 助手）

```go
catalog, err := client.ListAIModelDeployments(ctx, workloadToken, fyraxbase.AIModelDeploymentsQuery{
    Workspace:      workspaceID,
    DeclarationKey: "assistant",
})
// catalog.BillingClass 为只读治理投影（platform_billable / byoc_tenant）

stream, err := client.StreamAIInference(ctx, workloadToken, fyraxbase.AIModelInferenceRequest{
    Workspace:                  workspaceID,
    DeclarationKey:             "assistant",
    ExpectedBindingRevision:    catalog.BindingRevision,
    DeploymentRef:              catalog.Items[0].DeploymentRef,
    ExpectedDeploymentRevision: catalog.Items[0].DeploymentRevision,
    Messages:                   []fyraxbase.AIModelMessage{{Role: "user", Content: "总结群聊里的待办事项"}},
    // IdempotencyKey 留空时 SDK 自动生成 UUIDv4
})
defer stream.Close()

for stream.Next() {
    evt := stream.Event()
    if evt.Type == "delta" {
        pushChunkToWebSocket(evt.Content)
    }
}
```

---

## 4. Node.js / TypeScript 后端接入（使用 `@fyraxbase/sdk`）

`@fyraxbase/sdk`（`2.0.0`）原生支持 Node.js >= 20（零外部依赖），直接用 `createFyraxbaseExternalAppClient`：

```bash
# .npmrc 配置私有 GitLab Group 588 仓库：
# @fyraxbase:registry=https://git.bimcc.com/api/v4/groups/588/-/packages/npm/
npm install @fyraxbase/sdk@2.0.0
```

```ts
import { createFyraxbaseExternalAppClient } from "@fyraxbase/sdk";

const fyra = createFyraxbaseExternalAppClient({
  baseUrl: process.env.FYRA_BASE_URL!,
  clientId: process.env.FYRA_CLIENT_ID!,
  clientSecret: process.env.FYRA_CLIENT_SECRET!,
  redirectUri: "https://app.example.com/auth/callback",
});

// 1. iframe 验票
const user = await fyra.verifyEmbedTicket(req.body.ticket);

// 2. 推送待办/聊天提醒（自动缓存并续期 client_credentials token）
await fyra.pushNotification({
  tenantId: user.tenantId,
  targetUsername: "bob",
  externalId: "approval-20261201-01",
  title: "待审批单据",
  summary: "采购申请 #1084 等待您审批",
  severity: "warning",
  category: "approval",
  actionUrl: "/approvals/1084",
  moduleKey: "approvals",
});
```

---

## 5. Java / Spring Boot 3 后端接入（零造轮子范式）

Java 团队直接复用 **Spring Security OAuth2 Resource Server** 做 RS256 JWKS 本地验签与权限映射，再用 Spring 6 原生 `RestClient` 封装 3 个 FyraBase 扩展接口即可（待有 2+ Java 系统长期深度接入时，可按此范式抽离为私有 Maven `fyraxbase-spring-boot-starter`）。

### 5.1 `application.yml`（标准 OIDC + JWKS 自动缓存）

```yaml
spring:
  security:
    oauth2:
      resourceserver:
        jwt:
          issuer-uri: https://fyra.example.com
          jwk-set-uri: https://fyra.example.com/api/v1/oauth2/jwks

fyraxbase:
  base-url: https://fyra.example.com
  client-id: ${FYRA_CLIENT_ID}
  client-secret: ${FYRA_CLIENT_SECRET}
```

### 5.2 Spring Security 校验 `token_use=access_token`、`aud` 并映射 `permissions` / `roles`

```java
@Bean
JwtDecoder fyraxbaseJwtDecoder(
    @Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri}") String jwkSetUri,
    @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri}") String issuer,
    @Value("${fyraxbase.client-id}") String clientId
) {
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build();
    OAuth2TokenValidator<Jwt> validator = new DelegatingOAuth2TokenValidator<>(
        JwtValidators.createDefaultWithIssuer(issuer),
        jwt -> "access_token".equals(jwt.getClaimAsString("token_use"))
            ? OAuth2TokenValidatorResult.success()
            : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "access_token required", null)),
        jwt -> jwt.getAudience() != null && jwt.getAudience().contains(clientId)
            ? OAuth2TokenValidatorResult.success()
            : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "audience mismatch", null))
    );
    decoder.setJwtValidator(validator);
    return decoder;
}

@Bean
JwtAuthenticationConverter fyraxbaseJwtAuthConverter() {
    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(jwt -> {
        List<GrantedAuthority> out = new ArrayList<>();
        List<String> perms = jwt.getClaimAsStringList("permissions");
        if (perms != null) {
            perms.forEach(p -> out.add(new SimpleGrantedAuthority(p)));
        }
        List<String> roles = jwt.getClaimAsStringList("roles");
        if (roles != null) {
            roles.forEach(r -> out.add(new SimpleGrantedAuthority("ROLE_" + r)));
        }
        return out;
    });
    return converter;
}
```

### 5.3 iframe 验票与铃铛通知推送（Spring 6 `RestClient`）

```java
// 1. 消费 30s 一次性 iframe 免登票据
Map<?, ?> identity = restClient.post()
    .uri(baseUrl + "/api/v1/oauth2/embed-tickets:verify")
    .headers(h -> h.setBasicAuth(clientId, clientSecret))
    .contentType(MediaType.APPLICATION_JSON)
    .body(Map.of("ticket", ticket))
    .retrieve()
    .body(Map.class);

// 2. 获取 client_credentials Token（建议在内存中按 expires_in - 30s 缓存）
MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
form.add("grant_type", "client_credentials");
form.add("scope", "integrations:write");
Map<?, ?> tokenRes = restClient.post()
    .uri(baseUrl + "/api/v1/oauth2/token")
    .headers(h -> h.setBasicAuth(clientId, clientSecret))
    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
    .body(form)
    .retrieve()
    .body(Map.class);
String m2mToken = (String) tokenRes.get("access_token");

// 3. 推送站内提醒
restClient.post()
    .uri(baseUrl + "/api/v1/integrations/notifications")
    .headers(h -> h.setBearerAuth(m2mToken))
    .contentType(MediaType.APPLICATION_JSON)
    .body(Map.of(
        "tenantId", tenantId,
        "targetUsername", "bob",
        "externalId", "erp-order-8821",
        "title", "合同审批待办",
        "summary", "合同 #8821 等待复核",
        "severity", "info",
        "category", "approval",
        "actionUrl", "/orders/8821",
        "moduleKey", "erp-orders"
    ))
    .retrieve()
    .toBodilessEntity();
```

---

## 6. cURL 联调速查

```bash
# 1. 查看 OIDC Discovery 与 RS256 JWKS
curl -sS https://fyra.example.com/.well-known/openid-configuration | jq .
curl -sS https://fyra.example.com/api/v1/oauth2/jwks | jq .

# 2. 原子消费 30s iframe 免登票据（服务端调用）
curl -sS -X POST https://fyra.example.com/api/v1/oauth2/embed-tickets:verify \
  -u "${FYRA_CLIENT_ID}:${FYRA_CLIENT_SECRET}" \
  -H "Content-Type: application/json" \
  -d '{"ticket":"<one-time-ticket>"}'

# 3. 换取 integrations:write 机器令牌并推送提醒
TOKEN=$(curl -sS -X POST https://fyra.example.com/api/v1/oauth2/token \
  -u "${FYRA_CLIENT_ID}:${FYRA_CLIENT_SECRET}" \
  -d "grant_type=client_credentials&scope=integrations:write" | jq -r .access_token)

curl -sS -X POST https://fyra.example.com/api/v1/integrations/notifications \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"<tenant-uuid>","targetUsername":"alice","externalId":"demo-1","title":"测试提醒","severity":"info"}'
```

---

## 7. 安全核对清单（上线前必检）

1. **`client_secret` 严禁进入浏览器代码或前端环境变量**：`embed-tickets:verify`、`integrations/modules`、`integrations/notifications`、`introspect` 必须仅在后端执行。
2. **严格校验 `token_use == "access_token"` 与 `alg == "RS256"`**：拒绝 `alg: none`、拒绝把 `id_token` 当作业务 API Bearer Token。
3. **强制校验 `tenant_id` 边界**：所有多租户业务路由（特别是聊天室/消息查询、跨租户 Guest 切换场景）必须把请求目标租户与 Token 中的 `tenant_id` 比对，防止水平越权。
4. **复用 `externalId` 幂等键推送通知**：网络重试不会在 FyraX-Web 铃铛里产生重复提醒。
5. **iframe `postMessage` 严禁使用 `targetOrigin = "*"`**：必须限定为 FyraBase 控制面配置的 `allowedOrigins`。
