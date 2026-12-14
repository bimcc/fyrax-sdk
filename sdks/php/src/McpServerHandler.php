<?php

declare(strict_types=1);

namespace FyraOpen\FyraxSdk;

use InvalidArgumentException;

/**
 * Zero-dependency Streamable HTTP MCP JSON-RPC 2.0 handler for PHP business backends.
 *
 * Security invariants:
 * - Every registered tool is strictly read-only or governed proposal (`canApply: false`, `sandboxOnly: true`).
 * - Optionally enforces HMAC-signed `X-Fyra-MCP-Assertion` OBO caller verification on `tools/call`.
 */
final class McpServerHandler
{
    public const PROTOCOL_VERSION = '2025-03-26';

    private string $serverName;
    private string $serverVersion;
    private ?string $assertionSecret;
    private bool $requireAssertion;

    /**
     * @var array<string, array{
     *   name: string,
     *   description: string,
     *   mode: string,
     *   inputSchema: array<string, mixed>,
     *   handler: callable
     * }>
     */
    private array $tools = [];

    public function __construct(
        string $serverName = 'fyra-php-mcp',
        string $serverVersion = '1.0.0',
        ?string $assertionSecret = null,
        bool $requireAssertion = false
    ) {
        $this->serverName = trim($serverName) !== '' ? trim($serverName) : 'fyra-php-mcp';
        $this->serverVersion = trim($serverVersion) !== '' ? trim($serverVersion) : '1.0.0';
        $cleanSecret = $assertionSecret !== null ? trim($assertionSecret) : '';
        if ($requireAssertion && strlen($cleanSecret) < McpAssertionVerifier::MIN_SECRET_LEN) {
            throw new InvalidArgumentException('requireAssertion=true requires an assertionSecret of at least 16 characters.');
        }
        $this->assertionSecret = $cleanSecret !== '' ? $cleanSecret : null;
        $this->requireAssertion = $requireAssertion;
    }

    /**
     * Register a governed tool. Mode must be `read_only` or `governed_proposal`; `canApply` is unconditionally `false`.
     *
     * @param array<string, mixed> $inputSchema
     * @param callable(array<string, mixed>, array<string, mixed>): mixed $handler
     */
    public function registerTool(
        string $name,
        string $description,
        array $inputSchema,
        callable $handler,
        string $mode = 'read_only'
    ): self {
        $cleanName = trim($name);
        if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/', $cleanName)) {
            throw new InvalidArgumentException("Invalid MCP tool name \"{$name}\".");
        }
        if ($mode !== 'read_only' && $mode !== 'governed_proposal') {
            throw new InvalidArgumentException("Forbidden MCP tool mode \"{$mode}\"; only read_only and governed_proposal are allowed.");
        }
        $this->tools[$cleanName] = [
            'name' => $cleanName,
            'description' => trim($description),
            'mode' => $mode,
            'inputSchema' => $inputSchema,
            'handler' => $handler,
        ];
        return $this;
    }

    /**
     * Handle one JSON-RPC 2.0 request payload with optional HTTP headers (e.g. `X-Fyra-MCP-Assertion`).
     *
     * @param array<string, string> $headers
     * @return array<string, mixed>
     */
    public function handleRequest(string $rawBody, array $headers = [], ?int $nowSec = null): array
    {
        $req = json_decode($rawBody, true);
        if (!is_array($req) || ($req['jsonrpc'] ?? '') !== '2.0' || !isset($req['method']) || !is_string($req['method'])) {
            return self::errorResponse(null, -32600, 'Invalid JSON-RPC 2.0 request.');
        }

        $id = $req['id'] ?? null;
        $method = $req['method'];
        $params = isset($req['params']) && is_array($req['params']) ? $req['params'] : [];

        if ($method === 'initialize') {
            return [
                'jsonrpc' => '2.0',
                'id' => $id,
                'result' => [
                    'protocolVersion' => self::PROTOCOL_VERSION,
                    'capabilities' => [
                        'tools' => ['listChanged' => false],
                    ],
                    'serverInfo' => [
                        'name' => $this->serverName,
                        'version' => $this->serverVersion,
                    ],
                ],
            ];
        }

        if ($method === 'notifications/initialized') {
            return ['jsonrpc' => '2.0', 'id' => $id, 'result' => ['ok' => true]];
        }

        if ($method === 'tools/list') {
            $authCheck = $this->checkAssertion($id, $headers, $nowSec);
            if ($authCheck['error'] !== null) {
                return $authCheck['error'];
            }
            $listed = [];
            foreach ($this->tools as $tool) {
                $listed[] = [
                    'name' => $tool['name'],
                    'description' => $tool['description'],
                    'inputSchema' => $tool['inputSchema'],
                    'annotations' => [
                        'readOnlyHint' => $tool['mode'] === 'read_only',
                        'destructiveHint' => false,
                        'canApply' => false,
                        'sandboxOnly' => true,
                    ],
                ];
            }
            return [
                'jsonrpc' => '2.0',
                'id' => $id,
                'result' => ['tools' => $listed],
            ];
        }

        if ($method === 'tools/call') {
            $authCheck = $this->checkAssertion($id, $headers, $nowSec);
            if ($authCheck['error'] !== null) {
                return $authCheck['error'];
            }
            $assertionClaims = $authCheck['claims'];

            $toolName = isset($params['name']) && is_string($params['name']) ? trim($params['name']) : '';
            if ($toolName === '' || !isset($this->tools[$toolName])) {
                return self::errorResponse($id, -32602, "Unknown tool \"{$toolName}\".");
            }
            $arguments = isset($params['arguments']) && is_array($params['arguments']) ? $params['arguments'] : [];

            $tool = $this->tools[$toolName];
            $context = [
                'tool' => $toolName,
                'mode' => $tool['mode'],
                'canApply' => false,
                'assertion' => $assertionClaims,
            ];

            try {
                $output = ($tool['handler'])($arguments, $context);
                // Enforce hard governance invariant: no MCP tool result may claim auto-apply authority.
                if (is_array($output)) {
                    $output['canApply'] = false;
                    $output['sandboxOnly'] = true;
                }
                $text = is_string($output)
                    ? $output
                    : json_encode($output, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                return [
                    'jsonrpc' => '2.0',
                    'id' => $id,
                    'result' => [
                        'content' => [
                            ['type' => 'text', 'text' => $text],
                        ],
                        'structuredContent' => is_array($output) ? $output : ['value' => $output, 'canApply' => false, 'sandboxOnly' => true],
                        'canApply' => false,
                        'sandboxOnly' => true,
                        'isError' => false,
                    ],
                ];
            } catch (\Throwable $e) {
                return [
                    'jsonrpc' => '2.0',
                    'id' => $id,
                    'result' => [
                        'content' => [
                            ['type' => 'text', 'text' => $e->getMessage()],
                        ],
                        'canApply' => false,
                        'sandboxOnly' => true,
                        'isError' => true,
                    ],
                ];
            }
        }

        return self::errorResponse($id, -32601, "Method \"{$method}\" not found.");
    }

    /**
     * @param array<string, string> $headers
     * @return array{claims: array<string, mixed>|null, error: array<string, mixed>|null}
     */
    private function checkAssertion(mixed $id, array $headers, ?int $nowSec): array
    {
        $rawAssertion = self::readHeaderCaseInsensitive($headers, 'X-Fyra-MCP-Assertion');
        if ($this->assertionSecret !== null && ($rawAssertion !== '' || $this->requireAssertion)) {
            if ($rawAssertion === '') {
                return [
                    'claims' => null,
                    'error' => self::errorResponse($id, -32001, 'missing_mcp_assertion: X-Fyra-MCP-Assertion header is required.'),
                ];
            }
            try {
                return [
                    'claims' => McpAssertionVerifier::verify($rawAssertion, $this->assertionSecret, $nowSec),
                    'error' => null,
                ];
            } catch (\Throwable $e) {
                return [
                    'claims' => null,
                    'error' => self::errorResponse($id, -32001, $e->getMessage()),
                ];
            }
        }
        return ['claims' => null, 'error' => null];
    }

    /**
     * @param array<string, string> $headers
     */
    private static function readHeaderCaseInsensitive(array $headers, string $target): string
    {
        $lowerTarget = strtolower($target);
        foreach ($headers as $k => $v) {
            if (strtolower(trim((string) $k)) === $lowerTarget) {
                return trim((string) $v);
            }
        }
        return '';
    }

    /**
     * @return array<string, mixed>
     */
    private static function errorResponse(mixed $id, int $code, string $message): array
    {
        return [
            'jsonrpc' => '2.0',
            'id' => $id,
            'error' => [
                'code' => $code,
                'message' => $message,
            ],
        ];
    }
}
