<?php

declare(strict_types=1);

/**
 * Fail-Closed PHP Streamable HTTP MCP Endpoint (`/api/mcp.php`).
 *
 * - Enforces HMAC-SHA256 `X-Fyra-MCP-Assertion` verification via `FyraOpen\FyraxSdk\McpServerHandler`
 *   on both `tools/list` and `tools/call`.
 * - Exposes a strictly read-only domain tool (`quality_list_inspections`) scoped to the verified
 *   tenant & workspace from the OBO assertion (`canApply: false`, `sandboxOnly: true`).
 */

require_once __DIR__ . '/../../vendor/autoload.php';

use FyraOpen\FyraxSdk\McpServerHandler;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'method_not_allowed']);
    exit;
}

$assertionSecret = trim((string) getenv('FYRA_MCP_ASSERTION_SECRET'));
if (strlen($assertionSecret) < 16) {
    http_response_code(503);
    echo json_encode([
        'jsonrpc' => '2.0',
        'id' => null,
        'error' => [
            'code' => -32000,
            'message' => 'FYRA_MCP_ASSERTION_SECRET must be configured (>= 16 chars) for fail-closed MCP auth.',
        ],
    ]);
    exit;
}

$handler = new McpServerHandler(
    serverName: 'legacy-quality-php-mcp',
    serverVersion: '1.0.0',
    assertionSecret: $assertionSecret,
    requireAssertion: true
);

$handler->registerTool(
    name: 'quality_list_inspections',
    description: 'Read-only query listing construction quality inspection records for the caller workspace.',
    inputSchema: [
        'type' => 'object',
        'properties' => [
            'status' => [
                'type' => 'string',
                'enum' => ['open', 'rectifying', 'closed'],
                'description' => 'Optional status filter.',
            ],
            'limit' => [
                'type' => 'integer',
                'minimum' => 1,
                'maximum' => 50,
                'default' => 10,
            ],
        ],
        'additionalProperties' => false,
    ],
    handler: static function (array $arguments, array $context): array {
        $assertion = is_array($context['assertion'] ?? null) ? $context['assertion'] : [];
        $tenantId = (string) ($assertion['tenant_id'] ?? $assertion['tenantId'] ?? '');
        $workspaceId = (string) ($assertion['workspace_id'] ?? $assertion['workspaceId'] ?? '');
        $actor = (string) ($assertion['actor'] ?? $assertion['sub'] ?? '');

        if ($tenantId === '' || $actor === '') {
            throw new \RuntimeException('Missing verified tenant_id or actor in MCP assertion.');
        }

        $statusFilter = isset($arguments['status']) && is_string($arguments['status'])
            ? trim($arguments['status'])
            : '';
        $limit = isset($arguments['limit']) && is_int($arguments['limit'])
            ? max(1, min(50, $arguments['limit']))
            : 10;

        // Replace with your parameterized PDO / Doctrine query scoped strictly by $tenantId & $workspaceId.
        $sampleRecords = [
            [
                'inspectionId' => 'QI-2026-0104',
                'title' => '地下室底板钢筋保护层厚度抽检',
                'section' => 'A 区 2# 楼基础',
                'status' => 'open',
                'severity' => 'high',
                'inspector' => '王建国',
                'dueDate' => '2026-12-20',
                'workspaceId' => $workspaceId ?: 'ws-default',
            ],
            [
                'inspectionId' => 'QI-2026-0109',
                'title' => '三层主体混凝土试块留置核查',
                'section' => 'B 区主楼',
                'status' => 'rectifying',
                'severity' => 'medium',
                'inspector' => '李敏',
                'dueDate' => '2026-12-22',
                'workspaceId' => $workspaceId ?: 'ws-default',
            ],
        ];

        $filtered = array_values(array_filter(
            $sampleRecords,
            static fn(array $row): bool => $statusFilter === '' || $row['status'] === $statusFilter
        ));

        return [
            'tenantId' => $tenantId,
            'workspaceId' => $workspaceId,
            'requestedBy' => $actor,
            'total' => count($filtered),
            'items' => array_slice($filtered, 0, $limit),
        ];
    },
    mode: 'read_only'
);

$headers = function_exists('getallheaders') ? getallheaders() : [];
if (!is_array($headers) || $headers === []) {
    $headers = [];
    foreach ($_SERVER as $key => $val) {
        if (str_starts_with($key, 'HTTP_') && is_string($val)) {
            $name = str_replace('_', '-', substr($key, 5));
            $headers[$name] = $val;
        }
    }
}

$rawBody = file_get_contents('php://input');
$response = $handler->handleRequest(is_string($rawBody) ? $rawBody : '', $headers);

echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
