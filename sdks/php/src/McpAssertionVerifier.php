<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;
use RuntimeException;

/**
 * Verifies and signs short-lived HMAC-SHA256 `X-Fyra-MCP-Assertion` OBO headers
 * emitted by FyraHarness Server Mode (`<base64url(JSON)>.<hex(HMAC-SHA256(secret, base64url))>`).
 */
final class McpAssertionVerifier
{
    public const MIN_SECRET_LEN = 16;
    public const MAX_TOKEN_LEN = 4096;
    public const DEFAULT_CLOCK_SKEW_SEC = 5;

    public static function base64UrlEncode(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    public static function base64UrlDecode(string $encoded): string
    {
        $remainder = strlen($encoded) % 4;
        $padded = $remainder === 0 ? $encoded : $encoded . str_repeat('=', 4 - $remainder);
        $decoded = base64_decode(strtr($padded, '-_', '+/'), true);
        if ($decoded === false) {
            throw new RuntimeException('invalid_token_format: base64url decode failed.');
        }
        return $decoded;
    }

    /**
     * Sign an X-Fyra-MCP-Assertion header token (useful for local tests and gateways).
     *
     * @param array<string, mixed> $claims
     */
    public static function sign(string $secret, array $claims, int $ttlSec = 60, ?int $nowSec = null): string
    {
        $cleanSecret = trim($secret);
        if (strlen($cleanSecret) < self::MIN_SECRET_LEN) {
            throw new InvalidArgumentException('MCP assertion secret must be at least 16 characters.');
        }
        $tenantId = trim((string) ($claims['tenant_id'] ?? ''));
        $actorId = trim((string) ($claims['actor_id'] ?? ''));
        if ($tenantId === '' || $actorId === '') {
            throw new InvalidArgumentException('MCP assertion requires non-empty tenant_id and actor_id.');
        }
        $iat = isset($claims['iat']) && is_int($claims['iat']) && $claims['iat'] > 0
            ? $claims['iat']
            : ($nowSec ?? time());
        $effectiveTtl = max(1, min(300, $ttlSec));
        $exp = isset($claims['exp']) && is_int($claims['exp']) && $claims['exp'] > 0
            ? $claims['exp']
            : ($iat + $effectiveTtl);

        $roles = [];
        if (isset($claims['roles']) && is_array($claims['roles'])) {
            foreach ($claims['roles'] as $role) {
                $cleanRole = trim((string) $role);
                if ($cleanRole !== '' && count($roles) < 16) {
                    $roles[] = $cleanRole;
                }
            }
        }

        $payload = [
            'v' => 1,
            'tenant_id' => $tenantId,
            'actor_id' => $actorId,
            'roles' => $roles,
            'app_id' => trim((string) ($claims['app_id'] ?? '')),
            'session_id' => trim((string) ($claims['session_id'] ?? '')),
            'iat' => $iat,
            'exp' => $exp,
        ];

        $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $payloadB64 = self::base64UrlEncode($json);
        $sigHex = hash_hmac('sha256', $payloadB64, $cleanSecret);
        return $payloadB64 . '.' . $sigHex;
    }

    /**
     * Verify an incoming `X-Fyra-MCP-Assertion` token using constant-time HMAC comparison
     * and expiration / issued-at clock-skew checks.
     *
     * @return array<string, mixed>
     */
    public static function verify(
        string $token,
        string $secret,
        ?int $nowSec = null,
        int $clockSkewSec = self::DEFAULT_CLOCK_SKEW_SEC
    ): array {
        $cleanSecret = trim($secret);
        if (strlen($cleanSecret) < self::MIN_SECRET_LEN) {
            throw new InvalidArgumentException('invalid_secret: MCP assertion secret must be at least 16 characters.');
        }
        $trimmed = trim($token);
        if ($trimmed === '' || strlen($trimmed) > self::MAX_TOKEN_LEN) {
            throw new RuntimeException('invalid_token_format: token is empty or exceeds max length.');
        }

        $parts = explode('.', $trimmed);
        if (count($parts) !== 2) {
            throw new RuntimeException('invalid_token_format: expected <base64url>.<hex>.');
        }
        [$payloadB64, $sigHex] = $parts;
        if (
            !preg_match('/^[A-Za-z0-9_-]+$/', $payloadB64) ||
            !preg_match('/^[0-9a-fA-F]{64}$/', $sigHex)
        ) {
            throw new RuntimeException('invalid_token_format: invalid base64url or hex encoding.');
        }

        $expectedHex = hash_hmac('sha256', $payloadB64, $cleanSecret);
        if (!hash_equals($expectedHex, strtolower($sigHex))) {
            throw new RuntimeException('invalid_signature: X-Fyra-MCP-Assertion HMAC verification failed.');
        }

        $rawJson = self::base64UrlDecode($payloadB64);
        $payload = json_decode($rawJson, true);
        if (!is_array($payload)) {
            throw new RuntimeException('invalid_payload_json: assertion payload is not a JSON object.');
        }

        $version = $payload['v'] ?? null;
        $tenantId = isset($payload['tenant_id']) && is_string($payload['tenant_id']) ? trim($payload['tenant_id']) : '';
        $actorId = isset($payload['actor_id']) && is_string($payload['actor_id']) ? trim($payload['actor_id']) : '';
        $iat = $payload['iat'] ?? null;
        $exp = $payload['exp'] ?? null;

        if ($version !== 1 || $tenantId === '' || $actorId === '' || !is_int($iat) || !is_int($exp)) {
            throw new RuntimeException('invalid_payload_claims: missing required assertion claims.');
        }

        $now = $nowSec ?? time();
        $skew = max(0, $clockSkewSec);
        if ($now > $exp + $skew) {
            throw new RuntimeException('assertion_expired: X-Fyra-MCP-Assertion has expired.');
        }
        if ($iat > $now + $skew) {
            throw new RuntimeException('assertion_not_yet_valid: X-Fyra-MCP-Assertion iat is in the future.');
        }

        $roles = [];
        if (isset($payload['roles']) && is_array($payload['roles'])) {
            foreach ($payload['roles'] as $r) {
                $cleanRole = trim((string) $r);
                if ($cleanRole !== '' && count($roles) < 16) {
                    $roles[] = $cleanRole;
                }
            }
        }

        return [
            'v' => 1,
            'tenant_id' => $tenantId,
            'actor_id' => $actorId,
            'roles' => $roles,
            'app_id' => isset($payload['app_id']) && is_string($payload['app_id']) ? trim($payload['app_id']) : '',
            'session_id' => isset($payload['session_id']) && is_string($payload['session_id']) ? trim($payload['session_id']) : '',
            'iat' => $iat,
            'exp' => $exp,
        ];
    }
}
