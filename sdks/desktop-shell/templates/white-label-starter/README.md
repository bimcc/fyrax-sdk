# {{BRAND_NAME}}

Lightweight PC desktop client (**FyraX-Desktop-Lite**) scaffolded by `@fyraopen/desktop-shell`.

- **App ID**: `{{APP_ID}}`
- **Start URL**: `{{START_URL}}`
- **Architecture**: Zero local Node 24 / Python / DSH heavy host; connects remotely to **FyraBase**, **FyraX-Web**, and **FyraHarness Server Mode**.

## Quick Start

```bash
pnpm install
pnpm run validate
pnpm run start
```

Edit `fyrax-desktop.config.json` to customize branding, target URL, allowlisted origins, deep-link scheme, window dimensions, and feature flags.
