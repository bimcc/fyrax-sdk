#!/usr/bin/env node
/**
 * Publish public @fyraopen/* npm packages to the GitLab fyraopen npm registry (project 564).
 *
 * Excludes private pilot packages (e.g. sdks/software-delivery).
 *
 * Usage:
 *   node scripts/publish-npm.mjs [--dry-run] [--only=harness-web-sdk,ai-chat-vue,ai-chat-widget] [--registry=https://git.bimcc.com/api/v4/projects/564/packages/npm/]
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const registryArg = args.find((a) => a.startsWith("--registry="));
const registry = registryArg
  ? registryArg.slice("--registry=".length)
  : "https://git.bimcc.com/api/v4/projects/564/packages/npm/";

// Ordered by internal dependency hierarchy (all public @fyraopen/* packages).
const ALL_PACKAGES = [
  "sdks/theme-tokens",
  "sdks/ts",
  "sdks/harness-plugin-kit",
  "sdks/harness-web-sdk",
  "sdks/ai-chat-vue",
  "sdks/ai-chat-widget",
  "sdks/auth-kit",
  "sdks/idp-login-ui",
  "sdks/desktop-shell",
  "sdks/doctor-cli",
  "sdks/fyraslam-ts",
];

function normalizePackageSelector(raw) {
  const cleaned = raw.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!cleaned) return null;
  if (ALL_PACKAGES.includes(cleaned)) return cleaned;
  const withPrefix = `sdks/${cleaned}`;
  if (ALL_PACKAGES.includes(withPrefix)) return withPrefix;
  return null;
}

const onlyArg = args.find((a) => a.startsWith("--only="));
let selectedPackages = ALL_PACKAGES;

if (onlyArg) {
  const rawItems = onlyArg
    .slice("--only=".length)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawItems.length === 0) {
    console.error("[FAIL] --only= requires at least one package directory (e.g. --only=harness-web-sdk,ai-chat-vue).");
    process.exit(1);
  }

  const resolvedSet = new Set();
  const unknown = [];
  for (const item of rawItems) {
    const resolved = normalizePackageSelector(item);
    if (!resolved) {
      unknown.push(item);
    } else {
      resolvedSet.add(resolved);
    }
  }

  if (unknown.length > 0) {
    console.error(`[FAIL] Unknown package selector(s) in --only: ${unknown.join(", ")}`);
    console.error(`Valid packages: ${ALL_PACKAGES.join(", ")}`);
    process.exit(1);
  }

  // Preserve canonical dependency order regardless of CLI argument order.
  selectedPackages = ALL_PACKAGES.filter((pkg) => resolvedSet.has(pkg));
}

for (const rel of selectedPackages) {
  const cwd = path.join(ROOT, rel);
  const manifestPath = path.join(cwd, "package.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  if (manifest.private === true) {
    throw new Error(`Refusing to publish private package: ${rel} (${manifest.name})`);
  }

  const cmd = `npm publish --registry "${registry}"${dryRun ? " --dry-run" : ""}`;
  console.log(`\n>>> [${rel}] ${manifest.name}@${manifest.version} :: ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

console.log(
  `\n[PASS] ${dryRun ? "Dry-run verified" : "Published"} ${selectedPackages.length} @fyraopen SDK package(s): ${selectedPackages.join(", ")}`
);
