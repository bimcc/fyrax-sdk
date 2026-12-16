<?php

declare(strict_types=1);

/**
 * Fail-Closed PHP Embed-Ticket Exchange Endpoint (`/api/fyra/embed-exchange.php`).
 *
 * - Exchanges one-shot 30-second FyraBase embed tickets via `FyraOpen\FyraxSdk\EmbedTicketClient`.
 * - Persists verified user/tenant/workspace identity into a secure PHP session cookie
 *   (`HttpOnly; Secure; SameSite=None` required for cross-site FyraX iframe embedding).
 * - Supports `?action=me` (session restore) and `?action=logout` (host `session.logout` teardown).
 */

require_once __DIR__ . '/../../vendor/autoload.php';

use FyraOpen\FyraxSdk\EmbedTicketClient;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function sendJson(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function startSecureIframeSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_set_cookie_params([
        'lifetime' => 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'None',
    ]);
    session_name('LEGACY_QUALITY_SID');
    session_start();
}

startSecureIframeSession();

$action = strtolower(trim((string) ($_GET['action'] ?? 'exchange')));
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($action === 'me' && $method === 'GET') {
    $session = $_SESSION['fyra_user'] ?? null;
    if (!is_array($session) || empty($session['username'])) {
        sendJson(401, ['authenticated' => false, 'code' => 'unauthenticated']);
    }
    sendJson(200, ['authenticated' => true, 'session' => $session]);
}

if ($action === 'logout' && $method === 'POST') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        setcookie(session_name(), '', [
            'expires' => time() - 3600,
            'path' => '/',
            'secure' => true,
            'httponly' => true,
            'samesite' => 'None',
        ]);
    }
    session_destroy();
    sendJson(200, ['authenticated' => false, 'loggedOut' => true]);
}

if ($method !== 'POST') {
    sendJson(405, ['authenticated' => false, 'code' => 'method_not_allowed']);
}

$fyrabaseUrl = trim((string) getenv('FYRAXBASE_BASE_URL'));
$oidcClientId = trim((string) getenv('FYRA_OIDC_CLIENT_ID'));
$oidcClientSecret = trim((string) getenv('FYRA_OIDC_CLIENT_SECRET'));

if ($fyrabaseUrl === '' || $oidcClientId === '' || $oidcClientSecret === '') {
    sendJson(503, [
        'authenticated' => false,
        'code' => 'embed_exchange_unconfigured',
        'message' => 'FYRAXBASE_BASE_URL, FYRA_OIDC_CLIENT_ID, and FYRA_OIDC_CLIENT_SECRET must be set.',
    ]);
}

$rawBody = file_get_contents('php://input');
$input = is_string($rawBody) && $rawBody !== '' ? json_decode($rawBody, true) : null;
$ticket = is_array($input) && is_string($input['ticket'] ?? null) ? trim($input['ticket']) : '';

if ($ticket === '') {
    sendJson(400, ['authenticated' => false, 'code' => 'missing_ticket']);
}

try {
    $client = new EmbedTicketClient($fyrabaseUrl, $oidcClientId, $oidcClientSecret);
    $verified = $client->verify($ticket);

    if (($verified['active'] ?? false) !== true || empty($verified['username'])) {
        sendJson(401, ['authenticated' => false, 'code' => 'invalid_embed_ticket']);
    }

    // Rotate PHP session ID on authentication to prevent session fixation.
    session_regenerate_id(true);

    $normalizedSession = [
        'userId' => (string) ($verified['sub'] ?? ''),
        'username' => (string) $verified['username'],
        'displayName' => (string) ($verified['displayName'] ?? $verified['username']),
        'tenantId' => (string) ($verified['tenantId'] ?? 'default'),
        'tenantCode' => (string) ($verified['tenantCode'] ?? ''),
        'workspaceId' => (string) ($verified['workspaceId'] ?? ($input['workspaceId'] ?? '')),
        'roles' => is_array($verified['roles'] ?? null) ? array_values($verified['roles']) : [],
        'authenticatedAt' => gmdate('c'),
    ];
    $_SESSION['fyra_user'] = $normalizedSession;

    sendJson(200, [
        'authenticated' => true,
        'session' => $normalizedSession,
    ]);
} catch (\Throwable $e) {
    // Fail-closed: never issue a fallback or anonymous session on verification failure.
    sendJson(401, [
        'authenticated' => false,
        'code' => 'embed_ticket_verify_failed',
        'message' => $e->getMessage(),
    ]);
}
