#!/usr/bin/env node
/**
 * Full verification suite for the public `fyrax-sdk` repository:
 * 1. Go SDK (`sdks/go`): go vet + go test
 * 2. Go reference example (`examples/go-oidc-embed-bell`): go vet + go build
 * 3. TypeScript SDK (`sdks/ts`): build + 16 unit tests (incl. ./embed bridge)
 * 4. Harness Plugin Kit (`sdks/harness-plugin-kit`): unit tests + verify minimal example bundle
 * 5. Zero-secret leak guard across the entire repository
 */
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

// 7. Standalone Non-FyraBase BFF Example syntax check + SSE schema JSON check
run(`node --check "${path.join(ROOT, "examples", "standalone-ai-chat-bff", "server.mjs")}"`, ROOT);
JSON.parse(fs.readFileSync(path.join(ROOT, "contracts", "harness-sse-v1.schema.json"), "utf8"));

// 8. Repository-wide secret leak scan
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
    } else if (entry.isFile() && /\.(md|ya?ml|json|ts|mts|js|mjs|go|html|txt)$/i.test(entry.name)) {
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
