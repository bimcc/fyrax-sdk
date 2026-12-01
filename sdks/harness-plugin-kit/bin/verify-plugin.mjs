#!/usr/bin/env node
import { verifyHarnessPluginBundle } from "../src/index.mjs";

const dir = process.argv[2] || ".";
const res = verifyHarnessPluginBundle(dir);
for (const w of res.warnings) console.warn(`[WARN] ${w}`);
for (const e of res.errors) console.error(`[FAIL] ${e}`);
if (!res.ok) {
  process.exit(1);
}
console.log(`[PASS] FyraHarness plugin bundle verified: ${res.manifest?.name}@${res.manifest?.version}`);
