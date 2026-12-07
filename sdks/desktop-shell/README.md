# `@fyraopen/desktop-shell` (`FyraX-Desktop-Lite`)

Lightweight PC Desktop Shell SDK & White-Label Runtime Kit (**FyraX-Desktop-Lite**) for the Fyra enterprise ecosystem (**FyraBase**, **FyraX-Web**, and **FyraHarness Server Mode**).

## Why FyraX-Desktop-Lite?

When a business system needs a native PC client with enterprise SSO, OS-encrypted credentials, single-instance lock, system tray, deep-link protocol (`fyrax://`), and remote AI assistant via **FyraHarness Server Mode**, it should **not** ship a 350 MB local runtime bundle (Node 24 + Python + local DSH host).

`@fyraopen/desktop-shell` delivers:

- **Zero runtime npm dependencies** (`dependencies: {}`, `electron` is an optional `peerDependency >= 30.0.0`).
- **Zero heavy local host** (no bundled Node 24, no Python, no local agent loop).
- **Native FyraBase authentication & OS-encrypted session persistence**: Main-process auth calls (`/api/v1/auth/login`, `/api/v1/auth/sms/send`, `/api/v1/auth/sms/login`, RFC 8252 S256 PKCE `/api/v1/auth/desktop/token`, `/api/v1/auth/logout`) backed by Electron `safeStorage` (DPAPI / Keychain / Secret Service) with **fail-closed** memory-only fallback — plaintext tokens are never written to disk and raw tokens are never exposed to the renderer.
- **Strict origin isolation**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`; every IPC handler verifies `event.senderFrame.url` against `allowedOrigins`; `will-navigate`, `will-redirect`, and `setWindowOpenHandler` block `javascript:`, `file:`, `data:`, and non-loopback `http://`.
- **White-label ready in 15 lines of JSON**: Point `startUrl` at `FyraX-Web` (`singleAppMode`) or any enterprise web app.

## Installation

```bash
# Public GitLab fyraopen npm registry (no token required):
# npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/desktop-shell
```

## Package Exports

| Subpath | Purpose |
| :--- | :--- |
| `@fyraopen/desktop-shell` | Full SDK (`createDesktopLiteApp`, `SecureSessionStore`, config validators, bridge types) |
| `@fyraopen/desktop-shell/config` | `DesktopLiteConfig` (`fyra.desktop-lite.config.v1`) validator, `isOriginAllowed`, `isSafeExternalUrl`, `loadConfigFromFile` |
| `@fyraopen/desktop-shell/bridge` | Pure TypeScript `window.fyraDesktop` (`fyra.desktop-lite.v1`) types & `DESKTOP_LITE_IPC_CHANNELS` (safe in browser/Vue/React apps) |
| `@fyraopen/desktop-shell/preload` | Hardened `dist/preload.cjs` script exposing only allowlisted `window.fyraDesktop` methods |

## Quick Start (White-Label CLI)

```bash
# 1. Scaffold a new white-label PC desktop project
npx fyrax-desktop-lite init ./my-erp-desktop \
  --brand "星云项目管理系统 PC 轻量版" \
  --app-id com.bimcc.nebula.erp.lite \
  --start-url "https://fyra.bimcc.com:8450/?app=nebula-erp&singleAppMode=1" \
  --scheme nebula-erp

# 2. Validate configuration fail-closed
npx fyrax-desktop-lite validate --config ./my-erp-desktop/fyrax-desktop.config.json

# 3. Launch with local Electron
npx fyrax-desktop-lite run --config ./my-erp-desktop/fyrax-desktop.config.json
```

See [examples/erp-lite-demo/fyrax-desktop.config.json](examples/erp-lite-demo/fyrax-desktop.config.json) for a 15-line white-label configuration example.

## Configuration Schema (`fyra.desktop-lite.config.v1`)

```json
{
  "schemaVersion": "fyra.desktop-lite.config.v1",
  "appId": "com.bimcc.nebula.erp.lite",
  "brandName": "星云项目管理系统 PC 轻量版",
  "productSubtitle": "企业工程协同 · AI 副驾驶轻量桌面端",
  "version": "1.0.0",
  "startUrl": "https://fyra.bimcc.com:8450/?app=nebula-erp&singleAppMode=1",
  "fyraxbaseOrigin": "https://fyra.bimcc.com:8444",
  "harnessServerUrl": "https://fyra.bimcc.com:8451/api/dsh/v1",
  "allowedOrigins": ["https://*.bimcc.*"],
  "deepLinkScheme": "nebula-erp",
  "singleInstance": true,
  "tray": true,
  "window": {
    "width": 1360,
    "height": 860,
    "minWidth": 960,
    "minHeight": 640,
    "titleBarStyle": "default"
  },
  "features": {
    "chat": true,
    "filebox": true,
    "aiSidecar": true,
    "singleAppMode": true
  }
}
```

Security invariants enforced by `validateDesktopLiteConfig`:
- `startUrl`, `fyraxbaseOrigin`, `harnessServerUrl`, and `autoUpdate.feedUrl` permit **only** `https://` or loopback `http://127.0.0.1` / `http://localhost` / `http://[::1]`; embedded credentials and `javascript:` / `data:` / `file:` schemes are rejected.
- `allowedOrigins` automatically includes `startUrl` origin, `fyraxbaseOrigin`, and `harnessServerUrl` origin, and supports scoped HTTPS wildcard patterns such as `https://*.bimcc.*`.
- `deepLinkScheme` validates RFC 3986 lowercase scheme syntax and blocks reserved/dangerous schemes (`http`, `https`, `javascript`, `file`, `data`, etc.).
- Prototype-pollution keys (`__proto__`, `constructor`, `prototype`) are rejected fail-closed in both JSON files and JS objects.

## Renderer Bridge Contract (`window.fyraDesktop` / `fyra.desktop-lite.v1`)

```ts
import type { FyraDesktopBridge } from "@fyraopen/desktop-shell/bridge";

const bridge: FyraDesktopBridge | undefined = window.fyraDesktop;
if (bridge) {
  const info = await bridge.getAppInfo();
  const session = await bridge.auth.getSession();
  const unsubscribe = bridge.auth.onSessionChange((next) => {
    console.log("authenticated:", next.authenticated, next.user?.username);
  });
  await bridge.shell.openExternal("https://fyra.bimcc.com:8450");
  await bridge.window.setTitle(`${info.brandName} - Workspace`);
  unsubscribe();
}
```

## Programmatic Main-Process Usage

```ts
import { createDesktopLiteApp, loadConfigFromFile } from "@fyraopen/desktop-shell";

const config = loadConfigFromFile("./fyrax-desktop.config.json");
const shellApp = createDesktopLiteApp(config, {
  onDeepLink(url) {
    console.log("Deep link received:", url);
  },
  async onAutoUpdateCheck(cfg) {
    console.log("Check updates against:", cfg.autoUpdate.feedUrl);
  },
});

await shellApp.start();
```

## Build & Test

```bash
npm install
npm run typecheck
npm run build
npm test
npm pack --dry-run
```

## License

[MIT](LICENSE)
