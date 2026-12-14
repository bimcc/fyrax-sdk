# {{BRAND_NAME}}

Lightweight PC desktop client (**FyraX-Desktop-Lite**) scaffolded by `@fyraopen/desktop-shell`.

- **App ID**: `{{APP_ID}}`
- **Start URL**: `{{START_URL}}`
- **Architecture**: Zero local Node 24 / Python / DSH heavy host; connects remotely to **FyraBase**, **FyraX-Web**, and **FyraHarness Server Mode**.
- **Native Auth & Security**:
  - **RFC 8252 Browser PKCE Login** (`window.fyraDesktop.auth.signInPkce({ provider, tab, authWindowMode })`) supporting default system browser handoff, quick channel shortcuts (`wecom` / `wechat` / `feishu` / `sms`), and optional isolated `embedded-window` mode for air-gapped intranets.
  - **Mobile SVG QR / 8-Char Pairing Code Login** (`window.fyraDesktop.auth.startQrLogin`, `onQrStatusChange`, `exchangeQrLogin`, `cancelQrLogin`) using in-memory PKCE `S256`, zero-dependency scannable SVG QR codes, and OS-encrypted `dsk_` session persistence (Windows DPAPI / macOS Keychain via Electron `safeStorage`).
  - **Shared Online Device Management** (`listDesktopSessions`, `revokeDesktopSession`) synced with `/api/v1/auth/desktop/sessions` across Web, PC, and Mobile.

## Quick Start

```bash
npm install
npm run validate
npm run start
```

Edit `fyrax-desktop.config.json` to customize branding, target URL, allowlisted origins, `authWindowMode`, deep-link scheme, window dimensions, and feature flags. See `desktop-auth.html` for a ready-to-embed RFC 8252 white-label login & online device settings UI wired to `window.fyraDesktop.auth`.
