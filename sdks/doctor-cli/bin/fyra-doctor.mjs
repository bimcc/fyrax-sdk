#!/usr/bin/env node
import { runCli } from "../src/index.mjs";

const argv = process.argv.slice(2);
const wantsJson = argv.includes("--json");
const result = await runCli(argv);

if (result.output) {
  const stream = wantsJson || result.exitCode === 0 ? process.stdout : process.stderr;
  stream.write(result.output + "\n");
}

// Use process.exitCode rather than hard process.exit() so Node 24+ undici/libuv
// sockets drain cleanly on Windows without UV_HANDLE_CLOSING aborts.
process.exitCode = result.exitCode;
