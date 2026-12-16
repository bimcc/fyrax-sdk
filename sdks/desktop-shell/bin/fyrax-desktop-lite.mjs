#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..");
const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, "package.json"), "utf8"));

const { DesktopLiteConfigError, loadConfigFromFile, validateDesktopLiteConfig } = await import(
  new URL("../dist/config.js", import.meta.url)
);

function printUsage() {
  console.log(`${pkgJson.name} v${pkgJson.version} — Lightweight PC Desktop Shell CLI

Usage:
  fyrax-desktop-lite validate [--config <path>]
  fyrax-desktop-lite run [--config <path>] [--electron <path>] [--dry-run] [--headless]
  fyrax-desktop-lite init <dir> [--brand <name> | --brand-name <name>] [--app-id <id>]
                                [--start-url <url>] [--fyraxbase-origin <origin>]
                                [--harness-url <url>] [--allowed-origins <csv>]
                                [--scheme <scheme>] [--official-server-label <label>]
                                [--hide-official-preset] [--force]
  fyrax-desktop-lite --help | --version

Commands:
  validate   Validate a fyrax-desktop.config.json file fail-closed and print JSON summary.
  run        Validate config and launch the lightweight shell via Electron.
  init       Scaffold a ready-to-run white-label PC desktop client project in <dir>.
`);
}

function parseFlags(argv) {
  const positionals = [];
  const flags = Object.create(null);

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        flags[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (
          key === "dry-run" ||
          key === "headless" ||
          key === "force" ||
          key === "help" ||
          key === "version" ||
          key === "hide-official-preset"
        ) {
          flags[key] = true;
        } else if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-c") {
      const next = argv[i + 1];
      if (next !== undefined) {
        flags.config = next;
        i += 1;
      }
    } else if (token === "-h") {
      flags.help = true;
    } else if (token === "-v") {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }

  return { positionals, flags };
}

function resolveElectronBinary(explicitPath) {
  if (typeof explicitPath === "string" && explicitPath.trim()) {
    const resolved = resolve(explicitPath.trim());
    if (!existsSync(resolved)) {
      throw new Error(`Specified Electron binary does not exist: ${resolved}`);
    }
    return resolved;
  }

  for (const envName of ["FYRAX_ELECTRON_PATH", "ELECTRON_BINARY"]) {
    const envVal = process.env[envName];
    if (envVal && envVal.trim() && existsSync(envVal.trim())) {
      return resolve(envVal.trim());
    }
  }

  const probeDirs = [process.cwd(), pkgRoot];
  for (const dir of probeDirs) {
    try {
      const req = createRequire(join(dir, "package.json"));
      const resolved = req("electron");
      if (typeof resolved === "string" && existsSync(resolved)) {
        return resolved;
      }
    } catch {
      // Continue fallback probes.
    }
  }

  const binaryRelative =
    process.platform === "win32"
      ? join("node_modules", "electron", "dist", "electron.exe")
      : process.platform === "darwin"
        ? join("node_modules", "electron", "dist", "Electron.app", "Contents", "MacOS", "Electron")
        : join("node_modules", "electron", "dist", "electron");

  let cursor = process.cwd();
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = join(cursor, binaryRelative);
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = dirname(cursor);
    if (parent === cursor) {
      break;
    }
    cursor = parent;
  }

  const pathEnv = process.env.PATH || "";
  const names =
    process.platform === "win32" ? ["electron.exe", "electron.cmd", "electron.bat"] : ["electron"];
  for (const entry of pathEnv.split(delimiter)) {
    if (!entry) continue;
    for (const name of names) {
      const candidate = join(entry, name);
      if (existsSync(candidate)) {
        return candidate;
      }
    }
  }

  throw new Error(
    "Electron binary not found. Install electron as a devDependency (`pnpm add -D electron`), " +
      "pass `--electron <path>`, or set `FYRAX_ELECTRON_PATH`."
  );
}

function cmdValidate(positionals, flags) {
  const configPath = resolve(
    typeof flags.config === "string"
      ? flags.config
      : positionals[0] || "fyrax-desktop.config.json"
  );
  try {
    const config = loadConfigFromFile(configPath);
    console.log(
      JSON.stringify(
        {
          valid: true,
          configPath,
          summary: {
            schemaVersion: config.schemaVersion,
            appId: config.appId,
            brandName: config.brandName,
            productSubtitle: config.productSubtitle,
            version: config.version,
            startUrl: config.startUrl,
            fyraxbaseOrigin: config.fyraxbaseOrigin,
            harnessServerUrl: config.harnessServerUrl,
            deepLinkScheme: config.deepLinkScheme,
            authWindowMode: config.authWindowMode,
            allowedOrigins: config.allowedOrigins,
            singleInstance: config.singleInstance,
            tray: config.tray,
            window: config.window,
            features: config.features,
          },
        },
        null,
        2
      )
    );
    return 0;
  } catch (err) {
    const errorPayload =
      err instanceof DesktopLiteConfigError
        ? {
            valid: false,
            configPath,
            code: err.code,
            field: err.field ?? null,
            error: err.message,
          }
        : {
            valid: false,
            configPath,
            code: "VALIDATION_ERROR",
            field: null,
            error: err instanceof Error ? err.message : String(err),
          };
    console.error(JSON.stringify(errorPayload, null, 2));
    return 1;
  }
}

function sanitizeSlug(raw) {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "fyrax-lite-app";
}

function derivePrivateAppId(slug, rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const hostParts = parsed.hostname
      .toLowerCase()
      .split(".")
      .filter((part) => /^[a-z0-9-]+$/.test(part));
    if (hostParts.length >= 2) {
      const reversed = hostParts.slice(-2).reverse().join(".");
      return `${reversed}.${slug.replace(/-/g, ".")}`;
    }
  } catch {
    // Fallback below.
  }
  return `app.${slug.replace(/-/g, ".")}`;
}

function isBimccHost(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "bimcc.com" || host.endsWith(".bimcc.com") || host.endsWith(".bimcc.cn");
  } catch {
    return false;
  }
}

function cmdInit(positionals, flags) {
  const targetArg = positionals[0];
  if (!targetArg || !targetArg.trim()) {
    console.error("Error: target directory is required.\nUsage: fyrax-desktop-lite init <dir>");
    return 1;
  }

  const targetDir = resolve(targetArg);
  const templateDir = resolve(pkgRoot, "templates", "white-label-starter");
  if (!existsSync(templateDir)) {
    console.error(`Error: starter template directory missing at ${templateDir}`);
    return 1;
  }

  const targetConfigFile = join(targetDir, "fyrax-desktop.config.json");
  if (existsSync(targetConfigFile) && !flags.force) {
    console.error(
      `Error: "${targetConfigFile}" already exists. Pass --force to overwrite.`
    );
    return 1;
  }

  const slug = sanitizeSlug(basename(targetDir));
  const rawBrandFlag =
    (typeof flags["brand-name"] === "string" && flags["brand-name"].trim()) ||
    (typeof flags.brand === "string" && flags.brand.trim()) ||
    "";
  const brandName = rawBrandFlag || `${slug} Desktop`;

  const explicitFyraxbaseOrigin =
    typeof flags["fyraxbase-origin"] === "string" && flags["fyraxbase-origin"].trim()
      ? flags["fyraxbase-origin"].trim().replace(/\/+$/, "")
      : "";
  const explicitStartUrl =
    typeof flags["start-url"] === "string" && flags["start-url"].trim()
      ? flags["start-url"].trim()
      : "";
  const explicitHarnessUrl =
    typeof flags["harness-url"] === "string" && flags["harness-url"].trim()
      ? flags["harness-url"].trim().replace(/\/+$/, "")
      : "";
  const explicitAllowedOrigins =
    typeof flags["allowed-origins"] === "string" && flags["allowed-origins"].trim()
      ? flags["allowed-origins"]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : null;
  const hideOfficialPreset = Boolean(flags["hide-official-preset"]);
  const officialServerLabel =
    typeof flags["official-server-label"] === "string" && flags["official-server-label"].trim()
      ? flags["official-server-label"].trim()
      : "";

  const fyraxbaseOrigin = explicitFyraxbaseOrigin || "https://fyrax.bimcc.com";
  const startUrl =
    explicitStartUrl ||
    (explicitFyraxbaseOrigin
      ? `${explicitFyraxbaseOrigin}/?singleAppMode=1`
      : "https://fyrax.bimcc.com/?singleAppMode=1");
  const harnessServerUrl =
    explicitHarnessUrl ||
    (explicitFyraxbaseOrigin
      ? `${explicitFyraxbaseOrigin}/api/dsh/v1`
      : "https://fyrax.bimcc.com/api/dsh/v1");

  const isPrivateWhiteLabel =
    hideOfficialPreset ||
    Boolean(explicitAllowedOrigins) ||
    (Boolean(explicitFyraxbaseOrigin) && !isBimccHost(explicitFyraxbaseOrigin)) ||
    (Boolean(explicitStartUrl) && !isBimccHost(explicitStartUrl));

  const appId =
    typeof flags["app-id"] === "string" && flags["app-id"].trim()
      ? flags["app-id"].trim()
      : isPrivateWhiteLabel
        ? derivePrivateAppId(slug, explicitFyraxbaseOrigin || startUrl)
        : `com.bimcc.${slug.replace(/-/g, ".")}`;

  const scheme =
    typeof flags.scheme === "string" && flags.scheme.trim()
      ? flags.scheme.trim().toLowerCase()
      : isPrivateWhiteLabel
        ? slug.replace(/[^a-z0-9-]/g, "").slice(0, 24) || "fyrax"
        : "fyrax";

  const templateConfig = JSON.parse(
    readFileSync(join(templateDir, "fyrax-desktop.config.json"), "utf8")
  );

  let allowedOrigins;
  if (explicitAllowedOrigins && explicitAllowedOrigins.length > 0) {
    allowedOrigins = explicitAllowedOrigins;
  } else if (isPrivateWhiteLabel) {
    const derivedSet = new Set();
    for (const candidate of [startUrl, fyraxbaseOrigin, harnessServerUrl]) {
      try {
        derivedSet.add(new URL(candidate).origin);
      } catch {
        // Validated below by validateDesktopLiteConfig.
      }
    }
    allowedOrigins = Array.from(derivedSet);
  } else {
    allowedOrigins = Array.isArray(templateConfig.allowedOrigins)
      ? templateConfig.allowedOrigins
      : ["https://*.bimcc.*"];
  }

  const generatedConfig = {
    ...templateConfig,
    appId,
    brandName,
    productSubtitle: isPrivateWhiteLabel
      ? `${brandName} 轻量桌面客户端`
      : templateConfig.productSubtitle,
    startUrl,
    fyraxbaseOrigin,
    harnessServerUrl,
    allowedOrigins,
    deepLinkScheme: scheme,
    ...(officialServerLabel ? { officialServerLabel } : {}),
    ...(hideOfficialPreset ? { hideOfficialPreset: true } : {}),
  };

  // Validate generated config fail-closed before writing any files.
  const validated = validateDesktopLiteConfig(generatedConfig);

  const templatePkg = JSON.parse(readFileSync(join(templateDir, "package.json"), "utf8"));
  templatePkg.name = slug;
  templatePkg.description = `${brandName} — Powered by ${pkgJson.name}`;

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const templateReadme = readFileSync(join(templateDir, "README.md"), "utf8")
    .replaceAll("{{BRAND_NAME}}", brandName)
    .replaceAll("{{APP_ID}}", validated.appId)
    .replaceAll("{{START_URL}}", validated.startUrl);

  const templateAuthHtmlPath = join(templateDir, "desktop-auth.html");
  const templateAuthHtml = existsSync(templateAuthHtmlPath)
    ? readFileSync(templateAuthHtmlPath, "utf8")
        .replaceAll("{{BRAND_NAME}}", escapeHtml(brandName))
        .replaceAll(
          "{{START_URL_JSON}}",
          JSON.stringify(validated.startUrl).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")
        )
    : null;

  const templateInstallerNshPath = join(templateDir, "build", "installer.nsh");
  const templateInstallerNsh = existsSync(templateInstallerNshPath)
    ? readFileSync(templateInstallerNshPath, "utf8")
    : null;

  const templateGitignorePath = join(templateDir, "_gitignore");
  const templateGitignore = existsSync(templateGitignorePath)
    ? readFileSync(templateGitignorePath, "utf8")
    : "node_modules/\ndist/\nout/\n.DS_Store\nThumbs.db\n";

  mkdirSync(targetDir, { recursive: true });
  writeFileSync(
    join(targetDir, "fyrax-desktop.config.json"),
    `${JSON.stringify(generatedConfig, null, 2)}\n`,
    "utf8"
  );
  writeFileSync(
    join(targetDir, "package.json"),
    `${JSON.stringify(templatePkg, null, 2)}\n`,
    "utf8"
  );
  writeFileSync(join(targetDir, "README.md"), templateReadme, "utf8");
  writeFileSync(join(targetDir, ".gitignore"), templateGitignore, "utf8");
  const scaffoldedFiles = [
    "package.json",
    "fyrax-desktop.config.json",
    "README.md",
    ".gitignore",
  ];
  if (templateAuthHtml !== null) {
    writeFileSync(join(targetDir, "desktop-auth.html"), templateAuthHtml, "utf8");
    scaffoldedFiles.push("desktop-auth.html");
  }
  if (templateInstallerNsh !== null) {
    mkdirSync(join(targetDir, "build"), { recursive: true });
    writeFileSync(join(targetDir, "build", "installer.nsh"), templateInstallerNsh, "utf8");
    scaffoldedFiles.push("build/installer.nsh");
  }

  console.log(
    JSON.stringify(
      {
        scaffolded: true,
        targetDir,
        files: scaffoldedFiles,
        appId: validated.appId,
        brandName: validated.brandName,
        startUrl: validated.startUrl,
        fyraxbaseOrigin: validated.fyraxbaseOrigin,
        harnessServerUrl: validated.harnessServerUrl,
        allowedOrigins: validated.allowedOrigins,
        deepLinkScheme: validated.deepLinkScheme,
        hideOfficialPreset: Boolean(validated.hideOfficialPreset),
      },
      null,
      2
    )
  );
  return 0;
}

async function cmdRun(positionals, flags) {
  const configPath = resolve(
    typeof flags.config === "string"
      ? flags.config
      : positionals[0] || "fyrax-desktop.config.json"
  );
  const config = loadConfigFromFile(configPath);
  const entryPath = resolve(pkgRoot, "dist", "electron-entry.mjs");
  if (!existsSync(entryPath)) {
    throw new Error(`Compiled Electron entry not found at ${entryPath}. Run "npm run build" first.`);
  }

  const electronBinary = resolveElectronBinary(
    typeof flags.electron === "string" ? flags.electron : undefined
  );
  const headless = Boolean(flags.headless);

  if (flags["dry-run"]) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          electronBinary,
          entryPath,
          configPath,
          appId: config.appId,
          brandName: config.brandName,
          startUrl: config.startUrl,
          headless,
        },
        null,
        2
      )
    );
    return 0;
  }

  const childEnv = {
    ...process.env,
    FYRAX_DESKTOP_LITE_CONFIG: configPath,
  };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  if (headless) {
    childEnv.FYRAX_DESKTOP_LITE_HEADLESS = "1";
  }

  const child = spawn(electronBinary, [entryPath], {
    stdio: "inherit",
    env: childEnv,
  });

  const exitCode = await new Promise((resolveExit, rejectExit) => {
    child.once("error", rejectExit);
    child.once("exit", (code, signal) => {
      if (signal) {
        resolveExit(1);
      } else {
        resolveExit(code ?? 0);
      }
    });
  });

  return exitCode;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    printUsage();
    process.exit(0);
  }
  if (argv[0] === "--version" || argv[0] === "-v") {
    console.log(pkgJson.version);
    process.exit(0);
  }

  const [command, ...rest] = argv;
  const { positionals, flags } = parseFlags(rest);
  if (flags.help) {
    printUsage();
    process.exit(0);
  }

  try {
    if (command === "validate") {
      process.exit(cmdValidate(positionals, flags));
    }
    if (command === "init") {
      process.exit(cmdInit(positionals, flags));
    }
    if (command === "run") {
      const code = await cmdRun(positionals, flags);
      process.exit(code);
    }

    console.error(`Unknown command "${command}". Run "fyrax-desktop-lite --help" for usage.`);
    process.exit(1);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[fyrax-desktop-lite] ${message}`);
    process.exit(1);
  }
}

await main();
