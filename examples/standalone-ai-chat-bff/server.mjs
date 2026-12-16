#!/usr/bin/env node
/**
 * Standalone (Zero-FyraBase) AI Chat BFF Example.
 *
 * Demonstrates how ANY existing business system (ERP, CRM, ticketing, OA) can:
 *   1. Authenticate its own users via its own session cookie (no FyraBase required);
 *   2. Sign server-to-server HMAC-SHA256 headers (`X-Fyra-Actor`, `X-Fyra-Tenant`,
 *      `X-Fyra-Timestamp`, `X-Fyra-Signature`) for FyraHarness Server Mode
 *      running with `HARNESS_AUTH_MODE=trusted-bff`;
 *   3. Inject server-verified business `scope_context` (preventing client spoofing);
 *   4. Stream `rafter.dsh.sse.v1` SSE frames back to `<fyra-ai-chat>` without buffering.
 *
 * Zero external runtime dependencies — runs on Node.js >= 20.
 *
 * Usage:
 *   # Quick standalone preview with built-in mock SSE responder (no FyraHarness needed):
 *   MOCK_HARNESS=1 node examples/standalone-ai-chat-bff/server.mjs
 *
 *   # Live proxy to FyraHarness Server Mode (HARNESS_AUTH_MODE=trusted-bff):
 *   HARNESS_UPSTREAM_URL=http://127.0.0.1:8451 \
 *   HARNESS_BFF_HMAC_SECRET=$(openssl rand -hex 32) \
 *   node examples/standalone-ai-chat-bff/server.mjs
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const PORT = Number(process.env.PORT || 4310);
const HOST = process.env.HOST || '127.0.0.1';
const HARNESS_UPSTREAM_URL = (process.env.HARNESS_UPSTREAM_URL || 'http://127.0.0.1:8451').replace(/\/+$/, '');
const MOCK_HARNESS = process.env.MOCK_HARNESS === '1' || process.argv.includes('--mock');
const RAW_HMAC_SECRET = (process.env.HARNESS_BFF_HMAC_SECRET || '').trim();
const HARNESS_BFF_KEY_ID = (process.env.HARNESS_BFF_KEY_ID || '').trim();
const HARNESS_BFF_HMAC_SECRET =
  RAW_HMAC_SECRET || (MOCK_HARNESS ? crypto.randomBytes(32).toString('hex') : '');

const WIDGET_BUNDLE_PATH = path.join(
  REPO_ROOT,
  'sdks',
  'ai-chat-widget',
  'dist',
  'fyra-ai-chat-widget.iife.js',
);
const INDEX_HTML_PATH = path.join(__dirname, 'index.html');

/** Simulated host-system user directory (replace with your own session / JWT / LDAP lookup). */
const HOST_DEMO_USERS = {
  'erp-sess-alice': {
    actor: 'alice.chen@acme-erp.local',
    displayName: '陈晓敏（生产计划主管）',
    tenant: 'acme-erp-cn',
    department: '智能制造事业部',
    roles: ['erp:workorder:read', 'erp:inventory:read'],
  },
  'erp-sess-bob': {
    actor: 'bob.li@acme-erp.local',
    displayName: '李工（设备维保工程师）',
    tenant: 'acme-erp-cn',
    department: '设备运维中心',
    roles: ['erp:workorder:read'],
  },
};

function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) cookies[k] = decodeURIComponent(v);
  }
  return cookies;
}

/** Fail-closed host authentication: returns null when no valid session cookie is present. */
function resolveHostUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies.erp_demo_session;
  if (!sid || !Object.prototype.hasOwnProperty.call(HOST_DEMO_USERS, sid)) {
    return null;
  }
  return HOST_DEMO_USERS[sid];
}

const SAFE_ROLE_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

/**
 * Compute `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 v2 signature headers.
 * Canonical string (matches `contracts/golden-vectors.v1.json` `trusted_bff_hmac_v2`):
 *   `${timestamp}.${tenant}.${actor}.${normalizedRoles}.${METHOD}.${pathname}`
 */
export function signTrustedBffHeaders({
  secret,
  method,
  pathname,
  actor,
  tenant = 'default',
  roles = [],
  keyId = '',
  timestamp,
}) {
  if (!secret || String(secret).trim().length < 16) {
    throw new Error('HARNESS_BFF_HMAC_SECRET must be set (>= 16 chars) before signing Trusted-BFF headers.');
  }
  const tsStr = String(timestamp ?? Math.floor(Date.now() / 1000));
  const normalizedMethod = String(method || 'GET').trim().toUpperCase();
  const rawPath = String(pathname || '/').split('?')[0].split('#')[0].trim();
  const withLeading = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const normalizedPathname = withLeading.replace(/\/+$/, '') || '/';
  const normalizedRoles = Array.from(
    new Set(
      (Array.isArray(roles) ? roles : String(roles || '').split(','))
        .map((r) => String(r || '').trim())
        .filter((r) => SAFE_ROLE_RE.test(r)),
    ),
  )
    .slice(0, 16)
    .sort()
    .join(',');
  const canonical = `${tsStr}.${tenant}.${actor}.${normalizedRoles}.${normalizedMethod}.${normalizedPathname}`;
  const digest = crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
  return {
    'X-Fyra-Actor': actor,
    'X-Fyra-Tenant': tenant,
    'X-Fyra-Timestamp': tsStr,
    'X-Fyra-Signature': `sha256=${digest}`,
    'X-Fyra-Signature-Version': 'v2',
    ...(normalizedRoles ? { 'X-Fyra-Roles': normalizedRoles } : {}),
    ...(keyId ? { 'X-Fyra-Key-Id': keyId } : {}),
  };
}

async function readRequestBody(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload exceeds 2 MiB limit.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

/** Built-in mock SSE responder when `MOCK_HARNESS=1` is enabled for zero-backend local demo. */
const mockSessions = new Map();

function writeSseEvent(res, eventName, dataObj) {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`);
}

async function handleMockHarness(req, res, pathname, user, signedHeaders, enrichedBody) {
  if (req.method === 'GET' && pathname === '/api/dsh/v1/sessions') {
    const list = [...mockSessions.values()].map((s) => ({
      session_id: s.sessionId,
      title: s.title,
      preview: s.preview,
      scope_label: s.scopeLabel,
      turn_count: s.turnCount,
      message_count: s.messages.length,
      updated_at: s.updatedAt,
    }));
    return sendJson(res, 200, { sessions: list });
  }

  const detailMatch = /^\/api\/dsh\/v1\/sessions\/([^/]+)$/.exec(pathname);
  if (detailMatch) {
    const sid = decodeURIComponent(detailMatch[1]);
    if (req.method === 'DELETE') {
      mockSessions.delete(sid);
      return sendJson(res, 200, { ok: true, session_id: sid, cleared: true });
    }
    const found = mockSessions.get(sid);
    return sendJson(res, 200, {
      session: found
        ? {
            session_id: found.sessionId,
            title: found.title,
            turn_count: found.turnCount,
            messages: found.messages,
          }
        : { session_id: sid, title: '新对话', turn_count: 0, messages: [] },
    });
  }

  const chatMatch = /^\/api\/dsh\/v1\/sessions\/([^/]+)\/chat$/.exec(pathname);
  if (req.method === 'POST' && chatMatch) {
    const sid = decodeURIComponent(chatMatch[1]);
    const prompt = String(enrichedBody?.prompt || '').trim();
    const scope = enrichedBody?.scope_context || {};
    const runId = `run-mock-${Date.now().toString(36)}`;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    writeSseEvent(res, 'run.started', {
      run_id: runId,
      session_id: sid,
      app_id: enrichedBody?.app_id || 'erp-workorder',
      engine: 'standalone-bff-mock',
      model: 'mock-openai-compat',
    });

    writeSseEvent(res, 'tool.call', {
      tool_name: 'erp_scope_inspect',
      call_id: 'call-1',
      summary: `校验宿主身份 ${user.actor} 与业务上下文`,
      read_only: true,
    });

    await new Promise((r) => setTimeout(r, 120));

    writeSseEvent(res, 'tool.result', {
      tool_name: 'erp_scope_inspect',
      call_id: 'call-1',
      ok: true,
      summary: `已读取 ${scope.orderId || scope.domain || 'erp'}（已签发 trusted-bff HMAC）`,
    });

    const replyParts = [
      `### 独立 BFF（零 FyraBase）分析结果\n\n`,
      `- **宿主认证用户**：\`${user.actor}\`（${user.displayName}）\n`,
      `- **业务租户 / 部门**：\`${user.tenant}\` · ${user.department}\n`,
      `- **服务端注入 scope_context**：\`${JSON.stringify(scope)}\`\n`,
      `- **HMAC 签名头**：\`X-Fyra-Signature: ${signedHeaders['X-Fyra-Signature'].slice(0, 22)}…\`\n\n`,
      `针对你的提问「**${prompt}**」，当前模拟模式已验证浏览器零密钥、服务端 HMAC 签名及业务上下文注入链路全部打通。`,
      `切换到真实 FyraHarness Server Mode 时，只需去掉 \`MOCK_HARNESS=1\` 并设置 \`HARNESS_UPSTREAM_URL\` 与 \`HARNESS_BFF_HMAC_SECRET\`。`,
    ];

    for (const part of replyParts) {
      if (res.writableEnded) break;
      writeSseEvent(res, 'message.delta', { delta: part });
      await new Promise((r) => setTimeout(r, 45));
    }

    const fullReply = replyParts.join('');
    const prev = mockSessions.get(sid) || {
      sessionId: sid,
      title: prompt.slice(0, 28) || 'ERP 咨询',
      scopeLabel: scope.orderId || scope.domain || 'ERP',
      turnCount: 0,
      messages: [],
    };
    prev.turnCount += 1;
    prev.preview = fullReply.replace(/[#*`]/g, '').slice(0, 72);
    prev.updatedAt = new Date().toISOString();
    prev.messages.push(
      { id: `u-${Date.now()}`, role: 'user', content: prompt },
      { id: `a-${Date.now() + 1}`, role: 'assistant', content: fullReply, engine: 'standalone-bff-mock' },
    );
    mockSessions.set(sid, prev);

    writeSseEvent(res, 'run.completed', {
      run_id: runId,
      session_id: sid,
      engine: 'standalone-bff-mock',
      model: 'mock-openai-compat',
      memory_turns: prev.turnCount,
    });
    res.end();
    return;
  }

  if (req.method === 'POST' && /^\/api\/dsh\/v1\/runs\/[^/]+\/cancel$/.test(pathname)) {
    return sendJson(res, 200, { ok: true, cancelled: true, status: 'cancelled' });
  }

  return sendJson(res, 404, { error: `Mock route not found: ${req.method} ${pathname}` });
}

async function handleHarnessProxy(req, res, urlObj) {
  const user = resolveHostUser(req);
  if (!user) {
    return sendJson(res, 401, {
      ok: false,
      code: 'UNAUTHENTICATED',
      message: 'Authentication required. Sign in via POST /api/demo-auth/switch first.',
    });
  }
  const method = req.method || 'GET';
  const pathname = urlObj.pathname;
  const rawIncomingBody = ['POST', 'PUT', 'PATCH'].includes(method) ? await readRequestBody(req) : '';

  let outgoingBody = rawIncomingBody;
  let parsedBody = null;

  // Enrich chat/run payloads with server-verified business scope_context (never trust browser identity!)
  if (rawIncomingBody && (pathname.endsWith('/chat') || pathname === '/api/dsh/v1/runs')) {
    try {
      parsedBody = JSON.parse(rawIncomingBody);
      if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
        const clientScope =
          parsedBody.scope_context && typeof parsedBody.scope_context === 'object'
            ? parsedBody.scope_context
            : {};
        parsedBody.scope_context = {
          ...clientScope,
          // Server-authoritative fields override any client-supplied values
          domain: clientScope.domain || 'erp',
          tenant: user.tenant,
          actor: user.actor,
          department: user.department,
          roles: user.roles,
        };
        outgoingBody = JSON.stringify(parsedBody);
      }
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON request body.' });
    }
  }

  const signedHeaders = signTrustedBffHeaders({
    secret: HARNESS_BFF_HMAC_SECRET,
    method,
    pathname,
    actor: user.actor,
    tenant: user.tenant,
    roles: user.roles,
    keyId: HARNESS_BFF_KEY_ID,
  });

  if (MOCK_HARNESS) {
    return await handleMockHarness(req, res, pathname, user, signedHeaders, parsedBody);
  }

  const upstreamUrl = `${HARNESS_UPSTREAM_URL}${pathname}${urlObj.search}`;
  const upstreamHeaders = {
    Accept: req.headers.accept || 'application/json',
    ...signedHeaders,
    ...(outgoingBody ? { 'Content-Type': 'application/json' } : {}),
    ...(req.headers['x-fyra-app-id'] ? { 'X-Fyra-App-Id': String(req.headers['x-fyra-app-id']) } : {}),
    ...(req.headers['idempotency-key'] ? { 'Idempotency-Key': String(req.headers['idempotency-key']) } : {}),
    ...(req.headers['x-fyra-data-class'] ? { 'X-Fyra-Data-Class': String(req.headers['x-fyra-data-class']) } : {}),
    ...(req.headers['x-fyra-scope-key'] ? { 'X-Fyra-Scope-Key': String(req.headers['x-fyra-scope-key']) } : {}),
  };

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method,
      headers: upstreamHeaders,
      ...(outgoingBody ? { body: outgoingBody } : {}),
    });

    const contentType = upstreamRes.headers.get('content-type') || 'application/json';
    res.writeHead(upstreamRes.status, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache, no-transform',
    });

    if (!upstreamRes.body) {
      res.end();
      return;
    }

    const reader = upstreamRes.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) {
          res.write(value);
        }
      }
    } finally {
      reader.releaseLock();
      if (!res.writableEnded) {
        res.end();
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sendJson(res, 502, {
      code: 'harness_upstream_unreachable',
      message: `Cannot reach FyraHarness Server Mode at ${HARNESS_UPSTREAM_URL} (${message}). Tip: start with MOCK_HARNESS=1 for a local zero-backend preview.`,
    });
  }
}

function createServer() {
  return http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = urlObj.pathname;

    if (pathname === '/' || pathname === '/index.html') {
      const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (pathname === '/assets/fyra-ai-chat-widget.iife.js') {
      if (!fs.existsSync(WIDGET_BUNDLE_PATH)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Widget bundle not built yet. Run `pnpm run build` in sdks/ai-chat-vue and sdks/ai-chat-widget.');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      fs.createReadStream(WIDGET_BUNDLE_PATH).pipe(res);
      return;
    }

    if (pathname === '/api/demo-auth/me') {
      const user = resolveHostUser(req);
      if (!user) {
        return sendJson(res, 401, { ok: false, code: 'UNAUTHENTICATED', message: 'Not signed in.' });
      }
      return sendJson(res, 200, { user, mockHarness: MOCK_HARNESS, upstream: HARNESS_UPSTREAM_URL });
    }

    if (pathname === '/api/demo-auth/switch' && req.method === 'POST') {
      const raw = await readRequestBody(req);
      const { sessionKey } = JSON.parse(raw || '{}');
      if (!sessionKey || !Object.prototype.hasOwnProperty.call(HOST_DEMO_USERS, sessionKey)) {
        return sendJson(res, 400, { ok: false, code: 'INVALID_SESSION_KEY', message: 'Unknown demo sessionKey.' });
      }
      return sendJson(
        res,
        200,
        { ok: true, user: HOST_DEMO_USERS[sessionKey] },
        { 'Set-Cookie': `erp_demo_session=${sessionKey}; Path=/; HttpOnly; SameSite=Lax` },
      );
    }

    if (pathname.startsWith('/api/dsh/v1/')) {
      return await handleHarnessProxy(req, res, urlObj);
    }

    sendJson(res, 404, { error: 'Not found' });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!MOCK_HARNESS && HARNESS_BFF_HMAC_SECRET.length < 16) {
    console.error('[FATAL] HARNESS_BFF_HMAC_SECRET must be set (>= 16 chars) unless MOCK_HARNESS=1.');
    process.exit(1);
  }
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`[standalone-ai-chat-bff] Listening on http://${HOST}:${PORT}`);
    console.log(
      `[standalone-ai-chat-bff] Mode: ${MOCK_HARNESS ? 'MOCK_HARNESS=1 (local simulated SSE)' : `PROXY -> ${HARNESS_UPSTREAM_URL} (HARNESS_AUTH_MODE=trusted-bff)`}`,
    );
  });
}
