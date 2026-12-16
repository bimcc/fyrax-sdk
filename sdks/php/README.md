# FyraX PHP Backend SDK (`fyraopen/fyrax-sdk`)

Zero-external-dependency PHP 8.1+ backend SDK for integrating PHP applications (Laravel, Symfony, ThinkPHP, native PHP) with **FyraBase** and **FyraHarness Server Mode**.

## Installation

Add the package via Composer path/VCS repository pointing at `https://github.com/bimcc/fyrax-sdk.git` (`sdks/php`), or load PSR-4 namespace `FyraOpen\FyraxSdk\` from `sdks/php/src/`.

## Included Classes (`FyraOpen\FyraxSdk\`)

- `JwtJwksVerifier`: Verifies FyraBase RS256 OIDC access tokens via native OpenSSL + ASN.1 DER JWKS key conversion (`alg === 'RS256'`, `token_use === 'access_token'`, `aud`, `iss`, `exp`, tenant isolation, unknown-`kid` cooldown).
- `EmbedTicketClient`: Atomically consumes and verifies 30-second one-shot `fyra.mfe.v1` embed tickets (`POST /api/v1/oauth2/embed-tickets:verify`).
- `IntegrationsClient`: Manages `client_credentials` token caching for `PUT /api/v1/integrations/modules` and `POST /api/v1/integrations/notifications` (with mandatory `externalId`).
- `TrustedBffSigner`: Signs `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 headers (v1 & v2 sorted-roles signing + `X-Fyra-Key-Id`).
- `McpAssertionVerifier`: Verifies and signs short-lived `X-Fyra-MCP-Assertion` HMAC-SHA256 OBO identity assertions with constant-time comparison and clock-skew guards.
- `McpServerHandler`: **Fail-closed by default (`$requireAssertion = true`)** Streamable HTTP JSON-RPC 2.0 handler (`initialize`, `tools/list`, `tools/call`) enforcing `canApply: false`, `sandboxOnly: true`, and `X-Fyra-MCP-Assertion` verification.

## Quickstart Examples

### 1. Local RS256 JWKS Verification

```php
<?php
use FyraOpen\FyraxSdk\JwtJwksVerifier;

$verifier = new JwtJwksVerifier([
    'jwksUrl'  => getenv('FYRAXBASE_ORIGIN') . '/.well-known/jwks.json',
    'issuer'   => getenv('FYRAXBASE_ORIGIN'),
    'audience' => getenv('FYRA_CLIENT_ID'),
]);

$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if (!str_starts_with($auth, 'Bearer ')) {
    http_response_code(401);
    exit(json_encode(['ok' => false, 'code' => 'UNAUTHENTICATED']));
}
$claims = $verifier->verify(trim(substr($auth, 7)));
```

### 2. Atomic 30s Embed-Ticket Exchange (`POST /api/auth/embed-exchange`)

```php
<?php
use FyraOpen\FyraxSdk\EmbedTicketClient;

$client = new EmbedTicketClient(
    getenv('FYRAXBASE_ORIGIN'),
    getenv('FYRA_CLIENT_ID'),
    getenv('FYRA_CLIENT_SECRET')
);

$body = json_decode((string) file_get_contents('php://input'), true) ?: [];
$ticket = trim((string) ($body['ticket'] ?? ''));
if ($ticket === '') {
    http_response_code(401);
    exit(json_encode(['ok' => false, 'code' => 'UNAUTHENTICATED']));
}
$verified = $client->verify($ticket);
// Mint your own HttpOnly; SameSite=None; Secure session cookie from $verified
header('Content-Type: application/json');
echo json_encode(['ok' => true, 'session' => $verified, 'workspaceId' => $verified['workspaceId'] ?? '']);
```

### 3. Fail-Closed Streamable HTTP MCP Server (`$requireAssertion = true` by default)

```php
<?php
use FyraOpen\FyraxSdk\McpServerHandler;

// Fail-closed by default: throws InvalidArgumentException if FYRA_MCP_ASSERTION_SECRET < 16 chars
$mcp = new McpServerHandler(
    serverName: 'erp-php-mcp',
    serverVersion: '1.0.0',
    assertionSecret: (string) getenv('FYRA_MCP_ASSERTION_SECRET')
);

$mcp->registerTool(
    'erp_order_status',
    'Read ERP work order status (read-only)',
    ['type' => 'object', 'properties' => ['orderId' => ['type' => 'string']], 'required' => ['orderId']],
    fn (array $args, array $ctx): array => [
        'orderId'  => $args['orderId'] ?? '',
        'tenantId' => $ctx['assertion']['tenant_id'] ?? '',
        'actorId'  => $ctx['assertion']['actor_id'] ?? '',
        'status'   => 'in_progress',
    ]
);

$response = $mcp->handleRequest((string) file_get_contents('php://input'), getallheaders());
header('Content-Type: application/json');
echo json_encode($response, JSON_UNESCAPED_UNICODE);
```

### 4. Trusted-BFF v2 Signing for FyraHarness Server Mode

```php
<?php
use FyraOpen\FyraxSdk\TrustedBffSigner;

$headers = TrustedBffSigner::signHeaders(
    secret: (string) getenv('HARNESS_TRUSTED_BFF_SECRET'),
    actor: 'usr-alice',
    method: 'POST',
    pathname: '/api/dsh/v1/sessions/sess-1/chat',
    tenant: 'acme',
    keyId: 'k2026-q1',
    signatureVersion: 'v2',
    roles: ['erp:read']
);
```

## Verification

```bash
php tests/verify_php_sdk.php
```
