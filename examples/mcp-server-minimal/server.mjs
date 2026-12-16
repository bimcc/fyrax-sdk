#!/usr/bin/env node
/**
 * Minimal zero-dependency Streamable HTTP MCP Server using @fyraopen/fyrax-sdk/server.
 * Enforces fail-closed X-Fyra-MCP-Assertion HMAC-SHA256 verification and canApply: false.
 */
import http from "node:http";
import { verifyMcpAssertion, FyraMcpAssertionError } from "../../sdks/ts/dist/server.js";

const PORT = Number(process.env.MCP_PORT || 8795);
const HOST = process.env.MCP_HOST || "127.0.0.1";
const ASSERTION_SECRET = (process.env.FYRA_MCP_ASSERTION_SECRET || "").trim();

if (ASSERTION_SECRET.length < 16) {
  console.error("[FATAL] FYRA_MCP_ASSERTION_SECRET must be set (>= 16 chars). Refusing to start fail-open.");
  process.exit(1);
}

const TOOLS = [
  {
    name: "erp_get_order_status",
    description: "Read ERP order status for the authenticated tenant/workspace (read-only).",
    inputSchema: {
      type: "object",
      properties: { orderId: { type: "string", description: "Work order ID" } },
      required: ["orderId"],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, canApply: false, sandboxOnly: true },
  },
];

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "POST" || (req.url || "").split("?")[0] !== "/mcp") {
    return sendJson(res, 404, { ok: false, code: "not_found" });
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let rpc;
  try {
    rpc = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return sendJson(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } });
  }

  const { id = null, method, params = {} } = rpc || {};
  if (method === "initialize") {
    return sendJson(res, 200, {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "fyra-minimal-mcp", version: "1.0.0" },
      },
    });
  }

  // Fail-closed OBO assertion verification on tools/list & tools/call
  let claims;
  try {
    claims = verifyMcpAssertion(req, ASSERTION_SECRET);
  } catch (err) {
    const status = err instanceof FyraMcpAssertionError ? err.status : 401;
    return sendJson(res, status, {
      jsonrpc: "2.0",
      id,
      error: { code: -32001, message: err instanceof Error ? err.message : "Unauthorized MCP call" },
    });
  }

  if (method === "tools/list") {
    return sendJson(res, 200, { jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }

  if (method === "tools/call" && params.name === "erp_get_order_status") {
    const orderId = String(params.arguments?.orderId || "").trim();
    const structured = {
      orderId,
      status: "in_progress",
      tenantId: claims.tenant_id,
      workspaceId: claims.workspace_id || "",
      actorId: claims.user_id,
      canApply: false,
      sandboxOnly: true,
    };
    return sendJson(res, 200, {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(structured) }],
        structuredContent: structured,
        canApply: false,
        sandboxOnly: true,
        isError: false,
      },
    });
  }

  return sendJson(res, 200, { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
});

server.listen(PORT, HOST, () => {
  console.log(`[fyra-minimal-mcp] Listening on http://${HOST}:${PORT}/mcp (fail-closed X-Fyra-MCP-Assertion enabled)`);
});
