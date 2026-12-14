#!/usr/bin/env node
/**
 * Publish @fyraopen AI & Desktop Shell packages to the GitLab fyraopen npm registry (project 564).
 *
 * Usage:
 *   node scripts/publish-npm.mjs [--dry-run] [--registry=https://git.bimcc.com/api/v4/projects/564/packages/npm/]
 */
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const registryArg = args.find((a) => a.startsWith("--registry="));
const registry = registryArg
  ? registryArg.slice("--registry=".length)
  : "https://git.bimcc.com/api/v4/projects/564/packages/npm/";

const PACKAGES = [
  "sdks/harness-web-sdk",
  "sdks/ai-chat-vue",
  "sdks/ai-chat-widget",
  "sdks/auth-kit",
  "sdks/idp-login-ui",
  "sdks/desktop-shell",
];

for (const rel of PACKAGES) {
  const cwd = path.join(ROOT, rel);
  const cmd = `npm publish --registry "${registry}"${dryRun ? " --dry-run" : ""}`;
  console.log(`\n>>> [${rel}] ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

console.log(`\n[PASS] ${dryRun ? "Dry-run verified" : "Published"} all ${PACKAGES.length} @fyraopen SDK packages.`);
