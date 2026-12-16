import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";

import {
  createFyraServerAuth,
  createNodeMiddleware,
  authenticateWebRequest,
  requireAction,
  requirePermission,
  requireWorkspace,
  signMcpAssertion,
  verifyMcpAssertion,
  FyraServerAuthError,
  FyraMcpAssertionError,
} from "../dist/server.js";

const TEST_SECRET = "a9f8c7b6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0";
const TEST_MCP_SECRET = "mcp-assertion-shared-secret-2026";
const TEST_ISSUER = "https://fyrax.example.com";

function b64url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function signRs256Jwt(privateKey, header, payload) {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const sig = crypto.sign("sha256", Buffer.from(`${h}.${p}`, "utf8"), privateKey);
  return `${h}.${p}.${b64url(sig)}`;
}

function signEs256Jwt(privateKey, header, payload) {
  const h = b64url(JSON.stringify(header));
  const p = b64url(JSON.stringify(payload));
  const sig = crypto.sign(
    "sha256",
    Buffer.from(`${h}.${p}`, "utf8"),
    { key: privateKey, dsaEncoding: "ieee-p1363" }
  );
  return `${h}.${p}.${b64url(sig)}`;
}

function makeMockRes() {
  const headers = new Map();
  let body = "";
  const res = {
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), value);
    },
    getHeader(name) {
      return headers.get(name.toLowerCase());
    },
    end(chunk) {
      if (chunk !== undefined) {
        body += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      }
    },
    getBody() {
      return body;
    },
    getJson() {
      return JSON.parse(body);
    },
  };
  return res;
}

test("createFyraServerAuth fails closed on missing, short, placeholder secrets, or wildcard allowedOrigins", () => {
  assert.throws(
    () => createFyraServerAuth({ baseUrl: TEST_ISSUER, clientId: "app-1", sessionSecret: "" }),
    FyraServerAuthError
  );
  assert.throws(
    () => createFyraServerAuth({ baseUrl: TEST_ISSUER, clientId: "app-1", sessionSecret: "too-short-secret" }),
    /at least 32 bytes/
  );
  assert.throws(
    () =>
      createFyraServerAuth({
        baseUrl: TEST_ISSUER,
        clientId: "app-1",
        sessionSecret: "dev-secret-padded-to-more-than-thirty-two-chars",
      }),
    /placeholder/
  );
  assert.throws(
    () =>
      createFyraServerAuth({
        baseUrl: TEST_ISSUER,
        clientId: "app-1",
        sessionSecret: TEST_SECRET,
        allowedOrigins: ["*"],
      }),
    /wildcard/
  );
});

test("verifyJwt verifies RS256 and ES256 via cached /.well-known/jwks.json and rejects alg:none, id_token, expired, nbf, wrong iss", async () => {
  const rsaPair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const ecPair = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const rsaJwk = { ...rsaPair.publicKey.export({ format: "jwk" }), kid: "rsa-1", alg: "RS256", use: "sig" };
  const ecJwk = { ...ecPair.publicKey.export({ format: "jwk" }), kid: "ec-1", alg: "ES256", use: "sig" };

  let jwksHits = 0;
  const fixedNow = 1765111200;
  const auth = createFyraServerAuth({
    baseUrl: TEST_ISSUER,
    clientId: "erp-app",
    sessionSecret: TEST_SECRET,
    now: () => fixedNow * 1000,
    fetch: async (url) => {
      if (String(url) === `${TEST_ISSUER}/.well-known/jwks.json`) {
        jwksHits += 1;
        return new Response(JSON.stringify({ keys: [rsaJwk, ecJwk] }), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"v1"' },
        });
      }
      return new Response("not found", { status: 404 });
    },
  });

  // 1. Valid RS256 access_token
  const rsToken = signRs256Jwt(
    rsaPair.privateKey,
    { alg: "RS256", typ: "JWT", kid: "rsa-1" },
    {
      iss: TEST_ISSUER,
      sub: "u-alice",
      preferred_username: "alice",
      name: "Alice",
      tenant_id: "t-1",
      tenant_code: "acme",
      workspace_id: "ws-42",
      token_use: "access_token",
      roles: ["editor"],
      permissions: ["doc:read"],
      actions: ["doc.view"],
      iat: fixedNow - 10,
      nbf: fixedNow - 10,
      exp: fixedNow + 300,
    }
  );
  const rsClaims = await auth.verifyJwt(rsToken);
  assert.equal(rsClaims.sub, "u-alice");
  assert.equal(jwksHits, 1);

  // 2. Valid ES256 access_token (reuses cached JWKS)
  const esToken = signEs256Jwt(
    ecPair.privateKey,
    { alg: "ES256", typ: "JWT", kid: "ec-1" },
    {
      iss: TEST_ISSUER,
      sub: "u-bob",
      preferred_username: "bob",
      tenant_id: "t-1",
      workspace_id: "ws-42",
      token_use: "access_token",
      iat: fixedNow - 10,
      exp: fixedNow + 300,
    }
  );
  const esClaims = await auth.verifyJwt(esToken);
  assert.equal(esClaims.sub, "u-bob");
  assert.equal(jwksHits, 1);

  // 3. Reject alg: none
  const noneToken = `${b64url(JSON.stringify({ alg: "none", kid: "rsa-1" }))}.${b64url(
    JSON.stringify({ iss: TEST_ISSUER, sub: "evil", exp: fixedNow + 300, token_use: "access_token" })
  )}.sig`;
  await assert.rejects(() => auth.verifyJwt(noneToken), /INVALID_ALGORITHM|Unsupported JWT alg/);

  // 4. Reject id_token
  const idToken = signRs256Jwt(
    rsaPair.privateKey,
    { alg: "RS256", typ: "JWT", kid: "rsa-1" },
    {
      iss: TEST_ISSUER,
      sub: "u-alice",
      token_use: "id_token",
      iat: fixedNow - 10,
      exp: fixedNow + 300,
    }
  );
  await assert.rejects(() => auth.verifyJwt(idToken), /id_token is forbidden/);

  // 5. Reject expired
  const expiredToken = signRs256Jwt(
    rsaPair.privateKey,
    { alg: "RS256", typ: "JWT", kid: "rsa-1" },
    {
      iss: TEST_ISSUER,
      sub: "u-alice",
      token_use: "access_token",
      iat: fixedNow - 600,
      exp: fixedNow - 100,
    }
  );
  await assert.rejects(() => auth.verifyJwt(expiredToken), /expired/);

  // 6. Reject nbf in future
  const nbfToken = signRs256Jwt(
    rsaPair.privateKey,
    { alg: "RS256", typ: "JWT", kid: "rsa-1" },
    {
      iss: TEST_ISSUER,
      sub: "u-alice",
      token_use: "access_token",
      nbf: fixedNow + 120,
      exp: fixedNow + 600,
    }
  );
  await assert.rejects(() => auth.verifyJwt(nbfToken), /nbf/);

  // 7. Reject wrong iss
  const wrongIssToken = signRs256Jwt(
    rsaPair.privateKey,
    { alg: "RS256", typ: "JWT", kid: "rsa-1" },
    {
      iss: "https://evil.example.com",
      sub: "u-alice",
      token_use: "access_token",
      exp: fixedNow + 300,
    }
  );
  await assert.rejects(() => auth.verifyJwt(wrongIssToken), /iss/);
});

test("handleEmbedExchange verifies ticket via FyraBase, sets HttpOnly SameSite=None Secure cookie over HTTPS, and rejects missing/invalid tickets with 401", async () => {
  const fixedNow = 1765111200;
  let verifyHeaders = null;
  const auth = createFyraServerAuth({
    baseUrl: TEST_ISSUER,
    clientId: "filebox",
    clientSecret: "filebox-secret-xyz",
    sessionSecret: TEST_SECRET,
    allowedOrigins: ["https://fyrax.example.com"],
    allowLoopback: true,
    now: () => fixedNow * 1000,
    fetch: async (url, init) => {
      if (String(url) === `${TEST_ISSUER}/api/v1/oauth2/embed-tickets:verify`) {
        verifyHeaders = init?.headers;
        const body = JSON.parse(String(init?.body || "{}"));
        if (body.ticket === "tk_valid_once") {
          return new Response(
            JSON.stringify({
              active: true,
              clientId: "filebox",
              sub: "42",
              username: "alice",
              displayName: "Alice Chen",
              tenantId: "t-acme",
              tenantCode: "acme",
              tenantName: "Acme Corp",
              workspaceId: "ws-eng",
              workspaceCode: "eng",
              workspaceName: "Engineering",
              roles: ["workspace_admin"],
              permissions: ["files:read", "files:write"],
              actions: ["file.upload", "file.delete"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ active: false, error: "invalid_ticket" }), { status: 401 });
      }
      return new Response("not found", { status: 404 });
    },
  });

  // Untrusted origin -> 403
  const badOriginRes = makeMockRes();
  await auth.handleEmbedExchange(
    {
      method: "POST",
      headers: { origin: "https://evil.invalid", "x-forwarded-proto": "https" },
      body: { ticket: "tk_valid_once" },
    },
    badOriginRes
  );
  assert.equal(badOriginRes.statusCode, 403);
  assert.equal(badOriginRes.getJson().code, "FORBIDDEN_ORIGIN");

  // Missing ticket -> 401
  const missingRes = makeMockRes();
  await auth.handleEmbedExchange(
    {
      method: "POST",
      headers: { origin: "https://fyrax.example.com", "x-forwarded-proto": "https" },
      body: {},
    },
    missingRes
  );
  assert.equal(missingRes.statusCode, 401);

  // Invalid ticket -> 401
  const invalidRes = makeMockRes();
  await auth.handleEmbedExchange(
    {
      method: "POST",
      headers: { origin: "https://fyrax.example.com", "x-forwarded-proto": "https" },
      body: { ticket: "tk_bogus" },
    },
    invalidRes
  );
  assert.equal(invalidRes.statusCode, 401);
  assert.equal(invalidRes.getJson().code, "INVALID_EMBED_TICKET");

  // Valid ticket over HTTPS -> 200 + HttpOnly; SameSite=None; Secure cookie + embedToken
  const okRes = makeMockRes();
  await auth.handleEmbedExchange(
    {
      method: "POST",
      headers: { origin: "https://fyrax.example.com", "x-forwarded-proto": "https" },
      body: { ticket: "tk_valid_once" },
    },
    okRes
  );
  assert.equal(okRes.statusCode, 200);
  const payload = okRes.getJson();
  assert.equal(payload.ok, true);
  assert.equal(payload.workspaceId, "ws-eng");
  assert.equal(payload.session.tenantName, "Acme Corp");
  assert.equal(payload.session.workspaceName, "Engineering");
  assert.deepEqual(payload.session.actions, ["file.upload", "file.delete"]);
  assert.ok(payload.embedToken);
  const setCookie = String(okRes.getHeader("set-cookie"));
  assert.match(setCookie, /^fyra_embed_session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=None/);
  assert.match(setCookie, /Secure/);
  assert.match(String(verifyHeaders?.Authorization || ""), /^Basic /);

  // Authenticate subsequent request via X-Fyra-Embed-Session AND via Cookie
  const headerAuth = await auth.authenticateRequest({
    headers: { "x-fyra-embed-session": payload.embedToken },
  });
  assert.equal(headerAuth.ok, true);
  assert.equal(headerAuth.source, "embed_session");
  assert.equal(headerAuth.session.sub, "42");

  const cookieAuth = await auth.authenticateWebRequest(
    new Request("https://app.example.com/api/files", {
      headers: { Cookie: `fyra_embed_session=${payload.embedToken}` },
    })
  );
  assert.equal(cookieAuth.ok, true);
  assert.equal(cookieAuth.session.workspaceId, "ws-eng");
});

test("authenticateRequest supports live Cookie/Bearer introspection and fails closed (401) with zero anonymous fallback", async () => {
  const forwarded = [];
  const auth = createFyraServerAuth({
    baseUrl: TEST_ISSUER,
    clientId: "filebox",
    sessionSecret: TEST_SECRET,
    fetch: async (url, init) => {
      const h = init?.headers || {};
      forwarded.push({ url: String(url), headers: h });
      if (String(url).endsWith("/api/v1/auth/me")) {
        if (h.Cookie === "fyraxbase_tenant_session=live-sess" || h.Authorization === "Bearer opaque-live-tok") {
          return new Response(
            JSON.stringify({
              authenticated: true,
              user: {
                id: 7,
                username: "lin",
                displayName: "Lin",
                tenantId: "t-1",
                tenantCode: "acme",
                roles: ["member"],
                permissions: ["files:read"],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ authenticated: false }), { status: 401 });
      }
      if (String(url).endsWith("/api/v1/tenant/current")) {
        if (h.Cookie === "fyraxbase_tenant_session=live-sess" || h.Authorization === "Bearer opaque-live-tok") {
          return new Response(
            JSON.stringify({
              tenant: { id: "t-1", code: "acme", name: "Acme", status: "active" },
              actor: { id: "7", username: "lin", roles: ["member"], permissions: ["files:read"] },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("unauth", { status: 401 });
      }
      return new Response("not found", { status: 404 });
    },
  });

  // Unauthenticated request -> strictly 401 UNAUTHENTICATED
  const unauth = await auth.authenticateRequest({ headers: {} });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 401);
  assert.equal(unauth.code, "UNAUTHENTICATED");

  // Live Cookie introspection forwards Cookie + X-Fyraxbase-Workspace + X-Tenant-Id
  const liveCookie = await auth.authenticateRequest({
    headers: {
      cookie: "fyraxbase_tenant_session=live-sess",
      "x-fyraxbase-workspace": "ws-9",
      "x-tenant-id": "t-1",
    },
  });
  assert.equal(liveCookie.ok, true);
  assert.equal(liveCookie.source, "cookie_introspect");
  assert.equal(liveCookie.session.workspaceId, "ws-9");
  assert.equal(liveCookie.session.tenantName, "Acme");
  assert.ok(forwarded.some((f) => f.url.endsWith("/api/v1/tenant/current") && f.headers["X-Fyraxbase-Workspace"] === "ws-9"));

  // Opaque Bearer introspection works via authenticateWebRequest helper too
  const liveBearer = await authenticateWebRequest(
    new Request("https://app.example.com/api/items", {
      headers: { Authorization: "Bearer opaque-live-tok", "X-Workspace-Id": "ws-10" },
    }),
    auth
  );
  assert.equal(liveBearer.ok, true);
  assert.equal(liveBearer.source, "bearer_introspect");
  assert.equal(liveBearer.session.workspaceId, "ws-10");
});

test("createNodeMiddleware + requireAction + requirePermission + requireWorkspace enforce fail-closed RBAC & workspace isolation", async () => {
  const auth = createFyraServerAuth({
    baseUrl: TEST_ISSUER,
    clientId: "filebox",
    sessionSecret: TEST_SECRET,
  });
  const mw = createNodeMiddleware(auth);
  const token = auth.signSessionToken({
    sub: "u-1",
    username: "alice",
    displayName: "Alice",
    tenantId: "t-1",
    tenantCode: "acme",
    workspaceId: "ws-alpha",
    roles: ["member"],
    permissions: ["files:read"],
    actions: ["file.download"],
  });

  // 1. Unauthenticated -> 401
  const res401 = makeMockRes();
  let nextCalled = false;
  await mw({ url: "/api/files", headers: {} }, res401, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res401.statusCode, 401);

  // 2. Authenticated -> next() called and req.fyraSession populated
  const reqOk = { url: "/api/files", headers: { "x-fyra-embed-session": token, "x-workspace-id": "ws-alpha" } };
  const resOk = makeMockRes();
  await mw(reqOk, resOk, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(reqOk.fyraSession.sub, "u-1");

  // 3. requireAction passes for file.download, fails 403 for file.delete
  let actionPassed = false;
  requireAction("file.download")(reqOk, makeMockRes(), () => {
    actionPassed = true;
  });
  assert.equal(actionPassed, true);

  const resAction403 = makeMockRes();
  requireAction("file.delete")(reqOk, resAction403, () => {
    assert.fail("must not pass");
  });
  assert.equal(resAction403.statusCode, 403);
  assert.equal(resAction403.getJson().code, "FORBIDDEN_ACTION");

  // 4. requirePermission passes for files:read, fails 403 for files:write
  let permPassed = false;
  requirePermission("files:read")(reqOk, makeMockRes(), () => {
    permPassed = true;
  });
  assert.equal(permPassed, true);

  const resPerm403 = makeMockRes();
  requirePermission("files:write")(reqOk, resPerm403, () => {
    assert.fail("must not pass");
  });
  assert.equal(resPerm403.statusCode, 403);
  assert.equal(resPerm403.getJson().code, "FORBIDDEN_PERMISSION");

  // 5. requireWorkspace passes on matching ws-alpha, blocks ws-beta with 403 WORKSPACE_MISMATCH
  let wsPassed = false;
  requireWorkspace()(reqOk, makeMockRes(), () => {
    wsPassed = true;
  });
  assert.equal(wsPassed, true);

  const resWsMismatch = makeMockRes();
  requireWorkspace("ws-beta")(reqOk, resWsMismatch, () => {
    assert.fail("must not pass");
  });
  assert.equal(resWsMismatch.statusCode, 403);
  assert.equal(resWsMismatch.getJson().code, "WORKSPACE_MISMATCH");

  // 6. Real Node http.Server integration test
  const server = http.createServer(async (req, res) => {
    await mw(req, res, () => {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ sub: req.fyraSession.sub }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  try {
    const r1 = await fetch(`http://127.0.0.1:${addr.port}/api/data`);
    assert.equal(r1.status, 401);
    const r2 = await fetch(`http://127.0.0.1:${addr.port}/api/data`, {
      headers: { "X-Fyra-Embed-Session": token },
    });
    assert.equal(r2.status, 200);
    assert.deepEqual(await r2.json(), { sub: "u-1" });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("verifyMcpAssertion verifies HMAC-SHA256 X-Fyra-MCP-Assertion fail-closed (exp, tenant_id, user_id, workspace_id, tool_name)", () => {
  const fixedNow = 1765111200;
  const assertion = signMcpAssertion(TEST_MCP_SECRET, {
    tenant_id: "t-acme",
    user_id: "u-alice",
    workspace_id: "ws-42",
    tool_name: "list_work_orders",
    roles: ["erp:read"],
    nowSec: fixedNow,
    ttlSec: 60,
  });

  // Valid from Node headers object
  const claims = verifyMcpAssertion(
    { headers: { "X-Fyra-MCP-Assertion": assertion } },
    TEST_MCP_SECRET,
    {
      nowSec: fixedNow + 10,
      expectedTenantId: "t-acme",
      expectedWorkspaceId: "ws-42",
      expectedToolName: "list_work_orders",
    }
  );
  assert.equal(claims.tenant_id, "t-acme");
  assert.equal(claims.user_id, "u-alice");
  assert.equal(claims.actor_id, "u-alice");
  assert.equal(claims.workspace_id, "ws-42");
  assert.equal(claims.tool_name, "list_work_orders");

  // Valid from Fetch Request
  const webReq = new Request("https://mcp.example.com/mcp", {
    method: "POST",
    headers: { "X-Fyra-MCP-Assertion": assertion },
  });
  assert.equal(verifyMcpAssertion(webReq, TEST_MCP_SECRET, { nowSec: fixedNow + 5 }).user_id, "u-alice");

  // Missing header -> fail closed
  assert.throws(
    () => verifyMcpAssertion({ headers: {} }, TEST_MCP_SECRET, { nowSec: fixedNow }),
    (err) => err instanceof FyraMcpAssertionError && err.code === "missing_mcp_assertion"
  );

  // Tampered signature -> fail closed
  const tampered = assertion.slice(0, -2) + (assertion.endsWith("00") ? "ff" : "00");
  assert.throws(
    () => verifyMcpAssertion(tampered, TEST_MCP_SECRET, { nowSec: fixedNow }),
    (err) => err instanceof FyraMcpAssertionError && err.code === "invalid_signature"
  );

  // Expired -> fail closed
  assert.throws(
    () => verifyMcpAssertion(assertion, TEST_MCP_SECRET, { nowSec: fixedNow + 70 }),
    (err) => err instanceof FyraMcpAssertionError && err.code === "assertion_expired"
  );

  // Wrong workspace_id -> fail closed
  assert.throws(
    () => verifyMcpAssertion(assertion, TEST_MCP_SECRET, { nowSec: fixedNow, expectedWorkspaceId: "ws-other" }),
    (err) => err instanceof FyraMcpAssertionError && err.code === "workspace_mismatch"
  );

  // Wrong tool_name -> fail closed
  assert.throws(
    () => verifyMcpAssertion(assertion, TEST_MCP_SECRET, { nowSec: fixedNow, expectedToolName: "delete_all" }),
    (err) => err instanceof FyraMcpAssertionError && err.code === "tool_name_mismatch"
  );
});
