# `@fyraopen/fyraslam-sdk`

零外部运行时依赖的 **FyraSLAM** 空间计算与三维重建服务 TypeScript / ESM 客户端 SDK（**Node.js >= 20**、Deno、Bun）。

Zero-runtime-dependency TypeScript / ESM client SDK for the **FyraSLAM** capability-first spatial compute & 3D reconstruction service (`https://fyraslam.bimcc.com`).

- **零外部依赖**（`dependencies: {}`）：仅使用标准 `fetch`、`AbortController`、`TextEncoder` 与 Web Crypto `crypto.subtle`。
- **完整 15 项能力支持**（`KNOWN_CAPABILITY_IDS`）：`media.probe`、`media.extract-views`、`bim.floor-extract`、`trajectory.sfm`、`alignment.dense-bim`、`ar-pack.bake`、`ar-pack.verify`、`tour.build`、`tour.verify`、`reconstruct.run`、`reconstruct.verify`、`splat.ablation-compare`、`pipeline.plan`、`llm.vision-inspect`、`spatial.inspect`。
- **完整生命周期与安全护栏**：自动生成 `Idempotency-Key`、轮询 `waitForJob` / `runJob`、实时拉取 OpenAPI 3.1.0 契约（`openapi()`）、作业产物与不可变发布文件二进制流下载（内置客户端路径穿越拦截）、恒定时间 HMAC-SHA256 Webhook 验签（`verifyWebhookSignature`）。

> 完整跨系统集成架构、15 项能力参数说明与多语言 REST 直调指南请参阅 [docs/fyraslam-integration-guide.md](../../docs/fyraslam-integration-guide.md) 与 [contracts/openapi-fyraslam-v1.json](../../contracts/openapi-fyraslam-v1.json)。

## 安装 / Installation

### 方式 A：从 GitLab `fyraopen` 公开 npm 源安装（无需 Token）

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/fyraslam-sdk@^1.0.0
```

### 方式 B：单文件零依赖直接拷贝

也可直接拷贝 [src/index.ts](src/index.ts) 到业务仓库中（Node 20+ / Node 24 原生 TS / TypeScript 编译均适用）。

## 快速开始 / Quickstart

```ts
import { writeFile } from "node:fs/promises";
import {
  FyraSlamApiError,
  FyraSlamClient,
  KNOWN_CAPABILITY_IDS,
  verifyWebhookSignature,
} from "@fyraopen/fyraslam-sdk";

const client = new FyraSlamClient({
  baseUrl: process.env.FYRASLAM_BASE_URL ?? "https://fyraslam.bimcc.com",
  token: process.env.FYRASLAM_TOKEN ?? "",
  timeoutMs: 30_000,
});

// 1. 健康检查、OpenAPI 3.1.0 契约与 15 项能力目录
const ready = await client.healthReady();
const spec = await client.openapi();
const caps = await client.capabilities();
console.log({
  ready: ready.ready,
  openapi: spec.openapi,
  knownCapabilities: KNOWN_CAPABILITY_IDS.length,
  liveCapabilities: caps.capabilities.length,
});

// 2. 提交无项目强绑定作业并等待终态（自动附带 Idempotency-Key）
try {
  const job = await client.runJob({
    capability: "alignment.dense-bim",
    inputs: { preset: "office-dense-auto" },
    options: { gridResM: 0.25, runPoseGraph: true, emitOverlayPng: true },
    labels: { projectId: "office-lobby", callerSystem: "cubesite" },
    idempotencyKey: "cubesite:office-lobby:align:v1",
    pollIntervalMs: 2_000,
    timeoutMs: 600_000,
    onProgress: (snap) => console.log(`[${snap.id}] ${snap.state}/${snap.stage} ${snap.progress}%`),
  });

  if (job.state === "finished") {
    const manifest = await client.listJobArtifacts(job.id, { includeSha256: true });
    for (const f of manifest.files) {
      const bytes = await client.downloadJobArtifact(job.id, f.relPath);
      await writeFile(f.relPath.replaceAll("/", "_"), bytes);
    }
  }
} catch (err) {
  if (err instanceof FyraSlamApiError) {
    console.error(`FyraSLAM API error ${err.status} [${err.code}]: ${err.message}`);
  }
  throw err;
}
```

### Webhook 验签 / Webhook Verification (`verifyWebhookSignature`)

```ts
import { verifyWebhookSignature } from "@fyraopen/fyraslam-sdk";

export async function handleWebhook(req: Request): Promise<Response> {
  const rawBody = new Uint8Array(await req.arrayBuffer());
  const timestamp = req.headers.get("x-fyraslam-timestamp") ?? "";
  const signature = req.headers.get("x-fyraslam-signature") ?? "";

  const ok = await verifyWebhookSignature(
    process.env.FYRASLAM_WEBHOOK_SECRET ?? "",
    timestamp,
    rawBody,
    signature,
    { maxSkewSeconds: 300 },
  );
  if (!ok) {
    return new Response("Invalid signature", { status: 401 });
  }
  return Response.json({ ok: true });
}
```

## 测试 / Local Verification

```bash
npm install --no-audit --no-fund
npm test
```

## License

[MIT](LICENSE)
