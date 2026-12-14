<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;
use RuntimeException;

/**
 * Zero-dependency OpenSSL RS256 JWKS verifier for FyraBase OIDC access tokens.
 *
 * Security invariants:
 * - Strictly enforces `alg === 'RS256'` (blocks `none` and symmetric confusion attacks).
 * - Strictly enforces `token_use === 'access_token'` by default (rejects `id_token` on API routes).
 * - Verifies `aud`, `iss`, `exp`, `nbf`, `iat` (with bounded skew), and optional `tenant_id` isolation.
 */
final class JwtJwksVerifier
{
    private string $jwksUrl;
    private ?string $issuer;
    private ?string $audience;
    private ?string $expectedTenantId;
    private int $clockSkewSec;
    private int $cacheTtlSec;
    private int $unknownKidCooldownSec;
    /** @var array<int, string> */
    private array $allowedTokenUses;
    /** @var callable|null */
    private $httpGet;
    /** @var callable */
    private $nowProvider;

    /** @var array<string, string> kid => PEM public key */
    private array $keyCache = [];
    private int $cacheFetchedAt = 0;
    private int $lastRefreshAttemptAt = 0;

    /**
     * @param array{
     *   jwksUrl: string,
     *   issuer?: string|null,
     *   audience?: string|null,
     *   expectedTenantId?: string|null,
     *   allowedTokenUses?: array<int, string>,
     *   clockSkewSec?: int,
     *   cacheTtlSec?: int,
     *   unknownKidCooldownSec?: int,
     *   httpGet?: callable(string): array{status: int, body: string},
     *   nowProvider?: callable(): int
     * } $options
     */
    public function __construct(array $options)
    {
        $jwksUrl = trim((string) ($options['jwksUrl'] ?? ''));
        if ($jwksUrl === '' || !preg_match('#^https?://#i', $jwksUrl)) {
            throw new InvalidArgumentException('JwtJwksVerifier requires a valid http(s) jwksUrl.');
        }
        $this->jwksUrl = $jwksUrl;
        $this->issuer = isset($options['issuer']) && trim((string) $options['issuer']) !== ''
            ? rtrim(trim((string) $options['issuer']), '/')
            : null;
        $this->audience = isset($options['audience']) && trim((string) $options['audience']) !== ''
            ? trim((string) $options['audience'])
            : null;
        $this->expectedTenantId = isset($options['expectedTenantId']) && trim((string) $options['expectedTenantId']) !== ''
            ? trim((string) $options['expectedTenantId'])
            : null;
        $this->allowedTokenUses = isset($options['allowedTokenUses']) && is_array($options['allowedTokenUses'])
            ? array_values($options['allowedTokenUses'])
            : ['access_token'];
        $this->clockSkewSec = max(0, (int) ($options['clockSkewSec'] ?? 30));
        $this->cacheTtlSec = max(1, (int) ($options['cacheTtlSec'] ?? 300));
        $this->unknownKidCooldownSec = max(0, (int) ($options['unknownKidCooldownSec'] ?? 30));
        $this->httpGet = $options['httpGet'] ?? null;
        $this->nowProvider = $options['nowProvider'] ?? static fn (): int => time();
    }

    /**
     * Verify a raw RS256 JWT string and return decoded claims.
     *
     * @return array<string, mixed>
     */
    public function verify(string $rawToken, ?string $tenantIdOverride = null): array
    {
        $trimmed = trim($rawToken);
        $parts = explode('.', $trimmed);
        if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '' || $parts[2] === '') {
            throw new RuntimeException('invalid_token: JWT must have three base64url segments.');
        }
        [$headerB64, $payloadB64, $sigB64] = $parts;

        $header = json_decode(McpAssertionVerifier::base64UrlDecode($headerB64), true);
        if (!is_array($header)) {
            throw new RuntimeException('invalid_token: malformed JWT header.');
        }
        if (($header['alg'] ?? '') !== 'RS256') {
            throw new RuntimeException('invalid_algorithm: only RS256 is accepted.');
        }
        $kid = isset($header['kid']) && is_string($header['kid']) ? trim($header['kid']) : '';
        if ($kid === '') {
            throw new RuntimeException('unknown_kid: JWT header missing kid.');
        }

        $pem = $this->resolvePublicKeyPem($kid);
        $sigBytes = McpAssertionVerifier::base64UrlDecode($sigB64);
        $verified = openssl_verify($headerB64 . '.' . $payloadB64, $sigBytes, $pem, OPENSSL_ALGO_SHA256);
        if ($verified !== 1) {
            throw new RuntimeException('invalid_signature: RSA RS256 signature verification failed.');
        }

        $claims = json_decode(McpAssertionVerifier::base64UrlDecode($payloadB64), true);
        if (!is_array($claims)) {
            throw new RuntimeException('invalid_token: malformed JWT payload.');
        }

        $now = (int) ($this->nowProvider)();
        $exp = $claims['exp'] ?? null;
        if (!is_int($exp) || $exp <= 0 || ($now - $this->clockSkewSec) >= $exp) {
            throw new RuntimeException('token_expired: JWT exp claim is missing or expired.');
        }
        if (isset($claims['nbf']) && is_int($claims['nbf']) && ($now + $this->clockSkewSec) < $claims['nbf']) {
            throw new RuntimeException('token_not_yet_valid: JWT nbf claim is in the future.');
        }
        if (isset($claims['iat']) && is_int($claims['iat']) && $claims['iat'] > ($now + $this->clockSkewSec)) {
            throw new RuntimeException('token_not_yet_valid: JWT iat claim is in the future.');
        }

        $tokenUse = isset($claims['token_use']) && is_string($claims['token_use']) ? trim($claims['token_use']) : '';
        if (count($this->allowedTokenUses) > 0 && !in_array($tokenUse, $this->allowedTokenUses, true)) {
            throw new RuntimeException("invalid_token_use: token_use \"{$tokenUse}\" is not permitted.");
        }

        if ($this->issuer !== null) {
            $iss = isset($claims['iss']) && is_string($claims['iss']) ? rtrim(trim($claims['iss']), '/') : '';
            if ($iss !== $this->issuer) {
                throw new RuntimeException('invalid_issuer: JWT iss mismatch.');
            }
        }

        if ($this->audience !== null) {
            $aud = $claims['aud'] ?? null;
            $audMatched = is_string($aud)
                ? $aud === $this->audience
                : (is_array($aud) && in_array($this->audience, $aud, true));
            if (!$audMatched) {
                throw new RuntimeException('invalid_audience: JWT aud mismatch.');
            }
        }

        $requiredTenant = $tenantIdOverride !== null && trim($tenantIdOverride) !== ''
            ? trim($tenantIdOverride)
            : $this->expectedTenantId;
        if ($requiredTenant !== null) {
            $claimTenant = isset($claims['tenant_id']) && is_string($claims['tenant_id']) ? trim($claims['tenant_id']) : '';
            if ($claimTenant !== $requiredTenant) {
                throw new RuntimeException('tenant_mismatch: JWT tenant_id does not match expected tenant.');
            }
        }

        $sub = isset($claims['sub']) && is_string($claims['sub']) ? trim($claims['sub']) : '';
        if ($sub === '') {
            throw new RuntimeException('invalid_token: JWT sub claim is required.');
        }

        return $claims;
    }

    /**
     * Convert an RSA JWK (`n`, `e` base64url strings) into a PEM-encoded SubjectPublicKeyInfo key.
     *
     * @param array<string, mixed> $jwk
     */
    public static function rsaJwkToPem(array $jwk): string
    {
        if (($jwk['kty'] ?? '') !== 'RSA' || empty($jwk['n']) || empty($jwk['e'])) {
            throw new InvalidArgumentException('JWK must have kty=RSA with non-empty n and e.');
        }
        $nBytes = McpAssertionVerifier::base64UrlDecode((string) $jwk['n']);
        $eBytes = McpAssertionVerifier::base64UrlDecode((string) $jwk['e']);

        $modulus = self::asn1Integer($nBytes);
        $exponent = self::asn1Integer($eBytes);
        $rsaPublicKey = self::asn1Sequence($modulus . $exponent);

        // rsaEncryption OID 1.2.840.113549.1.1.1 + NULL
        $algorithmIdentifier = self::asn1Sequence(
            "\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00"
        );
        $bitString = "\x03" . self::asn1Length(strlen($rsaPublicKey) + 1) . "\x00" . $rsaPublicKey;
        $spki = self::asn1Sequence($algorithmIdentifier . $bitString);

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($spki), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    private function resolvePublicKeyPem(string $kid): string
    {
        $now = (int) ($this->nowProvider)();
        $fresh = count($this->keyCache) > 0 && ($now - $this->cacheFetchedAt) < $this->cacheTtlSec;
        if ($fresh && isset($this->keyCache[$kid])) {
            return $this->keyCache[$kid];
        }

        // Enforce cooldown on unknown kid to prevent JWKS refresh amplification / DoS
        if (
            $fresh &&
            $this->lastRefreshAttemptAt > 0 &&
            ($now - $this->lastRefreshAttemptAt) < $this->unknownKidCooldownSec
        ) {
            throw new RuntimeException("unknown_kid: key \"{$kid}\" not found in JWKS (refresh cooldown active).");
        }

        $this->lastRefreshAttemptAt = $now;
        $this->refreshJwks();
        if (!isset($this->keyCache[$kid])) {
            throw new RuntimeException("unknown_kid: key \"{$kid}\" not found in JWKS.");
        }
        return $this->keyCache[$kid];
    }

    private function refreshJwks(): void
    {
        $res = $this->httpGet !== null
            ? ($this->httpGet)($this->jwksUrl)
            : $this->defaultHttpGet($this->jwksUrl);
        if (($res['status'] ?? 0) !== 200) {
            throw new RuntimeException('jwks_fetch_failed: HTTP ' . (int) ($res['status'] ?? 0));
        }
        $decoded = json_decode((string) ($res['body'] ?? ''), true);
        if (!is_array($decoded) || !isset($decoded['keys']) || !is_array($decoded['keys'])) {
            throw new RuntimeException('jwks_invalid: response missing keys array.');
        }
        $next = [];
        foreach ($decoded['keys'] as $jwk) {
            if (!is_array($jwk)) {
                continue;
            }
            $kid = isset($jwk['kid']) && is_string($jwk['kid']) ? trim($jwk['kid']) : '';
            if ($kid === '' || ($jwk['kty'] ?? '') !== 'RSA') {
                continue;
            }
            if (isset($jwk['alg']) && $jwk['alg'] !== '' && $jwk['alg'] !== 'RS256') {
                continue;
            }
            try {
                $next[$kid] = self::rsaJwkToPem($jwk);
            } catch (\Throwable) {
                // Skip malformed keys
            }
        }
        $this->keyCache = $next;
        $this->cacheFetchedAt = (int) ($this->nowProvider)();
    }

    /**
     * @return array{status: int, body: string}
     */
    private function defaultHttpGet(string $url): array
    {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'header' => "Accept: application/json\r\nUser-Agent: fyraopen-php-sdk/1.0\r\n",
                'timeout' => 10,
                'ignore_errors' => true,
            ],
        ]);
        $body = @file_get_contents($url, false, $ctx);
        $status = 0;
        if (isset($http_response_header) && is_array($http_response_header) && isset($http_response_header[0])) {
            if (preg_match('#HTTP/\S+\s+(\d{3})#', $http_response_header[0], $m)) {
                $status = (int) $m[1];
            }
        }
        return ['status' => $status, 'body' => is_string($body) ? $body : ''];
    }

    private static function asn1Length(int $length): string
    {
        if ($length <= 0x7F) {
            return chr($length);
        }
        $temp = ltrim(pack('N', $length), "\x00");
        return chr(0x80 | strlen($temp)) . $temp;
    }

    private static function asn1Integer(string $bytes): string
    {
        $trimmed = ltrim($bytes, "\x00");
        if ($trimmed === '') {
            $trimmed = "\x00";
        }
        if ((ord($trimmed[0]) & 0x80) !== 0) {
            $trimmed = "\x00" . $trimmed;
        }
        return "\x02" . self::asn1Length(strlen($trimmed)) . $trimmed;
    }

    private static function asn1Sequence(string $content): string
    {
        return "\x30" . self::asn1Length(strlen($content)) . $content;
    }
}
