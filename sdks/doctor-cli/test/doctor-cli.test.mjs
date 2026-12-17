import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  validateManifest,
  validateManifestFile,
  probeHarness,
  probeMcp,
  checkApp,
  scanDirectory,
  runAllChecks,
  runCli,
} from "../src/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "../bin/fyra-doctor.mjs");
const GOLDEN_MANIFEST_PATH = path.resolve(__dirname, "../../../contracts/examples/app-manifest-v1.golden.json");

function makeValidManifest() {
  return JSON.parse(fs.readFileSync(GOLDEN_MANIFEST_PATH, "utf8"));
}

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function runDoctorSubprocess(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN_PATH, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      resolve({ code, signal, stdout, stderr });
    });
  });
}

test("manifest validation passes canonical contracts/examples/app-manifest-v1.golden.json and rejects legacy/invalid enums", () => {
  const goldenReport = validateManifestFile(GOLDEN_MANIFEST_PATH);
  assert.equal(goldenReport.ok, true, JSON.stringify(goldenReport, null, 2));
  assert.equal(goldenReport.summary.failed, 0);
  assert.equal(goldenReport.summary.warnings, 0);

  const bad = makeValidManifest();
  bad.integrationMode = "oidc_mfe"; // non-canonical enum rejected
  bad.containerMode = "iframe"; // non-canonical enum rejected
  bad.allowedOrigins = ["*"];
  bad.workspaceMode = "invalid_state";
  bad.ai.readonlyOnly = false;
  bad.ai.dataClass = "top_secret";
  bad.modules[0].moduleKey = "UPPER_BAD_KEY";
  bad.modules[0].embedMode = "tab";

  const failReport = validateManifest(bad, "bad.json");
  assert.equal(failReport.ok, false);
  const failedIds = new Set(failReport.checks.filter((c) => c.status === "fail").map((c) => c.id));
  assert.ok(failedIds.has("manifest.integrationMode"));
  assert.ok(failedIds.has("manifest.containerMode"));
  assert.ok(failedIds.has("manifest.allowedOrigins"));
  assert.ok(failedIds.has("manifest.workspaceMode"));
  assert.ok(failedIds.has("manifest.ai.readonlyOnly"));
  assert.ok(failedIds.has("manifest.ai.dataClass"));
  assert.ok(failedIds.has("manifest.modules[0].moduleKey"));
  assert.ok(failedIds.has("manifest.modules[0].embedMode"));
});

test("manifest validation accepts governed container capability fields and rejects unsafe searchPath values", () => {
  const withCaps = makeValidManifest();
  withCaps.container.searchPath = "/search?q={q}";
  withCaps.container.supportsNotifications = true;
  withCaps.container.supportsEmbeddedQuery = true;
  const okReport = validateManifest(withCaps, "caps.json");
  assert.equal(okReport.ok, true, JSON.stringify(okReport, null, 2));
  assert.equal(okReport.summary.failed, 0);

  for (const unsafePath of ["//evil.com/search", "https://evil.com/search", "javascript:alert(1)"]) {
    const badPath = makeValidManifest();
    badPath.container.searchPath = unsafePath;
    badPath.container.supportsNotifications = "yes";
    badPath.container.supportsEmbeddedQuery = 1;
    const report = validateManifest(badPath, "bad-caps.json");
    assert.equal(report.ok, false);
    const failedIds = new Set(report.checks.filter((c) => c.status === "fail").map((c) => c.id));
    assert.ok(failedIds.has("manifest.container.searchPath"));
    assert.ok(failedIds.has("manifest.container.supportsNotifications"));
    assert.ok(failedIds.has("manifest.container.supportsEmbeddedQuery"));
  }
});

test("probeHarness verifies /healthz, CORS, HTTP 400 credential rejection, default /sessions/doctor-probe/chat SSE, auth_enforced, and --bff-secret", async () => {
  const allowedOrigin = "https://app.bimcc.com";
  const bffSecret = "doctor-shared-bff-secret-2026";
  let enforceAuth = false;

  const mock = await startMockServer((req, res) => {
    const origin = req.headers.origin;
    if (req.method === "OPTIONS") {
      if (origin === allowedOrigin) {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          Vary: "Origin",
        });
      } else {
        res.writeHead(403, { Vary: "Origin" });
      }
      res.end();
      return;
    }

    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          mode: "server",
          standalone_mode: { auth_mode: enforceAuth ? "trusted-bff" : "open" },
        })
      );
      return;
    }

    if (req.url === "/api/dsh/v1/sessions") {
      if (req.headers.authorization || req.headers["x-api-key"]) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "forbidden_browser_credential_header" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ sessions: [] }));
      return;
    }

    if (req.url === "/api/dsh/v1/sessions/doctor-probe/chat" && req.method === "POST") {
      if (enforceAuth) {
        const sig = req.headers["x-fyra-signature"];
        const actor = req.headers["x-fyra-actor"];
        const tenant = req.headers["x-fyra-tenant"];
        const ts = req.headers["x-fyra-timestamp"];
        if (!sig || !actor || !tenant || !ts) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, code: "invalid_bff_signature", error: { code: "invalid_bff_signature", message: "missing signature" } }));
          return;
        }
        const canonical = `${ts}.${tenant}.${actor}.POST./api/dsh/v1/sessions/doctor-probe/chat`;
        const expected = "sha256=" + crypto.createHmac("sha256", bffSecret).update(canonical).digest("hex");
        if (sig !== expected) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, code: "invalid_bff_signature" }));
          return;
        }
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
      res.write('event: status\ndata: {"stage":"connected"}\n\n');
      res.end();
      return;
    }

    res.writeHead(404);
    res.end();
  });

  try {
    // 1. Open mode: default SSE path /api/dsh/v1/sessions/doctor-probe/chat
    const openReport = await probeHarness({ url: mock.baseUrl, origin: allowedOrigin });
    assert.equal(openReport.ok, true, JSON.stringify(openReport, null, 2));
    assert.ok(openReport.checks.some((c) => c.id === "harness.sse_headers" && c.status === "pass"));

    // 2. Auth-enforced mode WITHOUT --bff-secret -> PASS (auth_enforced) on HTTP 401
    enforceAuth = true;
    const unauthEnforced = await probeHarness({ url: mock.baseUrl, origin: allowedOrigin });
    assert.equal(unauthEnforced.ok, true, JSON.stringify(unauthEnforced, null, 2));
    const sseCheck = unauthEnforced.checks.find((c) => c.id === "harness.sse_headers");
    assert.equal(sseCheck?.status, "pass");
    assert.match(sseCheck?.message || "", /auth_enforced/);

    // 3. Auth-enforced mode WITH --bff-secret -> signs HMAC and verifies live text/event-stream!
    const authProbed = await probeHarness({
      url: mock.baseUrl,
      origin: allowedOrigin,
      bffSecret,
      actor: "doctor.bot",
      tenant: "acme",
      keyId: "kid-doc-1",
    });
    assert.equal(authProbed.ok, true, JSON.stringify(authProbed, null, 2));
    const authSse = authProbed.checks.find((c) => c.id === "harness.sse_headers");
    assert.equal(authSse?.status, "pass");
    assert.match(authSse?.message || "", /text\/event-stream/);
  } finally {
    await mock.close();
  }
});

test("probeHarness flags insecure CORS echo and missing HTTP 400 credential guard", async () => {
  const mock = await startMockServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Origin": req.headers.origin || "*" });
      res.end();
      return;
    }
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    const report = await probeHarness({ url: mock.baseUrl });
    assert.equal(report.ok, false);
    const failed = new Set(report.checks.filter((c) => c.status === "fail").map((c) => c.id));
    assert.ok(failed.has("harness.cors.untrusted"));
    assert.ok(failed.has("harness.forbidden_credentials"));
    assert.ok(failed.has("harness.sse_headers"));
  } finally {
    await mock.close();
  }
});

test("probeMcp validates fail-closed unauth 401 rejection, initialize, tools/list schema, and read-only governance", async () => {
  let destructiveMode = false;
  let requireAssertion = true;
  const mock = await startMockServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    if (body.method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "mock-erp-mcp", version: "1.0.0" },
          },
        })
      );
      return;
    }

    if (body.method === "tools/list") {
      if (requireAssertion && !req.headers["x-fyra-mcp-assertion"]) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, code: "missing_mcp_assertion" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: {
            tools: destructiveMode
              ? [
                  {
                    name: "drop_table",
                    inputSchema: { type: "string" },
                    annotations: { readOnlyHint: false, destructiveHint: true, canApply: true },
                  },
                ]
              : [
                  {
                    name: "list_workorders",
                    inputSchema: { type: "object", properties: { status: { type: "string" } } },
                    annotations: { readOnlyHint: true, destructiveHint: false, canApply: false },
                  },
                  {
                    name: "draft_workorder_change",
                    inputSchema: { type: "object", properties: { id: { type: "string" } } },
                    annotations: { readOnlyHint: false, destructiveHint: false, canApply: false, sandboxOnly: true },
                  },
                ],
          },
        })
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  try {
    // 1. Authenticated probe against fail-closed MCP -> PASS (unauth rejected 401 + schemas pass)
    const okReport = await probeMcp({
      url: `${mock.baseUrl}/mcp`,
      headers: { "X-Fyra-MCP-Assertion": "valid-probe-token" },
    });
    assert.equal(okReport.ok, true, JSON.stringify(okReport, null, 2));
    assert.equal(okReport.summary.failed, 0);
    assert.ok(okReport.checks.some((c) => c.id === "mcp.unauth_rejection" && c.status === "pass"));

    // 2. Unauthenticated probe against fail-closed MCP -> PASS (auth_enforced)
    const authEnforcedReport = await probeMcp({ url: `${mock.baseUrl}/mcp` });
    assert.equal(authEnforcedReport.ok, true, JSON.stringify(authEnforcedReport, null, 2));
    assert.ok(authEnforcedReport.checks.some((c) => c.id === "mcp.unauth_rejection" && c.status === "pass"));

    // 3. Destructive tool fails read-only governance
    destructiveMode = true;
    const failReport = await probeMcp({
      url: `${mock.baseUrl}/mcp`,
      headers: { "X-Fyra-MCP-Assertion": "valid-probe-token" },
    });
    assert.equal(failReport.ok, false);
    const failedIds = new Set(failReport.checks.filter((c) => c.status === "fail").map((c) => c.id));
    assert.ok(failedIds.has("mcp.tool_schema.drop_table"));
    assert.ok(failedIds.has("mcp.tool_readonly.drop_table"));

    // 4. Open/unauthenticated MCP (returns 200 without X-Fyra-MCP-Assertion) -> P0 FAIL!
    destructiveMode = false;
    requireAssertion = false;
    const openFailReport = await probeMcp({ url: `${mock.baseUrl}/mcp` });
    assert.equal(openFailReport.ok, false);
    assert.ok(openFailReport.checks.some((c) => c.id === "mcp.unauth_rejection" && c.status === "fail"));
  } finally {
    await mock.close();
  }
});

test("scanDirectory detects API keys, client_secret literals, and wildcard targetOrigin while passing clean code", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fyra-doctor-scan-"));
  try {
    const cleanDir = path.join(tmpDir, "clean");
    fs.mkdirSync(cleanDir, { recursive: true });
    fs.writeFileSync(
      path.join(cleanDir, "bridge.ts"),
      `const allowedOrigin = "https://app.bimcc.com";\nwindow.parent.postMessage({ ok: true }, allowedOrigin);\nconst client_secret = "\${FYRA_CLIENT_SECRET}";\n`,
      "utf8"
    );

    const cleanReport = scanDirectory(cleanDir);
    assert.equal(cleanReport.ok, true);
    assert.equal(cleanReport.filesScanned, 1);
    assert.equal(cleanReport.findings.length, 0);

    const dirtyDir = path.join(tmpDir, "dirty");
    fs.mkdirSync(dirtyDir, { recursive: true });
    const fakeKey = "sk" + "-" + "AbCdEfGh1234567890IjKlMnOp";
    const fakeClientSecretLine = "const client_" + "secret = " + '"prod-super-secret-value-999";';
    const wildcardOriginLine = "const opts = { target" + "Origin: " + '"*" };';
    const wildcardPostLine = "iframe.contentWindow.post" + 'Message(msg, "*");';
    fs.writeFileSync(
      path.join(dirtyDir, "leaky.js"),
      [
        `const apiKey = "${fakeKey}";`,
        fakeClientSecretLine,
        wildcardOriginLine,
        wildcardPostLine,
      ].join("\n"),
      "utf8"
    );

    const dirtyReport = scanDirectory(dirtyDir);
    assert.equal(dirtyReport.ok, false);
    const codes = new Set(dirtyReport.findings.map((f) => f.code));
    assert.ok(codes.has("secret.openai_or_api_key"));
    assert.ok(codes.has("secret.hardcoded_client_secret"));
    assert.ok(codes.has("security.wildcard_target_origin"));
    assert.ok(codes.has("security.wildcard_post_message"));

    // New v1.1.0 scan rules: hardcoded loopback ports, legacy :8444-:8447, local-owner, hand-rolled embed-exchange
    const antiPatternDir = path.join(tmpDir, "antipatterns");
    fs.mkdirSync(antiPatternDir, { recursive: true });
    fs.writeFileSync(
      path.join(antiPatternDir, "legacy.ts"),
      [
        `const devUrl = "http://127.0.0.1:4173";`,
        `const apiUrl = "http://127.0.0.1:18090";`,
        `const oldHost = "https://fyra.bimcc.com:8444";`,
        `const fallbackUser = req.user ?? { id: "local-owner" };`,
        `const bridge = createFyraEmbedBridge({ allowedHostOrigins: ["https://fyrax.bimcc.com"] });`,
        `fetch("/api/auth/embed-exchange", { method: "POST" });`,
      ].join("\n"),
      "utf8"
    );
    const apReport = scanDirectory(antiPatternDir);
    assert.equal(apReport.ok, false);
    const apCodes = new Set(apReport.findings.map((f) => f.code));
    assert.ok(apCodes.has("config.hardcoded_loopback_port"));
    assert.ok(apCodes.has("config.legacy_fyra_port"));
    assert.ok(apCodes.has("security.local_owner_fallback"));
    assert.ok(apCodes.has("embed.hand_rolled_exchange"));

    // Clean canonical usage of createFyraEmbedAuthController passes cleanly
    const canonicalDir = path.join(tmpDir, "canonical");
    fs.mkdirSync(canonicalDir, { recursive: true });
    fs.writeFileSync(
      path.join(canonicalDir, "good-embed.ts"),
      [
        `import { createFyraEmbedBridge, createFyraEmbedAuthController } from "@fyraopen/fyrax-sdk/embed";`,
        `const bridge = createFyraEmbedBridge({ allowedHostOrigins: ["https://fyrax.bimcc.com"] });`,
        `const auth = createFyraEmbedAuthController({ bridge, exchangeTicket: (ticket) => fetch("/api/auth/embed-exchange", { method: "POST", body: JSON.stringify({ ticket }) }) });`,
      ].join("\n"),
      "utf8"
    );
    const canonicalReport = scanDirectory(canonicalDir);
    assert.equal(canonicalReport.ok, true, JSON.stringify(canonicalReport, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("checkApp verifies fail-closed API auth, iframe embeddability headers, embed-exchange rejection, and MCP unauth rejection", async () => {
  let failOpenMode = false;
  const mock = await startMockServer(async (req, res) => {
    if (req.url === "/") {
      if (failOpenMode) {
        res.writeHead(200, {
          "Content-Type": "text/html",
          "X-Frame-Options": "SAMEORIGIN",
          "Content-Security-Policy": "frame-ancestors 'self'",
        });
      } else {
        res.writeHead(200, {
          "Content-Type": "text/html",
          "Content-Security-Policy": "frame-ancestors 'self' https://fyrax.example.com",
        });
      }
      res.end("<html><body>App</body></html>");
      return;
    }

    if (req.url === "/api/files") {
      if (failOpenMode) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ items: ["secret.pdf"] }));
      } else {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, code: "UNAUTHENTICATED" }));
      }
      return;
    }

    if (req.url === "/api/auth/embed-exchange" && req.method === "POST") {
      if (failOpenMode) {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": "fyra_embed_session=forged; Path=/",
        });
        res.end(JSON.stringify({ ok: true }));
      } else {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, code: "INVALID_EMBED_TICKET" }));
      }
      return;
    }

    if (req.url === "/mcp" && req.method === "POST") {
      if (failOpenMode) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }));
      } else {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, code: "missing_mcp_assertion" }));
      }
      return;
    }

    res.writeHead(404);
    res.end();
  });

  try {
    // 1. Compliant app passes all 4 checks
    const okReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/files"],
      embedExchange: "/api/auth/embed-exchange",
      mcpUrl: `${mock.baseUrl}/mcp`,
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(okReport.ok, true, JSON.stringify(okReport, null, 2));
    assert.equal(okReport.summary.failed, 0);

    // 2. CLI invocation via runCli works cleanly
    const cliRes = await runCli([
      "check-app",
      "--url",
      mock.baseUrl,
      "--api-path",
      "/api/files",
      "--embed-exchange",
      "/api/auth/embed-exchange",
      "--mcp-url",
      `${mock.baseUrl}/mcp`,
      "--host-origin",
      "https://fyrax.example.com",
      "--json",
    ]);
    assert.equal(cliRes.exitCode, 0);
    assert.equal(JSON.parse(cliRes.output).suite, "check-app");

    // 3. Non-compliant app triggers all 4 P0 failures
    failOpenMode = true;
    const failReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/files"],
      embedExchange: "/api/auth/embed-exchange",
      mcpUrl: `${mock.baseUrl}/mcp`,
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(failReport.ok, false);
    const failedIds = new Set(failReport.checks.filter((c) => c.status === "fail").map((c) => c.id));
    assert.ok(failedIds.has("app.auth.fail_closed"));
    assert.ok(failedIds.has("app.embed.x_frame_options"));
    assert.ok(failedIds.has("app.embed.csp_frame_ancestors"));
    assert.ok(failedIds.has("app.embed_exchange.fail_closed"));
    assert.ok(failedIds.has("app.embed_exchange.set_cookie"));
    assert.ok(failedIds.has("app.mcp.unauth_rejection"));
  } finally {
    await mock.close();
  }
});

test("checkApp distinguishes 200 text/html SPA fallback from 200 application/json P0 bypass and supports --embed-exchange none / --skip-embed-exchange", async () => {
  let embedExchangeHits = 0;
  const mock = await startMockServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "frame-ancestors 'self' https://fyrax.example.com",
      });
      res.end("<!doctype html><html><body>SPA</body></html>");
      return;
    }

    if (req.url === "/api/spa-fallback") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<!DOCTYPE html><html><head><title>App</title></head><body><div id='app'></div></body></html>");
      return;
    }

    if (req.url === "/api/spa-body-sniff") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("   \n<!doctype html><html><body>Sniffed HTML</body></html>");
      return;
    }

    if (req.url === "/api/fail-open-json") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ user: "anonymous-leak" }));
      return;
    }

    if (req.url === "/api/protected") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, code: "UNAUTHENTICATED" }));
      return;
    }

    if (req.url === "/api/auth/embed-exchange" && req.method === "POST") {
      embedExchangeHits += 1;
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, code: "NOT_FOUND" }));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  try {
    // 1. 200 text/html SPA fallback -> FAIL with clear SPA message, NOT falsely claiming P0 anonymous JSON bypass
    const spaReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/spa-fallback"],
      embedExchange: "none",
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(spaReport.ok, false);
    const spaCheck = spaReport.checks.find((c) => c.id === "app.auth.fail_closed");
    assert.equal(spaCheck?.status, "fail");
    assert.equal(
      spaCheck?.message,
      "Unauthenticated GET /api/spa-fallback returned HTTP 200 (text/html — SPA fallback detected, NOT a protected JSON API). Pass the real JSON API route via --api-path <route>."
    );
    assert.doesNotMatch(spaCheck?.message || "", /P0 FAIL|anonymous\/fail-open bypass/);
    assert.equal(spaCheck?.details?.spa_fallback, true);

    // 1b. Body-prefix HTML sniffing when Content-Type is not text/html
    const sniffReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/spa-body-sniff"],
      embedExchange: "none",
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(sniffReport.ok, false);
    const sniffCheck = sniffReport.checks.find((c) => c.id === "app.auth.fail_closed");
    assert.equal(sniffCheck?.status, "fail");
    assert.match(sniffCheck?.message || "", /text\/html — SPA fallback detected, NOT a protected JSON API/);
    assert.doesNotMatch(sniffCheck?.message || "", /P0 FAIL|anonymous\/fail-open bypass/);

    // 2. 200 application/json -> strict P0 FAIL mentioning content-type and anonymous/fail-open bypass
    const jsonBypassReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/fail-open-json"],
      embedExchange: "none",
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(jsonBypassReport.ok, false);
    const jsonCheck = jsonBypassReport.checks.find((c) => c.id === "app.auth.fail_closed");
    assert.equal(jsonCheck?.status, "fail");
    assert.equal(
      jsonCheck?.message,
      "P0 FAIL: Unauthenticated GET /api/fail-open-json returned HTTP 200 (application/json; anonymous/fail-open bypass detected); expected HTTP 401/403."
    );
    assert.equal(jsonCheck?.details?.fail_open, true);

    // 3. --embed-exchange none via CLI passes cleanly on OIDC-only app without calling /api/auth/embed-exchange
    embedExchangeHits = 0;
    const noneCliRes = await runCli([
      "check-app",
      "--url",
      mock.baseUrl,
      "--api-path",
      "/api/protected",
      "--embed-exchange",
      "none",
      "--host-origin",
      "https://fyrax.example.com",
      "--json",
    ]);
    assert.equal(noneCliRes.exitCode, 0, noneCliRes.output);
    assert.equal(embedExchangeHits, 0);
    const noneJson = JSON.parse(noneCliRes.output);
    assert.equal(noneJson.ok, true);
    assert.ok(noneJson.checks.some((c) => c.id === "app.embed_exchange.skipped" && c.status === "warn"));

    // 3b. --skip-embed-exchange boolean flag via CLI also works without swallowing adjacent flags
    const skipCliRes = await runCli([
      "check-app",
      "--url",
      mock.baseUrl,
      "--skip-embed-exchange",
      "--api-path",
      "/api/protected",
      "--host-origin",
      "https://fyrax.example.com",
      "--json",
    ]);
    assert.equal(skipCliRes.exitCode, 0, skipCliRes.output);
    assert.equal(embedExchangeHits, 0);
    assert.equal(JSON.parse(skipCliRes.output).ok, true);

    // 3c. Default (neither --embed-exchange none nor --skip-embed-exchange) strictly probes /api/auth/embed-exchange and fails on 404
    const defaultReport = await checkApp({
      url: mock.baseUrl,
      apiPaths: ["/api/protected"],
      hostOrigin: "https://fyrax.example.com",
    });
    assert.equal(embedExchangeHits, 1);
    assert.equal(defaultReport.ok, false);
    assert.ok(defaultReport.checks.some((c) => c.id === "app.embed_exchange.fail_closed" && c.status === "fail"));
  } finally {
    await mock.close();
  }
});

test("real subprocess bin/fyra-doctor.mjs exits cleanly with 0 and valid stdout JSON for mcp --json, harness --json, and all --json on Node 24 Windows", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fyra-doctor-subproc-"));
  const cleanDir = path.join(tmpDir, "src");
  fs.mkdirSync(cleanDir, { recursive: true });
  fs.writeFileSync(path.join(cleanDir, "index.ts"), "export const ok = true;\n", "utf8");

  const mock = await startMockServer(async (req, res) => {
    if (req.url === "/mcp") {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (body.method === "initialize") {
        res.writeHead(200, { "Content-Type": "application/json", Connection: "close" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: { protocolVersion: "2025-03-26", serverInfo: { name: "ok-mcp", version: "1.0.0" } },
          })
        );
      } else if (!req.headers["x-fyra-mcp-assertion"]) {
        res.writeHead(401, { "Content-Type": "application/json", Connection: "close" });
        res.end(JSON.stringify({ ok: false, code: "missing_mcp_assertion" }));
      } else {
        res.writeHead(200, { "Content-Type": "application/json", Connection: "close" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              tools: [
                {
                  name: "read_status",
                  inputSchema: { type: "object", properties: {} },
                  annotations: { readOnlyHint: true, destructiveHint: false, canApply: false },
                },
              ],
            },
          })
        );
      }
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(403, { Connection: "close" });
      res.end();
      return;
    }
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json", Connection: "close" });
      res.end(JSON.stringify({ status: "ok", standalone_mode: { auth_mode: "trusted-bff" } }));
      return;
    }
    if (req.url === "/api/dsh/v1/sessions") {
      res.writeHead(req.headers.authorization || req.headers["x-api-key"] ? 400 : 200, {
        "Content-Type": "application/json",
        Connection: "close",
      });
      res.end("{}");
      return;
    }
    if (req.url === "/api/dsh/v1/sessions/doctor-probe/chat") {
      res.writeHead(401, { "Content-Type": "application/json", Connection: "close" });
      res.end(JSON.stringify({ ok: false, code: "invalid_bff_signature" }));
      return;
    }
    res.writeHead(404, { Connection: "close" });
    res.end();
  });

  try {
    // 1. Subprocess mcp --json
    const mcpSub = await runDoctorSubprocess(["mcp", "--url", `${mock.baseUrl}/mcp`, "--json"]);
    assert.equal(mcpSub.code, 0, `mcp stderr: ${mcpSub.stderr}`);
    assert.equal(mcpSub.signal, null);
    const mcpJson = JSON.parse(mcpSub.stdout);
    assert.equal(mcpJson.suite, "mcp");
    assert.equal(mcpJson.ok, true);

    // 2. Subprocess harness --json (auth-enforced gateway -> PASS (auth_enforced), exit 0, zero Windows UV_HANDLE_CLOSING abort!)
    const harnessSub = await runDoctorSubprocess(["harness", "--url", mock.baseUrl, "--json"]);
    assert.equal(harnessSub.code, 0, `harness stderr: ${harnessSub.stderr}`);
    assert.equal(harnessSub.signal, null);
    const harnessJson = JSON.parse(harnessSub.stdout);
    assert.equal(harnessJson.suite, "harness");
    assert.equal(harnessJson.ok, true);

    // 3. Subprocess all --json
    const allSub = await runDoctorSubprocess([
      "all",
      "--manifest",
      GOLDEN_MANIFEST_PATH,
      "--harness-url",
      mock.baseUrl,
      "--mcp-url",
      `${mock.baseUrl}/mcp`,
      "--scan-dir",
      cleanDir,
      "--json",
    ]);
    assert.equal(allSub.code, 0, `all stderr: ${allSub.stderr}`);
    const allJson = JSON.parse(allSub.stdout);
    assert.equal(allJson.suite, "all");
    assert.equal(allJson.ok, true);
    assert.equal(allJson.reports.length, 4);

    // 4. Failing --json check still writes valid JSON to stdout and exits with code 1
    const badManifestPath = path.join(tmpDir, "bad.manifest.json");
    fs.writeFileSync(badManifestPath, JSON.stringify({ schemaVersion: "wrong" }), "utf8");
    const failSub = await runDoctorSubprocess(["manifest", badManifestPath, "--json"]);
    assert.equal(failSub.code, 1);
    const failJson = JSON.parse(failSub.stdout);
    assert.equal(failJson.ok, false);

    // 5. Programmatic runAllChecks & runCli parity
    const allRes = await runAllChecks({
      manifest: GOLDEN_MANIFEST_PATH,
      harnessUrl: mock.baseUrl,
      mcpUrl: `${mock.baseUrl}/mcp`,
      scanDir: cleanDir,
    });
    assert.equal(allRes.ok, true);

    const cliRes = await runCli(["manifest", GOLDEN_MANIFEST_PATH, "--json"]);
    assert.equal(cliRes.exitCode, 0);
  } finally {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
