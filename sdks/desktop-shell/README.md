# `@fyraopen/desktop-shell` (`FyraX-Desktop-Lite`)

Lightweight PC Desktop Shell SDK & White-Label Runtime Kit (**FyraX-Desktop-Lite**, ADR-017 §4 SSOT) for the Fyra enterprise ecosystem (**FyraBase**, **FyraX-Web**, **FyraRelease**, and **FyraHarness Server Mode**).

## Why FyraX-Desktop-Lite?

When a business system needs a native PC client with enterprise SSO, OS-encrypted credentials, single-instance lock, system tray, deep-link protocol (`fyrax://`), runtime server switching, dynamic portal app discovery, auto-update, and remote AI assistant via **FyraHarness Server Mode**, it should **not** ship a 350 MB local runtime bundle (Node 24 + Python + local DSH host).

`@fyraopen/desktop-shell` v2.3.0 delivers:

- **Zero runtime npm dependencies** (`dependencies: {}`, `electron` is an optional `peerDependency >= 30.0.0`).
- **Zero heavy local host** (no bundled Node 24, no Python, no local agent loop).
- **ADR-017 Converged Authentication & OS-Encrypted Sessions**:
  - RFC 8252 system-browser PKCE (`/desktop-auth` on `fyraxbaseOrigin`, 10m timeout, `tab: "register"` shortcut, automatic `prompt=login` after explicit sign-out).
  - Pure-TS ISO/IEC 18004 SVG mobile QR / 8-char pairing code login (`/api/v1/auth/qr/challenges`) with strictly in-memory `code_verifier`.
  - Air-gapped `embedded-window` mode with ephemeral `temp:fyra-auth-<uuid>` partition, strict `fyraxbaseOrigin` + `allowedAuthOrigins` navigation guard, and guaranteed session cookie/storage teardown.
  - Automatic `/api/v1/auth/me` + `/api/v1/tenant/current` enrichment (`tenantName`, `workspaceId`, `workspaceCode`, `workspaceName`, `actions`).
  - Clean `signOut()`: broadcasts `fyra.mfe.v1` `session.logout` to all windows/frames BEFORE revoking server session, invokes OIDC `end_session_endpoint` best-effort, purges cookies/storage on `defaultSession` and tracked partitions, and enforces `prompt=login` on next sign-in.
- **Wave 1–5 Runtime Capabilities (`window.fyraDesktop`)**:
  - **Runtime Server Profile Switcher (`server`)**: Official preset (`FyraBase 官方服务器` with `hideUrl: true`, white-label `officialServerLabel` / `hideOfficialPreset`) + custom enterprise servers persisted in `server-profiles.json` with full cross-server session & cookie teardown on switch.
  - **Dynamic Portal Catalog & Embed-Ticket SSO (`portal` + `auth.issueEmbedTicket` / `auth.exchangeAppToken`)**: Fetches `/api/v1/public/portal-catalog`, auto-registers validated HTTPS app origins into the dynamic allowlist, and keeps main-process `dsk_` tokens strictly out of OIDC guest apps.
  - **Harness Server Mode Workspace Context Bridge (`harness`)**: Exposes `getConfig()` and `buildContextHeaders(...)` returning canonical `X-Fyra-Workspace-Id`, `X-Workspace-Id`, `X-Fyra-Tenant-Id`, `X-Fyra-App-Id`, and `scope_context`.
  - **FyraRelease Auto-Updater (`updater`) + Reusable NSIS Silent-Update Auto-Relaunch**: Polls `/api/v1/updates/check` without user credentials and ships `templates/white-label-starter/build/installer.nsh` (`.onInstSuccess` `/S --force-run` / `--updated`).
  - **ADR-017 §5 Zero-Jargon Bilingual Errors (`formatFriendlyDesktopAuthError`)**: Covers all 8 authentication domains in `zh-CN` and `en-US` with zero developer jargon leakage.
- **Strict origin isolation & Controlled Child Windows**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`; allowlisted popups open in controlled sandboxed child `BrowserWindow`s without overwriting `mainWindow`.

## Installation

```bash
# Public GitLab fyraopen npm registry (no token required):
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/desktop-shell
```

## Package Exports

| Subpath | Purpose |
| :--- | :--- |
| `@fyraopen/desktop-shell` | Full SDK (`createDesktopLiteApp`, `SecureSessionStore`, `ServerProfileStore`, `PortalCatalogManager`, `DesktopUpdaterManager`, `formatFriendlyDesktopAuthError`, config validators, bridge types) |
| `@fyraopen/desktop-shell/config` | `DesktopLiteConfig` (`fyra.desktop-lite.config.v1`) validator, `isOriginAllowed`, `isOriginMatchedByList`, `isSafeExternalUrl`, `loadConfigFromFile` |
| `@fyraopen/desktop-shell/bridge` | Pure TypeScript `window.fyraDesktop` (`fyra.desktop-lite.v1`) types & `DESKTOP_LITE_IPC_CHANNELS` (safe in browser/Vue/React apps) |
| `@fyraopen/desktop-shell/qr-svg` | Pure-TS ISO/IEC 18004 SVG QR encoder (`renderQrCodeSvg`, `renderQrCodeSvgDataUrl`) |
| `@fyraopen/desktop-shell/preload` | Hardened `dist/preload.cjs` script exposing only allowlisted `window.fyraDesktop` methods |

## Quick Start (White-Label CLI)

```bash
# 1. Scaffold a private white-label PC desktop project (zero com.bimcc.* / *.bimcc.* leakage)
npx fyrax-desktop-lite init ./acme-erp-desktop \
  --brand-name "Acme ERP 轻量桌面端" \
  --app-id com.acme.erp.lite \
  --fyraxbase-origin https://sso.acme.com \
  --harness-url https://ai.acme.com/api/dsh/v1 \
  --start-url "https://erp.acme.com/?singleAppMode=1" \
  --allowed-origins "https://erp.acme.com,https://sso.acme.com,https://ai.acme.com" \
  --hide-official-preset

# 2. Validate configuration fail-closed
npx fyrax-desktop-lite validate --config ./acme-erp-desktop/fyrax-desktop.config.json

# 3. Launch with local Electron
npx fyrax-desktop-lite run --config ./acme-erp-desktop/fyrax-desktop.config.json
```

See [examples/erp-lite-demo/fyrax-desktop.config.json](examples/erp-lite-demo/fyrax-desktop.config.json) for a standard 15-line white-label configuration example.

## Configuration Schema (`fyra.desktop-lite.config.v1`)

```json
{
  "schemaVersion": "fyra.desktop-lite.config.v1",
  "appId": "com.bimcc.nebula.erp.lite",
  "brandName": "星云项目管理系统 PC 轻量版",
  "productSubtitle": "企业工程协同 · AI 副驾驶轻量桌面端",
  "version": "1.0.0",
  "startUrl": "https://fyrax.bimcc.com/?app=nebula-erp&singleAppMode=1",
  "fyraxbaseOrigin": "https://fyrax.bimcc.com",
  "harnessServerUrl": "https://fyrax.bimcc.com/api/dsh/v1",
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

## Renderer Bridge Contract (`window.fyraDesktop` / `fyra.desktop-lite.v1`)

```ts
import type { FyraDesktopBridge } from "@fyraopen/desktop-shell/bridge";

const bridge: FyraDesktopBridge | undefined = window.fyraDesktop;
if (bridge) {
  const info = await bridge.getAppInfo();
  const session = await bridge.auth.getSession();
  const servers = await bridge.server.getState();
  const catalog = await bridge.portal.getCatalog();
  const harnessCtx = await bridge.harness.buildContextHeaders({ workspaceId: session.workspaceId });
  const updateState = await bridge.updater.checkForUpdates();

  console.log(info.brandName, servers.activeServerName, catalog.apps.length, harnessCtx.headers, updateState.status);
}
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
