<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;
use RuntimeException;

/**
 * Verifies 30-second one-shot `fyra.mfe.v1` iframe SSO embed tickets server-side
 * via `POST /api/v1/oauth2/embed-tickets:verify` using confidential OAuth2 Basic Auth.
 */
final class EmbedTicketClient
{
    private string $baseUrl;
    private string $clientId;
    private string $clientSecret;
    /** @var callable|null */
    private $httpTransport;

    /**
     * @param callable(string, string, array<string, string>, ?string): array{status: int, body: string}|null $httpTransport
     */
    public function __construct(
        string $baseUrl,
        string $clientId,
        string $clientSecret,
        ?callable $httpTransport = null
    ) {
        $cleanBase = rtrim(trim($baseUrl), '/');
        if ($cleanBase === '' || !preg_match('#^https?://#i', $cleanBase)) {
            throw new InvalidArgumentException('EmbedTicketClient requires a valid http(s) baseUrl.');
        }
        $cleanId = trim($clientId);
        $cleanSecret = trim($clientSecret);
        if ($cleanId === '' || $cleanSecret === '') {
            throw new InvalidArgumentException('EmbedTicketClient requires non-empty clientId and clientSecret.');
        }
        $this->baseUrl = $cleanBase;
        $this->clientId = $cleanId;
        $this->clientSecret = $cleanSecret;
        $this->httpTransport = $httpTransport;
    }

    /**
     * Atomically consume and verify an embed ticket.
     *
     * @return array<string, mixed>
     */
    public function verify(string $ticket): array
    {
        $cleanTicket = trim($ticket);
        if ($cleanTicket === '') {
            throw new InvalidArgumentException('Embed ticket must be a non-empty string.');
        }

        $url = $this->baseUrl . '/api/v1/oauth2/embed-tickets:verify';
        $headers = [
            'Authorization' => 'Basic ' . base64_encode($this->clientId . ':' . $this->clientSecret),
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ];
        $payload = json_encode(['ticket' => $cleanTicket], JSON_THROW_ON_ERROR);

        $res = $this->httpTransport !== null
            ? ($this->httpTransport)('POST', $url, $headers, $payload)
            : self::nativeHttpRequest('POST', $url, $headers, $payload);

        $decoded = json_decode((string) ($res['body'] ?? ''), true);
        $status = (int) ($res['status'] ?? 0);
        if ($status < 200 || $status >= 300) {
            $errMsg = is_array($decoded) ? (string) ($decoded['message'] ?? $decoded['error'] ?? "HTTP {$status}") : "HTTP {$status}";
            throw new RuntimeException("embed_ticket_verify_failed ({$status}): {$errMsg}");
        }
        if (!is_array($decoded)) {
            throw new RuntimeException('embed_ticket_verify_failed: invalid JSON response.');
        }
        return $decoded;
    }

    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: string}
     */
    public static function nativeHttpRequest(string $method, string $url, array $headers, ?string $body = null): array
    {
        $headerLines = ['User-Agent: fyraopen-php-sdk/1.0'];
        foreach ($headers as $k => $v) {
            $headerLines[] = "{$k}: {$v}";
        }
        $opts = [
            'http' => [
                'method' => strtoupper($method),
                'header' => implode("\r\n", $headerLines) . "\r\n",
                'timeout' => 15,
                'ignore_errors' => true,
            ],
        ];
        if ($body !== null) {
            $opts['http']['content'] = $body;
        }
        $ctx = stream_context_create($opts);
        $raw = @file_get_contents($url, false, $ctx);
        $status = 0;
        if (isset($http_response_header) && is_array($http_response_header) && isset($http_response_header[0])) {
            if (preg_match('#HTTP/\S+\s+(\d{3})#', $http_response_header[0], $m)) {
                $status = (int) $m[1];
            }
        }
        return ['status' => $status, 'body' => is_string($raw) ? $raw : ''];
    }
}
