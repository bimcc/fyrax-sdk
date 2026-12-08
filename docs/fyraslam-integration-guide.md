# FyraSLAM 跨系统接入与零依赖 SDK 指南

> **接入方式速答（SDK 还是密钥？）**：**鉴权必需最小权限 Bearer Token 密钥 + HTTPS JSON API**；官方 **Python / TypeScript SDK 为零依赖可选封装**，**Java / Go / C#** 等任意语言均可直接基于 OpenAPI 3.1.0 契约调用标准 REST 接口。

本文档面向 **AI Dataset**、**CubeSite**、**FyraSpan** 及其他业务后端服务，说明如何通过 HTTPS 控制面、OpenAPI 3.1.0 契约（实时 `GET /api/v1/openapi.json` 及本仓静态快照 [contracts/openapi-fyraslam-v1.json](../contracts/openapi-fyraslam-v1.json)）与不可变文件数据面接入 **FyraSLAM** 能力优先空间计算服务（默认公网实例：`https://fyraslam.bimcc.com`）。

- **零依赖 Python SDK（`fyraslam-sdk` v1.0.0）**：[sdks/fyraslam-py/fyraslam_client.py](../sdks/fyraslam-py/fyraslam_client.py)（使用指南见 [sdks/fyraslam-py/README.md](../sdks/fyraslam-py/README.md)）
- **零依赖 TypeScript SDK（`@fyraopen/fyraslam-sdk` v1.0.0）**：[sdks/fyraslam-ts/src/index.ts](../sdks/fyraslam-ts/src/index.ts)（使用指南见 [sdks/fyraslam-ts/README.md](../sdks/fyraslam-ts/README.md)）
- **权威 OpenAPI 3.1.0 静态快照**：[contracts/openapi-fyraslam-v1.json](../contracts/openapi-fyraslam-v1.json)
- **可运行最小接入示例（Python + Node.js）**：[examples/fyraslam-client/](../examples/fyraslam-client/)
- **品牌与生态定位术语表**：[brand-and-product-glossary.md](brand-and-product-glossary.md)

---

## 1. 双通道架构总览

FyraSLAM 采用 **控制面与数据面分离** 的双通道架构：HTTP 控制线程只做参数校验、幂等登记、状态查询与轻量元数据返回，绝不在请求线程中阻塞执行重建或训练；大体积媒体输入与产物分发通过受控数据通道完成。

```mermaid
flowchart LR
  subgraph UPSTREAM["上层业务后端 (AI Dataset / CubeSite / FyraSpan)"]
    APP["业务编排器<br/>Python / TS SDK 或 REST"]
    WH["Webhook 接收端<br/>HMAC-SHA256 验签"]
  end

  subgraph OSS["对象存储 / 资产源"]
    PRE["预签名 HTTPS URL<br/>+ SHA-256 摘要"]
  end

  subgraph FYRA["FyraSLAM 计算服务 (https://fyraslam.bimcc.com)"]
    CTRL["S2S HTTPS 控制面<br/>/api/v1/compute/*"]
    POOL["GPU / CPU 算力池调度器"]
    DATA["不可变数据面<br/>/compute/jobs/{id}/artifacts/*<br/>/ops/releases/{asset}/{ver}/files/*"]
  end

  subgraph CLIENT["前端 / 渲染终端"]
    GV["Guava / FyraSpan WebGPU<br/>只读消费已核验资产"]
  end

  APP -- "1. 提交作业 (Bearer + Idempotency-Key)" --> CTRL
  CTRL -- "2. 拉取远端输入并校验 SHA-256" --> PRE
  CTRL -- "3. 互斥租约派工" --> POOL
  CTRL -. "4. 终态异步回调 (X-FyraSlam-Signature)" .-> WH
  APP -- "5. 轮询对账 / 列表与流式下载" --> DATA
  APP -- "6. 分发已核验资产" --> GV
```

- **S2S HTTPS 控制面**：全部 15 项计算能力均通过 `/api/v1/compute/*` 无项目强绑定暴露；`labels.projectId` 仅作为跨系统追踪与筛选标签。
- **不可变产物 / 发布下载数据面**：
  - 作业级输出通过 `/api/v1/compute/jobs/{jobId}/artifacts/...` 拉取（供上游验收入库或串联后续流水线）。
  - 经质量核验晋级后的正式版本通过 `/api/v1/ops/releases/{assetId}/{version}/files/...` 提供不可变下载（供 CubeSite / FyraSpan / Guava 稳定消费）。

---

## 2. 鉴权约定、最小权限账号与必填请求头

### 2.1 服务级最小权限账号

每个接入方分配独立服务级 Bearer Token（32–128 位 URL 安全随机字符），按最小权限原则授予动作集：

| 权限 | 允许操作范围 | 典型服务账号 |
| --- | --- | --- |
| `read` | 健康检查 `/health/ready`、会话 `/api/v1/session`、OpenAPI 3.1 契约 `/api/v1/openapi.json`、能力与算力池查询、作业列表/详情、作业产物与发布文件下载 | 只读资产同步服务、状态看板、Guava 后端代理 |
| `operate` | 提交/取消 `/api/v1/compute/jobs`、主动探测 `/api/v1/compute/workers/probe`（通常与 `read` 组合） | AI Dataset 编排器、FyraSpan / CubeSite 任务网关 |
| `release` | 正式发布预检与不可变晋级 `/api/v1/ops/releases/*`（通常与 `read` 组合） | 发布审批与资产入库服务 |

> **安全铁律**：严禁将 Bearer Token 放入 URL 查询参数、浏览器前端构建产物、日志或 Git 仓库；服务间调用应从受控权限密钥文件（如 `FyraSlamClient.from_token_file`）或密钥管理服务注入。

### 2.2 必填 HTTP 头与幂等语义

| 请求头 | 适用范围 | 要求与说明 |
| --- | --- | --- |
| `Authorization` | 全部 API 请求（含 `/health/ready` 与文件下载） | 固定格式 `Bearer <token>`；缺失或无效返回 `401 unauthorized`。仅 `/`、`/health/live` 与静态控制台资源免鉴权。 |
| `Content-Type` | 全部 `POST` / `PUT` / `PATCH` 请求 | 必须为 `application/json`（即使请求体为空对象 `{}`，如 `/workers/probe`、`/cancel`）；缺失返回 `415 content-type`。不支持压缩请求体（携带 `Content-Encoding` 返回 `415`）。 |
| `Idempotency-Key` | `POST /api/v1/compute/jobs` | 1–128 位字符，匹配 `[A-Za-z0-9._:-]`。SDK 未显式传入时自动生成 `sdk-<uuid4>`。首次创建返回 `202 Accepted`（含 `Location` 头）；同键同请求重放返回 `200 OK` 与同一作业回执；同键不同请求体返回 `409 idempotency-conflict`。 |

### 2.3 统一错误结构与常见状态码

非 2xx 响应统一返回 JSON 对象 `{"error": {"code": "<machine-code>", "message": "<human-message>"}}`（Python / TypeScript SDK 统一映射为 `FyraSlamApiError`）：

| HTTP 状态码 | 典型错误码 | 含义与处理建议 |
| --- | --- | --- |
| `401` | `unauthorized` | 缺少或无效 Bearer 令牌；检查密钥文件或轮换配置。 |
| `403` | `forbidden` | 当前服务账号缺少对应权限（如仅 `read` 账号尝试提交作业）。 |
| `404` | `job-not-found` / `not-found` | 作业、产物文件或发布版本不存在。 |
| `409` | `idempotency-conflict` | `Idempotency-Key` 已被不同请求体占用；核对业务步骤键或换用新键。 |
| `413` / `415` | `body-too-large` / `content-type` | 请求体超限、缺少 `application/json` 或携带压缩编码。 |
| `422` | `request-invalid` / `missing-input` / `unsupported-capability` | JSON 非法（含 `NaN`/`Infinity`）或能力参数不符合契约；请勿原样重试。 |
| `429` | `queue-full` | 作业队列达到容量上限；带退避重试并复用同一 `Idempotency-Key`。 |
| `503` | `no-gpu-worker-available` / `gpu-worker-busy` / `storage-unavailable` | 暂无满足显存门槛的在线 GPU 或存储瞬时繁忙；可退避重试。 |

---

## 3. 15 项无项目强绑定计算能力速查表

所有能力均直接通过 `POST /api/v1/compute/jobs` 调用，无需提前建项目。`GET /api/v1/compute/capabilities` 与 `GET /api/v1/openapi.json`（及静态快照 [contracts/openapi-fyraslam-v1.json](../contracts/openapi-fyraslam-v1.json)）提供全部字段定义（`inputFields`、`optionFields`、`outputs`、`minVramMiB` 与 `qualityTiers`）：

| 能力 ID | 档位 | GPU 需求 | 用途摘要 | 典型输入 | 核心产物 / 返回 |
| --- | --- | --- | --- | --- | --- |
| `media.probe` | L1 | CPU | ERP 视频 / 帧目录只读探针与首中末帧解码抽检 | `mediaPath`（或远端 URL）、`mediaKind` | 分辨率、帧率、帧数、时长、`inspection` |
| `media.extract-views` | L1 | CPU | 360° ERP 视频/图抽帧与无畸变针孔透视视图裁剪（零 OpenCV/PyTorch，输出洁净无 EXIF JPEG） | `mediaPath`（或远端 URL）、`mode`（`pinhole-ring`/`erp`/`single-pinhole`）、`yawStepDeg`/`fovDeg` | `views/*.jpg`、`views-manifest.json`（含内参 `fx/fy/cx/cy` 与 SHA-256）、`contact-sheet.png` |
| `bim.floor-extract` | L1 | CPU | 零外部依赖从 Autodesk SVF（PackFile v2 + OpenCTM RAW + `model.sdb` + `placement.guava.json`）或 `.obj`/`.ply`/`.npz` 提取楼层标高与多高度柱墙切片 | `preset` 或 `svfDir` / `meshPath`（支持远端 URL）、可选 `placementPath`/`floorElevationM` | 直接兼容 `alignment.dense-bim` 的 `floor-model.npz`、`floor-extract-report.json`、高对比工程蓝图 `floorplan.png` |
| `trajectory.sfm` | L1 | CPU/节点 | 无项目绑定相对轨迹恢复（Rig SfM 关键帧位姿与质量诊断） | `mediaPath`（或远端 URL）、`startSeconds`/`durationSeconds` | 相对轨迹包、关键帧清单、诊断报告与预览图 |
| `alignment.dense-bim` | L1 | CPU | 零先验 2D BIM 结构 ESDF 粗定位（曲面/圆环自动 360° 扫描）+ 多峰检测 / 可选 1-Click 消歧 + 3D Welsch 法向刚体与子图 Pose-Graph 精配准 | `preset` 或 `floorModelPath`+`denseCloudPath`/`trajectoryPath`（支持远端 `.npz`/`.json` URL）、可选 `clickX`/`clickZ`/`clickRadiusM`/`yawStepDeg` | `alignment-report.json`、`aligned-trajectory.json.gz`、`sync-session.json`、`floorplan-overlay.png` |
| `ar-pack.bake` | L1 | CPU | 离线烘焙 2.5D 结构 ESDF 栅格与 A4 AprilTag 36h11 标牌 (`ar-pack/1`) | `spzPath` / `tourDir` / `trajectoryPath`（或 `preset`） | `ar-manifest.json`、GVARESDF、SVG/PDF 标牌 |
| `tour.build` | L2 | CPU（开 `cleanOccluders` 需 GPU） | 构建并核验 `panorama-tour/1` 离线分层全景漫游包 | `mediaPath`+`trajectoryPath`（或 `preset`）、可选 `proxySpzPath` | `tour.json`、洁净 JPEG、`MANIFEST.sha256` |
| `reconstruct.run` | L2/L3 | GPU | 端到端全商用实景三维重建（Pi3 点云融合 + DeepLabV3 动态人像掩码 + 2DGS / HQ-3DGS 训练） | `preset` 或 `mediaPath`+`trajectoryPath`、`qualityProfile`/`stages` | LAS 1.4 / PLY、SPZ v3、`gs2d_report.json` |
| `splat.ablation-compare` | L3 | CPU | 两份 `gs2d_report.json` 留出 PSNR/SSIM/SPZ/显存定量消融对比 | `baselineReportPath`、`candidateReportPath` | `deltaPsnrDb`、`deltaSsim`、`comparable` 等 |
| `llm.vision-inspect` | L3 | CPU（外调大模型） | 调用已激活 OpenAI / Claude / 兼容多模态模型执行视觉巡检 | `imagePath`（或远端 URL）、`prompt` | `text`、`model`、`usage`、`latencyMs` |
| `spatial.inspect` | tools | CPU | 通用 3D 空间资产质量体检（`.spz` v2/v3、`.ply` 3DGS/点云、`.las` 1.2–1.4、`.json`/`.json.gz` 轨迹/漫游/AR 清单、`.npz`），审计 NaN/Inf、包围盒、楼层高程直方图与诚实资格标记 | `assetPath`（本地或远端 URL）、`maxSamplePoints`、`renderOverview` | `spatial-inspect-report.json`、双面板正射密度+高程直方图 `spatial-overview.png` |
| `tour.verify` | tools | CPU | 对受管目录执行清洁 JPEG 头与 `MANIFEST.sha256` 闭环核验 | `tourDir` | `status`、`tourSha256`、`verifiedFiles` |
| `ar-pack.verify` | tools | CPU | 对受管 `ar-pack/1` 执行二进制、PDF 1.4 与清单闭环核验 | `packDir` | `status`、`manifestSha256`、`verifiedFiles` |
| `reconstruct.verify` | tools | CPU | Phase 1（LAS/PLY）与 Phase 2（SPZ v3 / 报告）二进制完整性核验 | `caseId`+`versionId` 或显式 `phase1Dir`/`phase2Dir` | `passed`、`checks`、`failures` |
| `pipeline.plan` | tools | CPU | 零副作用生成 L1/L2/L3 执行 DAG、显存预估与算力池节点选型 | 可选 `mediaPath`、`trajectoryPath`、`qualityTier` | `selectedWorker`、`stages`、`estimatedTotalSeconds` |

---

## 4. 远程 HTTP(S) / 预签名对象存储输入与 `inputChecksums` 校验

跨机调用时，业务后端无需共享本地文件系统，可直接在 `inputs` 的文件路径字段中传入对象存储（OSS / S3 / MinIO / COS）的只读 **预签名 HTTP(S) URL**，并在请求体顶层附带 `inputChecksums`（键名为对应输入字段名，值为 64 位小写十六进制 SHA-256）：

```json
{
  "capability": "media.probe",
  "inputs": {
    "mediaPath": "https://assets.example.com/captures/site-a/clip.mp4?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=..."
  },
  "options": {
    "inspect": true
  },
  "inputChecksums": {
    "mediaPath": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "labels": {
    "projectId": "site-a",
    "callerSystem": "ai-dataset",
    "workflowRunId": "wf-20261208-001"
  }
}
```

安全与可靠性护栏：

- **Fail-Closed SHA-256 核验**：服务端流式落盘至作业隔离工作区并实时计算 SHA-256；若提供 `inputChecksums` 且与实际下载字节不匹配，作业立即失败，绝不以损坏或被替换的文件继续计算。
- **预签名凭据自动脱敏**：作业回执（`GET /api/v1/compute/jobs/{id}`）、落盘 JSON、运行日志与 Webhook 回调中会自动剥离或脱敏查询参数及签名凭据（如 `X-Amz-Signature`、`X-Amz-Credential`、`Signature`、`OSSAccessKeyId`、`token`），确保临时授权不二次泄露。
- **SSRF 防护**：远端拉取仅允许 `http://` / `https://`，DNS 解析与重定向目标均受地址族检查，默认阻断回环地址（`127.0.0.0/8`、`::1`）、内网私网段（`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`）及链路本地 / 云元数据地址（`169.254.0.0/16`、`fe80::/10`），同时受单文件字节预算与下载超时保护。

---

## 5. 作业产物与正式发布文件下载接口

### 5.1 端点列表

| 端点 | 所需权限 | 说明 |
| --- | --- | --- |
| `GET /api/v1/compute/jobs/{jobId}/artifacts?includeSha256=false` | `read` | 列出指定作业产出的相对文件清单（`schema: "fyraslam-compute-artifacts/1"`）。传 `includeSha256=true` 时附带逐文件摘要。 |
| `GET /api/v1/compute/jobs/{jobId}/artifacts/{relPath}` | `read` | 按相对 POSIX 路径流式下载单个作业产物二进制流。 |
| `GET /api/v1/ops/releases` | `read` | 查询不可变正式发布目录（`schema: "fyraslam-releases-catalog/1"`）。 |
| `GET /api/v1/ops/releases/{assetId}/{version}/files` | `read` | 列出某正式发布版本内的全部文件清单（`schema: "fyraslam-release-files/1"`）。 |
| `GET /api/v1/ops/releases/{assetId}/{version}/files/{relPath}` | `read` | 按相对 POSIX 路径流式下载正式发布版本中的单个不可变文件。 |

### 5.2 清单响应格式

作业产物清单（`fyraslam-compute-artifacts/1`）：

```json
{
  "schema": "fyraslam-compute-artifacts/1",
  "jobId": "cmp-20261208120000-a1b2c3d4e5f6",
  "totalFiles": 2,
  "totalBytes": 16254976,
  "truncated": false,
  "files": [
    {
      "relPath": "office-tour/tour.json",
      "sizeBytes": 18432,
      "contentType": "application/json",
      "href": "/api/v1/compute/jobs/cmp-20261208120000-a1b2c3d4e5f6/artifacts/office-tour/tour.json"
    }
  ]
}
```

正式发布文件清单（`fyraslam-release-files/1`）：

```json
{
  "schema": "fyraslam-release-files/1",
  "assetId": "office-lobby-tour",
  "version": "20261208-v1",
  "totalFiles": 39,
  "totalBytes": 54120448,
  "truncated": false,
  "files": [
    {
      "relPath": "tour.json",
      "sizeBytes": 18432,
      "contentType": "application/json",
      "href": "/api/v1/ops/releases/office-lobby-tour/20261208-v1/files/tour.json"
    }
  ]
}
```

> **路径与原子落盘护栏**：服务端与客户端 SDK 均在本地拦截路径穿越（拒绝 `..`、`.`、前导 `/`、反斜杠 `\` 及控制字符）。Python SDK 写入本地文件时固定按 `256 KiB` 分块流式写入同目录 `.part` 临时文件，完整落盘后再原子 `os.replace`，避免半截文件污染下游缓存。

---

## 6. 异步 Webhook 回调契约与 HMAC-SHA256 验签

提交作业时可在请求体附带 `webhook` 配置，作业到达终态后服务端向目标地址发送 `POST application/json` 回调（**至少一次投递**语义；建议同时保留低频 `GET /api/v1/compute/jobs/{jobId}` 对账以覆盖网络抖动）：

```json
{
  "webhook": {
    "url": "https://ai-dataset.internal.example/hooks/fyraslam",
    "secret": "whsec_replace_with_high_entropy_secret",
    "events": ["job.finished", "job.failed", "job.cancelled"]
  }
}
```

### 6.1 回调请求头与签名算法

| 响应头 | 说明 |
| --- | --- |
| `X-FyraSlam-Event` | 事件类型：`job.finished` \| `job.failed` \| `job.cancelled` |
| `X-FyraSlam-Delivery` | 本次投递唯一 ID，用于消费端幂等去重 |
| `X-FyraSlam-Timestamp` | ASCII Unix 秒级时间戳（防重放，建议校验 `max_skew_seconds=300`） |
| `X-FyraSlam-Signature` | 签名值，固定前缀 `sha256=<64位十六进制HMAC-SHA256>` |

签名原文与算法（必须逐字节一致）：

- **密钥**：`secret.encode("utf-8")`
- **消息**：`f"{timestamp}.".encode("utf-8") + raw_body_bytes`（使用未解析、未重排的原始 HTTP 请求体字节）
- **算法**：`HMAC-SHA256`，并以**恒定时间比较**核对摘要，拒绝超过时间窗口的重放请求。

### 6.2 Python 验签示例

```python
from fastapi import FastAPI, HTTPException, Request
from fyraslam_client import verify_webhook_signature

app = FastAPI()
WEBHOOK_SECRET = "whsec_replace_with_high_entropy_secret"

@app.post("/hooks/fyraslam")
async def on_fyraslam_webhook(request: Request) -> dict[str, bool]:
    raw_body = await request.body()
    ts = request.headers.get("X-FyraSlam-Timestamp", "")
    sig = request.headers.get("X-FyraSlam-Signature", "")
    if not verify_webhook_signature(
        WEBHOOK_SECRET,
        ts,
        raw_body,
        sig,
        max_skew_seconds=300,
    ):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    event = request.headers.get("X-FyraSlam-Event", "")
    delivery_id = request.headers.get("X-FyraSlam-Delivery", "")
    # 按 delivery_id 幂等去重后处理 event（job.finished / job.failed / job.cancelled）
    payload = await request.json()
    _ = (event, delivery_id, payload)
    return {"ok": True}
```

### 6.3 TypeScript 验签示例

```ts
import { verifyWebhookSignature } from "@fyraopen/fyraslam-sdk";

const WEBHOOK_SECRET = process.env.FYRASLAM_WEBHOOK_SECRET ?? "";

export async function handleFyraSlamWebhook(req: Request): Promise<Response> {
  const rawBody = new Uint8Array(await req.arrayBuffer());
  const timestamp = req.headers.get("x-fyraslam-timestamp") ?? "";
  const signature = req.headers.get("x-fyraslam-signature") ?? "";

  const valid = await verifyWebhookSignature(
    WEBHOOK_SECRET,
    timestamp,
    rawBody,
    signature,
    { maxSkewSeconds: 300 },
  );
  if (!valid) {
    return new Response("Invalid webhook signature", { status: 401 });
  }

  const event = req.headers.get("x-fyraslam-event") ?? "";
  const deliveryId = req.headers.get("x-fyraslam-delivery") ?? "";
  const payload = JSON.parse(new TextDecoder().decode(rawBody));
  console.log("Verified webhook", { event, deliveryId, jobId: payload.jobId });
  return Response.json({ ok: true });
}
```

---

## 7. 典型业务能力接入示例

完整可运行的 Python 与 Node.js 示例脚手架见 [examples/fyraslam-client/](../examples/fyraslam-client/)。

### 7.1 `alignment.dense-bim`：零先验 / 1-Click BIM 稠密对齐（Python & TypeScript）

对称重复结构场景（如多跨工业厂房）在零先验阶段会诚实返回 `decisionMode: "multimodal-requires-prior"`；此时传入粗略 `clickX` / `clickZ` 与 `clickRadiusM` 即可完成 1-Click 消歧与 Welsch Pose-Graph 精配准，并通过数据面下载全部对齐产物：

```python
from pathlib import Path
from fyraslam_client import FyraSlamClient

client = FyraSlamClient.from_token_file("https://fyraslam.bimcc.com", "/etc/fyraslam/operate.token")

job = client.run_job(
    "alignment.dense-bim",
    inputs={
        "floorModelPath": "https://oss.example.com/bim/floor-model.npz?X-Amz-Signature=...",
        "denseCloudPath": "https://oss.example.com/scans/dense-cloud.npz?X-Amz-Signature=...",
        "modelReleaseId": "factory-g3/20261208-v1",
    },
    options={
        "gridResM": 0.25,
        "clickX": 22.4,
        "clickZ": 2.0,
        "clickRadiusM": 8.0,
        "runPoseGraph": True,
        "emitSyncPackage": True,
        "emitOverlayPng": True,
    },
    input_checksums={
        "floorModelPath": "<64-hex-sha256>",
        "denseCloudPath": "<64-hex-sha256>",
    },
)
res = job["result"]
print(res["decisionMode"], res["top1MinusTop2Margin"], res["residualsM"]["vertP50M"], res["geometryAudit"])

# 下载 alignment-report.json / aligned-trajectory.json.gz / sync-session.json / floorplan-overlay.png
for name in ("alignment-report.json", "aligned-trajectory.json.gz", "sync-session.json", "floorplan-overlay.png"):
    client.download_job_artifact(job["id"], name, Path("./align-out") / name)
```

```ts
import { writeFile } from "node:fs/promises";
import { FyraSlamClient } from "@fyraopen/fyraslam-sdk";

const client = new FyraSlamClient({
  baseUrl: "https://fyraslam.bimcc.com",
  token: process.env.FYRASLAM_TOKEN ?? "",
});

const job = await client.runJob({
  capability: "alignment.dense-bim",
  inputs: { preset: "office-dense-auto" },
  options: { gridResM: 0.25, yawStepDeg: 10, runPoseGraph: true, emitOverlayPng: true },
  labels: { projectId: "office-lobby", callerSystem: "cubesite" },
});

if (job.state === "finished") {
  const overlayPng = await client.downloadJobArtifact(job.id, "floorplan-overlay.png");
  await writeFile("./floorplan-overlay.png", overlayPng);
}
```

### 7.2 `bim.floor-extract`：BIM 楼层标高与多高度柱墙切片提取（Python）

零外部依赖从 SVF 目录或 `.obj`/`.ply`/`.npz` 提取兼容 `alignment.dense-bim` 的 `floor-model.npz` 与高对比工程蓝图 `floorplan.png`：

```python
from pathlib import Path
from fyraslam_client import FyraSlamClient

client = FyraSlamClient.from_token_file("https://fyraslam.bimcc.com", "/etc/fyraslam/operate.token")

job = client.run_job(
    "bim.floor-extract",
    inputs={
        "meshPath": "https://oss.example.com/bim/building-1f.obj?X-Amz-Signature=...",
        "modelReleaseId": "building-1f/20261208-v1",
    },
    options={
        "clearHeightM": 4.5,
        "sectionHeightsM": "1.2,2.0,3.0",
        "gridResolutionM": 1.0,
    },
    input_checksums={"meshPath": "<64-hex-sha256>"},
    labels={"projectId": "building-1f", "callerSystem": "ai-dataset"},
)
if job["state"] == "finished":
    for rel in ("floor-model.npz", "floor-extract-report.json", "floorplan.png"):
        client.download_job_artifact(job["id"], rel, Path("./bim-floor-out") / rel)
```

### 7.3 `media.extract-views`：360° 全景透视抽帧（Python）

零 OpenCV/PyTorch 抽帧与无畸变针孔透视视图裁剪（输出洁净无 EXIF JPEG、含 `fx/fy/cx/cy` 内参的 `views-manifest.json` 及预览图 `contact-sheet.png`）：

```python
from pathlib import Path
from fyraslam_client import FyraSlamClient

client = FyraSlamClient.from_token_file("https://fyraslam.bimcc.com", "/etc/fyraslam/operate.token")

job = client.run_job(
    "media.extract-views",
    inputs={"mediaPath": "https://oss.example.com/captures/site-a/walk.mp4?X-Amz-Signature=..."},
    options={
        "mode": "pinhole-ring",
        "intervalSeconds": 5.0,
        "maxFrames": 4,
        "yawStepDeg": 90.0,
        "fovDeg": 90.0,
        "outWidth": 960,
        "outHeight": 720,
        "jpegQuality": 92,
    },
    input_checksums={"mediaPath": "<64-hex-sha256>"},
    labels={"projectId": "site-a", "callerSystem": "ai-dataset"},
)
if job["state"] == "finished":
    manifest = client.list_job_artifacts(job["id"], include_sha256=True)
    for item in manifest["files"]:
        client.download_job_artifact(job["id"], item["relPath"], Path("./views-out") / item["relPath"])
```

### 7.4 `spatial.inspect`：通用 3D 空间资产质量体检（TypeScript）

对 `.spz` v2/v3、`.ply` 3DGS/点云、`.las` 1.2–1.4、轨迹/漫游/AR 清单 `.json`/`.json.gz` 或 `.npz` 执行 NaN/Inf 审计、包围盒、楼层高程直方图与诚实资格核验：

```ts
import { writeFile } from "node:fs/promises";
import { FyraSlamClient } from "@fyraopen/fyraslam-sdk";

const client = new FyraSlamClient({
  baseUrl: "https://fyraslam.bimcc.com",
  token: process.env.FYRASLAM_TOKEN ?? "",
});

const job = await client.runJob({
  capability: "spatial.inspect",
  inputs: { assetPath: "https://oss.example.com/scans/lobby-scene.spz?X-Amz-Signature=..." },
  options: { maxSamplePoints: 200_000, renderOverview: true },
  inputChecksums: { assetPath: "<64-hex-sha256>" },
  labels: { projectId: "office-lobby", callerSystem: "cubesite" },
});

if (job.state === "finished") {
  const reportBytes = await client.downloadJobArtifact(job.id, "spatial-inspect-report.json");
  const overviewPng = await client.downloadJobArtifact(job.id, "spatial-overview.png");
  await writeFile("./spatial-inspect-report.json", reportBytes);
  await writeFile("./spatial-overview.png", overviewPng);
}
```

### 7.5 `tour.build` 与不可变正式发布同步（TypeScript）

构建 `panorama-tour/1` 离线分层全景漫游包，并同步经审核晋级的不可变发布文件至 CubeSite / FyraSpan 静态分发存储：

```ts
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { FyraSlamApiError, FyraSlamClient } from "@fyraopen/fyraslam-sdk";

const client = new FyraSlamClient({
  baseUrl: "https://fyraslam.bimcc.com",
  token: process.env.FYRASLAM_TOKEN ?? "",
  timeoutMs: 30_000,
});

// 1. 构建 panorama-tour/1 漫游包
const job = await client.runJob({
  capability: "tour.build",
  inputs: { preset: "office-lobby" },
  options: { emitLevels: true, cleanOccluders: false, maxBaseWidth: 4096 },
  labels: { projectId: "office-lobby", callerSystem: "cubesite" },
  idempotencyKey: "cubesite:office-lobby:tour-20261208-v1",
  pollIntervalMs: 2_000,
  timeoutMs: 600_000,
  onProgress: (snap) => console.log(`[${snap.id}] ${snap.state}/${snap.stage} (${snap.progress}%)`),
});

if (job.state !== "finished") {
  throw new Error(`Job ${job.id} ended in state=${job.state}`);
}

// 2. 拉取不可变正式发布列表并同步至静态存储
const catalog = await client.listReleases();
const latest = catalog.releases.find((r) => r.integrityState === "verified-snapshot");
if (latest) {
  const fileList = await client.listReleaseFiles(latest.assetId, latest.version);
  for (const file of fileList.files) {
    try {
      const bytes = await client.downloadReleaseFile(latest.assetId, latest.version, file.relPath);
      const target = join("./release-mirror", latest.assetId, latest.version, file.relPath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    } catch (err) {
      if (err instanceof FyraSlamApiError) {
        console.error(`Download failed (${err.status} ${err.code}): ${err.message}`);
      }
      throw err;
    }
  }
}
```

---

## 8. OpenAPI 3.1.0 契约与多语言 REST 直调（Java / Go / C#）

若接入方使用 Java / Go / C# 等语言，**无需依赖任何 SDK**，直接基于 OpenAPI 3.1.0 契约（静态快照 [contracts/openapi-fyraslam-v1.json](../contracts/openapi-fyraslam-v1.json) 或实时接口 `GET /api/v1/openapi.json`）并持最小权限 `Bearer <token>` 调用标准 HTTPS JSON 接口即可：

```bash
# 1. 拉取实时 OpenAPI 3.1.0 契约（含全部 15 项能力表单与数据结构）
curl -sS "https://fyraslam.bimcc.com/api/v1/openapi.json" \
  -H "Authorization: Bearer $FYRASLAM_TOKEN" > openapi-fyraslam-v1.json

# 2. 零副作用提交 pipeline.plan 任务（携带 Idempotency-Key 与 application/json）
curl -sS -X POST "https://fyraslam.bimcc.com/api/v1/compute/jobs" \
  -H "Authorization: Bearer $FYRASLAM_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-plan-20261208-01" \
  -d '{
    "capability": "pipeline.plan",
    "inputs": {},
    "options": { "qualityTier": "L2-balanced-2dgs" },
    "labels": { "projectId": "demo-site", "callerSystem": "java-gateway" }
  }'
```

---

## 9. 前端渲染与跨系统职责边界

- **只读静态资产消费**：Guava / FyraSpan 等前端渲染终端仅通过上层业务系统获取已核验并发布的不可变资产（`panorama-tour/1`、`ar-pack/1`、SPZ v3 与 `placement.guava.json`），不在浏览器端内置 SfM/SLAM 或暴露 `operate` 写令牌。
- **版本锁定与回退**：上层系统记录 `assetId`、`version` 与 `manifestSha256`（或 `tourSha256`），需要回滚时只需切换引用版本号，无需覆盖历史不可变发布目录。
