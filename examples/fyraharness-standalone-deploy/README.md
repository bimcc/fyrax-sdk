# FyraHarness Server Mode — 独立外部部署模板（Zero FyraBase）

本目录提供开箱即用的生产级独立部署模板，无需部署 `FyraBase`，10 分钟内即可为任意既有业务系统（ERP / OA / CRM / 工单 / 工业软件）拉起独立的 **FyraHarness Server Mode（`:8451` + SQLite WAL 持久化）** 与可选的语言无关 **Go Connector Sidecar（`:8790`）**。

> 完整架构图、SDK 版本矩阵与三种接入模式对比，请先阅读 **[《FyraHarness 10 分钟快速部署与开放接入指南》](../../docs/fyraharness-10min-quickstart.md)**。
>
> **免 Docker 极速安装（推荐）**：可直接从 FyraRelease / 腾讯 COS 拉取 250 KiB 零依赖独立制品包（仅需 Node.js 24+，无需私有仓权限与 `npm install`）：
> ```bash
> curl -fL "https://fyrax.bimcc.com/api/v1/latest/fyraharness-server/linux/universal/beta" -o fyraharness-server.tar.gz
> tar -xzf fyraharness-server.tar.gz && cd fyraharness-server-*
> cp .env.standalone.example .env.standalone
> node --env-file=.env.standalone products/fyrax/server-mode/dsh-server-gateway.mjs
> ```

## 包含文件

| 文件 | 作用 |
| :--- | :--- |
| `docker-compose.yml` | 独立运行 `fyraharness-server`（`:8451`，持久化 `fyraharness_data:/data`）+ 可选 `--profile sidecar` 启动 `connector-sidecar`（`:8790`） |
| `.env.example` | 零密钥环境变量模板，内置 DeepSeek / 阿里云百炼 / Azure OpenAI / 本地 Ollama / 私有 vLLM 五套配置范例 |
| `nginx-sse.conf.example` | 生产级 Nginx SSE 零缓冲反代配置片段（防打字机流卡顿） |

---

## 4 步完成部署与验收

### 第 1 步：生成 `.env` 并配置密钥与模型供应商

```bash
cd examples/fyraharness-standalone-deploy
cp .env.example .env

# 生成至少 32 字节的高熵随机 HMAC 密钥（填入 .env 的 HARNESS_BFF_HMAC_SECRET）
openssl rand -hex 32
```

编辑 `.env`：
- 填写 `HARNESS_BFF_HMAC_SECRET`（与宿主 BFF 或 Sidecar 共享，严禁泄露给浏览器或提交 Git）。
- 选择并取消注释你的大模型配置段（DeepSeek、阿里云百炼、Azure OpenAI、本地 Ollama 或私有 vLLM），填写 `HARNESS_LLM_BASE_URL`、`HARNESS_LLM_API_KEY`、`HARNESS_LLM_MODEL`。
- 如需从 `fyraharness` 源码本地构建镜像而非拉取预构建镜像：
  ```bash
  docker build -f products/fyrax/server-mode/Dockerfile.server-mode \
    -t fyraharness-server:local /path/to/fyraharness
  # 并在 .env 中设置：FYRAHARNESS_SERVER_IMAGE=fyraharness-server:local
  ```

### 第 2 步：启动 FyraHarness Server Mode（及可选 Connector Sidecar）

```bash
# 方式 A：仅启动 FyraHarness Server Mode（你的 Go/Node/Python/PHP 后端自行使用 SDK 签名）
docker compose up -d

# 方式 B：同时启动零编码 Go Connector Sidecar（推荐 Java / PHP / .NET / 老系统免写 HMAC 与 SSE 代理）
docker compose --profile sidecar up -d

# 查看启动日志与健康状态
docker compose ps
docker compose logs -f fyraharness-server
```

> **不想用 Docker 构建 Sidecar？** 也可以直接编译单文件 Go 二进制在宿主机运行：
> ```bash
> cd ../../sdks/connector-sidecar
> go build -o fyra-connector-sidecar .
> HARNESS_UPSTREAM_URL=http://127.0.0.1:8451 \
> HARNESS_BFF_HMAC_SECRET="$HARNESS_BFF_HMAC_SECRET" \
> HARNESS_BFF_SIGNATURE_VERSION=v2 \
> ./fyra-connector-sidecar
> ```

### 第 3 步：接入宿主 BFF、Nginx 与前端 AI 组件

1. **Nginx SSE 反代**：参考 [`nginx-sse.conf.example`](nginx-sse.conf.example)，确保开启 `proxy_http_version 1.1`、`proxy_buffering off`、`proxy_cache off`、`add_header X-Accel-Buffering no always` 和 `proxy_read_timeout 300s`。
2. **宿主 BFF**：
   - Node.js 可直接参考 [`../standalone-ai-chat-bff/server.mjs`](../standalone-ai-chat-bff/server.mjs)；
   - Go / Python / PHP 可直接复用 `sdks/go`、`sdks/python`、`sdks/php` 内置的 `TrustedBffSigner`；
   - 或直接把后端请求转发给本机 Sidecar `http://127.0.0.1:8790/api/dsh/v1/*`（附带经业务认证后的 `X-Sidecar-Actor`、`X-Sidecar-Tenant`、`X-Sidecar-Roles` 请求头）。
3. **前端组件**：安装 `@fyraopen/ai-chat-vue@2.5.1`（Vue 3）或 `@fyraopen/ai-chat-widget@2.5.1`（跨框架 `<fyra-ai-chat>`），指向你的 BFF `/api/ai` 即可。

### 第 4 步：健康检查与 `fyra-doctor` 合规验收

```bash
# 1. 验证独立模式就绪（应返回 status: "ok" 与 standalone_ready: true，且无任何密钥回显）
curl -s http://127.0.0.1:8451/api/dsh/v1/healthz

# 若启用了 Connector Sidecar，一并检查 Sidecar 健康接口
curl -s http://127.0.0.1:8790/healthz

# 2. 使用官方合规诊断 CLI 校验健康状态、CORS、凭据头硬拦截与 Trusted-BFF 签名链路
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npx @fyraopen/doctor harness \
  --url http://127.0.0.1:8451 \
  --origin https://app.example.com \
  --bff-secret "$HARNESS_BFF_HMAC_SECRET" \
  --actor doctor \
  --tenant default

# 3. 静态扫描你的业务前端代码，确保零 API Key 泄露与零通配符 Origin 违规
npx @fyraopen/doctor scan ./your-frontend/src
```

> 亦可不安装 npm 包直接在本仓库运行：`node ../../sdks/doctor-cli/bin/fyra-doctor.mjs harness --url http://127.0.0.1:8451 ...`
