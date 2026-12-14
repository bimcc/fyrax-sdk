<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;
use RuntimeException;

/**
 * FyraBase M2M integrations client for registering secondary portal modules
 * (`PUT /api/v1/integrations/modules`) and pushing idempotent notifications
 * (`POST /api/v1/integrations/notifications` with mandatory `externalId`).
 */
final class IntegrationsClient
{
    public const DEFAULT_SCOPE = 'integrations:write';

    private string $baseUrl;
    private string $clientId;
    private string $clientSecret;
    /** @var callable|null */
    private $httpTransport;
    /** @var callable */
    private $nowProvider;

    /** @var array<string, array{token: string, exp: int}> */
    private array $tokenCache = [];

    /**
     * @param callable(string, string, array<string, string>, ?string): array{status: int, body: string}|null $httpTransport
     * @param callable(): int|null $nowProvider
     */
    public function __construct(
        string $baseUrl,
        string $clientId,
        string $clientSecret,
        ?callable $httpTransport = null,
        ?callable $nowProvider = null
    ) {
        $cleanBase = rtrim(trim($baseUrl), '/');
        if ($cleanBase === '' || !preg_match('#^https?://#i', $cleanBase)) {
            throw new InvalidArgumentException('IntegrationsClient requires a valid http(s) baseUrl.');
        }
        $cleanId = trim($clientId);
        $cleanSecret = trim($clientSecret);
        if ($cleanId === '' || $cleanSecret === '') {
            throw new InvalidArgumentException('IntegrationsClient requires non-empty clientId and clientSecret.');
        }
        $this->baseUrl = $cleanBase;
        $this->clientId = $cleanId;
        $this->clientSecret = $cleanSecret;
        $this->httpTransport = $httpTransport;
        $this->nowProvider = $nowProvider ?? static fn (): int => time();
    }

    private static function normalizeScope(string $scope): string
    {
        $parts = preg_split('/\s+/', trim($scope)) ?: [];
        $unique = [];
        foreach ($parts as $p) {
            if ($p !== '') {
                $unique[$p] = true;
            }
        }
        if (count($unique) === 0) {
            return self::DEFAULT_SCOPE;
        }
        $keys = array_keys($unique);
        sort($keys, SORT_STRING);
        return implode(' ', $keys);
    }

    /**
     * Obtain and cache an OAuth2 client_credentials access token keyed by normalized scope.
     */
    public function getClientCredentialsToken(string $scope = self::DEFAULT_SCOPE): string
    {
        $normScope = self::normalizeScope($scope);
        $now = (int) ($this->nowProvider)();
        if (isset($this->tokenCache[$normScope]) && ($this->tokenCache[$normScope]['exp'] - 30) > $now) {
            return $this->tokenCache[$normScope]['token'];
        }

        $url = $this->baseUrl . '/api/v1/oauth2/token';
        $headers = [
            'Authorization' => 'Basic ' . base64_encode($this->clientId . ':' . $this->clientSecret),
            'Content-Type' => 'application/x-www-form-urlencoded',
            'Accept' => 'application/json',
        ];
        $form = http_build_query([
            'grant_type' => 'client_credentials',
            'scope' => $normScope,
        ]);

        $res = $this->send('POST', $url, $headers, $form);
        $decoded = json_decode($res['body'], true);
        if ($res['status'] < 200 || $res['status'] >= 300 || !is_array($decoded) || empty($decoded['access_token'])) {
            throw new RuntimeException('client_credentials_token_failed: HTTP ' . $res['status']);
        }
        $token = (string) $decoded['access_token'];
        $expiresIn = isset($decoded['expires_in']) && is_int($decoded['expires_in']) && $decoded['expires_in'] > 0
            ? $decoded['expires_in']
            : 1800;
        $this->tokenCache[$normScope] = ['token' => $token, 'exp' => $now + $expiresIn];
        return $token;
    }

    /**
     * Synchronize secondary navigation modules (`PUT /api/v1/integrations/modules`).
     *
     * @param array<int, array<string, mixed>> $modules
     * @return array<string, mixed>
     */
    public function syncModules(array $modules): array
    {
        $token = $this->getClientCredentialsToken();
        $url = $this->baseUrl . '/api/v1/integrations/modules';
        $headers = [
            'Authorization' => 'Bearer ' . $token,
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ];
        $payload = json_encode(['modules' => array_values($modules)], JSON_THROW_ON_ERROR);
        $res = $this->send('PUT', $url, $headers, $payload);
        $decoded = json_decode($res['body'], true);
        if ($res['status'] < 200 || $res['status'] >= 300 || !is_array($decoded)) {
            throw new RuntimeException('sync_modules_failed: HTTP ' . $res['status']);
        }
        return $decoded;
    }

    /**
     * Push an idempotent notification (`POST /api/v1/integrations/notifications`).
     * Enforces mandatory `externalId` and `title`.
     *
     * @param array<string, mixed> $notification
     * @return array<string, mixed>
     */
    public function pushNotification(array $notification): array
    {
        $externalId = isset($notification['externalId']) && is_string($notification['externalId'])
            ? trim($notification['externalId'])
            : '';
        $title = isset($notification['title']) && is_string($notification['title'])
            ? trim($notification['title'])
            : '';
        if ($externalId === '') {
            throw new InvalidArgumentException('pushNotification requires a non-empty externalId for idempotency.');
        }
        if ($title === '') {
            throw new InvalidArgumentException('pushNotification requires a non-empty title.');
        }

        $token = $this->getClientCredentialsToken();
        $url = $this->baseUrl . '/api/v1/integrations/notifications';
        $headers = [
            'Authorization' => 'Bearer ' . $token,
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ];
        $payload = json_encode($notification, JSON_THROW_ON_ERROR);
        $res = $this->send('POST', $url, $headers, $payload);
        $decoded = json_decode($res['body'], true);
        if ($res['status'] < 200 || $res['status'] >= 300 || !is_array($decoded)) {
            throw new RuntimeException('push_notification_failed: HTTP ' . $res['status']);
        }
        return $decoded;
    }

    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: string}
     */
    private function send(string $method, string $url, array $headers, ?string $body): array
    {
        return $this->httpTransport !== null
            ? ($this->httpTransport)($method, $url, $headers, $body)
            : EmbedTicketClient::nativeHttpRequest($method, $url, $headers, $body);
    }
}
