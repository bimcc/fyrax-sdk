# FyraX PHP Backend SDK (`fyraopen/fyrax-sdk`)

Zero-external-dependency PHP 8.1+ backend SDK for integrating PHP applications (Laravel, Symfony, ThinkPHP, native PHP) with **FyraBase** and **FyraHarness Server Mode**.

## Included Classes (`FyraOpen\FyraxSdk\`)

- `TrustedBffSigner`: Signs `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 headers (v1 golden-vector compatible & v2 sorted-roles signing + `X-Fyra-Key-Id`).
- `McpAssertionVerifier`: Verifies and signs short-lived `X-Fyra-MCP-Assertion` HMAC-SHA256 OBO identity assertions with constant-time comparison and clock-skew guards.
- `JwtJwksVerifier`: Verifies FyraBase RS256 OIDC access tokens via native OpenSSL + ASN.1 DER JWKS key conversion (`alg === 'RS256'`, `token_use === 'access_token'`, `aud`, `iss`, `exp`, tenant isolation).
- `EmbedTicketClient`: Consumes and verifies 30-second one-shot `fyra.mfe.v1` embed tickets (`POST /api/v1/oauth2/embed-tickets:verify`).
- `IntegrationsClient`: Manages `client_credentials` token caching for `PUT /api/v1/integrations/modules` and `POST /api/v1/integrations/notifications` (with mandatory `externalId`).
- `McpServerHandler`: Streamable HTTP JSON-RPC 2.0 handler (`initialize`, `tools/list`, `tools/call`) with `canApply: false` enforcement and optional `X-Fyra-MCP-Assertion` verification.

## Verification

```bash
php tests/verify_php_sdk.php
```
