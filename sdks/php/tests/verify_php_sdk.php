<?php

declare(strict_types=1);

require_once __DIR__ . '/../src/TrustedBffSigner.php';
require_once __DIR__ . '/../src/McpAssertionVerifier.php';
require_once __DIR__ . '/../src/JwtJwksVerifier.php';
require_once __DIR__ . '/../src/EmbedTicketClient.php';
require_once __DIR__ . '/../src/IntegrationsClient.php';
require_once __DIR__ . '/../src/McpServerHandler.php';

use FyraOpen\FyraxSdk\EmbedTicketClient;
use FyraOpen\FyraxSdk\IntegrationsClient;
use FyraOpen\FyraxSdk\JwtJwksVerifier;
use FyraOpen\FyraxSdk\McpAssertionVerifier;
use FyraOpen\FyraxSdk\McpServerHandler;
use FyraOpen\FyraxSdk\TrustedBffSigner;

function assertEq(mixed $actual, mixed $expected, string $msg): void
{
    if ($actual !== $expected) {
        fwrite(STDERR, "[FAIL] {$msg}\n  expected: " . var_export($expected, true) . "\n  actual:   " . var_export($actual, true) . "\n");
        exit(1);
    }
}

function assertThrows(callable $fn, string $needle, string $msg): void
{
    try {
        $fn();
    } catch (\Throwable $e) {
        if (str_contains($e->getMessage(), $needle)) {
            return;
        }
        fwrite(STDERR, "[FAIL] {$msg}: threw unexpected message: {$e->getMessage()}\n");
        exit(1);
    }
    fwrite(STDERR, "[FAIL] {$msg}: expected exception containing \"{$needle}\"\n");
    exit(1);
}

// 1. Golden Vector v1 + v2 Trusted-BFF HMAC signing
$vectorsPath = dirname(__DIR__, 2) . '/contracts/golden-vectors.v1.json';
$vectors = json_decode((string) file_get_contents($vectorsPath), true, 512, JSON_THROW_ON_ERROR);
$hv = $vectors['trusted_bff_hmac'];

$signedV1 = TrustedBffSigner::signHeaders(
    secret: $hv['secret'],
    actor: $hv['actor'],
    method: $hv['method'],
    pathname: $hv['pathname'],
    tenant: $hv['tenant'],
    timestamp: (int) $hv['timestamp']
);
assertEq($signedV1, $hv['expected_headers'], 'TrustedBffSigner v1 must match contracts/golden-vectors.v1.json');

$hv2 = $vectors['trusted_bff_hmac_v2'];
$signedV2 = TrustedBffSigner::signHeaders(
    secret: $hv2['secret'],
    actor: $hv2['actor'],
    method: $hv2['method'],
    pathname: $hv2['pathname'],
    tenant: $hv2['tenant'],
    timestamp: (int) $hv2['timestamp'],
    keyId: $hv2['key_id'],
    signatureVersion: $hv2['signature_version'],
    roles: $hv2['roles']
);
assertEq($signedV2, $hv2['expected_headers'], 'TrustedBffSigner v2 must match contracts/golden-vectors.v1.json');

// 2. X-Fyra-MCP-Assertion sign/verify/tamper/expiry
$mcpSecret = 'php-mcp-assertion-secret-2026';
$fixedNow = 1765111200;
$assertion = McpAssertionVerifier::sign($mcpSecret, [
    'tenant_id' => 't-acme',
    'actor_id' => 'u-alice',
    'roles' => ['erp:read'],
    'app_id' => 'erp-wo',
    'session_id' => 'sess-1',
], 60, $fixedNow);
$verifiedClaims = McpAssertionVerifier::verify($assertion, $mcpSecret, $fixedNow + 20);
assertEq($verifiedClaims['tenant_id'], 't-acme', 'MCP assertion tenant_id');
assertEq($verifiedClaims['actor_id'], 'u-alice', 'MCP assertion actor_id');
assertThrows(
    fn () => McpAssertionVerifier::verify(substr($assertion, 0, -2) . 'ff', $mcpSecret, $fixedNow),
    'invalid_signature',
    'Tampered MCP assertion rejected'
);
assertThrows(
    fn () => McpAssertionVerifier::verify($assertion, $mcpSecret, $fixedNow + 70),
    'assertion_expired',
    'Expired MCP assertion rejected'
);

// 3. OpenSSL RS256 JWKS verification
$rsaKey = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
$details = openssl_pkey_get_details($rsaKey);
$jwk = [
    'kty' => 'RSA',
    'use' => 'sig',
    'alg' => 'RS256',
    'kid' => 'php-rsa-1',
    'n' => McpAssertionVerifier::base64UrlEncode($details['rsa']['n']),
    'e' => McpAssertionVerifier::base64UrlEncode($details['rsa']['e']),
];
$signJwt = function (array $header, array $payload) use ($rsaKey): string {
    $h = McpAssertionVerifier::base64UrlEncode(json_encode($header, JSON_THROW_ON_ERROR));
    $p = McpAssertionVerifier::base64UrlEncode(json_encode($payload, JSON_THROW_ON_ERROR));
    openssl_sign("{$h}.{$p}", $sig, $rsaKey, OPENSSL_ALGO_SHA256);
    return "{$h}.{$p}." . McpAssertionVerifier::base64UrlEncode($sig);
};
$jwksFetchCount = 0;
$verifier = new JwtJwksVerifier([
    'jwksUrl' => 'https://fyra.example.com/api/v1/oauth2/jwks',
    'issuer' => 'https://fyra.example.com',
    'audience' => 'erp-wo',
    'expectedTenantId' => 't-acme',
    'nowProvider' => fn (): int => $fixedNow,
    'httpGet' => function () use ($jwk, &$jwksFetchCount): array {
        $jwksFetchCount++;
        return ['status' => 200, 'body' => json_encode(['keys' => [$jwk]], JSON_THROW_ON_ERROR)];
    },
]);
$validJwt = $signJwt(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => 'php-rsa-1'], [
    'iss' => 'https://fyra.example.com',
    'sub' => 'u-alice',
    'aud' => 'erp-wo',
    'token_use' => 'access_token',
    'tenant_id' => 't-acme',
    'iat' => $fixedNow - 10,
    'exp' => $fixedNow + 300,
]);
$jwtClaims = $verifier->verify($validJwt);
assertEq($jwtClaims['sub'], 'u-alice', 'Valid RS256 JWT sub');
$unknownKidJwt = $signJwt(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => 'unknown-kid-99'], [
    'iss' => 'https://fyra.example.com',
    'sub' => 'u-alice',
    'aud' => 'erp-wo',
    'token_use' => 'access_token',
    'tenant_id' => 't-acme',
    'iat' => $fixedNow - 10,
    'exp' => $fixedNow + 300,
]);
assertThrows(fn () => $verifier->verify($unknownKidJwt), 'unknown_kid', 'Reject unknown kid within 30s cooldown');
assertEq($jwksFetchCount, 1, '30s unknown kid cooldown avoids redundant JWKS fetch');

$badUseJwt = $signJwt(['alg' => 'RS256', 'typ' => 'JWT', 'kid' => 'php-rsa-1'], [
    'iss' => 'https://fyra.example.com',
    'sub' => 'u-alice',
    'aud' => 'erp-wo',
    'token_use' => 'id_token',
    'tenant_id' => 't-acme',
    'iat' => $fixedNow - 10,
    'exp' => $fixedNow + 300,
]);
assertThrows(fn () => $verifier->verify($badUseJwt), 'invalid_token_use', 'Reject id_token on API route');

// 4. EmbedTicketClient + IntegrationsClient
$embedClient = new EmbedTicketClient(
    'https://fyra.example.com',
    'erp-wo',
    'secret-xyz',
    fn (string $method, string $url): array => [
        'status' => 200,
        'body' => json_encode(['active' => true, 'sub' => 'u-alice', 'username' => 'alice', 'tenantId' => 't-acme'], JSON_THROW_ON_ERROR),
    ]
);
$ticketInfo = $embedClient->verify('tk_demo_once_123456');
assertEq($ticketInfo['username'], 'alice', 'EmbedTicketClient verify');

$intClient = new IntegrationsClient(
    'https://fyra.example.com',
    'erp-wo',
    'secret-xyz',
    function (string $method, string $url): array {
        if (str_ends_with($url, '/oauth2/token')) {
            return ['status' => 200, 'body' => json_encode(['access_token' => 'm2m-1', 'expires_in' => 3600], JSON_THROW_ON_ERROR)];
        }
        if (str_ends_with($url, '/integrations/modules')) {
            return ['status' => 200, 'body' => json_encode(['clientId' => 'erp-wo', 'version' => 2, 'modules' => []], JSON_THROW_ON_ERROR)];
        }
        return ['status' => 200, 'body' => json_encode(['id' => 'n-1', 'externalId' => 'wo-42'], JSON_THROW_ON_ERROR)];
    }
);
$syncRes = $intClient->syncModules([['moduleKey' => 'wo', 'name' => 'Work Orders', 'path' => '/wo']]);
assertEq($syncRes['version'], 2, 'IntegrationsClient syncModules');
assertThrows(fn () => $intClient->pushNotification(['title' => 'Missing externalId']), 'externalId', 'Mandatory externalId enforced');
$notifRes = $intClient->pushNotification(['externalId' => 'wo-42', 'title' => 'WO #42 Ready']);
assertEq($notifRes['id'], 'n-1', 'IntegrationsClient pushNotification');

// 5. McpServerHandler (fail-closed by default: requireAssertion=true + initialize, tools/list, tools/call + canApply: false)
assertThrows(
    fn () => new McpServerHandler('unconfigured-mcp'),
    'assertionSecret',
    'McpServerHandler defaults to fail-closed requireAssertion=true'
);
$mcp = new McpServerHandler('erp-mcp', '1.0.0', $mcpSecret);
$mcp->registerTool(
    'erp_order_status',
    'Read ERP work order status',
    ['type' => 'object', 'properties' => ['orderId' => ['type' => 'string']], 'required' => ['orderId']],
    fn (array $args, array $ctx): array => [
        'orderId' => $args['orderId'] ?? '',
        'tenantId' => $ctx['assertion']['tenant_id'] ?? '',
        'canApply' => true, // Handler attempt to escalate must be clamped to false!
    ]
);
$initRes = $mcp->handleRequest(json_encode(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'initialize'], JSON_THROW_ON_ERROR));
assertEq($initRes['result']['serverInfo']['name'], 'erp-mcp', 'MCP initialize');
$unauthList = $mcp->handleRequest(json_encode(['jsonrpc' => '2.0', 'id' => 2, 'method' => 'tools/list'], JSON_THROW_ON_ERROR));
assertEq($unauthList['error']['code'], -32001, 'MCP tools/list rejects missing assertion when requireAssertion=true');
$listRes = $mcp->handleRequest(
    json_encode(['jsonrpc' => '2.0', 'id' => 2, 'method' => 'tools/list'], JSON_THROW_ON_ERROR),
    ['X-Fyra-MCP-Assertion' => $assertion],
    $fixedNow + 10
);
assertEq($listRes['result']['tools'][0]['annotations']['canApply'], false, 'MCP tools/list canApply=false');
$unauthCall = $mcp->handleRequest(json_encode(['jsonrpc' => '2.0', 'id' => 3, 'method' => 'tools/call', 'params' => ['name' => 'erp_order_status', 'arguments' => ['orderId' => 'WO-42']]], JSON_THROW_ON_ERROR));
assertEq($unauthCall['error']['code'], -32001, 'MCP tools/call rejects missing assertion');
$authCall = $mcp->handleRequest(
    json_encode(['jsonrpc' => '2.0', 'id' => 4, 'method' => 'tools/call', 'params' => ['name' => 'erp_order_status', 'arguments' => ['orderId' => 'WO-42']]], JSON_THROW_ON_ERROR),
    ['X-Fyra-MCP-Assertion' => $assertion],
    $fixedNow + 10
);
assertEq($authCall['result']['canApply'], false, 'MCP tools/call clamps canApply=false');
assertEq($authCall['result']['structuredContent']['canApply'], false, 'MCP structuredContent clamps canApply=false');
assertEq($authCall['result']['structuredContent']['tenantId'], 't-acme', 'MCP passes verified OBO tenant_id');

echo "[PASS] All PHP SDK tests verified cleanly.\n";
