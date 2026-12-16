<?php

declare(strict_types=1);

/**
 * Fail-Closed PHP Trusted-BFF HMAC v2 Proxy (`/api/harness-bff-proxy.php/api/dsh/v1/...`).
 *
 * - Authenticates the caller via the existing PHP session cookie (NEVER trusts browser identity headers).
 * - Signs `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 v2 headers (`X-Fyra-Actor`, `X-Fyra-Tenant`,
 *   `X-Fyra-Roles`, `X-Fyra-Timestamp`, `X-Fyra-Signature`, `X-Fyra-Signature-Version: v2`) via
 *   `FyraOpen\FyraxSdk\TrustedBffSigner`.
 * - Enriches chat/run requests with server-authoritative `scope_context` and streams SSE chunks
 *   back to `@fyraopen/ai-chat-vue@2.6.0` without buffering.
 */

require_once __DIR__ . '/../../vendor/autoload.php';

use FyraOpen\FyraxSdk\TrustedBffSigner;

function sendProxyError(int $status, string $code, string $message): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['ok' => false, 'code' => $code, 'message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_name('LEGACY_QUALITY_SID');
    session_start();
}

// 1. Fail-closed host authentication: reject anonymous callers with HTTP 401.
$user = $_SESSION['fyra_user'] ?? null;
if (!is_array($user) || empty($user['username'])) {
    sendProxyError(401, 'unauthenticated', 'Valid legacy PHP session is required.');
}

$hmacSecret = trim((string) getenv('HARNESS_BFF_HMAC_SECRET'));
if (strlen($hmacSecret) < 16) {
    sendProxyError(503, 'bff_secret_missing', 'HARNESS_BFF_HMAC_SECRET (>= 16 chars) is not configured.');
}

$upstreamBase = rtrim(trim((string) (getenv('HARNESS_UPSTREAM_URL') ?: 'http://127.0.0.1:8451')), '/');
$keyId = trim((string) getenv('HARNESS_BFF_KEY_ID'));

// 2. Validate proxied path strictly under `/api/dsh/v1/`.
$pathInfo = (string) ($_SERVER['PATH_INFO'] ?? '');
if ($pathInfo === '' || !str_starts_with($pathInfo, '/api/dsh/v1/')) {
    sendProxyError(400, 'invalid_harness_path', 'Proxied path must start with /api/dsh/v1/.');
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$allowedMethods = ['GET', 'POST', 'PATCH', 'DELETE'];
if (!in_array($method, $allowedMethods, true)) {
    sendProxyError(405, 'method_not_allowed', 'Unsupported HTTP method.');
}

$rawBody = in_array($method, ['POST', 'PATCH'], true) ? (string) file_get_contents('php://input') : '';
$outgoingBody = $rawBody;

// 3. Enforce server-authoritative scope_context on chat/run calls so browsers cannot spoof tenant/workspace.
if ($rawBody !== '' && (str_ends_with($pathInfo, '/chat') || $pathInfo === '/api/dsh/v1/runs')) {
    $decoded = json_decode($rawBody, true);
    if (!is_array($decoded)) {
        sendProxyError(400, 'invalid_json', 'Request body must be valid JSON.');
    }
    $clientScope = isset($decoded['scope_context']) && is_array($decoded['scope_context'])
        ? $decoded['scope_context']
        : [];
    $decoded['scope_context'] = array_merge($clientScope, [
        'tenant_id' => (string) ($user['tenantId'] ?? 'default'),
        'workspace_id' => (string) ($user['workspaceId'] ?? ''),
        'actor' => (string) $user['username'],
    ]);
    $outgoingBody = json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

$actor = (string) $user['username'];
$tenant = (string) ($user['tenantId'] ?? 'default');
$roles = is_array($user['roles'] ?? null) ? $user['roles'] : ['quality:read'];

$signedHeaders = TrustedBffSigner::signHeaders(
    secret: $hmacSecret,
    actor: $actor,
    method: $method,
    pathname: $pathInfo,
    tenant: $tenant,
    keyId: $keyId !== '' ? $keyId : null,
    signatureVersion: TrustedBffSigner::VERSION_V2,
    roles: $roles
);

$queryString = (string) ($_SERVER['QUERY_STRING'] ?? '');
$upstreamUrl = $upstreamBase . $pathInfo . ($queryString !== '' ? '?' . $queryString : '');

$curlHeaders = [
    'Accept: ' . ((string) ($_SERVER['HTTP_ACCEPT'] ?? 'text/event-stream, application/json')),
    'X-Fyra-App-Id: legacy-quality-php',
];
if (!empty($user['workspaceId'])) {
    $curlHeaders[] = 'X-Fyra-Workspace-Id: ' . $user['workspaceId'];
    $curlHeaders[] = 'X-Workspace-Id: ' . $user['workspaceId'];
}
if ($outgoingBody !== '') {
    $curlHeaders[] = 'Content-Type: application/json';
}
foreach ($signedHeaders as $headerName => $headerVal) {
    $curlHeaders[] = "{$headerName}: {$headerVal}";
}

if (!function_exists('curl_init')) {
    sendProxyError(500, 'curl_required', 'PHP cURL extension is required for SSE streaming proxy.');
}

// Disable output buffering for real-time `rafter.dsh.sse.v1` streaming.
while (ob_get_level() > 0) {
    ob_end_flush();
}
header('Cache-Control: no-cache, no-transform');
header('X-Accel-Buffering: no');

$ch = curl_init($upstreamUrl);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_HTTPHEADER => $curlHeaders,
    CURLOPT_RETURNTRANSFER => false,
    CURLOPT_TIMEOUT => 300,
    CURLOPT_HEADERFUNCTION => static function ($curl, string $headerLine): int {
        $len = strlen($headerLine);
        $trimmed = trim($headerLine);
        if (str_starts_with(strtoupper($trimmed), 'HTTP/')) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $trimmed, $m)) {
                http_response_code((int) $m[1]);
            }
        } elseif (stripos($trimmed, 'Content-Type:') === 0) {
            header($trimmed);
        }
        return $len;
    },
    CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk): int {
        echo $chunk;
        flush();
        return strlen($chunk);
    },
]);

if ($outgoingBody !== '') {
    curl_setopt($ch, CURLOPT_POSTFIELDS, $outgoingBody);
}

$ok = curl_exec($ch);
if ($ok === false) {
    $err = curl_error($ch);
    curl_close($ch);
    if (!headers_sent()) {
        sendProxyError(502, 'harness_upstream_unreachable', "Failed to reach FyraHarness Server Mode: {$err}");
    }
    exit;
}

curl_close($ch);
