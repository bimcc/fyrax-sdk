#!/usr/bin/env node
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, "..");
const srcDir = resolve(rootDir, "src");
const distDir = resolve(rootDir, "dist");

mkdirSync(distDir, { recursive: true });

for (const asset of ["preload.cjs", "electron-entry.mjs"]) {
  copyFileSync(resolve(srcDir, asset), resolve(distDir, asset));
}
