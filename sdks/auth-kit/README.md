# `@fyraopen/auth-kit`

Official ADR-011 / ADR-016 Hosted OIDC PKCE + `embed-ticket` Dual-Mode Auth Kit, Vue 3 UI Components, Shadow DOM Web Components, and Standalone IIFE bundle for Fyra ecosystem applications.

- **Zero runtime dependencies** (`"dependencies": {}`)
- **Zero password inputs in business apps**: Standalone mode redirects via OIDC Authorization Code + PKCE (`S256`) with optional `provider` & `login_hint`; Embedded mode delegates to `createFyraEmbedAuthController` (`@fyraopen/fyrax-sdk/embed`) with immediate `fyra:mfe:ready`, single-flight ticket refresh, `session.logout` broadcast handling, `isDirty` workspace-switch protection, and strict-origin `fyra.mfe.v1` (wildcard `"*"` forbidden).
- **ADR-017 Zero-Jargon Error Governance**: Exports `localizeAuthKitError`, `sanitizeAuthKitDisplayError`, and `formatAuthRoleLabel` so end-user sign-in cards, guards, and menus never expose raw `OIDC`/`PKCE`/`HTTP 4xx/5xx`/`snake_case` codes.
- **Multi-entry exports**:
  - `@fyraopen/auth-kit` — Vue 3 (`^3.3.0`) composable (`provideFyraAuth`, `useFyraAuth`) & components (`<FyraAuthGuard>`, `<FyraSignInButton>`, `<FyraSignInCard>`, `<FyraUserMenu>`)
  - `@fyraopen/auth-kit/core` — Framework-agnostic zero-Vue headless auth kit (`createFyraAuthKit`)
  - `@fyraopen/auth-kit/elements` — Shadow DOM Web Components (`<fyra-sign-in-button>`, `<fyra-user-menu>`) with Vue bundled internally (zero external `"vue"` import in React/Angular/Vanilla apps)
  - `@fyraopen/auth-kit/standalone` — Self-contained IIFE script (`window.FyraAuthKit`)
  - `@fyraopen/auth-kit/style.css` — `--fyra-*` token stylesheet

## Installation

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/auth-kit
```

See [docs/auth-ui-integration-guide.md](../../docs/auth-ui-integration-guide.md) and [docs/architecture-auth-kit-and-idp-login.md](../../docs/architecture-auth-kit-and-idp-login.md) for complete examples.
