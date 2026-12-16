# `@fyraopen/idp-login-ui`

Official ADR-016 Decoupled First-Party IdP & L3 White-Label Login UI Suite for FyraBase Control-Plane Hosts and Enterprise White-Label Deployments.

> **ADR-011 Security Guardrail**: Business applications MUST NOT embed password forms on third-party origins — use [`@fyraopen/auth-kit`](../auth-kit/README.md) (Hosted OIDC PKCE + `embed-ticket`) instead. `<FyraIdpLogin>` enforces an automatic **Same-Origin Guardrail** (`evaluateIdpSameOriginGuard`) that blocks cross-origin password forms by default unless the operator explicitly opts in (`allowCrossOriginGateway: true`) for reverse-proxy deployments.

- **Zero runtime dependencies** (`"dependencies": {}`)
- **Zero `portalStore` coupling**: Auto-discovers enabled login methods, graphical captcha policies, registration/recovery options, enterprise WeCom/Feishu org rules, and OIDC `clientBranding` from `GET /api/v1/auth/options`.
- **Safe Captcha Rendering**: Renders SVG graphical captcha strictly via `<img :src="imageDataUrl">` (never `v-html`).
- **In-Memory QR PKCE**: `codeVerifier` is strictly kept in memory (never `localStorage`/`sessionStorage`).
- **ADR-017 Human-Centered Auth Error Governance**: Exports `localizeIdpError(rawCodeOrMessage, locale, scene?)` with comprehensive zh-CN & en-US actionable messages across login, SMS, captcha, QR, two-factor verification, registration, password reset, network/session, and platform-only accounts — zero raw developer jargon or backend `snake_case` codes exposed to end users.
- **Multi-entry exports**:
  - `@fyraopen/idp-login-ui` — Vue 3 components (`<FyraIdpLogin>`, `<FyraCaptchaField>`) + core helpers
  - `@fyraopen/idp-login-ui/core` — Zero-Vue headless controller (`createIdpLoginController`) & utilities
  - `@fyraopen/idp-login-ui/elements` — Shadow DOM Web Component (`<fyra-idp-login>`)
  - `@fyraopen/idp-login-ui/standalone` — Self-contained IIFE script (`window.FyraIdpLoginUI`)
  - `@fyraopen/idp-login-ui/style.css` — `--fyra-*` token stylesheet

## Installation

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/idp-login-ui
```

See [docs/auth-ui-integration-guide.md](../../docs/auth-ui-integration-guide.md) and [docs/architecture-auth-kit-and-idp-login.md](../../docs/architecture-auth-kit-and-idp-login.md).
