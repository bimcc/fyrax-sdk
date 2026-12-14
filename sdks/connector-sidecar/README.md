# Fyra Connector Sidecar (`sdks/connector-sidecar`)

Zero-dependency standalone Go HTTP sidecar that lets **any** backend language (PHP, Java, .NET, Python, Ruby, legacy ERP/OA) integrate with **FyraHarness Server Mode** and **FyraBase** over plain loopback JSON HTTP—without reimplementing HMAC signing, SSE non-buffering proxies, or RS256 JWKS verification.

## Endpoints (Bound to `127.0.0.1:8790` by default)

| Method & Path | Description |
| --- | --- |
| `GET /healthz` | Zero-secret health & capability check |
| `ANY /api/dsh/v1/*` | Zero-buffering (`FlushInterval: -1`) SSE reverse proxy to `FyraHarness Server Mode`. Strips browser credential headers (`Authorization`, `Cookie`, `x-api-key`, `x-*-api-key`, `*secret*`), forwards `Idempotency-Key` / `X-Fyra-Data-Class` / `X-Fyra-Scope-Key`, and signs `trusted-bff` HMAC-SHA256 headers (`v1` or `v2` signed roles + optional `X-Fyra-Key-Id`). |
| `POST /local/embed-tickets/verify` | Atomically verifies a 30-second one-shot `fyra.mfe.v1` embed ticket against FyraBase (`POST /api/v1/oauth2/embed-tickets:verify`). |
| `PUT /local/modules/sync` | Synchronizes secondary navigation modules to FyraBase (`PUT /api/v1/integrations/modules`). |
| `POST /local/notifications/push` | Pushes an idempotent notification (requires `externalId` & `title`) to FyraBase (`POST /api/v1/integrations/notifications`). |
| `POST /local/jwt/verify` | Verifies a FyraBase OIDC RS256 access token locally via cached ETag-aware JWKS. |

## Environment Variables

- `SIDECAR_ADDR` (default `127.0.0.1:8790`)
- `HARNESS_UPSTREAM_URL` (e.g. `http://127.0.0.1:8787`)
- `HARNESS_BFF_HMAC_SECRET` (shared secret kept strictly inside the sidecar)
- `HARNESS_BFF_KEY_ID` (optional `X-Fyra-Key-Id` for zero-downtime secret rotation)
- `HARNESS_BFF_SIGNATURE_VERSION` (`v1` default, or `v2` to bind sorted comma-joined `X-Sidecar-Roles` into HMAC)
- `SIDECAR_DEFAULT_ACTOR` / `SIDECAR_DEFAULT_TENANT` (optional fallbacks when `X-Sidecar-Actor` / `X-Sidecar-Tenant` headers are not set by the caller)
- `FYRAXBASE_URL`, `FYRAXBASE_CLIENT_ID`, `FYRAXBASE_CLIENT_SECRET`, `FYRAXBASE_OIDC_ISSUER`, `FYRAXBASE_OIDC_AUDIENCE`

## Build & Test

```bash
go vet ./...
go test -count=1 ./...
go build -o fyra-connector-sidecar .
```
