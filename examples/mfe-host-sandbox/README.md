# FyraX MFE Host Sandbox (`fyra.mfe.v1`)

Standalone zero-dependency HTML host simulator for locally testing guest apps built with `@fyraopen/sdk/embed` before registering them in FyraX-Web / FyraX-Desktop / FyraX-Mobile.

## Quick Start

Serve this directory over HTTP (e.g. `npx serve .` or `python -m http.server 4173`), open `http://127.0.0.1:4173/index.html`, and configure:

1. **Guest URL & Strict Allowed Origin** (strictly validated `http(s)` origin — zero wildcard `postMessage`).
2. **Mock Tenant / Workspace / User / 30s Embed Ticket** pushed on `fyra:mfe:ready` or via **Push Context + Tokens**.
3. **Theme Toggle** pushing light/dark `--fyra-*` CSS variables and `MFE_THEME_CHANGE`.
4. **Module Navigation (`fyra:mfe:navigate`)** with dirty-state guard (`set-dirty`) and `fyra:mfe:ack` round-trip timing.
5. **Handled Guest RPC Actions**: `set-dirty`, `set-title`, `set-breadcrumb`, `notify`, `refresh-ticket`, `navigate`, `nav.close`, `device.info`.
