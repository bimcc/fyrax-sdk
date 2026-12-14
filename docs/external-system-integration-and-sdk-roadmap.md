# Fyra 外部系统接入与 FyraHarness 独立赋能升级蓝图（配套 `fyraharness` ADR-014 & `fyraxbase` ADR-015）

> 状态：`active`（2026-12-14）
>
> 目标：消除 `@fyraopen/*` 前端 SDK 与 `FyraHarness Server Mode`（`dsh-v0.3.0-rc.1` + FyraAIx v0.3）的线协议漂移，扩展 `fyra.mfe.v1` 支持同源免重载宿主导航，并提供面向 PHP / Java / Python / Go 等任意技术栈的零摩擦接入工具链（Connector Sidecar、多语言薄 SDK、`fyra-doctor` 验收 CLI、Host Sandbox）。

## 1. 关键协议升级与对齐

1. **线协议零漂移对齐（`@fyraopen/harness-web-sdk`、`@fyraopen/ai-chat-vue`、`@fyraopen/ai-chat-widget`、`contracts/harness-sse-v1.schema.json`）**：
   - `POST /api/dsh/v1/sessions/:id/fork`：统一发送 `new_session_id`、`up_to_message_count`（兼容历史字段），正确解析服务端返回的 `source_session_id`、`forked_message_count` 与工作区元数据。
   - `approval` 审批结果枚举：严格收敛为服务端接受集合 `'allowed-once' | 'allow_once' | 'rejected' | 'deny' | 'cancelled' | 'cancel'`，移除会触发 HTTP 400 的非法枚举值。
   - 实时思考流与 FyraAIx v0.3：解析 `event: reasoning.delta` 与 `event: status`，支持 `reasoningEffort` 参数与 `GET /api/dsh/v1/models` 完整元数据（`supports_vision`、`supports_reasoning`、`reasoning_efforts`、`default_reasoning_effort`、`context_window`、`max_output_tokens`）。
   - 服务端工具管理与会话持久化：补充 `registerTool`、`deleteTool`、`discoverMcpTools`，修复 `FyraHarnessChat` 归档/恢复/移动项目未落盘问题，补齐 `HarnessSessionController` 的 HITL 状态与操作方法，同步修复 `examples/standalone-ai-chat-bff` 透传 `Idempotency-Key` 与 `X-Fyra-Data-Class`。
2. **`fyra.mfe.v1` 升级（`contracts/fyra-mfe-v1.schema.json` + `@fyraopen/fyrax-sdk/embed`）**：
   - 新增 Host → Child 消息 `fyra:mfe:navigate`（`{ protocol: 'fyra.mfe.v1', type: 'fyra:mfe:navigate', requestId, route, moduleKey?, query?, replace? }`），Guest 端通过 `bridge.onNavigate(handler)` 处理并返回 `fyra:mfe:ack`，实现同应用多模块切换零重载。
   - 新增 Host 端标准封装 `createFyraHostBridge()`，统一 Origin 白名单校验、`fyra:mfe:context` 下发、`navigate` 派发与 `set-dirty` / `set-title` / `notify` / `refresh-ticket` 回调治理。
3. **声明式应用接入清单（`contracts/fyra-app-manifest-v1.schema.json`）**：
   - 一份 JSON 统一描述应用身份、三态工作空间作用域、多端投放策略、二级模块菜单树、容器能力声明与 AI/MCP 接入配置。

## 2. 多语言与零摩擦开发工具链交付清单

| 制品路径 | 定位 | 核心能力 |
| --- | --- | --- |
| `sdks/go` | Go 后端 SDK 增强 | 新增 `SignTrustedBffHeaders`（支持 v1/v2 角色签名与 `kid` 密钥轮换）与 `VerifyMcpAssertion` |
| `sdks/connector-sidecar` | 语言无关接入 Sidecar（Go 单二进制） | 零缓冲 SSE 反代 + `trusted-bff` HMAC 签名 + 本地 HTTP 代理 `embed-ticket` 核销、模块/通知上报、JWKS RS256 验签，让 PHP/Java/老系统免手写安全协议 |
| `sdks/php` | PHP 8.1+ 零依赖薄 SDK（`fyraopen/fyrax-sdk`） | `TrustedBffSigner`（黄金向量对齐）、`JwtJwksVerifier`、`EmbedTicketClient`、`IntegrationsClient`、`McpServerHandler`（含 `X-Fyra-MCP-Assertion` 验签） |
| `sdks/python` | Python 3.11+ 零依赖后端薄 SDK（`fyraopen-sdk`） | `TrustedBffSigner`、`McpAssertionVerifier`、`EmbedTicketClient`、`IntegrationsClient`、Streamable HTTP MCP 处理基类 |
| `sdks/doctor-cli` | 一键合规与联调诊断 CLI（`@fyraopen/doctor`） | 校验 `fyra.app-manifest.v1`、探测 Harness `/healthz` / CORS / 凭据头拒止 / SSE 零缓冲、探测 MCP `initialize` + `tools/list` 合规性、源码零密钥扫描 |
| `examples/mfe-host-sandbox` | 零依赖 `fyra.mfe.v1` 宿主模拟器 | 无需部署 FyraBase/FyraX，直接在浏览器套壳测试本地业务页面的脱壳态、亮暗主题、30s `embed-ticket`、`fyra:mfe:navigate`、`set-dirty` 与双向日志 |
