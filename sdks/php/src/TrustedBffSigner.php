<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;

/**
 * Signs server-to-server HARNESS_AUTH_MODE=trusted-bff HMAC-SHA256 headers
 * matching contracts/golden-vectors.v1.json (v1) and ADR-014 v2 signed roles + key rotation.
 *
 * Security invariant: keep the shared HMAC secret strictly on the server; never expose it to browsers.
 */
final class TrustedBffSigner
{
    public const VERSION_V1 = 'v1';
    public const VERSION_V2 = 'v2';
    public const MAX_ROLES = 16;
    private const SAFE_ROLE_REGEX = '/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/';

    /**
     * Filter role names against ^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$, deduplicate,
     * cap at 16, lexicographically sort, and join with commas.
     *
     * @param array<int, string>|string|null $roles
     */
    public static function normalizeRoles(array|string|null $roles): string
    {
        if ($roles === null) {
            return '';
        }
        $rawList = is_string($roles) ? explode(',', $roles) : $roles;
        $unique = [];
        $seen = [];
        foreach ($rawList as $entry) {
            foreach (explode(',', (string) $entry) as $part) {
                if (count($unique) >= self::MAX_ROLES) {
                    break 2;
                }
                $clean = trim($part);
                if ($clean === '' || !preg_match(self::SAFE_ROLE_REGEX, $clean) || isset($seen[$clean])) {
                    continue;
                }
                $seen[$clean] = true;
                $unique[] = $clean;
            }
        }
        sort($unique, SORT_STRING);
        return implode(',', $unique);
    }

    /**
     * Build the deterministic canonical string for v1 or v2 Trusted-BFF signing.
     *
     * @param array<int, string>|string|null $roles
     * @return array{canonical: string, actor: string, tenant: string, method: string, pathname: string, timestamp: string, signatureVersion: string, normalizedRoles: string}
     */
    public static function buildCanonicalPayload(
        string $actor,
        string $method,
        string $pathname,
        string $tenant = 'default',
        ?int $timestamp = null,
        string $signatureVersion = self::VERSION_V1,
        array|string|null $roles = null
    ): array {
        $cleanActor = trim($actor);
        if ($cleanActor === '') {
            throw new InvalidArgumentException('TrustedBffSigner requires a non-empty actor.');
        }
        $cleanTenant = trim($tenant);
        if ($cleanTenant === '') {
            $cleanTenant = 'default';
        }
        $cleanMethod = strtoupper(trim($method));
        if ($cleanMethod === '') {
            $cleanMethod = 'GET';
        }

        $cleanPath = trim($pathname);
        $qPos = strpos($cleanPath, '?');
        if ($qPos !== false) {
            $cleanPath = substr($cleanPath, 0, $qPos);
        }
        $hPos = strpos($cleanPath, '#');
        if ($hPos !== false) {
            $cleanPath = substr($cleanPath, 0, $hPos);
        }
        $cleanPath = trim($cleanPath);
        if ($cleanPath === '') {
            $cleanPath = '/';
        } else {
            if ($cleanPath[0] !== '/') {
                $cleanPath = '/' . $cleanPath;
            }
            $cleanPath = rtrim($cleanPath, '/');
            if ($cleanPath === '') {
                $cleanPath = '/';
            }
        }

        $ts = ($timestamp !== null && $timestamp > 0) ? $timestamp : time();
        $tsStr = (string) $ts;

        $ver = strtolower(trim($signatureVersion));
        if ($ver === '') {
            $ver = self::VERSION_V1;
        }
        if ($ver !== self::VERSION_V1 && $ver !== self::VERSION_V2) {
            throw new InvalidArgumentException("Unsupported signatureVersion \"{$signatureVersion}\"; expected v1 or v2.");
        }

        $normalizedRoles = self::normalizeRoles($roles);
        $canonical = $ver === self::VERSION_V2
            ? "{$tsStr}.{$cleanTenant}.{$cleanActor}.{$normalizedRoles}.{$cleanMethod}.{$cleanPath}"
            : "{$tsStr}.{$cleanTenant}.{$cleanActor}.{$cleanMethod}.{$cleanPath}";

        return [
            'canonical' => $canonical,
            'actor' => $cleanActor,
            'tenant' => $cleanTenant,
            'method' => $cleanMethod,
            'pathname' => $cleanPath,
            'timestamp' => $tsStr,
            'signatureVersion' => $ver,
            'normalizedRoles' => $normalizedRoles,
        ];
    }

    /**
     * Sign Trusted-BFF HTTP headers for proxying to FyraHarness Server Mode.
     *
     * @param array<int, string>|string|null $roles
     * @return array<string, string>
     */
    public static function signHeaders(
        string $secret,
        string $actor,
        string $method,
        string $pathname,
        string $tenant = 'default',
        ?int $timestamp = null,
        ?string $keyId = null,
        string $signatureVersion = self::VERSION_V1,
        array|string|null $roles = null
    ): array {
        if ($secret === '') {
            throw new InvalidArgumentException('TrustedBffSigner requires a non-empty secret.');
        }

        $built = self::buildCanonicalPayload(
            actor: $actor,
            method: $method,
            pathname: $pathname,
            tenant: $tenant,
            timestamp: $timestamp,
            signatureVersion: $signatureVersion,
            roles: $roles
        );

        $digest = hash_hmac('sha256', $built['canonical'], $secret);
        $headers = [
            'X-Fyra-Actor' => $built['actor'],
            'X-Fyra-Tenant' => $built['tenant'],
            'X-Fyra-Timestamp' => $built['timestamp'],
            'X-Fyra-Signature' => 'sha256=' . $digest,
        ];

        $cleanKeyId = $keyId !== null ? trim($keyId) : '';
        if ($cleanKeyId !== '') {
            $headers['X-Fyra-Key-Id'] = $cleanKeyId;
        }
        if ($built['signatureVersion'] === self::VERSION_V2) {
            $headers['X-Fyra-Signature-Version'] = self::VERSION_V2;
        }
        if ($built['normalizedRoles'] !== '') {
            $headers['X-Fyra-Roles'] = $built['normalizedRoles'];
        }

        return $headers;
    }
}
