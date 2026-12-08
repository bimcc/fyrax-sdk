# `fyraslam-sdk` (Python)

零第三方依赖的 **FyraSLAM** 空间计算与三维重建服务 Python 客户端 SDK（**Python >= 3.11**，仅使用标准库）。

Zero-dependency Python client SDK (`dependencies = []`, stdlib only) for the **FyraSLAM** capability-first spatial compute & 3D reconstruction service (`https://fyraslam.bimcc.com`).

- **零第三方依赖**：直接复用 `urllib.request`、`hashlib`、`hmac`、`json`、`ssl`，可 `pip install` 或单文件拷贝至任意 Python 后端（AI Dataset、CubeSite、自动化 Worker 等）。
- **15 项内置计算能力**（`KNOWN_CAPABILITY_IDS`）：覆盖媒体探针/透视抽帧、SVF/网格楼层提取、无先验/1-Click BIM 稠密对齐、轨迹恢复、2DGS/3DGS 重建、全景漫游与 AR 定位包烘焙、通用 3D 空间体检与任务编排。
- **原子流式下载与安全护栏**：`download_job_artifact` / `download_release_file` 按 `256 KiB` 分块写入 `.part` 临时文件后原子 `os.replace`，并在客户端拦截路径穿越；`verify_webhook_signature` 使用恒定时间 HMAC-SHA256 校验回调签名与时间窗。

> 完整跨系统集成文档与 15 项能力说明见 [docs/fyraslam-integration-guide.md](../../docs/fyraslam-integration-guide.md) 与 [contracts/openapi-fyraslam-v1.json](../../contracts/openapi-fyraslam-v1.json)。

## 安装 / Installation

### 方式 A：`pip install` 本地或 Git 子目录

```bash
pip install ./sdks/fyraslam-py
# 或直接从公开镜像安装：
pip install "git+https://github.com/bimcc/fyrax-sdk.git#subdirectory=sdks/fyraslam-py"
```

### 方式 B：单文件零依赖拷贝

直接复制 [fyraslam_client.py](fyraslam_client.py) 到你的服务源码目录并 `import fyraslam_client`。

## 快速开始 / Quickstart

```python
from pathlib import Path
from fyraslam_client import (
    KNOWN_CAPABILITY_IDS,
    FyraSlamApiError,
    FyraSlamClient,
    verify_webhook_signature,
)

# 推荐从受控权限密钥文件读取最小权限 Bearer Token
client = FyraSlamClient.from_token_file(
    "https://fyraslam.bimcc.com",
    "/etc/fyraslam/operate.token",
    timeout_seconds=30.0,
)

# 1. 健康检查、OpenAPI 3.1.0 契约与能力目录
assert client.health_ready()["ready"] is True
spec = client.openapi()
caps = client.capabilities()
print("OpenAPI:", spec["openapi"], "known:", len(KNOWN_CAPABILITY_IDS), "live:", len(caps["capabilities"]))

# 2. 提交无项目强绑定作业并等待终态（自动生成 Idempotency-Key）
try:
    job = client.run_job(
        "spatial.inspect",
        inputs={"assetPath": "https://oss.example.com/scans/scene.spz?X-Amz-Signature=..."},
        options={"maxSamplePoints": 200000, "renderOverview": True},
        input_checksums={"assetPath": "<64-hex-sha256>"},
        labels={"projectId": "site-a", "callerSystem": "ai-dataset"},
        idempotency_key="ai-dataset:site-a:inspect:v1",
        poll_interval=2.0,
        timeout=300.0,
        on_progress=lambda snap: print(snap["state"], snap["stage"], snap["progress"]),
    )
except FyraSlamApiError as exc:
    print(f"API error {exc.status} [{exc.code}]: {exc.message}")
    raise

# 3. 列出并流式下载作业产物（256 KiB 分块 -> .part -> os.replace 原子落盘）
if job["state"] == "finished":
    manifest = client.list_job_artifacts(job["id"], include_sha256=True)
    out_dir = Path("./downloads") / job["id"]
    for item in manifest["files"]:
        client.download_job_artifact(job["id"], item["relPath"], out_dir / item["relPath"])
```

### Webhook 验签 / Webhook Verification (`verify_webhook_signature`)

```python
from fyraslam_client import verify_webhook_signature

is_valid = verify_webhook_signature(
    secret="whsec_replace_with_high_entropy_secret",
    timestamp=request_headers["X-FyraSlam-Timestamp"],
    body_bytes=raw_request_body_bytes,
    signature=request_headers["X-FyraSlam-Signature"],
    max_skew_seconds=300,
)
```

## 测试 / Local Verification

```bash
python -m unittest discover -s tests
```

## License

[MIT](LICENSE)
