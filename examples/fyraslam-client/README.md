# FyraSLAM Client Quickstart Examples (Python & Node.js)

最小可运行的 **FyraSLAM** 空间计算服务跨系统接入示例（零第三方依赖），演示：

1. 健康检查（`GET /health/ready`）、15 项能力目录（`GET /api/v1/compute/capabilities`）与实时 OpenAPI 3.1.0 契约拉取（`GET /api/v1/openapi.json`）；
2. 零副作用提交 `pipeline.plan`（或在提供资产 URL/路径时运行 `spatial.inspect`）并轮询至终态；
3. 列举并下载作业产物（`list_job_artifacts` / `download_job_artifact`）；
4. 恒定时间 HMAC-SHA256 Webhook 回调验签（`verify_webhook_signature` / `verifyWebhookSignature`）。

> 完整文档见 [docs/fyraslam-integration-guide.md](../../docs/fyraslam-integration-guide.md)，OpenAPI 3.1.0 静态快照见 [contracts/openapi-fyraslam-v1.json](../../contracts/openapi-fyraslam-v1.json)。

## 前置准备

获取最小权限服务账号 Bearer Token（建议 `read` + `operate`），通过环境变量或受控密钥文件注入（切勿提交进 Git）：

```bash
export FYRASLAM_BASE_URL="https://fyraslam.bimcc.com"
# 方式 1：环境变量
export FYRASLAM_TOKEN="<your-bearer-token>"
# 方式 2（Python 推荐）：受控权限密钥文件
export FYRASLAM_TOKEN_FILE="/etc/fyraslam/operate.token"
```

可选：提供远端预签名 URL 执行 `spatial.inspect`（否则默认运行零副作用 `pipeline.plan`）：

```bash
export FYRASLAM_INSPECT_ASSET="https://oss.example.com/scans/scene.spz?X-Amz-Signature=..."
export FYRASLAM_INSPECT_SHA256="<64-hex-sha256>"
```

## 运行 Python 示例（Python >= 3.11，零依赖）

```bash
python examples/fyraslam-client/python_quickstart.py
```

## 运行 Node.js 示例（Node >= 20，ESM）

首次运行前先在 `sdks/fyraslam-ts` 构建一次产物：

```bash
(cd sdks/fyraslam-ts && npm install --no-audit --no-fund && npm run build)
node examples/fyraslam-client/node_quickstart.mjs
```
