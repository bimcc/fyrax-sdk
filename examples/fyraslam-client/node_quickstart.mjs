#!/usr/bin/env node
/**
 * Minimal runnable Node.js 20+ ESM quickstart for @fyraopen/fyraslam-sdk.
 *
 * In external projects installed from the GitLab fyraopen npm registry, import via:
 *   import { FyraSlamApiError, FyraSlamClient, KNOWN_CAPABILITY_IDS, verifyWebhookSignature } from "@fyraopen/fyraslam-sdk";
 *
 * Inside this repository, run `(cd sdks/fyraslam-ts && npm run build)` first, then:
 *   FYRASLAM_TOKEN=... node examples/fyraslam-client/node_quickstart.mjs
 */
import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  FyraSlamApiError,
  FyraSlamClient,
  KNOWN_CAPABILITY_IDS,
  verifyWebhookSignature,
} from "../../sdks/fyraslam-ts/dist/index.js";

async function demoWebhookVerification() {
  const secret = "whsec_demo_replace_with_real_secret";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify({ event: "job.finished", jobId: "cmp-demo-001", state: "finished" });
  const digest = crypto
    .createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const signature = `sha256=${digest}`;

  const valid = await verifyWebhookSignature(secret, timestamp, rawBody, signature, { maxSkewSeconds: 300 });
  const tampered = await verifyWebhookSignature(secret, timestamp, `${rawBody} `, signature, { maxSkewSeconds: 300 });
  console.log(`[webhook] valid=${valid}, tampered=${tampered}`);
  if (!valid || tampered) {
    throw new Error("Webhook verification sanity check failed");
  }
}

async function main() {
  // 1. Local webhook verification check (works offline)
  await demoWebhookVerification();

  const baseUrl = process.env.FYRASLAM_BASE_URL ?? "https://fyraslam.bimcc.com";
  const token = (process.env.FYRASLAM_TOKEN ?? "").trim();
  if (!token) {
    console.error("Set FYRASLAM_TOKEN before calling the live FyraSLAM API.");
    process.exitCode = 1;
    return;
  }

  const client = new FyraSlamClient({ baseUrl, token, timeoutMs: 30_000 });

  // 2. Readiness, session, OpenAPI 3.1.0 contract & 15-capability catalog
  const [ready, session, spec, caps] = await Promise.all([
    client.healthReady(),
    client.session(),
    client.openapi(),
    client.capabilities(),
  ]);
  console.log(
    `[probe] ready=${ready.ready} actor=${session.actor} openapi=${String(spec.openapi)} ` +
      `capabilities=${caps.capabilities.length}/${KNOWN_CAPABILITY_IDS.length}`,
  );

  // 3. Submit spatial.inspect (if FYRASLAM_INSPECT_ASSET is set) or zero-side-effect pipeline.plan
  const inspectAsset = (process.env.FYRASLAM_INSPECT_ASSET ?? "").trim();
  const inspectSha256 = (process.env.FYRASLAM_INSPECT_SHA256 ?? "").trim();
  const outDir = process.env.FYRASLAM_OUT_DIR ?? "./fyraslam-quickstart-out";

  let job;
  try {
    if (inspectAsset) {
      job = await client.runJob({
        capability: "spatial.inspect",
        inputs: { assetPath: inspectAsset },
        options: { maxSamplePoints: 200_000, renderOverview: true },
        inputChecksums: inspectSha256 ? { assetPath: inspectSha256 } : undefined,
        labels: { projectId: "quickstart-demo", callerSystem: "fyrax-sdk-example" },
        pollIntervalMs: 2_000,
        timeoutMs: 300_000,
        onProgress: (snap) => console.log(`[job ${snap.id}] ${snap.state}/${snap.stage} (${snap.progress}%)`),
      });
    } else {
      job = await client.runJob({
        capability: "pipeline.plan",
        inputs: {},
        options: { qualityTier: "L2-balanced-2dgs" },
        labels: { projectId: "quickstart-demo", callerSystem: "fyrax-sdk-example" },
        pollIntervalMs: 1_000,
        timeoutMs: 120_000,
        onProgress: (snap) => console.log(`[job ${snap.id}] ${snap.state}/${snap.stage} (${snap.progress}%)`),
      });
    }
  } catch (err) {
    if (err instanceof FyraSlamApiError) {
      console.error(`[error] HTTP ${err.status} [${err.code}]: ${err.message}`);
    }
    throw err;
  }

  console.log(`[done] jobId=${job.id} state=${job.state} capability=${job.capability}`);

  // 4. List & download produced artifacts (if any)
  if (job.state === "finished") {
    const manifest = await client.listJobArtifacts(job.id, { includeSha256: true });
    console.log(`[artifacts] count=${manifest.files.length} totalBytes=${manifest.totalBytes}`);
    for (const file of manifest.files) {
      const bytes = await client.downloadJobArtifact(job.id, file.relPath);
      const target = path.join(outDir, job.id, file.relPath);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
      console.log(`  downloaded -> ${target} (${bytes.byteLength} bytes)`);
    }
  }
}

await main();
