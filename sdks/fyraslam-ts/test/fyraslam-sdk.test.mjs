import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import {
  FyraSlamApiError,
  FyraSlamClient,
  KNOWN_CAPABILITY_IDS,
  TERMINAL_JOB_STATES,
  verifyWebhookSignature,
} from "../dist/index.js";

function signWebhook(secret, timestamp, rawBody) {
  const bodyBuf = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : Buffer.from(rawBody);
  const mac = crypto
    .createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(Buffer.concat([Buffer.from(`${timestamp}.`, "utf8"), bodyBuf]))
    .digest("hex");
  return `sha256=${mac}`;
}

function createMockServer(expectedToken) {
  const state = {
    requests: [],
    jobs: new Map(),
    idempotency: new Map(),
    pollCounts: new Map(),
    jobSeq: 0,
    artifacts: new Map([
      [
        "cmp-art-1",
        new Map([
          ["nested/report.json", { contentType: "application/json", data: Buffer.from('{"ok":true,"points":4096}') }],
          ["overlay/floorplan.png", { contentType: "image/png", data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]) }],
        ]),
      ],
    ]),
    releases: new Map([
      [
        "office-lobby-tour/20261208-v1",
        new Map([
          ["tour.json", { contentType: "application/json", data: Buffer.from('{"schema":"panorama-tour/1"}') }],
          ["stations/st 01.jpg", { contentType: "image/jpeg", data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) }],
        ]),
      ],
    ]),
  };

  function sendJson(res, status, payload, extraHeaders = {}) {
    const raw = Buffer.from(JSON.stringify(payload), "utf8");
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Content-Length": String(raw.length),
      "Cache-Control": "no-store",
      ...extraHeaders,
    });
    res.end(raw);
  }

  function sendBytes(res, status, contentType, data) {
    res.writeHead(status, {
      "Content-Type": contentType,
      "Content-Length": String(data.length),
      "Cache-Control": "no-store",
    });
    res.end(data);
  }

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks);
    state.requests.push({
      method: req.method,
      pathname,
      searchParams: Object.fromEntries(parsedUrl.searchParams.entries()),
      headers: req.headers,
      bodyText: rawBody.toString("utf8"),
    });

    const auth = req.headers.authorization || "";
    if (auth !== `Bearer ${expectedToken}`) {
      return sendJson(
        res,
        401,
        { error: { code: "unauthorized", message: "Bearer token required" } },
        { "WWW-Authenticate": "Bearer" },
      );
    }

    if (req.method === "GET" && pathname === "/health/ready") {
      return sendJson(res, 200, { ready: true });
    }

    if (req.method === "GET" && pathname === "/api/v1/session") {
      return sendJson(res, 200, {
        actor: "cubesite-svc",
        permissions: ["read", "operate"],
        scope: "platform",
      });
    }

    if (req.method === "GET" && pathname === "/api/v1/openapi.json") {
      return sendJson(res, 200, {
        openapi: "3.1.0",
        info: { title: "fyraslam Compute & Spatial Intelligence API", version: "1.0.0" },
        servers: [{ url: "https://fyraslam.bimcc.com" }],
        paths: { "/api/v1/compute/jobs": {} },
      });
    }

    if (req.method === "GET" && pathname === "/api/v1/compute/capabilities") {
      return sendJson(res, 200, {
        schema: "fyraslam-compute-capabilities/1",
        qualityTiers: ["L1-fast-loc", "L2-balanced-2dgs", "L3-hq-3dgs"],
        activeProviders: { multimodal_llm: null },
        capabilities: KNOWN_CAPABILITY_IDS.map((id) => ({
          id,
          title: id,
          tier: "L1",
          requiresGpu: id === "reconstruct.run",
          minVramMiB: id === "reconstruct.run" ? 12000 : 0,
          description: `Capability ${id}`,
          inputFields: [],
          optionFields: [],
          outputs: [],
        })),
      });
    }

    if (req.method === "GET" && pathname === "/api/v1/compute/workers") {
      return sendJson(res, 200, {
        schema: "fyraslam-compute-workers/1",
        probedAtUtc: "2026-12-08T10:00:00Z",
        cacheAgeSeconds: 2.5,
        summary: { total: 2, online: 2, cudaOnline: 1, busy: 0, availableGpu: 1 },
        workers: [
          { id: "local", host: "local", kind: "cpu", label: "local", online: true, cuda: false, gpuName: null, freeVramMiB: null, totalVramMiB: null, latencyMs: 1, detail: "ok", leasedByJobId: null, leasedAtUtc: null, busy: false, status: "cpu-only" },
        ],
      });
    }

    if (req.method === "POST" && pathname === "/api/v1/compute/jobs") {
      const ct = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (ct !== "application/json") {
        return sendJson(res, 415, { error: { code: "content-type", message: "Use application/json" } });
      }
      const body = JSON.parse(rawBody.toString("utf8") || "{}");
      if (body.capability === "unsupported.cap") {
        return sendJson(res, 422, {
          error: { code: "unsupported-capability", message: `Unsupported capability ${body.capability}` },
        });
      }
      const idemKey = String(req.headers["idempotency-key"] || "");
      const bodyHash = crypto.createHash("sha256").update(rawBody).digest("hex");
      if (idemKey && state.idempotency.has(idemKey)) {
        const prev = state.idempotency.get(idemKey);
        if (prev.bodyHash !== bodyHash) {
          return sendJson(res, 409, { error: { code: "idempotency-conflict", message: "Payload mismatch" } });
        }
        return sendJson(res, 200, state.jobs.get(prev.jobId));
      }

      state.jobSeq += 1;
      const jobId = `cmp-test-${state.jobSeq}`;
      const job = {
        schema: "fyraslam-compute-job/1",
        id: jobId,
        capability: body.capability,
        tier: "L1",
        requiresGpu: false,
        minVramMiB: 0,
        state: "queued",
        stage: "queued",
        progress: 0,
        inputs: body.inputs || {},
        options: body.options || {},
        labels: body.labels || {},
        preferredWorkerId: body.preferredWorkerId ?? null,
        workerId: null,
        worker: null,
        submittedBy: "cubesite-svc",
        idempotencyKey: idemKey || null,
        requestSha256: bodyHash,
        createdAtUtc: "2026-12-08T10:00:00Z",
        startedAtUtc: null,
        updatedAtUtc: "2026-12-08T10:00:00Z",
        finishedAtUtc: null,
        elapsedSeconds: null,
        cancellation: { requested: false, confirmed: false, requestedBy: null, boundary: null },
        result: null,
        error: null,
        inputChecksums: body.inputChecksums,
      };
      state.jobs.set(jobId, job);
      if (idemKey) {
        state.idempotency.set(idemKey, { jobId, bodyHash });
      }
      return sendJson(res, 202, job, { Location: `/api/v1/compute/jobs/${jobId}` });
    }

    if (req.method === "GET" && pathname.startsWith("/api/v1/compute/jobs/")) {
      const parts = pathname.slice("/api/v1/compute/jobs/".length).split("/");
      const jobId = decodeURIComponent(parts[0]);

      if (parts.length === 1) {
        const job = state.jobs.get(jobId);
        if (!job) {
          return sendJson(res, 404, { error: { code: "job-not-found", message: `Unknown job ${jobId}` } });
        }
        if (!TERMINAL_JOB_STATES.has(job.state)) {
          const count = (state.pollCounts.get(jobId) || 0) + 1;
          state.pollCounts.set(jobId, count);
          if (count === 1) {
            job.state = "running";
            job.stage = "computing";
            job.progress = 55;
          } else {
            job.state = "finished";
            job.stage = "complete";
            job.progress = 100;
            job.result = { ok: true, capability: job.capability };
          }
        }
        return sendJson(res, 200, job);
      }

      if (parts.length === 2 && parts[1] === "artifacts") {
        const map = state.artifacts.get(jobId);
        if (!map) {
          return sendJson(res, 404, { error: { code: "job-not-found", message: "No artifacts" } });
        }
        const includeSha = parsedUrl.searchParams.get("includeSha256") === "true";
        const files = [];
        let totalBytes = 0;
        for (const [relPath, entry] of map.entries()) {
          totalBytes += entry.data.length;
          const item = {
            relPath,
            sizeBytes: entry.data.length,
            contentType: entry.contentType,
            href: `/api/v1/compute/jobs/${jobId}/artifacts/${relPath}`,
          };
          if (includeSha) {
            item.sha256 = crypto.createHash("sha256").update(entry.data).digest("hex");
          }
          files.push(item);
        }
        return sendJson(res, 200, {
          schema: "fyraslam-compute-artifacts/1",
          jobId,
          totalFiles: files.length,
          totalBytes,
          truncated: false,
          files,
        });
      }

      if (parts.length >= 3 && parts[1] === "artifacts") {
        const relPath = parts.slice(2).map(decodeURIComponent).join("/");
        const entry = state.artifacts.get(jobId)?.get(relPath);
        if (!entry) {
          return sendJson(res, 404, { error: { code: "not-found", message: `Missing artifact ${relPath}` } });
        }
        return sendBytes(res, 200, entry.contentType, entry.data);
      }
    }

    if (req.method === "GET" && pathname === "/api/v1/ops/releases") {
      return sendJson(res, 200, {
        schema: "fyraslam-releases-catalog/1",
        releases: [
          {
            assetId: "office-lobby-tour",
            version: "20261208-v1",
            path: "office-lobby-tour/20261208-v1",
            integrityState: "verified-snapshot",
            kind: "panorama-tour",
          },
        ],
        issues: [],
      });
    }

    if (req.method === "GET" && pathname.startsWith("/api/v1/ops/releases/")) {
      const parts = pathname.slice("/api/v1/ops/releases/".length).split("/");
      if (parts.length >= 3 && parts[2] === "files") {
        const key = `${decodeURIComponent(parts[0])}/${decodeURIComponent(parts[1])}`;
        const relMap = state.releases.get(key);
        if (!relMap) {
          return sendJson(res, 404, { error: { code: "not-found", message: "Release not found" } });
        }
        if (parts.length === 3) {
          const files = [];
          let totalBytes = 0;
          for (const [relPath, entry] of relMap.entries()) {
            totalBytes += entry.data.length;
            files.push({
              relPath,
              sizeBytes: entry.data.length,
              contentType: entry.contentType,
              href: `/api/v1/ops/releases/${key}/files/${relPath}`,
            });
          }
          return sendJson(res, 200, {
            schema: "fyraslam-release-files/1",
            assetId: decodeURIComponent(parts[0]),
            version: decodeURIComponent(parts[1]),
            totalFiles: files.length,
            totalBytes,
            truncated: false,
            files,
          });
        }
        const relPath = parts.slice(3).map(decodeURIComponent).join("/");
        const entry = relMap.get(relPath);
        if (!entry) {
          return sendJson(res, 404, { error: { code: "not-found", message: "Release file not found" } });
        }
        return sendBytes(res, 200, entry.contentType, entry.data);
      }
    }

    return sendJson(res, 404, { error: { code: "not-found", message: `Unhandled ${req.method} ${pathname}` } });
  });

  return { server, state };
}

test("KNOWN_CAPABILITY_IDS exposes all 15 built-in FyraSLAM capabilities", () => {
  assert.equal(KNOWN_CAPABILITY_IDS.length, 15);
  assert.equal(new Set(KNOWN_CAPABILITY_IDS).size, 15);
  for (const required of [
    "media.probe",
    "media.extract-views",
    "bim.floor-extract",
    "alignment.dense-bim",
    "spatial.inspect",
    "tour.build",
    "reconstruct.run",
    "pipeline.plan",
  ]) {
    assert.ok(KNOWN_CAPABILITY_IDS.includes(required), `Missing capability ${required}`);
  }
});

test("Loopback HTTP: health, session, openapi, capabilities, jobs submit+poll, artifacts & releases", async (t) => {
  const token = "fyraslam_test_token_0123456789abcdef";
  const { server, state } = createMockServer(token);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const client = new FyraSlamClient({ baseUrl, token, timeoutMs: 5_000 });

  const ready = await client.healthReady();
  assert.equal(ready.ready, true);

  const session = await client.session();
  assert.equal(session.actor, "cubesite-svc");
  assert.deepEqual(session.permissions, ["read", "operate"]);

  const spec = await client.openapi();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers[0].url, "https://fyraslam.bimcc.com");

  const caps = await client.capabilities();
  assert.equal(caps.capabilities.length, 15);

  const progressStates = [];
  const job = await client.runJob({
    capability: "alignment.dense-bim",
    inputs: { preset: "office-dense-auto" },
    options: { gridResM: 0.25 },
    labels: { projectId: "office-lobby" },
    inputChecksums: { floorModelPath: "a".repeat(64) },
    idempotencyKey: "test-align-idem-1",
    pollIntervalMs: 5,
    timeoutMs: 5_000,
    onProgress: (snap) => progressStates.push(snap.state),
  });
  assert.equal(job.state, "finished");
  assert.equal(job.result?.ok, true);
  assert.deepEqual(progressStates, ["running", "finished"]);

  // Verify idempotent replay returns same job ID
  const replay = await client.submitJob({
    capability: "alignment.dense-bim",
    inputs: { preset: "office-dense-auto" },
    options: { gridResM: 0.25 },
    labels: { projectId: "office-lobby" },
    inputChecksums: { floorModelPath: "a".repeat(64) },
    idempotencyKey: "test-align-idem-1",
  });
  assert.equal(replay.id, job.id);

  // Job artifacts listing + binary download
  const artifacts = await client.listJobArtifacts("cmp-art-1", { includeSha256: true });
  assert.equal(artifacts.totalFiles, 2);
  assert.equal(artifacts.files[0].sha256.length, 64);

  const reportBytes = await client.downloadJobArtifact("cmp-art-1", "nested/report.json");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(reportBytes)), { ok: true, points: 4096 });

  const pngBytes = await client.downloadJobArtifact("cmp-art-1", "overlay/floorplan.png");
  assert.deepEqual(Array.from(pngBytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);

  // Immutable releases catalog + file listing + URL-encoded file download
  const catalog = await client.listReleases();
  assert.equal(catalog.releases.length, 1);
  assert.equal(catalog.releases[0].assetId, "office-lobby-tour");

  const relFiles = await client.listReleaseFiles("office-lobby-tour", "20261208-v1");
  assert.equal(relFiles.totalFiles, 2);

  const jpgBytes = await client.downloadReleaseFile("office-lobby-tour", "20261208-v1", "stations/st 01.jpg");
  assert.deepEqual(Array.from(jpgBytes), [0xff, 0xd8, 0xff, 0xd9]);

  // Confirm Idempotency-Key header was sent on POST /api/v1/compute/jobs
  const postReq = state.requests.find((r) => r.method === "POST" && r.pathname === "/api/v1/compute/jobs");
  assert.equal(postReq.headers["idempotency-key"], "test-align-idem-1");
});

test("Error mapping for 401 unauthorized and 422 validation errors", async (t) => {
  const { server } = createMockServer("valid_token_abc123");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const badAuthClient = new FyraSlamClient(baseUrl, "wrong_token");
  await assert.rejects(
    () => badAuthClient.healthReady(),
    (err) => {
      assert.ok(err instanceof FyraSlamApiError);
      assert.equal(err.status, 401);
      assert.equal(err.code, "unauthorized");
      return true;
    },
  );

  const validClient = new FyraSlamClient(baseUrl, "valid_token_abc123");
  await assert.rejects(
    () => validClient.submitJob({ capability: "unsupported.cap" }),
    (err) => {
      assert.ok(err instanceof FyraSlamApiError);
      assert.equal(err.status, 422);
      assert.equal(err.code, "unsupported-capability");
      return true;
    },
  );
});

test("Client-side path traversal and unsafe segment guards reject malicious paths", () => {
  const client = new FyraSlamClient("https://fyraslam.bimcc.com", "dummy_token");

  for (const badPath of ["../secret.txt", "a/../../etc/passwd", "/abs/path", "a\\b.json", "./report.json", ""]) {
    assert.throws(() => client.downloadJobArtifact("cmp-1", badPath));
    assert.throws(() => client.downloadReleaseFile("asset-1", "v1", badPath));
  }

  for (const badSeg of ["../bad", "a/b", "job..1", "", "bad space"]) {
    assert.throws(() => client.getJob(badSeg));
    assert.throws(() => client.listReleaseFiles(badSeg, "v1"));
  }
});

test("verifyWebhookSignature validates valid, expired, tampered, and wrong-secret signatures", async () => {
  const secret = "whsec_unit_test_secret_12345";
  const nowUnix = 1_765_000_000;
  const timestamp = String(nowUnix - 10);
  const body = JSON.stringify({ event: "job.finished", jobId: "cmp-99", state: "finished" });
  const sig = signWebhook(secret, timestamp, body);

  assert.equal(
    await verifyWebhookSignature(secret, timestamp, body, sig, { nowUnix, maxSkewSeconds: 300 }),
    true,
  );
  assert.equal(
    await verifyWebhookSignature(secret, timestamp, new TextEncoder().encode(body), sig, { nowUnix, maxSkewSeconds: 300 }),
    true,
  );
  // Expired timestamp beyond skew window
  assert.equal(
    await verifyWebhookSignature(secret, String(nowUnix - 301), body, signWebhook(secret, String(nowUnix - 301), body), {
      nowUnix,
      maxSkewSeconds: 300,
    }),
    false,
  );
  // Tampered body
  assert.equal(
    await verifyWebhookSignature(secret, timestamp, `${body} `, sig, { nowUnix, maxSkewSeconds: 300 }),
    false,
  );
  // Wrong secret
  assert.equal(
    await verifyWebhookSignature("whsec_wrong", timestamp, body, sig, { nowUnix, maxSkewSeconds: 300 }),
    false,
  );
  // Malformed signature
  assert.equal(
    await verifyWebhookSignature(secret, timestamp, body, "sha256=not-hex", { nowUnix, maxSkewSeconds: 300 }),
    false,
  );
});
