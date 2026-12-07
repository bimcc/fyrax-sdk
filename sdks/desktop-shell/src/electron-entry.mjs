import { resolve } from "node:path";
import { loadConfigFromFile } from "./config.js";
import { createDesktopLiteApp } from "./main.js";

function resolveConfigPathFromRuntime() {
  const fromEnv = process.env.FYRAX_DESKTOP_LITE_CONFIG;
  if (fromEnv && fromEnv.trim()) {
    return resolve(fromEnv.trim());
  }

  const args = process.argv.slice(1);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--config" || arg === "-c") {
      const next = args[i + 1];
      if (next && !next.startsWith("-")) {
        return resolve(next);
      }
    } else if (arg && arg.startsWith("--config=")) {
      const val = arg.slice("--config=".length).trim();
      if (val) {
        return resolve(val);
      }
    }
  }

  return resolve(process.cwd(), "fyrax-desktop.config.json");
}

async function bootstrap() {
  const configPath = resolveConfigPathFromRuntime();
  const config = loadConfigFromFile(configPath);
  const headless = process.env.FYRAX_DESKTOP_LITE_HEADLESS === "1";
  const controller = createDesktopLiteApp(config, { headless });
  await controller.start();
}

bootstrap().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[fyrax-desktop-lite] Startup failed: ${message}`);
  process.exit(1);
});
