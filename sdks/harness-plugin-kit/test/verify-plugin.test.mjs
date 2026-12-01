import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyHarnessPluginBundle, createEnterpriseMcpConnectorConfig } from "../src/index.mjs";

test("verifyHarnessPluginBundle validates a compliant self-contained DSH plugin and rejects workspace:* deps", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fyrax-plugin-kit-"));
  try {
    fs.writeFileSync(path.join(dir, "index.js"), "export function apply() {}\n");
    fs.writeFileSync(path.join(dir, "client.js"), "export function apply() {}\n");
    fs.writeFileSync(
      path.join(dir, "cordis.patch.yml"),
      "- insert:\n    - id: demo\n      name: '@fyraopen/plugin-demo'\n"
    );
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify(
        {
          name: "@fyraopen/plugin-demo",
          version: "1.0.0",
          type: "module",
          engines: { dsh: ">=0.2.0" },
          exports: { ".": "./index.js", "./client": "./client.js" },
          dsh: { manifestVersion: 1, bundle: { patch: "./cordis.patch.yml" } },
        },
        null,
        2
      )
    );

    const okRes = verifyHarnessPluginBundle(dir);
    assert.equal(okRes.ok, true, okRes.errors.join("; "));

    // Inject forbidden workspace:* dependency
    const badPkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    badPkg.dependencies = { "@internal/foo": "workspace:*" };
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(badPkg, null, 2));

    const badRes = verifyHarnessPluginBundle(dir);
    assert.equal(badRes.ok, false);
    assert.ok(badRes.errors.some((e) => e.includes("workspace:*")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("createEnterpriseMcpConnectorConfig enforces on-demand tool loading and streamable-http", () => {
  const cfg = createEnterpriseMcpConnectorConfig({
    id: "erp-orders",
    title: "ERP Orders MCP",
    description: "Query and approve ERP purchase orders with user RBAC.",
    mcpEndpoint: "https://erp.example.com/api/mcp",
  });
  assert.equal(cfg.toolLoading, "on-demand");
  assert.equal(cfg.enabledByDefault, false);
  assert.equal(cfg.transport, "streamable-http");
  assert.equal(cfg.credentialKey, "mcp-client/erp-orders");
});
