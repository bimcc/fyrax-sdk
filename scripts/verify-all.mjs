#!/usr/bin/env node
/**
 * Full verification suite for the public `fyrax-sdk` repository:
 * 1. Go SDK (`sdks/go`): go vet + go test (incl. Golden Contract Vector HMAC verification)
 * 2. Go reference example (`examples/go-oidc-embed-bell`): go vet + go build
 * 3. TypeScript SDK (`sdks/ts`): build + unit tests (incl. ./embed bridge)
 * 4. Harness Plugin Kit (`sdks/harness-plugin-kit`): unit tests + verify minimal example bundle
 * 5. Harness Web SDK (`sdks/harness-web-sdk`): typecheck + build + unit tests (incl. Golden Contract Vectors)
 * 6. AI Chat Vue 3 (`sdks/ai-chat-vue`) & Web Component (`sdks/ai-chat-widget`): typecheck + build + vitest
 * 7. Lightweight PC Desktop Shell SDK (`sdks/desktop-shell`): typecheck + build + unit tests
 * 8. Contracts (`contracts/harness-sse-v1.schema.json` + `contracts/golden-vectors.v1.json`) & BFF syntax check
 * 9. Zero-secret leak guard across the entire repository
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, cwd = ROOT) {
  console.log(`\n>>> [${path.relative(ROOT, cwd) || "."}] ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

// 1. Go SDK + Go Example
run("go vet ./...", path.join(ROOT, "sdks", "go"));
run("go test -count=1 ./...", path.join(ROOT, "sdks", "go"));
run("go vet ./...", path.join(ROOT, "examples", "go-oidc-embed-bell"));
const nullOut = process.platform === "win32" ? "nul" : "/dev/null";
run(`go build -o ${nullOut} .`, path.join(ROOT, "examples", "go-oidc-embed-bell"));

// 2. TypeScript SDK (ensure devDependencies installed if needed, then build & test)
const tsDir = path.join(ROOT, "sdks", "ts");
if (!fs.existsSync(path.join(tsDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", tsDir);
}
run("npm test", tsDir);

// 3. Harness Plugin Kit + minimal example verification
const kitDir = path.join(ROOT, "sdks", "harness-plugin-kit");
run("npm test", kitDir);
run(
  `node "${path.join(kitDir, "bin", "verify-plugin.mjs")}" "${path.join(ROOT, "examples", "harness-plugin-minimal")}"`,
  ROOT
);

// 4. Harness Web SDK (zero-dependency SSE client)
const webSdkDir = path.join(ROOT, "sdks", "harness-web-sdk");
if (!fs.existsSync(path.join(webSdkDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", webSdkDir);
}
run("npm test", webSdkDir);

// 5. AI Chat Vue 3 Component Library (@fyraopen/ai-chat-vue)
const chatVueDir = path.join(ROOT, "sdks", "ai-chat-vue");
if (!fs.existsSync(path.join(chatVueDir, "node_modules"))) {
  run("pnpm install --prefer-offline", chatVueDir);
}
run("pnpm run typecheck", chatVueDir);
run("pnpm run build", chatVueDir);
run("pnpm test", chatVueDir);

// 6. AI Chat Zero-Framework Web Component (@fyraopen/ai-chat-widget)
const chatWidgetDir = path.join(ROOT, "sdks", "ai-chat-widget");
if (!fs.existsSync(path.join(chatWidgetDir, "node_modules"))) {
  run("pnpm install --prefer-offline", chatWidgetDir);
}
run("pnpm run typecheck", chatWidgetDir);
run("pnpm run build", chatWidgetDir);
run("pnpm test", chatWidgetDir);

// 7. Lightweight PC Desktop Shell SDK (@fyraopen/desktop-shell)
const desktopShellDir = path.join(ROOT, "sdks", "desktop-shell");
if (!fs.existsSync(path.join(desktopShellDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", desktopShellDir);
}
run("npm run typecheck", desktopShellDir);
run("npm run build", desktopShellDir);
run("npm test", desktopShellDir);

// 8. Standalone Non-FyraBase BFF Example syntax check + Contract schemas & Golden Vectors validation
run(`node --check "${path.join(ROOT, "examples", "standalone-ai-chat-bff", "server.mjs")}"`, ROOT);
JSON.parse(fs.readFileSync(path.join(ROOT, "contracts", "harness-sse-v1.schema.json"), "utf8"));

const goldenVectorsPath = path.join(ROOT, "contracts", "golden-vectors.v1.json");
const goldenVectors = JSON.parse(fs.readFileSync(goldenVectorsPath, "utf8"));
const hv = goldenVectors?.trusted_bff_hmac;
if (!hv) {
  throw new Error("contracts/golden-vectors.v1.json missing trusted_bff_hmac");
}
const expectedCanonical = `${hv.timestamp}.${hv.tenant}.${hv.actor}.${String(hv.method).toUpperCase()}.${hv.pathname}`;
if (expectedCanonical !== hv.canonical) {
  throw new Error(`Golden vector canonical mismatch: ${expectedCanonical} !== ${hv.canonical}`);
}
const computedSig =
  "sha256=" + crypto.createHmac("sha256", hv.secret).update(expectedCanonical, "utf8").digest("hex");
if (computedSig !== hv.expected_signature) {
  throw new Error(`Golden vector HMAC mismatch: ${computedSig} !== ${hv.expected_signature}`);
}
const sseEvents = (goldenVectors.sse_frames || []).map((f) => f.event);
const requiredSseEvents = ["run.started", "tool.call", "tool.result", "message.delta", "run.completed"];
if (JSON.stringify(sseEvents) !== JSON.stringify(requiredSseEvents)) {
  throw new Error(`Golden vector sse_frames mismatch: ${JSON.stringify(sseEvents)}`);
}
if (goldenVectors.sse_frames?.[2]?.data?.tool_name !== "scope_context_read") {
  throw new Error("Golden vector tool.result must include tool_name=scope_context_read");
}
if (
  goldenVectors.session_archive_patch?.payload?.archived !== true ||
  goldenVectors.session_archive_patch?.payload?.pinned !== true
) {
  throw new Error("Golden vector session_archive_patch must include { archived: true, pinned: true }");
}
console.log("\n>>> [contracts/golden-vectors.v1.json] Verified HMAC-SHA256, SSE frames, and session_archive_patch");

// 9. Repository-wide secret leak scan
const SECRET_PATTERNS = [
  /glpat-[A-Za-z0-9_-]{18,}/,
  /ghp_[A-Za-z0-9]{24,}/,
  /\bsk-[A-Za-z0-9]{24,}\b/,
  /LTAI[A-Za-z0-9]{12,}/,
  /AKID[A-Za-z0-9]{20,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "dist"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (entry.isFile() && /\.(md|ya?ml|json|ts|mts|js|mjs|cjs|go|html|txt)$/i.test(entry.name)) {
      const text = fs.readFileSync(full, "utf8");
      for (const re of SECRET_PATTERNS) {
        if (re.test(text)) {
          // Ignore explicit regex pattern definitions inside verify-plugin or this script
          if (full.endsWith("verify-all.mjs") || full.endsWith(path.join("harness-plugin-kit", "src", "index.mjs"))) {
            continue;
          }
          throw new Error(`Potential secret detected in ${path.relative(ROOT, full)}`);
        }
      }
    }
  }
}

scanDir(ROOT);
console.log("\n[PASS] All fyrax-sdk verification gates and secret scans passed!");
