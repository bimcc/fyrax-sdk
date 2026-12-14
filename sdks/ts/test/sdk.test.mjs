import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  approveQrChallenge,
  buildPersonalPurchaseUrl,
  createFyraxbaseClient,
  createFyraxbaseExternalAppClient,
  createQrChallenge,
  createRafterGovernedModelBridge,
  disableTotp,
  enrollTotp,
  exchangeQrChallenge,
  FyraxbaseApiError,
  generatePkceS256Pair,
  getQrChallengeByCode,
  getTotpStatus,
  isPersonalPurchaseHash,
  normalizeQrUserCode,
  OPENAPI_V2_CORE_PATH_COUNT,
  parsePersonalPurchaseHash,
  pollQrChallengeStatus,
  rejectQrChallenge,
  scanQrChallenge,
  toRafterConsumerContextV3,
  verifyTotp,
  verifyTotpEnrollment,
} from "../dist/index.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const purchaseTenant = "0e95b748-5b7b-4c56-a52d-e5c59366d095";
const purchaseWorkspace = "9729b215-1148-4e8d-867d-94a1b70330c2";
const nilUUID = "00000000-0000-0000-0000-000000000000";

test("personal purchase links preserve the console deployment path and round-trip each supported product", () => {
  for (const appKey of ["fyrachron", "fyraxcode", "fyrafilebox", "fyraconvert"]) {
    const target = { appKey, tenantId: purchaseTenant, userId: "9007199254740991" };
    if (appKey === "fyrafilebox") target.workspaceId = purchaseWorkspace;
    const hash = `#/purchase/${appKey}?tenantId=${purchaseTenant}&userId=${target.userId}` +
      (appKey === "fyrafilebox" ? `&workspaceId=${purchaseWorkspace}` : "");
    for (const consoleUrl of ["https://identity.example.test/admin/", "http://127.0.0.1:5180/admin/", "http://localhost:5180/", "http://[::1]:5180/"]) {
      const address = new URL(buildPersonalPurchaseUrl(consoleUrl, target));
      assert.equal(address.href, consoleUrl + hash);
      assert.equal(address.search, "");
      assert.equal(isPersonalPurchaseHash(address.hash), true);
      assert.deepEqual(parsePersonalPurchaseHash(address.hash), target);
    }
  }
});

test("a personal purchase link requires a configured HTTPS or loopback console address", () => {
  const target = { appKey: "fyrachron", tenantId: purchaseTenant, userId: "1" };
  for (const consoleUrl of [
    "", "/admin/", "//identity.example.test/admin/", "file:///admin/", "http://identity.example.test/",
    "http://127.0.0.1.example.test/", "http://192.168.1.4/", "https://user:pass@identity.example.test/",
    "https://identity.example.test/admin/?tenantId=foreign", "https://identity.example.test/admin/#/overview",
    "https://identity.example.test/admin/?", "https://identity.example.test/admin/#",
  ]) {
    assert.throws(() => buildPersonalPurchaseUrl(consoleUrl, target), TypeError, consoleUrl);
  }
});

test("personal purchase routes reject ambiguous identities, scope overrides and malformed targets", () => {
  const seats = { appKey: "fyrachron", tenantId: purchaseTenant, userId: "1" };
  const fileBox = { ...seats, appKey: "fyrafilebox", workspaceId: purchaseWorkspace };
  const build = target => buildPersonalPurchaseUrl("https://identity.example.test/", target);
  const hash = target => new URL(build(target)).hash;
  for (const target of [
    { ...seats, appKey: "unknown" }, { ...seats, tenantId: nilUUID }, { ...seats, tenantId: purchaseTenant.toUpperCase() },
    { ...seats, workspaceId: purchaseWorkspace }, { ...fileBox, workspaceId: undefined }, { ...fileBox, workspaceId: nilUUID },
    { ...fileBox, workspaceId: purchaseWorkspace.toUpperCase() },
    ...["", "0", "-1", "01", "1.0", "1e2", "9007199254740992", " 1", 1].map(userId => ({ ...seats, userId })),
  ]) {
    assert.throws(() => build(target), TypeError);
  }
  for (const malformed of [
    "#/purchase", "#/purchase?appKey=fyrachron", "#/purchase/", "#/purchase/unknown",
    hash(seats).replace("fyrachron", "unknown"), hash(seats).replace(purchaseTenant, nilUUID),
    hash(seats).replace(purchaseTenant, purchaseTenant.toUpperCase()), hash(seats).replace("userId=1", "userId=01"),
    hash(seats).replace("userId=1", "userId=9007199254740992"), hash(seats).replace("&userId=1", ""),
    hash(seats) + "&userId=1", hash(seats) + `&tenantId=${purchaseTenant}`, hash(seats) + "&returnTo=%2F",
    hash(seats) + `&workspaceId=${purchaseWorkspace}`, hash(fileBox).replace(`&workspaceId=${purchaseWorkspace}`, ""),
    hash(fileBox).replace(purchaseWorkspace, nilUUID), hash(fileBox) + `&workspaceId=${purchaseWorkspace}`,
  ]) {
    assert.equal(isPersonalPurchaseHash(malformed), true, malformed);
    assert.equal(parsePersonalPurchaseHash(malformed), null, malformed);
  }
  for (const other of ["", "#/overview", "#/purchases", "#/purchase-history", "#/apps/purchase"]) {
    assert.equal(isPersonalPurchaseHash(other), false, other);
    assert.equal(parsePersonalPurchaseHash(other), null, other);
  }
});

test("platform usage passes the complete time window and preserves unfiltered calls", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://control.test", tenantCode: "example",
    fetch: async (url, init) => {
      calls.push({ url: new URL(url), method: init.method });
      return jsonResponse({});
    },
  });
  const window = { periodStart: "2026-11-01T00:00:00Z", periodEnd: "2026-12-01T00:00:00Z" };
  await client.ai.getPlatformUsage();
  await client.ai.getPlatformUsage(window);
  await client.ai.getTenantUsage();
  await client.ai.getTenantUsage("a/b", window);
  assert.deepEqual(calls.map(({ url, method }) => [method, url.pathname, Object.fromEntries(url.searchParams)]), [
    ["GET", "/api/v1/platform/usage", {}],
    ["GET", "/api/v1/platform/usage", window],
    ["GET", "/api/v1/platform/tenants/example/usage", {}],
    ["GET", "/api/v1/platform/tenants/a%2Fb/usage", window],
  ]);
});

test("personal offers use the browser session and send only the selected offer on confirmation", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://control.test", credentials: "include", tenantId: "enterprise", workspaceId: "office",
    headers: { "X-Subject-Id": "other", "X-Fyraxbase-Session-Scope": "tenant" },
    fetch: async (url, init) => {
      const headers = new Headers(init.headers);
      for (const field of ["X-Tenant-Id", "X-Workspace-Id", "X-Subject-Id"]) assert.equal(headers.has(field), false);
      assert.equal(headers.get("X-Fyraxbase-Session-Scope"), "tenant");
      assert.equal(init.credentials, "include");
      assert.equal(init.body, undefined);
      calls.push([init.method, new URL(url).pathname + new URL(url).search]);
      return jsonResponse({});
    },
  });
  await client.iam.listPersonalTokenPackOffers();
  await client.iam.acceptPersonalTokenPackOffer("selected/id");
  await client.iam.listPersonalChronOffers();
  await client.iam.acceptPersonalChronOffer("selected/id");
  await client.iam.listPersonalXCodeOffers();
  await client.iam.acceptPersonalXCodeOffer("selected/id");
  await client.iam.listPersonalFileBoxOffers();
  await client.iam.acceptPersonalFileBoxOffer("selected/id");
  await client.iam.listPersonalConvertOffers();
  await client.iam.acceptPersonalConvertOffer("selected/id");
  assert.deepEqual(calls, [
    ["GET", "/api/v1/me/token-pack-offers"],
    ["POST", "/api/v1/me/token-pack-offers/selected%2Fid/accept"],
    ["GET", "/api/v1/me/apps/fyrachron/editor-seat-offers"],
    ["POST", "/api/v1/me/apps/fyrachron/editor-seat-offers/selected%2Fid/accept"],
    ["GET", "/api/v1/me/apps/fyraxcode/studio-seat-offers"],
    ["POST", "/api/v1/me/apps/fyraxcode/studio-seat-offers/selected%2Fid/accept"],
    ["GET", "/api/v1/me/apps/fyrafilebox/capacity-offers"],
    ["POST", "/api/v1/me/apps/fyrafilebox/capacity-offers/selected%2Fid/accept"],
    ["GET", "/api/v1/me/apps/fyraconvert/offers"],
    ["POST", "/api/v1/me/apps/fyraconvert/offers/selected%2Fid/accept"],
  ]);
});

test("tenant credit reads use the selected tenant and original budget", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://control.test",
    fetch: async (url, init) => {
      calls.push([init.method, new URL(url).pathname + new URL(url).search]);
      return jsonResponse({});
    },
  });
  await client.ai.getCreditBalance("a/b");
  await client.ai.listCreditCharges("a/b", "x/y");
  await client.ai.getCreditCharge("a/b", "other/id");
  await client.ai.getMonthlyStatement("a/b", "2026-12");
  await client.ai.getMonthlyStatement("a/b", "2026-11", { limit: 20, offset: 40 });
  assert.deepEqual(calls, [
    ["GET", "/api/v1/platform/tenants/a%2Fb/ai-credits/balance"],
    ["GET", "/api/v1/platform/tenants/a%2Fb/ai-credits/charges?appKey=x%2Fy"],
    ["GET", "/api/v1/platform/tenants/a%2Fb/ai-credits/charges/other%2Fid"],
    ["GET", "/api/v1/platform/tenants/a%2Fb/ai-credits/monthly-statement?month=2026-12"],
    ["GET", "/api/v1/platform/tenants/a%2Fb/ai-credits/monthly-statement?month=2026-11&limit=20&offset=40"],
  ]);
});

function sseResponse(chunks, status = 200) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("IAM Core: sends headers to real /api/v1/* endpoints and projects rafter.ai.auth-context.v1", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local/",
    token: "tok_v2_secret",
    tenantCode: "acme",
    tenantId: "ten_01",
    workspaceId: "ws_01",
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith("/api/v1/tenant/current")) {
        return jsonResponse({
          deploymentMode: "saas",
          tenantMode: "saas_multi_tenant",
          scope: "tenant",
          orgMode: "simple",
          platformConsoleEnabled: true,
          tenant: { id: "ten_01", code: "acme", name: "Acme Corp", status: "active" },
          actor: {
            id: "123",
            username: "alice",
            roles: ["tenant_admin"],
            permissions: ["iam:read", "ai:infer"],
          },
        });
      }
      if (String(url).endsWith("/api/v1/platform/tenants")) {
        return jsonResponse({
          items: [{ id: "ten_01", code: "acme", name: "Acme Corp", status: "active" }],
        });
      }
      if (String(url).endsWith("/api/v1/identity/users")) {
        return jsonResponse({
          items: [{ id: "123", username: "alice", displayName: "Alice", roles: ["tenant_admin"] }],
        });
      }
      return jsonResponse({ code: "not_found", message: "Not found" }, 404);
    },
  });

  const ctx = await client.iam.getAuthContext();
  assert.equal(ctx.schema_version, "rafter.ai.auth-context.v1");
  assert.equal(ctx.subject_id, "123");
  assert.equal(ctx.tenant_id, "ten_01");
  assert.equal(ctx.workspace_id, "ws_01");
  assert.equal(calls[0].init.headers["Authorization"], "Bearer tok_v2_secret");
  assert.equal(calls[0].init.headers["X-Tenant-Id"], "ten_01");
  assert.equal(calls[0].init.headers["X-Workspace-Id"], "ws_01");

  const tenants = await client.iam.listTenants();
  assert.equal(tenants.items.length, 1);
  assert.equal(tenants.items[0].code, "acme");

  const users = await client.iam.listUsers();
  assert.equal(users.items[0].displayName, "Alice");
});

test("Tenant creation returns the tenant on HTTP 201 and on an HTTP 200 idempotent replay", async () => {
  const tenant = { id: "e69d5ae2-49c3-4bff-ab62-8baebbb2cc6d", code: "beta", name: "Beta Corp", status: "active",
    tenantKind: "enterprise", settings: {}, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" };
  const input = { code: tenant.code, name: tenant.name, idempotencyKey: "tenant-beta-create-1" };
  const body = { code: input.code, name: input.name };
  const defaultAuthorization = { policyKey: "default", policyVersion: 3, capabilityCount: 2 };
  let calls = 0;
  const client = createFyraxbaseClient({
    baseUrl: "https://fyraxbase.local",
    fetch: async (url, init) => {
      assert.equal(new URL(url).pathname, "/api/v1/platform/tenants");
      assert.equal(init.method, "POST");
      assert.equal(init.headers["Idempotency-Key"], input.idempotencyKey);
      assert.deepEqual(JSON.parse(init.body), body);
      const idempotentReplay = calls++ > 0;
      return jsonResponse({ tenant, defaultAuthorization, idempotentReplay }, idempotentReplay ? 200 : 201);
    },
  });
  assert.deepEqual(await client.iam.createTenant(input), tenant);
  assert.deepEqual(await client.iam.createTenant(input), tenant);
  assert.equal(calls, 2);

  const directClient = createFyraxbaseClient({ baseUrl: "https://fyraxbase.local", fetch: async () => jsonResponse(tenant, 201) });
  assert.deepEqual(await directClient.iam.createTenant(input), tenant);
});

test("Editor seat contracts, installation approval, named assignments and the current user's eligibility use distinct routes", async () => {
  const requests = [];
  const receipt = { tenantId: "tenant-a", appKey: "fyrachron", installationStatus: "active" };
  const licenses = createFyraxbaseClient({
    baseUrl: "https://fyraxbase.local",
    tenantId: "ambient-tenant",
    workspaceId: "ambient-workspace",
    headers: { "X-Subject-Id": "untrusted" },
    fetch: async (url, init) => {
      for (const header of ["X-Tenant-Id", "X-Workspace-Id", "X-Subject-Id"]) assert.equal(init.headers[header], undefined);
      const path = new URL(url).pathname;
      requests.push([init.method, path, init.body ? JSON.parse(init.body) : null]);
      if (path.endsWith("/installation/activate")) return jsonResponse(receipt);
      return jsonResponse({ eligible: false, reason: "expired" });
    },
  }).licenses;
  const input = { contractRef: "C", lineRef: "L", quantity: 2, startsAt: "2026-01-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" };
  await licenses.getPlatformEditorSeatPool("tenant-a", "fyrachron");
  await licenses.deliverEditorSeats("tenant-a", "fyrachron", input);
  assert.deepEqual(await licenses.activateEditorSeatInstallation("tenant-a", "fyrachron"), receipt);
  await licenses.revokeEditorSeatGrant("tenant-a", "fyrachron", "grant-a");
  await licenses.getEditorSeatPool("fyrachron");
  await licenses.setEditorSeatAssignment("fyrachron", "72", true);
  await licenses.setEditorSeatAssignment("fyrachron", "72", false);
  assert.equal((await licenses.checkMyEditorSeat("fyrachron")).reason, "expired");
  const platform = "/api/v1/platform/tenants/tenant-a/apps/fyrachron/editor-seats";
  const tenant = "/api/v1/tenant/apps/fyrachron/editor-seats";
  assert.deepEqual(requests, [
    ["GET", platform, null], ["POST", platform + "/grants", input], ["POST", platform + "/installation/activate", null],
    ["POST", platform + "/grants/grant-a/revoke", null], ["GET", tenant, null],
    ["PUT", tenant + "/assignments/72", { assigned: true }], ["PUT", tenant + "/assignments/72", { assigned: false }],
    ["GET", "/api/v1/apps/fyrachron/editor-seat", null],
  ]);
});

test("Studio contracts, installation approval, assignments and current-user software capabilities use distinct scoped routes", async () => {
  const tenant = "tenant-a";
  const platform = "/api/v1/platform/tenants/tenant-a/apps/fyraxcode/studio-seats";
  const pool = "/api/v1/tenant/apps/fyraxcode/studio-seats";
  const self = "/api/v1/apps/fyraxcode/studio-seat";
  const receipt = { tenantId: tenant, appKey: "fyraxcode", installationStatus: "active" };
  const decision = { ...receipt, userId: "42", mode: "managed", edition: "standard", reason: "active_seat", design: true, orchestration: true, migration: false };
  const contract = { licenseKey: "standard", contractRef: "C1", lineRef: "L1", quantity: 2, startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-12-01T00:00:00Z" };
  const assignment = { edition: "standard", modules: ["orchestration", "migration"] };
  const requests = [];
  const clientForScope = (scope) => createFyraxbaseClient({
    baseUrl: "https://fyraxbase.local", tenantId: "ambient", workspaceId: "ambient",
    headers: { "X-Subject-Id": "99", "X-Fyraxbase-Session-Scope": scope },
    fetch: async (url, init) => {
      for (const key of ["X-Tenant-Id", "X-Workspace-Id", "X-Subject-Id"]) assert.equal(init.headers[key], undefined);
      const path = new URL(url).pathname;
      assert.equal(init.headers["X-Fyraxbase-Session-Scope"], path.startsWith(platform) ? "platform" : "tenant");
      requests.push([init.method, path, init.body ? JSON.parse(init.body) : null]);
      if (path === self) return jsonResponse(decision);
      if (path.endsWith("/installation/activate")) return jsonResponse(receipt);
      return jsonResponse({});
    },
  }).licenses;
  const operator = clientForScope("platform");
  await operator.getPlatformXCodeSeatPool(tenant);
  await operator.deliverXCodeSeats(tenant, contract);
  await operator.revokeXCodeSeatGrant(tenant, "grant-a");
  assert.deepEqual(await operator.activateXCodeSeatInstallation(tenant), receipt);
  const licenses = clientForScope("tenant");
  await licenses.getXCodeSeatPool();
  await licenses.setXCodeSeatAssignment("42", assignment);
  await licenses.setXCodeSeatAssignment("42", { edition: "advanced", modules: [] });
  await licenses.setXCodeSeatAssignment("42", { edition: "none", modules: [] });
  assert.deepEqual(await licenses.checkMyXCodeSeat(), decision);
  assert.deepEqual(requests, [
    ["GET", platform, null], ["POST", platform + "/grants", contract], ["POST", platform + "/grants/grant-a/revoke", null],
    ["POST", platform + "/installation/activate", null], ["GET", pool, null], ["PUT", pool + "/assignments/42", assignment],
    ["PUT", pool + "/assignments/42", { edition: "advanced", modules: [] }],
    ["PUT", pool + "/assignments/42", { edition: "none", modules: [] }], ["GET", self, null],
  ]);
});

test("seat candidate search encodes paging and avoids sending ambient scope or reloading candidates on writes", async () => {
  const requests = [];
  const page = { items: [{ userId: "42", displayName: "测试 + &" }], nextOffset: 20 };
  const licenses = createFyraxbaseClient({
    baseUrl: "https://fyraxbase.local",
    tenantId: "ambient-tenant",
    workspaceId: "ambient-workspace",
    headers: { "X-Subject-Id": "untrusted", "X-Fyraxbase-Session-Scope": "tenant" },
    fetch: async (url, init) => {
      for (const key of ["X-Tenant-Id", "X-Workspace-Id", "X-Subject-Id"]) assert.equal(init.headers[key], undefined);
      assert.equal(init.headers["X-Fyraxbase-Session-Scope"], "tenant");
      const path = new URL(url);
      requests.push([init.method, path.pathname, Object.fromEntries(path.searchParams), init.body ? JSON.parse(init.body) : null]);
      return jsonResponse(page);
    },
  }).licenses;
  const chron = "/api/v1/tenant/apps/fyrachron/editor-seats";
  const studio = "/api/v1/tenant/apps/fyraxcode/studio-seats";
  const options = { includeCandidates: false };
  const withoutCandidates = { includeCandidates: "false" };
  const query = { q: "测试 + &", limit: 10, offset: 0 };
  const edition = { edition: "standard", modules: ["orchestration"] };

  assert.deepEqual(await licenses.listEditorSeatCandidates("fyrachron", query), page);
  assert.deepEqual(await licenses.listXCodeSeatCandidates({ offset: 20 }), page);
  await licenses.getEditorSeatPool("fyrachron", options);
  await licenses.setEditorSeatAssignment("fyrachron", "42", true, options);
  await licenses.getXCodeSeatPool(options);
  await licenses.setXCodeSeatAssignment("42", edition, options);

  assert.deepEqual(requests, [
    ["GET", chron + "/candidates", { q: query.q, limit: "10", offset: "0" }, null],
    ["GET", studio + "/candidates", { offset: "20" }, null],
    ["GET", chron, withoutCandidates, null],
    ["PUT", chron + "/assignments/42", withoutCandidates, { assigned: true }],
    ["GET", studio, withoutCandidates, null],
    ["PUT", studio + "/assignments/42", withoutCandidates, edition],
  ]);
});

test("FileBox capacity reads and contract deliveries use only the explicitly selected tenant and workspace", async () => {
  const path = "/api/v1/platform/tenants/t%2F1/workspaces/w%202/apps/fyrafilebox/capacity";
  const paid = { contractRef: "C1", lineRef: "1", version: 1, quotaBytes: "100000000000", startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" };
  const stopped = { contractRef: "C1", lineRef: "1", version: 2, quotaBytes: "0", startsAt: "2026-12-15T00:00:00Z" };
  const lookup = { contractRef: "签约/C #3?", lineRef: "存储/1", version: 7 };
  const historical = { ...paid, ...lookup, id: "old-grant", tenantId: "t/1", workspaceId: "w 2" };
  const overview = { tenantId: "t/1", workspaceId: "w 2", workspaceName: "Project", mode: "space", grants: [] };
  const requests = [];
  const licenses = createFyraxbaseClient({
    baseUrl: "https://fyraxbase.local", tenantId: "ambient", workspaceId: "ambient",
    headers: { "X-Subject-Id": "42", "X-Fyraxbase-Session-Scope": "platform" },
    fetch: async (url, init) => {
      for (const key of ["X-Tenant-Id", "X-Workspace-Id", "X-Subject-Id"]) assert.equal(init.headers[key], undefined);
      assert.equal(init.headers["X-Fyraxbase-Session-Scope"], "platform");
      const input = init.body ? JSON.parse(init.body) : null;
      const requestUrl = new URL(url);
      assert.equal(requestUrl.search, "");
      requests.push([init.method, requestUrl.pathname, input]);
      if (requestUrl.pathname.endsWith("/lookup")) return jsonResponse(historical);
      return jsonResponse(input ? { id: "g-" + input.version, tenantId: "t/1", workspaceId: "w 2", ...input } : overview);
    },
  }).licenses;
  assert.deepEqual(await licenses.getPlatformFileBoxCapacity("t/1", "w 2"), overview);
  assert.equal((await licenses.deliverFileBoxCapacity("t/1", "w 2", paid)).quotaBytes, paid.quotaBytes);
  assert.equal((await licenses.deliverFileBoxCapacity("t/1", "w 2", stopped)).id, "g-2");
  assert.deepEqual(await licenses.lookupPlatformFileBoxCapacityGrant("t/1", "w 2", lookup), historical);
  assert.deepEqual(requests, [["GET", path, null], ["POST", path + "/grants", paid], ["POST", path + "/grants", stopped], ["POST", path + "/grants/lookup", lookup]]);
});

test("Workspace declaration discovery preserves manifest keys and workspace-eligible candidates", async () => {
  const declarations = [
    {
      declarationKey: "recordings",
      requiredCapability: "storage",
      candidates: [{ providerBindingId: "shared-1", providerCapability: "storage", displayName: "Archive" }],
    },
    { declarationKey: "thumbnails", requiredCapability: "storage", candidates: [] },
  ];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    tenantId: "tenant-1",
    workspaceId: "workspace A",
    fetch: async (url, init) => {
      assert.equal(init.method, "GET");
      assert.equal(init.headers["X-Tenant-Id"], "tenant-1");
      assert.equal(init.headers["X-Workspace-Id"], "workspace A");
      assert.equal(new URL(url).pathname, "/api/v1/workspaces/workspace%20A/apps/video%20app/resources");
      return jsonResponse({ items: declarations });
    },
  });
  assert.deepEqual(await client.ai.listWorkspaceResourceDeclarations("workspace A", "video app"), { items: declarations });
});

test("Tenant grants preserve binding references through reads, replacements and explicit removal", async () => {
  const fixture = new URL("../../../contracts/examples/platform-tenant-grant-list.json", import.meta.url);
  const page = JSON.parse(readFileSync(fixture, "utf8"));
  const original = page.items[0];
  const second = { ...original.providerBindings[0], bindingId: "10000000-0000-4000-8000-000000000002" };
  const references = [...original.providerBindings, second];
  let stored = { ...original, providerBindings: references };
  const writes = [];
  const path = `/api/v1/platform/tenants/${stored.tenantCode}/grants`;
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    fetch: async (url, init) => {
      if (init.method === "GET") {
        assert.equal(new URL(url).pathname, path);
        return jsonResponse({ ...page, items: [stored] });
      }
      assert.equal(init.method, "PUT");
      assert.equal(new URL(url).pathname, `${path}/${stored.capabilityKey}`);
      const input = JSON.parse(init.body);
      writes.push(input);
      if (input.expectedVersion !== stored.version) {
        return jsonResponse({ code: "platform_tenant_grant_version_conflict" }, 409);
      }
      const bindings = references.filter((ref) => input.providerBindingIds?.includes(ref.bindingId));
      stored = { ...stored, enabled: input.enabled, limits: input.limits, providerBindings: bindings, version: stored.version + 1 };
      return jsonResponse(stored);
    },
  });
  const { items, pagination } = await client.iam.listTenantGrants(original.tenantCode);
  const [grant] = items;
  const ids = references.map((ref) => ref.bindingId);
  assert.deepEqual(pagination, page.pagination);
  assert.deepEqual(grant, { ...stored, providerBindingIds: ids });

  const replace = (current, enabled, bindingIds) =>
    client.iam.replaceTenantGrant(original.tenantCode, original.capabilityKey, {
      expectedVersion: current.version, enabled, limits: current.limits, providerBindingIds: bindingIds,
    });
  const disabled = await replace(grant, false, grant.providerBindingIds);
  assert.deepEqual(writes[0], {
    expectedVersion: original.version, enabled: false, limits: original.limits, providerBindingIds: ids,
  });
  assert.deepEqual(disabled, { ...stored, providerBindingIds: ids });
  const enabled = await replace(disabled, true, disabled.providerBindingIds);
  assert.deepEqual(enabled.providerBindings, references);
  assert.deepEqual(enabled.providerBindingIds, ids);
  await assert.rejects(replace(grant, true, []), (err) =>
    err instanceof FyraxbaseApiError && err.status === 409 && err.code === "platform_tenant_grant_version_conflict");
  const cleared = await replace(enabled, true, []);
  assert.deepEqual(writes.at(-1).providerBindingIds, []);
  assert.deepEqual(cleared.providerBindings, []);
  assert.deepEqual(cleared.providerBindingIds, []);
});

test("Tenant grants retain existing ID-only responses from older consumers", async () => {
  const grant = { capabilityKey: "shared.storage", enabled: true, version: 1, providerBindingIds: ["binding-old"] };
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    fetch: async (url, init) => {
      if (init.method !== "GET") return jsonResponse(grant);
      assert.equal(new URL(url).search, "?limit=20&offset=40");
      return jsonResponse({ grants: [grant] });
    },
  });
  const page = await client.iam.listTenantGrants("acme", { limit: 20, offset: 40 });
  assert.deepEqual(page.items, [grant]);
  assert.deepEqual(page.grants, [grant]);
  const updated = await client.iam.replaceTenantGrant("acme", grant.capabilityKey, {
    expectedVersion: 0, enabled: true, providerBindingIds: ["request-id"],
  });
  assert.deepEqual(updated, grant);
});

test("App & Action Registry: current apps, module configuration, and authorization diagnostics", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_app",
    tenantCode: "acme",
    fetch: async (url, init) => {
      calls.push({
        url: String(url),
        method: init.method,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (String(url).endsWith("/api/v1/apps/current")) {
        return jsonResponse({
          items: [{ appKey: "rafter-pro", name: "Rafter Pro", status: "active", modules: ["ai"] }],
        });
      }
      if (String(url).endsWith("/api/v1/apps/rafter-pro/module-configuration")) {
        const result = jsonResponse({
          appKey: "rafter-pro",
          tenantId: "acme",
          scope: "tenant",
          revision: 2,
          policyRevision: 1,
          policyFingerprint: "sha256:example",
          contractVersion: "application-module-configuration/v1",
          reconfirmationRequired: false,
          modules: [{ moduleKey: "ai", displayName: "AI", availability: "optional", dependsOn: [] }],
          enabledModules: [],
        });
        result.headers.set("X-Fyraxbase-Module-Configuration-Mode", "retained-reduction-only");
        return result;
      }
      if (String(url).endsWith("/api/v1/diagnostics/authorization")) {
        return jsonResponse({
          allowed: true,
          reason: "matched_role_policy",
        });
      }
      return jsonResponse({ code: "not_found", message: "Not found" }, 404);
    },
  });

  const apps = await client.apps.listCurrentApps();
  assert.equal(apps.items[0].appKey, "rafter-pro");

  const cfg = await client.apps.updateModuleConfiguration("rafter-pro", {
    expectedRevision: 1, expectedPolicyRevision: 1, policyFingerprint: "sha256:example",
    enabledModules: [], confirmEnablement: false,
  });
  assert.equal(cfg.modules[0].moduleKey, "ai");
  assert.equal(cfg.reductionOnly, true);
  assert.deepEqual(calls[1].body.enabledModules, []);

  const decision = await client.apps.explainAuthorization({
    appKey: "rafter-pro",
    permission: "ai:inference:run",
    workspaceId: "ws_01",
  });
  assert.equal(decision.allowed, true);
  assert.equal(calls[2].body.action, "ai:inference:run");
  assert.equal(calls[2].body.permission, undefined);
});

test("Resource & AI Gateway: model routes (rafter.ai.model-route.v1) and F2 SSE streaming with keepalive & tools", async () => {
  let capturedInferenceBody;
  let capturedIdempotencyKey;
  let capturedCatalogHeaders;
  let capturedStreamHeaders;
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_ai",
    tenantId: "ten_01",
    tenantCode: "acme",
    workspaceId: "ws_01",
    fetch: async (url, init) => {
      if (String(url).includes("/api/v1/resources/ai-model-deployments")) {
        capturedCatalogHeaders = init.headers;
        return jsonResponse({
          bindingRevision: "bind-rev-1",
          items: [
            {
              deploymentRef: "deepseek-chat-prod",
              deploymentRevision: "dep-rev-2",
              model: "deepseek-chat",
              capabilities: ["chat_completion", "function_tools"],
            },
          ],
        });
      }
      if (String(url).endsWith("/api/v1/resources/ai-model-inference:stream")) {
        capturedStreamHeaders = init.headers;
        capturedInferenceBody = JSON.parse(String(init.body));
        capturedIdempotencyKey = init.headers["Idempotency-Key"];
        return sseResponse([
          'event: accepted\ndata: {"type":"accepted","deploymentRef":"deepseek-chat-prod","deploymentRevision":"dep-rev-2"}\n\n',
          ": keepalive\n\n",
          'event: delta\ndata: {"sequence":1,"content":"Hello "}\n\n',
          'event: delta\ndata: {"sequence":2,"tool_calls":[{"index":0,"id":"tc_1","type":"function","function":{"name":"get_weather","arguments":"{\\"city\\":\\"Shanghai\\"}"}}]}\n\n',
          ": keepalive\n",
          'event: completed\ndata: {"deploymentRef":"deepseek-chat-prod","finishReason":"tool_calls","usage":{"inputTokens":12,"outputTokens":8,"totalTokens":20}}\n\n',
        ]);
      }
      return jsonResponse({ code: "bad_request", message: "Unexpected endpoint" }, 400);
    },
  });

  const routes = await client.ai.listModelRoutes({ workspace: "ws_01", declarationKey: "ai-chat" });
  assert.equal(routes.length, 1);
  assert.equal(routes[0].schema_version, "rafter.ai.model-route.v1");
  assert.equal(routes[0].deployment_key, "deepseek-chat-prod");
  assert.equal(routes[0].binding_revision, "bind-rev-1");

  const events = [];
  for await (const evt of client.ai.streamInference({
    workspace: "ws_01",
    declarationKey: "ai-chat",
    deploymentRef: "deepseek-chat-prod",
    expectedBindingRevision: "bind-rev-1",
    expectedDeploymentRevision: "dep-rev-2",
    idempotencyKey: "idem-test-001",
    toolChoice: "auto",
    messages: [{ role: "user", content: "Weather in Shanghai?" }],
    tools: [
      {
        type: "function",
        function: {
          name: "get_weather",
          description: "Get weather for a city",
          parameters: {
            type: "object",
            properties: { city: { type: "string" } },
            required: ["city"],
          },
        },
      },
    ],
  })) {
    events.push(evt);
  }

  assert.equal(capturedCatalogHeaders["X-Tenant-Id"], undefined);
  assert.equal(capturedCatalogHeaders["X-Workspace-Id"], undefined);
  assert.equal(capturedStreamHeaders["X-Tenant-Id"], undefined);
  assert.equal(capturedStreamHeaders["X-Workspace-Id"], undefined);
  assert.equal(capturedIdempotencyKey, "idem-test-001");
  assert.equal(capturedInferenceBody.workspace, "ws_01");
  assert.equal(capturedInferenceBody.deploymentRef, "deepseek-chat-prod");
  assert.equal(capturedInferenceBody.tool_choice, "auto");
  assert.equal(capturedInferenceBody.tools[0].function.name, "get_weather");
  assert.equal(events.length, 4);
  assert.equal(events[0].type, "accepted");
  assert.equal(events[1].type, "delta");
  assert.equal(events[2].tool_calls[0].function.name, "get_weather");
  assert.equal(events[3].type, "completed");
  assert.equal(events[3].usage.totalTokens, 20);
});

test("API error handling throws FyraxbaseApiError", async () => {
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    fetch: async () =>
      jsonResponse({ code: "permission_denied", message: "Action denied by policy" }, 403),
  });

  await assert.rejects(
    () => client.iam.listTenants(),
    (err) => {
      assert.ok(err instanceof FyraxbaseApiError);
      assert.equal(err.status, 403);
      assert.equal(err.code, "permission_denied");
      return true;
    }
  );
});

test("Full onboarding flows: login, providers/bindings, manifests, workspace app enable, roles, and audit", async () => {
  const seen = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_admin",
    fetch: async (url, init) => {
      seen.push(`${init.method} ${new URL(String(url)).pathname}`);
      return jsonResponse({ ok: true, id: "res_1", items: [], permissions: ["a:b"] });
    },
  });

  await client.iam.login({ username: "admin", password: "secret" });
  await client.iam.authorizeDesktopPKCE({
    clientId: "rafter-desktop",
    redirectUri: "http://127.0.0.1:49200/callback",
    codeChallenge: "a".repeat(43),
  });
  await client.iam.exchangeDesktopPKCEToken({
    clientId: "rafter-desktop",
    code: "code_1",
    codeVerifier: "b".repeat(43),
    redirectUri: "http://127.0.0.1:49200/callback",
  });
  await client.iam.listDesktopSessions();
  await client.iam.revokeDesktopSession("dsk_1");
  await client.iam.updateRolePermissions("role_1", ["platform.tenants.read"]);
  await client.iam.listAuditEvents(true);
  await client.apps.putRuntimeManifest("rafter-pro", { name: "Rafter Pro", version: "2.0.0", modules: ["ai"] });
  await client.apps.enableWorkspaceApp("ws_1", "rafter-pro");
  await client.apps.getModuleConfiguration("rafter-pro", "ws_1");
  await client.ai.createProviderInstance({ typeKey: "storage.s3-compatible", name: "MinIO Prod" });
  await client.ai.testProviderInstance("prov_1");
  await client.ai.createProviderBinding({
    providerInstanceId: "prov_1",
    scopeType: "workspace",
    scopeId: "ws_1",
    declarationKey: "object-storage",
  });

  assert.deepEqual(seen, [
    "POST /api/v1/auth/login",
    "POST /api/v1/auth/desktop/authorize",
    "POST /api/v1/auth/desktop/token",
    "GET /api/v1/auth/desktop/sessions",
    "POST /api/v1/auth/desktop/sessions/dsk_1:revoke",
    "PUT /api/v1/identity/roles/role_1/permissions",
    "GET /api/v1/platform/audit-events",
    "PUT /api/v1/platform/apps/runtime-manifests/rafter-pro",
    "POST /api/v1/workspaces/ws_1/apps",
    "GET /api/v1/workspaces/ws_1/apps/rafter-pro/module-configuration",
    "POST /api/v1/provider-instances",
    "POST /api/v1/provider-instances/prov_1/test",
    "POST /api/v1/provider-bindings",
  ]);
});

test("Rafter Pro AI Seam Bridges: toRafterConsumerContextV3 & createRafterGovernedModelBridge", async () => {
  const v3 = toRafterConsumerContextV3(
    {
      deploymentMode: "saas",
      tenantMode: "saas_multi_tenant",
      scope: "tenant",
      orgMode: "simple",
      platformConsoleEnabled: true,
      tenant: { id: "ten-01", code: "acme", name: "Acme", status: "active" },
      actor: {
        id: "usr-42",
        username: "alice",
        roles: ["tenant_admin"],
        permissions: ["ai.infer", "ai.infer", "workspace.read"],
      },
    },
    {
      workspaceId: "ws-01",
      sessionEpoch: "epoch-7",
      issuedAt: "2026-11-26T10:00:00.000Z",
      ttlSeconds: 1800,
    }
  );
  assert.equal(v3.version, "fyraxbase.consumer-context.v3");
  assert.equal(v3.source, "fyraxbase-v3");
  assert.deepEqual(v3.subject, { id: "usr-42" });
  assert.deepEqual(v3.tenant, { id: "ten-01" });
  assert.deepEqual(v3.workspace, { id: "ws-01" });
  assert.deepEqual(v3.session, { epoch: "epoch-7" });
  assert.deepEqual(v3.permissions, ["ai.infer", "workspace.read"]);
  assert.equal(v3.expiresAt, "2026-11-26T10:30:00.000Z");

  let capturedBody;
  let capturedIdemKey;
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_workload",
    tenantId: "ten-01",
    workspaceId: "ws-01",
    fetch: async (url, init) => {
      if (String(url).includes("/api/v1/resources/ai-model-deployments")) {
        return jsonResponse({
          workspace: "ws-01",
          declarationKey: "assistant",
          bindingRevision: "sha256:bind",
          items: [
            {
              deploymentRef: "chat",
              deploymentRevision: "sha256:dep",
              displayName: "DeepSeek Chat",
              status: "active",
              capabilities: ["chat_completion", "function_tools"],
              maxOutputTokens: 256,
            },
          ],
        });
      }
      capturedBody = JSON.parse(String(init.body));
      capturedIdemKey = init.headers["Idempotency-Key"];
      return sseResponse([
        'event: accepted\ndata: {"deploymentRef":"chat","deploymentRevision":"sha256:dep"}\n\n',
        'event: delta\ndata: {"sequence":1,"content":"OK"}\n\n',
        'event: completed\ndata: {"deploymentRef":"chat","deploymentRevision":"sha256:dep","finishReason":"stop","usage":{"inputTokens":5,"outputTokens":2,"totalTokens":7}}\n\n',
      ]);
    },
  });

  const bridge = createRafterGovernedModelBridge(client, {
    declarationKey: "assistant",
    idempotencyKeyFactory: () => "bridge-idem-1",
  });
  const catalog = await bridge.fetchCatalog({ workspaceId: "ws-01" });
  assert.equal(catalog.items[0].deploymentRef, "chat");

  const events = [];
  for await (const evt of bridge.streamInference({
    workspaceId: "ws-01",
    deploymentRef: "chat",
    expectedBindingRevision: "sha256:bind",
    expectedDeploymentRevision: "sha256:dep",
    toolChoice: "auto",
    tools: [
      {
        type: "function",
        function: {
          name: "lookup",
          description: "Lookup",
          parameters: { type: "object" },
          strict: true,
        },
      },
    ],
    messages: [
      { role: "user", content: "hi" },
      {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            index: 0,
            id: "tc_1",
            type: "function",
            function: { name: "old_tool", arguments: "{}" },
          },
        ],
      },
      { role: "tool", tool_call_id: "tc_1", content: "done" },
    ],
  })) {
    events.push(evt);
  }
  assert.equal(capturedIdemKey, "bridge-idem-1");
  assert.equal(capturedBody.tool_choice, "auto");
  assert.equal(capturedBody.tools[0].function.strict, undefined);
  assert.equal(capturedBody.messages[1].tool_calls[0].index, undefined);
  assert.equal(events[events.length - 1].type, "completed");
});

test("IAM & Workspace Deep Governance: user/role lifecycle, workspace members/roles/resource bindings, sessions, org units, audit filters, and 204 responses", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_gov",
    fetch: async (url, init) => {
      const path = String(url).replace("https://api.fyraxbase.local", "");
      requests.push({
        method: init.method,
        path,
        headers: init.headers,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (init.method === "DELETE" && path === "/api/v1/provider-bindings/bind-99") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ ok: true, status: "ok", members: [], roles: [], permissions: [], units: [], items: [] });
    },
  });

  await client.iam.updateUser("42", { displayName: "Bob", roles: ["vms_ops"], disabled: false });
  await client.iam.resetUserPassword("42", "NewPass!2026");
  await client.iam.deleteUser("42");
  await client.iam.updateRole("7", { name: "vms-ops", description: "Ops" });
  await client.iam.copyRole("7", { name: "vms-ops-night" });
  await client.iam.deleteRole("7");
  await client.iam.listWorkspaceMembers("ws-1");
  await client.iam.addWorkspaceMember("ws-1", "42");
  await client.iam.listWorkspaceRoles("ws-1");
  await client.iam.createWorkspaceRole("ws-1", { key: "viewer", name: "Viewer", permissions: ["channels.read"] });
  await client.iam.listWorkspacePermissions("ws-1", "fyravms");
  await client.iam.assignWorkspaceMemberRole("ws-1", "42", "viewer");
  await client.iam.revokeWorkspaceMemberRole("ws-1", { userId: "42", roleKey: "viewer", assignmentId: "asg-1" });
  await client.iam.updateWorkspace("ws-1", { name: "HQ VMS", expectedUpdatedAt: "2026-11-27T00:00:00Z" });
  await client.iam.archiveWorkspace("ws-1", "2026-11-27T00:00:00Z");
  await client.iam.listPersonalSessions();
  await client.iam.revokeOtherPersonalSessions("CurrentPass!2026");
  await client.iam.createOrgStructure({ code: "ops", name: "Operations" });
  await client.iam.listOrgUnits("ops");
  await client.iam.createOrgUnit("ops", { code: "sec", name: "Security", unitType: "department" });
  await client.iam.listAuditEvents(false, { action: "tenant.user.update", outcome: "success", limit: 20 });
  await client.iam.createTenant({ code: "beta", name: "Beta Corp", idempotencyKey: "idem-beta-1" });
  await client.iam.suspendTenant("beta", "2026-11-27T00:00:00Z");
  await client.iam.resumeTenant("beta", "2026-11-27T00:00:00Z");
  await client.iam.listTenantGrants("beta");
  await client.iam.replaceTenantGrant("beta", "app.fyravms", { expectedVersion: 1, enabled: true });
  await client.ai.getWorkspaceResourceBinding("ws-1", "fyravms", "recordings");
  await client.ai.replaceWorkspaceResourceBinding("ws-1", "fyravms", "recordings", {
    providerBindingId: "bind-1",
    enabled: true,
    expectedVersion: 0,
  });
  await client.ai.deleteProviderBinding("bind-99", 3);

  assert.equal(requests[0].method, "PUT");
  assert.equal(requests[0].path, "/api/v1/identity/users/42");
  assert.deepEqual(requests[0].body, { displayName: "Bob", roles: ["vms_ops"], disabled: false });
  assert.equal(requests[1].path, "/api/v1/identity/users/42/reset-password");
  assert.equal(requests[4].path, "/api/v1/identity/roles/7/copy");
  assert.equal(requests[10].path, "/api/v1/workspaces/ws-1/permissions?appKey=fyravms");
  assert.equal(requests[12].method, "DELETE");
  assert.equal(requests[12].path, "/api/v1/workspaces/ws-1/members/roles");
  assert.equal(requests[12].body.assignmentId, "asg-1");
  assert.equal(requests[17].path, "/api/v1/org-structures");
  assert.deepEqual(requests[17].body, { key: "ops", name: "Operations", structureType: "management" });
  assert.equal(requests[20].path, "/api/v1/audit/events?action=tenant.user.update&outcome=success&limit=20");
  assert.equal(requests[21].headers["Idempotency-Key"], "idem-beta-1");
  assert.equal(requests[27].path, "/api/v1/workspaces/ws-1/apps/fyravms/resources/recordings");
  assert.deepEqual(requests[28].body, { expectedVersion: 3 });
});

test("R6 Go Wire Parity: Provider CAS lifecycle, SecretRefs, Health, Bindings, Manifest Idempotency, Personal Account, Org Archive & Platform Governance", async () => {
  const requests = [];
  const fixture = new URL("../../../contracts/examples/provider-test-result.json", import.meta.url);
  const { health } = JSON.parse(readFileSync(fixture, "utf8"));
  const unknownHealth = { providerInstanceId: "prov-1", status: "unknown", diagnostics: [] };
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_r6",
    tenantId: "ten-01",
    workspaceId: "ws-01",
    fetch: async (url, init) => {
      const path = String(url).replace("https://api.fyraxbase.local", "");
      requests.push({
        method: init.method,
        path,
        headers: init.headers,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (path.endsWith("/health")) {
        return jsonResponse(path.startsWith("/api/v1/platform/") ? unknownHealth : health);
      }
      return jsonResponse({ id: "prov-1", status: "draft", version: 2, reauthenticationRequired: true });
    },
  });

  // 1. Personal profile & password self-service
  await client.iam.updatePersonalProfile({ displayName: "Alice Pro" });
  await client.iam.changePersonalPassword({ currentPassword: "Old!1", newPassword: "New!2" });

  // 2. Provider create/update/secret-refs/health/activate/disable (tenant + platform scopes)
  await client.ai.createProviderInstance({
    providerTypeKey: "storage.s3-compatible",
    name: "RustFS Main",
    config: { endpoint: "https://s3.internal", bucket: "vms-rec", useSsl: true, pathStyle: true },
  });
  await client.ai.updateProviderInstance("prov-1", {
    name: "RustFS Main v2",
    status: "draft",
    config: { endpoint: "https://s3.internal", bucket: "vms-rec" },
    expectedVersion: 1,
  });
  await client.ai.updateProviderSecretRefs(
    "prov-1",
    { access_key: "vault:sec/s3#ak", secret_key: "vault:sec/s3#sk" },
    2
  );
  assert.deepEqual(await client.ai.getProviderHealth(health.providerInstanceId), health);
  await client.ai.activateProviderInstance("prov-1", 3);
  await client.ai.disableProviderInstance("prov-1", 4);
  await client.ai.listProviderInstances(true);

  // 3. Provider binding create + update with CAS
  await client.ai.createProviderBinding({
    providerInstanceId: "prov-1",
    capability: "storage",
    mode: "enabled",
  });
  await client.ai.updateProviderBinding("bind-1", {
    providerInstanceId: "prov-1",
    capability: "storage",
    mode: "disabled",
    expectedVersion: 2,
  });

  // 4. Platform runtime manifest admission strips tenant/workspace headers & sets Idempotency-Key
  await client.apps.putRuntimeManifest("fyravms", {
    manifest: { appKey: "fyravms", displayName: "Fyra VMS", version: "2.1.0" },
    status: "active",
    idempotencyKey: "idem-manifest-1",
  });

  // 5. Org update/archive & unit update/archive
  await client.iam.updateOrgStructure("ops", {
    name: "Ops v2",
    structureType: "management",
    expectedUpdatedAt: "2026-11-27T00:00:00Z",
  });
  await client.iam.archiveOrgStructure("ops", "2026-11-27T00:00:00Z");
  await client.iam.updateOrgUnit("ops", "u-1", {
    name: "SOC",
    unitType: "department",
    expectedUpdatedAt: "2026-11-27T00:00:00Z",
  });
  await client.iam.archiveOrgUnit("ops", "u-1", "2026-11-27T00:00:00Z");

  // 6. Platform operator accounts & roles
  await client.iam.listPlatformAccounts();
  await client.iam.listPlatformRoles();
  await client.iam.updatePlatformRolePermissions("role-1", ["platform.tenants.read"]);

  assert.equal(requests[0].method, "PATCH");
  assert.equal(requests[0].path, "/api/v1/auth/profile");
  assert.equal(requests[1].path, "/api/v1/auth/password");
  assert.deepEqual(requests[2].body, {
    providerTypeKey: "storage.s3-compatible",
    name: "RustFS Main",
    status: "draft",
    config: { endpoint: "https://s3.internal", bucket: "vms-rec", useSsl: true, pathStyle: true },
  });
  assert.deepEqual(requests[4].body, {
    secretRefs: { access_key: "vault:sec/s3#ak", secret_key: "vault:sec/s3#sk" },
    expectedVersion: 2,
  });
  assert.equal(requests[5].path, `/api/v1/provider-instances/${health.providerInstanceId}/health`);
  assert.deepEqual(requests[6].body, { expectedVersion: 3 });
  assert.deepEqual(requests[7].body, { expectedVersion: 4 });
  assert.equal(requests[8].path, "/api/v1/platform/provider-instances");
  assert.equal(requests[8].headers["X-Tenant-Id"], undefined);
  assert.deepEqual(requests[9].body, {
    providerInstanceId: "prov-1",
    capability: "storage",
    mode: "enabled",
  });
  assert.equal(requests[10].method, "PUT");
  assert.equal(requests[10].body.expectedVersion, 2);
  assert.equal(requests[11].headers["Idempotency-Key"], "idem-manifest-1");
  assert.equal(requests[11].headers["X-Workspace-Id"], undefined);
  assert.equal(requests[11].body.manifest.appKey, "fyravms");
  assert.equal(requests[12].method, "PUT");
  assert.equal(requests[13].path, "/api/v1/org-structures/ops/archive");
  assert.equal(requests[14].path, "/api/v1/org-structures/ops/units/u-1");
  assert.equal(requests[15].path, "/api/v1/org-structures/ops/units/u-1/archive");
  assert.equal(requests[16].path, "/api/v1/platform/accounts");
  assert.equal(requests[17].path, "/api/v1/platform/roles");
  assert.equal(requests[18].path, "/api/v1/platform/roles/role-1/permissions");
  assert.deepEqual(await client.ai.getProviderHealth("prov-1", true), unknownHealth);
  assert.equal(requests.at(-1).path, "/api/v1/platform/provider-instances/prov-1/health");
  assert.equal(requests.at(-1).headers["X-Tenant-Id"], undefined);
});

test("App Registry listCurrentApps normalizes Go wire `key` into `appKey` while preserving metadata", async () => {
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_apps",
    fetch: async () =>
      jsonResponse({
        items: [
          {
            key: "fyravms",
            name: "视频管理",
            description: "视频监控与云端录像",
            entry: { type: "url", path: "/vms", url: "http://127.0.0.1:5180/", urlConfigKey: "FYRAVMS_URL" },
          },
          {
            appKey: "rafter-pro",
            name: "Rafter Pro",
            status: "active",
            modules: ["ai"],
          },
        ],
      }),
  });

  const apps = await client.apps.listCurrentApps();
  assert.equal(apps.items.length, 2);
  assert.equal(apps.items[0].appKey, "fyravms");
  assert.equal(apps.items[0].key, "fyravms");
  assert.equal(apps.items[0].name, "视频管理");
  assert.equal(apps.items[0].description, "视频监控与云端录像");
  assert.equal(apps.items[0].entry?.url, "http://127.0.0.1:5180/");
  assert.equal(apps.items[0].entry?.path, "/vms");
  assert.equal(apps.items[1].appKey, "rafter-pro");
  assert.equal(apps.items[1].status, "active");
});

test("R7 Hybrid Resource Supply & Billing Attribution: platform resource-policy, management summary, header stripping, and route attribution", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_platform",
    tenantId: "ten-01",
    tenantCode: "acme",
    workspaceId: "ws-01",
    headers: {
      "X-Fyraxbase-Tenant-Code": "spoofed-tenant",
      "X-Tenant-Code": "spoofed-code",
    },
    fetch: async (url, init) => {
      const path = String(url).replace("https://api.fyraxbase.local", "");
      requests.push({
        method: init.method,
        path,
        headers: init.headers,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (path === "/api/v1/platform/tenants/acme/apps/rafter-pro/resource-policy" && init.method === "GET") {
        return jsonResponse({
          tenantId: "ten-01",
          tenantCode: "acme",
          appKey: "rafter-pro",
          policyVersion: "sha256:v1",
          declaration: {
            layer: "application_declaration",
            status: "available",
            sourceAuthority: "fyraxbase_runtime_app_manifests.manifest_json.resourceRequirements",
            items: [{ declarationKey: "ai_model", resourceType: "ai_model", mode: "required" }],
          },
          tenantPolicy: {
            layer: "tenant_policy",
            status: "available",
            sourceAuthority: "fyraxbase_tenant_app_resource_policies",
            items: [
              {
                resourceType: "ai_model",
                declarationKey: "ai_model",
                enabled: true,
                supplyScope: "platform_provided",
                allowPersonalByok: false,
                allowedCapabilities: ["chat_completion"],
                allowedSupplyIds: [],
              },
            ],
          },
          notComposedLayers: [],
          diagnostics: [],
        });
      }
      if (path === "/api/v1/platform/tenants/acme/apps/rafter-pro/resource-policy" && init.method === "PUT") {
        return jsonResponse({
          tenantId: "ten-01",
          tenantCode: "acme",
          appKey: "rafter-pro",
          policyVersion: "sha256:v2",
          declaration: {
            layer: "application_declaration",
            status: "available",
            sourceAuthority: "fyraxbase_runtime_app_manifests.manifest_json.resourceRequirements",
            items: [{ declarationKey: "ai_model", resourceType: "ai_model", mode: "required" }],
          },
          tenantPolicy: {
            layer: "tenant_policy",
            status: "available",
            sourceAuthority: "fyraxbase_tenant_app_resource_policies",
            items: [
              {
                resourceType: "ai_model",
                declarationKey: "ai_model",
                enabled: true,
                supplyScope: "platform_or_tenant",
                allowPersonalByok: true,
                allowedCapabilities: ["chat_completion", "function_tools"],
                allowedSupplyIds: [],
              },
            ],
          },
          notComposedLayers: [],
          diagnostics: [],
        });
      }
      if (path === "/api/v1/platform/tenants/acme/apps/rafter-pro/resource-management-summary") {
        return jsonResponse({
          contractVersion: "resource-management-summary/v1",
          tenantId: "ten-01",
          tenantCode: "acme",
          appKey: "rafter-pro",
          observedAt: "2026-12-01T00:00:00Z",
          declaration: { layer: "application_declaration", status: "available", sourceAuthority: "manifest", itemCount: 1, enabledCount: 1 },
          tenantPolicy: { layer: "tenant_policy", status: "available", sourceAuthority: "policy", itemCount: 1, enabledCount: 1 },
          items: [],
          diagnostics: [],
        });
      }
      if (path.startsWith("/api/v1/resources/ai-model-deployments")) {
        return jsonResponse({
          workspace: "ws-01",
          declarationKey: "ai_model",
          bindingRevision: "bind-rev-r7",
          supplyScope: "platform_or_tenant",
          ownerScope: "tenant",
          billingClass: "byoc_tenant",
          allowPersonalByok: true,
          items: [
            {
              deploymentRef: "byoc-deepseek",
              deploymentRevision: "dep-r7-1",
              model: "deepseek-chat",
              capabilities: ["chat_completion"],
            },
            {
              deploymentRef: "platform-deepseek",
              deploymentRevision: "dep-r7-2",
              model: "deepseek-reasoner",
              ownerScope: "platform",
              billingClass: "platform_billable",
              capabilities: ["chat_completion", "reasoning_stream"],
            },
          ],
        });
      }
      return jsonResponse({ code: "not_found", message: "Unexpected path" }, 404);
    },
  });

  const snapshot = await client.ai.getTenantAppResourcePolicy("acme", "rafter-pro");
  assert.equal(snapshot.policyVersion, "sha256:v1");
  assert.equal(snapshot.tenantPolicy.items[0].supplyScope, "platform_provided");

  const updated = await client.ai.replaceTenantAppResourcePolicy("acme", "rafter-pro", {
    expectedVersion: "sha256:v1",
    policies: [
      {
        resourceType: "ai_model",
        declarationKey: "ai_model",
        enabled: true,
        supplyScope: "platform_or_tenant",
        allowPersonalByok: true,
        allowedCapabilities: ["chat_completion", "function_tools"],
        allowedSupplyIds: [],
      },
    ],
  });
  assert.equal(updated.policyVersion, "sha256:v2");
  assert.equal(updated.tenantPolicy.items[0].supplyScope, "platform_or_tenant");
  assert.equal(updated.tenantPolicy.items[0].allowPersonalByok, true);

  const summary = await client.ai.getTenantAppResourceManagementSummary("acme", "rafter-pro");
  assert.equal(summary.contractVersion, "resource-management-summary/v1");

  const routes = await client.ai.listModelRoutes({ workspace: "ws-01", declarationKey: "ai_model" });
  assert.equal(routes.length, 2);
  assert.equal(routes[0].supplyScope, "platform_or_tenant");
  assert.equal(routes[0].ownerScope, "tenant");
  assert.equal(routes[0].billingClass, "byoc_tenant");
  assert.equal(routes[0].allowPersonalByok, true);
  assert.equal(routes[1].ownerScope, "platform");
  assert.equal(routes[1].billingClass, "platform_billable");

  // Platform resource governance endpoints MUST strip all tenant/workspace target headers
  for (const idx of [0, 1, 2]) {
    assert.equal(requests[idx].headers["X-Tenant-Id"], undefined);
    assert.equal(requests[idx].headers["X-Workspace-Id"], undefined);
    assert.equal(requests[idx].headers["X-Tenant-Code"], undefined);
    assert.equal(requests[idx].headers["X-Fyraxbase-Tenant-Code"], undefined);
    assert.equal(requests[idx].headers["Authorization"], "Bearer tok_platform");
  }
  assert.equal(requests[0].method, "GET");
  assert.equal(requests[0].path, "/api/v1/platform/tenants/acme/apps/rafter-pro/resource-policy");
  assert.equal(requests[1].method, "PUT");
  assert.equal(requests[1].body.expectedVersion, "sha256:v1");
  assert.equal(requests[1].body.policies[0].supplyScope, "platform_or_tenant");
  assert.equal(requests[1].body.policies[0].allowPersonalByok, true);
  assert.equal(requests[2].method, "GET");
  assert.equal(requests[2].path, "/api/v1/platform/tenants/acme/apps/rafter-pro/resource-management-summary");
});

test("ADR-002 OIDC/OAuth2 IdP, External App Integration SDK, Login Methods & Portal APIs", async () => {
  const requests = [];
  const mockFetch = async (url, init = {}) => {
    const parsed = new URL(url);
    requests.push({
      method: init.method ?? "GET",
      path: parsed.pathname + parsed.search,
      headers: init.headers ?? {},
      body: init.body,
    });
    if (parsed.pathname === "/api/v1/oauth2/token") {
      return jsonResponse({
        access_token: "eyJ.machine.tok",
        token_type: "Bearer",
        expires_in: 1800,
        id_token: "eyJ.id.tok",
      });
    }
    if (parsed.pathname === "/api/v1/oauth2/embed-tickets:verify") {
      return jsonResponse({ active: true, clientId: "erp-1", sub: "42", username: "alice", roles: ["admin"], permissions: [] });
    }
    if (parsed.pathname === "/api/v1/integrations/modules") {
      return jsonResponse({ clientId: "erp-1", modules: [{ moduleKey: "finance", name: "财务", path: "/finance" }], version: 2 });
    }
    if (parsed.pathname === "/api/v1/integrations/notifications") {
      return jsonResponse({ id: "note-1", title: "待审批", severity: "urgent", unread: true }, 201);
    }
    if (parsed.pathname === "/api/v1/oauth2/jwks") {
      return jsonResponse({ keys: [{ kty: "RSA", alg: "RS256", kid: "fyra-oidc-1" }] });
    }
    if (parsed.pathname === "/api/v1/oauth2/clients/erp-1/test-notification") {
      return jsonResponse({ id: "test-note-1", title: "Bench Ping", severity: "info", unread: true }, 201);
    }
    if (parsed.pathname === "/api/v1/portal/notifications") {
      return jsonResponse({ items: [{ id: "note-1", title: "待审批", unread: true }], unreadCount: 1 });
    }
    return jsonResponse({ items: [] });
  };

  const ext = createFyraxbaseExternalAppClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    clientId: "erp-1",
    clientSecret: "sec-1",
    redirectUri: "https://erp.example.com/cb",
    fetch: mockFetch,
  });

  const pkce = await ext.generatePkce();
  assert.equal(pkce.codeChallengeMethod, "S256");
  assert.ok(pkce.codeVerifier.length >= 40);
  const authUrl = ext.buildAuthorizeUrl({ state: "st-1", nonce: "nn-1", codeChallenge: pkce.codeChallenge });
  assert.ok(authUrl.includes("/api/v1/oauth2/authorize?"));
  assert.ok(authUrl.includes("code_challenge_method=S256"));

  const verified = await ext.verifyEmbedTicket("fyra_tkt_abc");
  assert.equal(verified.active, true);
  assert.equal(verified.username, "alice");

  const synced = await ext.syncModules([{ moduleKey: "finance", name: "财务", path: "/finance" }]);
  assert.equal(synced.version, 2);

  const pushed = await ext.pushNotification({ title: "待审批", severity: "urgent" });
  assert.equal(pushed.id, "note-1");

  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    token: "tok_user",
    fetch: mockFetch,
  });
  await client.iam.getLoginMethods();
  await client.iam.getLoginSetup();
  await client.oauth2.listClients();
  const jwks = await client.oauth2.getJwks();
  assert.equal(jwks.keys[0].alg, "RS256");
  const testNote = await client.oauth2.sendTestNotification("erp-1", { title: "Bench Ping" });
  assert.equal(testNote.id, "test-note-1");
  await client.portal.listExternalModules();
  const inbox = await client.portal.listNotifications();
  assert.equal(inbox.unreadCount, 1);

  assert.ok(requests.some((r) => r.path === "/api/v1/platform/auth/login-methods?capabilities=phone-entry"));
  assert.ok(requests.some((r) => r.path === "/api/v1/platform/auth/login-setup"));
  assert.ok(requests.some((r) => r.path === "/api/v1/oauth2/clients"));
  assert.ok(requests.some((r) => r.path === "/api/v1/oauth2/jwks"));
  assert.ok(requests.some((r) => r.path === "/api/v1/oauth2/clients/erp-1/test-notification"));
  assert.ok(requests.some((r) => r.path === "/api/v1/portal/external-modules"));
});

test("Native SMS auth & platform SMS config SDK endpoints", async () => {
  const seen = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    token: "tok_platform",
    fetch: async (url, init) => {
      const u = new URL(String(url));
      seen.push(`${init.method} ${u.pathname}${u.search}`);
      return jsonResponse({
        status: "accepted",
        expiresInSeconds: 300,
        cooldownSeconds: 60,
        reauthenticationRequired: true,
        config: { revision: 1, smsProviderMode: "native" },
        readiness: { available: true, loginAvailable: true, passwordResetAvailable: true, reasonCode: "available" },
        availableProviders: [],
      });
    },
  });

  await client.iam.getAuthOptions();
  await client.iam.sendSmsLoginCode("13800138000");
  await client.iam.loginWithSmsCode({ phone: "13800138000", code: "123456" });
  await client.iam.sendSmsPasswordResetCode({ phone: "13800138000" });
  await client.iam.confirmSmsPasswordReset({ phone: "13800138000", code: "123456", newPassword: "NewStrongPass2026!" });
  await client.iam.getPlatformSmsConfig();
  await client.iam.updatePlatformSmsConfig({
    revision: 1,
    smsProviderMode: "native",
    providerInstanceId: "prov-sms-1",
    loginEnabled: true,
    passwordResetEnabled: true,
    loginTemplateRef: "SMS_145555875",
    passwordResetTemplateRef: "SMS_145555875",
    codeParamName: "code",
    ttlParamName: "",
    loginMessageTemplate: "【Fyraxbase】您的登录验证码为：{code}",
    passwordResetMessageTemplate: "【Fyraxbase】您的重置验证码为：{code}",
  });
  await client.iam.testPlatformSmsConfig({ phone: "13800138000", purpose: "login" });

  assert.deepEqual(seen, [
    "GET /api/v1/auth/options?capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding",
    "POST /api/v1/auth/sms/send",
    "POST /api/v1/auth/sms/login",
    "POST /api/v1/auth/password-reset/sms/send",
    "POST /api/v1/auth/password-reset/sms/confirm",
    "GET /api/v1/platform/auth/sms-config",
    "PUT /api/v1/platform/auth/sms-config",
    "POST /api/v1/platform/auth/sms-config/test",
  ]);
});

test("ADR-003 Native Registration Governance, Invitations & Cross-Tenant Collaboration SDK endpoints", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 135);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    token: "tok_adr003",
    tenantId: "ten-home",
    workspaceId: "ws-home",
    headers: {
      "X-Fyraxbase-Tenant-Code": "home-corp",
    },
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const pathWithQuery = `${parsed.pathname}${parsed.search}`;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: pathWithQuery, headers: init.headers ?? {}, body });

      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (parsed.pathname === "/api/v1/auth/options") {
        return jsonResponse({
          mode: "local",
          passwordLoginEnabled: true,
          registration: {
            enabled: true,
            mode: "domain_restricted",
            emailOnly: true,
            allowedEmailDomains: ["bimcc.com"],
            requireEmailVerification: true,
            requireAdminApproval: false,
            landingMode: "domain_mapping",
            logtoUnlinkedPolicy: "deny",
            emailDeliveryReady: true,
            scopeType: "oauth2_client",
            scopeKey: "fyrabox-web",
            codeLength: 6,
            cooldownSeconds: 60,
            expiresInSeconds: 300,
          },
        });
      }
      if (parsed.pathname === "/api/v1/auth/register/email/send") {
        return jsonResponse({ status: "accepted", expiresInSeconds: 300, cooldownSeconds: 60 }, 202);
      }
      if (parsed.pathname === "/api/v1/auth/register") {
        if (body?.email === "pending@bimcc.com") {
          return jsonResponse(
            { status: "pending_approval", requestId: "req-1", message: "Awaiting admin approval" },
            202
          );
        }
        return jsonResponse(
          {
            status: "active",
            authenticated: true,
            user: {
              id: 101,
              username: "alice",
              displayName: "Alice",
              email: "alice@bimcc.com",
              tenantId: "ten-home",
              tenantCode: "bimcc",
              homeTenantId: "ten-home",
              membershipType: "home",
              scope: "tenant",
              roles: ["member"],
              permissions: ["workspaces.read"],
            },
            session: { expiresAt: "2026-12-02T00:00:00Z", scope: "tenant" },
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/auth/invitations/inv_secret_123") {
        return jsonResponse({
          valid: true,
          status: "active",
          inviteType: "cross_tenant_workspace",
          tenantId: "ten-partner",
          tenantCode: "partner",
          tenantName: "Partner Corp",
          workspaceId: "ws-collab",
          workspaceName: "Joint Design",
          targetEmailMasked: "al***@bimcc.com",
          requiresEmailMatch: true,
          allowedEmailDomains: ["bimcc.com"],
          tenantRoleName: "member",
          workspaceRoleKey: "editor",
          expiresAt: "2026-12-08T00:00:00Z",
          remainingUses: 1,
        });
      }
      if (parsed.pathname === "/api/v1/auth/invitations/inv_secret_123/accept") {
        if (body?.email) {
          return jsonResponse(
            {
              status: "accepted",
              authenticated: true,
              membershipType: "home",
              tenantId: "ten-partner",
              tenantCode: "partner",
              tenantName: "Partner Corp",
              workspaceId: "ws-collab",
              invitationId: "inv-1",
              user: {
                id: 102,
                username: "bob",
                displayName: "Bob",
                tenantId: "ten-partner",
                homeTenantId: "ten-partner",
                membershipType: "home",
                scope: "tenant",
                roles: ["member"],
                permissions: [],
              },
              session: { expiresAt: "2026-12-02T00:00:00Z", scope: "tenant" },
            },
            201
          );
        }
        return jsonResponse({
          status: "accepted",
          membershipType: "guest",
          tenantId: "ten-partner",
          tenantCode: "partner",
          tenantName: "Partner Corp",
          workspaceId: "ws-collab",
          workspaceName: "Joint Design",
          invitationId: "inv-1",
        });
      }
      if (parsed.pathname === "/api/v1/auth/tenants") {
        return jsonResponse({
          activeTenantId: "ten-home",
          homeTenantId: "ten-home",
          items: [
            {
              tenantId: "ten-home",
              tenantCode: "bimcc",
              tenantName: "BIMCC",
              membershipType: "home",
              status: "active",
              workspaceCount: 3,
              active: true,
            },
            {
              tenantId: "ten-partner",
              tenantCode: "partner",
              tenantName: "Partner Corp",
              membershipType: "guest",
              status: "active",
              workspaceCount: 1,
              active: false,
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/auth/switch-tenant") {
        return jsonResponse({
          authenticated: true,
          activeTenantId: "ten-partner",
          homeTenantId: "ten-home",
          membershipType: "guest",
          user: {
            id: 101,
            username: "alice",
            displayName: "Alice",
            tenantId: "ten-partner",
            tenantCode: "partner",
            homeTenantId: "ten-home",
            membershipType: "guest",
            scope: "tenant",
            roles: [],
            permissions: ["workspaces.read"],
          },
          session: { expiresAt: "2026-12-02T00:00:00Z", scope: "tenant" },
        });
      }
      if (parsed.pathname === "/api/v1/auth/me") {
        return jsonResponse({
          authenticated: true,
          user: {
            id: 101,
            username: "alice",
            displayName: "Alice",
            tenantId: "ten-partner",
            tenantCode: "partner",
            homeTenantId: "ten-home",
            membershipType: "guest",
            scope: "tenant",
            roles: [],
            permissions: ["workspaces.read"],
          },
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/registration-policies" && method === "GET") {
        return jsonResponse({
          emailDeliveryReady: true,
          items: [
            {
              id: "pol-default",
              scopeType: "platform_default",
              scopeKey: "default",
              registrationMode: "closed",
              allowedIdentifiers: ["email"],
              allowedEmailDomains: [],
              blockedEmailDomains: [],
              allowPlusAddressing: false,
              requireEmailVerification: true,
              requireAdminApproval: false,
              landingMode: "domain_mapping",
              defaultRoleName: "member",
              defaultWorkspaceRoleKey: "member",
              logtoUnlinkedPolicy: "deny",
              enabled: true,
              revision: 1,
              updatedAt: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/registration-policies" && method === "PUT") {
        return jsonResponse({
          id: "pol-app-1",
          scopeType: body.scopeType,
          scopeKey: body.scopeKey,
          registrationMode: body.registrationMode,
          allowedIdentifiers: ["email"],
          allowedEmailDomains: body.allowedEmailDomains ?? [],
          blockedEmailDomains: [],
          allowPlusAddressing: false,
          requireEmailVerification: true,
          requireAdminApproval: false,
          landingMode: body.landingMode ?? "domain_mapping",
          defaultRoleName: "member",
          defaultWorkspaceRoleKey: "member",
          logtoUnlinkedPolicy: "deny",
          enabled: body.enabled,
          revision: 1,
          updatedAt: "2026-12-01T00:00:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/registration-domain-rules" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "rule-1",
              emailDomain: "bimcc.com",
              targetTenantId: "ten-home",
              targetTenantCode: "bimcc",
              targetTenantName: "BIMCC",
              targetRoleName: "member",
              targetWorkspaceRoleKey: "member",
              autoApprove: true,
              enabled: true,
              createdAt: "2026-12-01T00:00:00Z",
              updatedAt: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/registration-domain-rules" && method === "POST") {
        return jsonResponse(
          {
            id: "rule-2",
            emailDomain: body.emailDomain,
            targetTenantId: body.targetTenantId,
            targetRoleName: body.targetRoleName ?? "member",
            targetWorkspaceRoleKey: body.targetWorkspaceRoleKey ?? "member",
            autoApprove: body.autoApprove ?? true,
            enabled: body.enabled ?? true,
            createdAt: "2026-12-01T00:00:00Z",
            updatedAt: "2026-12-01T00:00:00Z",
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/iam/registration-requests") {
        return jsonResponse({
          items: [
            {
              id: "req-1",
              email: "pending@bimcc.com",
              username: "pending",
              displayName: "Pending User",
              scopeType: "app",
              scopeKey: "fyrabox",
              targetTenantId: "ten-home",
              targetRoleName: "member",
              targetWorkspaceRoleKey: "member",
              landingMode: "domain_mapping",
              status: "pending",
              createdAt: "2026-12-01T00:00:00Z",
              updatedAt: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/iam/registration-requests/req-1/review") {
        return jsonResponse({
          id: "req-1",
          email: "pending@bimcc.com",
          username: "pending",
          displayName: "Pending User",
          scopeType: "app",
          scopeKey: "fyrabox",
          targetRoleName: "member",
          targetWorkspaceRoleKey: "member",
          landingMode: "domain_mapping",
          status: "approved",
          reviewNote: body.reviewNote,
          createdUserId: 109,
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:01:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/iam/invitations" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "inv-1",
              tenantId: "ten-partner",
              inviteType: "cross_tenant_workspace",
              allowedEmailDomains: ["bimcc.com"],
              tenantRoleName: "member",
              workspaceRoleKey: "editor",
              tokenPrefix: "inv_secret_1",
              maxUses: 1,
              usedCount: 0,
              status: "active",
              expiresAt: "2026-12-08T00:00:00Z",
              createdAt: "2026-12-01T00:00:00Z",
              updatedAt: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/iam/invitations" && method === "POST") {
        return jsonResponse(
          {
            invitation: {
              id: "inv-2",
              tenantId: "ten-partner",
              workspaceId: body.workspaceId,
              inviteType: body.inviteType,
              allowedEmailDomains: body.allowedEmailDomains ?? [],
              tenantRoleName: "member",
              workspaceRoleKey: body.workspaceRoleKey ?? "member",
              tokenPrefix: "inv_new_tok1",
              maxUses: body.maxUses ?? 1,
              usedCount: 0,
              status: "active",
              expiresAt: "2026-12-08T00:00:00Z",
              createdAt: "2026-12-01T00:00:00Z",
              updatedAt: "2026-12-01T00:00:00Z",
            },
            inviteToken: "inv_new_tok123456",
            invitePath: "/invite/inv_new_tok123456",
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/iam/invitations/inv-2/revoke") {
        return jsonResponse({
          id: "inv-2",
          tenantId: "ten-partner",
          inviteType: "cross_tenant_workspace",
          allowedEmailDomains: [],
          tenantRoleName: "member",
          workspaceRoleKey: "editor",
          tokenPrefix: "inv_new_tok1",
          maxUses: 1,
          usedCount: 0,
          status: "revoked",
          expiresAt: "2026-12-08T00:00:00Z",
          revokedAt: "2026-12-01T01:00:00Z",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T01:00:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/iam/guest-members") {
        return jsonResponse({
          items: [
            {
              userId: 101,
              username: "alice",
              displayName: "Alice",
              email: "alice@bimcc.com",
              homeTenantId: "ten-home",
              homeTenantCode: "bimcc",
              homeTenantName: "BIMCC",
              status: "active",
              workspaces: ["Joint Design"],
              joinedAt: "2026-12-01T00:00:00Z",
            },
          ],
        });
      }
      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${pathWithQuery}` }, 404);
    },
  });

  // 1. Scoped auth options with registration capability
  const options = await client.iam.getAuthOptions({ clientId: "fyrabox-web", appKey: "fyrabox" });
  assert.equal(options.registration?.mode, "domain_restricted");
  assert.deepEqual(options.registration?.allowedEmailDomains, ["bimcc.com"]);

  // 2. Public registration email OTP + active & pending registration
  const otp = await client.iam.sendRegistrationEmailCode({
    email: "alice@bimcc.com",
    clientId: "fyrabox-web",
  });
  assert.equal(otp.status, "accepted");
  assert.equal(otp.cooldownSeconds, 60);

  const activeReg = await client.iam.register({
    email: "alice@bimcc.com",
    code: "123456",
    username: "alice",
    displayName: "Alice",
    password: "StrongPassword2026!",
    clientId: "fyrabox-web",
  });
  assert.equal(activeReg.status, "active");
  assert.equal(activeReg.user?.homeTenantId, "ten-home");
  assert.equal(activeReg.user?.membershipType, "home");

  const pendingReg = await client.iam.register({
    email: "pending@bimcc.com",
    code: "654321",
    password: "StrongPassword2026!",
    appKey: "fyrabox",
  });
  assert.equal(pendingReg.status, "pending_approval");
  assert.equal(pendingReg.requestId, "req-1");

  // 3. Invitations public preview + dual-mode accept (existing user & new user)
  const preview = await client.iam.previewInvitation("inv_secret_123");
  assert.equal(preview.valid, true);
  assert.equal(preview.inviteType, "cross_tenant_workspace");
  assert.equal(preview.tenantCode, "partner");

  const acceptedExisting = await client.iam.acceptInvitation("inv_secret_123");
  assert.equal(acceptedExisting.membershipType, "guest");
  assert.equal(acceptedExisting.workspaceName, "Joint Design");

  const acceptedNew = await client.iam.acceptInvitation("inv_secret_123", {
    email: "bob@bimcc.com",
    code: "112233",
    password: "StrongPassword2026!",
  });
  assert.equal(acceptedNew.authenticated, true);
  assert.equal(acceptedNew.user?.username, "bob");

  // 4. Cross-tenant memberships listing + active tenant switching + /auth/me fields
  const myTenants = await client.iam.listMyTenants();
  assert.equal(myTenants.activeTenantId, "ten-home");
  assert.equal(myTenants.items.length, 2);
  assert.equal(myTenants.items[1].membershipType, "guest");

  const switched = await client.iam.switchTenant("ten-partner");
  assert.equal(switched.activeTenantId, "ten-partner");
  assert.equal(switched.homeTenantId, "ten-home");
  assert.equal(switched.membershipType, "guest");
  assert.equal(switched.user.homeTenantId, "ten-home");

  const me = await client.iam.getCurrentAuth();
  assert.equal(me.user.homeTenantId, "ten-home");
  assert.equal(me.user.membershipType, "guest");

  // 5. Platform registration policies & domain rules CRUD
  const policies = await client.iam.getRegistrationPolicies();
  assert.equal(policies.emailDeliveryReady, true);
  assert.equal(policies.items[0].scopeType, "platform_default");

  const upsertedPolicy = await client.iam.upsertRegistrationPolicy({
    scopeType: "app",
    scopeKey: "fyrabox",
    registrationMode: "domain_restricted",
    allowedEmailDomains: ["bimcc.com"],
    landingMode: "domain_mapping",
    enabled: true,
  });
  assert.equal(upsertedPolicy.id, "pol-app-1");

  await client.iam.deleteRegistrationPolicy("pol-app-1");

  const rules = await client.iam.listRegistrationDomainRules();
  assert.equal(rules.items[0].emailDomain, "bimcc.com");

  const createdRule = await client.iam.createRegistrationDomainRule({
    emailDomain: "partner.com",
    targetTenantId: "ten-partner",
    autoApprove: false,
    enabled: true,
  });
  assert.equal(createdRule.id, "rule-2");

  await client.iam.deleteRegistrationDomainRule("rule-2");

  // 6. Registration approval queue, invitations admin & guest member management
  const pendingReqs = await client.iam.listRegistrationRequests("pending");
  assert.equal(pendingReqs.items[0].status, "pending");

  const reviewed = await client.iam.reviewRegistrationRequest("req-1", {
    decision: "approve",
    reviewNote: "Verified employee",
  });
  assert.equal(reviewed.status, "approved");
  assert.equal(reviewed.createdUserId, 109);

  const invitations = await client.iam.listInvitations();
  assert.equal(invitations.items[0].id, "inv-1");

  const createdInvite = await client.iam.createInvitation({
    inviteType: "cross_tenant_workspace",
    workspaceId: "ws-collab",
    workspaceRoleKey: "editor",
    allowedEmailDomains: ["bimcc.com"],
    maxUses: 5,
    expiresInHours: 168,
  });
  assert.equal(createdInvite.inviteToken, "inv_new_tok123456");
  assert.equal(createdInvite.invitePath, "/invite/inv_new_tok123456");

  const revokedInvite = await client.iam.revokeInvitation("inv-2");
  assert.equal(revokedInvite.status, "revoked");

  const guests = await client.iam.listGuestMembers();
  assert.equal(guests.items[0].homeTenantCode, "bimcc");

  await client.iam.revokeGuestMember(101);
  await client.iam.revokeGuestMember("102");

  // Verify exact paths and HTTP methods
  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/auth/options?capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding&client_id=fyrabox-web&app_key=fyrabox",
      "POST /api/v1/auth/register/email/send",
      "POST /api/v1/auth/register",
      "POST /api/v1/auth/register",
      "GET /api/v1/auth/invitations/inv_secret_123",
      "POST /api/v1/auth/invitations/inv_secret_123/accept",
      "POST /api/v1/auth/invitations/inv_secret_123/accept",
      "GET /api/v1/auth/tenants",
      "POST /api/v1/auth/switch-tenant",
      "GET /api/v1/auth/me",
      "GET /api/v1/platform/auth/registration-policies",
      "PUT /api/v1/platform/auth/registration-policies",
      "DELETE /api/v1/platform/auth/registration-policies/pol-app-1",
      "GET /api/v1/platform/auth/registration-domain-rules",
      "POST /api/v1/platform/auth/registration-domain-rules",
      "DELETE /api/v1/platform/auth/registration-domain-rules/rule-2",
      "GET /api/v1/iam/registration-requests?status=pending",
      "POST /api/v1/iam/registration-requests/req-1/review",
      "GET /api/v1/iam/invitations",
      "POST /api/v1/iam/invitations",
      "POST /api/v1/iam/invitations/inv-2/revoke",
      "GET /api/v1/iam/guest-members",
      "DELETE /api/v1/iam/guest-members/101",
      "DELETE /api/v1/iam/guest-members/102",
    ]
  );

  // Verify platform registration governance & public auth routes strip tenant/workspace headers
  for (const idx of [0, 1, 2, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15]) {
    assert.equal(requests[idx].headers["X-Tenant-Id"], undefined, `index ${idx} leaked X-Tenant-Id`);
    assert.equal(requests[idx].headers["X-Workspace-Id"], undefined, `index ${idx} leaked X-Workspace-Id`);
    assert.equal(requests[idx].headers["X-Fyraxbase-Tenant-Code"], undefined, `index ${idx} leaked X-Fyraxbase-Tenant-Code`);
  }
  // Verify switch-tenant body shape
  assert.deepEqual(requests[8].body, { tenantId: "ten-partner" });
});

test("Enterprise WeCom & Feishu multi-org auth governance SDK endpoints", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    token: "plat-tok",
    tenantId: "ten-should-strip",
    workspaceId: "ws-should-strip",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const pathWithQuery = `${parsed.pathname}${parsed.search}`;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: pathWithQuery, headers: init.headers ?? {}, body });
      if (method === "DELETE") return new Response(null, { status: 204 });
      if (parsed.pathname === "/api/v1/platform/auth/enterprise-providers") {
        return jsonResponse({
          items: [
            { provider: "feishu", enabled: true, appId: "cli_123", hasAppSecret: true, callbackPath: "/api/v1/auth/enterprise/feishu/callback", revision: 2, updatedAt: "2026-12-01T16:00:00Z" },
            { provider: "wecom", enabled: true, hasAppSecret: false, callbackPath: "/api/v1/auth/enterprise/wecom/callback", revision: 1, updatedAt: "2026-12-01T16:00:00Z" },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/enterprise-providers/feishu") {
        return jsonResponse({
          provider: "feishu",
          enabled: true,
          appId: body.appId,
          hasAppSecret: true,
          callbackPath: "/api/v1/auth/enterprise/feishu/callback",
          revision: 3,
          updatedAt: "2026-12-01T16:01:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/enterprise-org-rules" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "org-1",
              provider: "wecom",
              externalOrgId: "ww_corp_a",
              orgDisplayName: "企微集团甲",
              agentId: "1000001",
              hasCorpSecret: true,
              allowLogin: true,
              allowAutoRegister: true,
              targetTenantId: "ten-1",
              targetRoleName: "member",
              targetWorkspaceRoleKey: "member",
              autoApprove: true,
              enabled: true,
              createdAt: "2026-12-01T16:00:00Z",
              updatedAt: "2026-12-01T16:00:00Z",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/platform/auth/enterprise-org-rules" && method === "POST") {
        return jsonResponse({ id: "org-2", ...body, hasCorpSecret: Boolean(body.corpSecret), createdAt: "2026-12-01T16:02:00Z", updatedAt: "2026-12-01T16:02:00Z" }, 201);
      }
      if (parsed.pathname === "/api/v1/platform/auth/enterprise-org-rules/org-2" && method === "PUT") {
        return jsonResponse({ id: "org-2", ...body, hasCorpSecret: false, createdAt: "2026-12-01T16:02:00Z", updatedAt: "2026-12-01T16:03:00Z" });
      }
      return jsonResponse({});
    },
  });

  const providers = await client.iam.listEnterpriseAuthProviders();
  assert.equal(providers.items.length, 2);
  const savedFeishu = await client.iam.upsertEnterpriseAuthProvider("feishu", {
    enabled: true,
    appId: "cli_multi_01",
    appSecret: "sec-123",
  });
  assert.equal(savedFeishu.appId, "cli_multi_01");

  const rules = await client.iam.listEnterpriseOrgRules("wecom");
  assert.equal(rules.items[0].externalOrgId, "ww_corp_a");

  const created = await client.iam.createEnterpriseOrgRule({
    provider: "feishu",
    externalOrgId: "tk_east_design",
    orgDisplayName: "华东设计院",
    allowLogin: true,
    allowAutoRegister: true,
    targetTenantId: "ten-1",
    autoApprove: false,
    enabled: true,
  });
  assert.equal(created.id, "org-2");

  const updated = await client.iam.updateEnterpriseOrgRule("org-2", {
    provider: "feishu",
    externalOrgId: "tk_east_design",
    orgDisplayName: "华东设计院(已启用)",
    allowLogin: true,
    allowAutoRegister: true,
    targetTenantId: "ten-1",
    autoApprove: true,
    enabled: true,
  });
  assert.equal(updated.autoApprove, true);
  await client.iam.deleteEnterpriseOrgRule("org-2");

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/platform/auth/enterprise-providers",
      "PUT /api/v1/platform/auth/enterprise-providers/feishu",
      "GET /api/v1/platform/auth/enterprise-org-rules?provider=wecom",
      "POST /api/v1/platform/auth/enterprise-org-rules",
      "PUT /api/v1/platform/auth/enterprise-org-rules/org-2",
      "DELETE /api/v1/platform/auth/enterprise-org-rules/org-2",
    ]
  );
  for (const r of requests) {
    assert.equal(r.headers["X-Tenant-Id"], undefined);
    assert.equal(r.headers["X-Workspace-Id"], undefined);
  }
});

test("WeCom directory sync preview & execute SDK endpoints", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyrax.example.test",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      requests.push({
        method: init?.method || "GET",
        path: parsed.pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (parsed.pathname === "/api/v1/admin/enterprise-auth/wecom/sync/preview") {
        return jsonResponse({
          corpId: "ww_corp_sync",
          targetTenantId: "ten-1",
          degradedMode: false,
          warnings: [],
          totalDepartments: 2,
          totalMembers: 3,
          departmentsToCreate: [
            {
              wecomDeptId: 2,
              wecomParentId: 1,
              name: "研发部",
              code: "wecom-dept-2",
              externalRef: "wecom:ww_corp_sync:2",
              order: 10,
            },
          ],
          departmentsToUpdate: [],
          usersToCreate: [{ wecomUserId: "new_u", displayName: "新成员" }],
          usersToLinkExisting: [
            {
              wecomUserId: "zm_wx",
              displayName: "周明",
              existingUserId: 101,
              username: "zhouming",
              matchedBy: "phone",
            },
          ],
          usersToUpdate: [],
          usersToDeactivate: [],
          matchedSamples: [
            {
              wecomUserId: "zm_wx",
              wecomName: "周明",
              existingUserId: 101,
              username: "zhouming",
              displayName: "周明",
              matchedBy: "phone",
              action: "link_existing",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/admin/enterprise-auth/wecom/sync/execute") {
        return jsonResponse({
          corpId: "ww_corp_sync",
          targetTenantId: "ten-1",
          structureId: "struct-1",
          structureKey: "default",
          degradedMode: false,
          warnings: [],
          departmentsCreated: 1,
          departmentsUpdated: 0,
          usersCreated: 1,
          usersLinkedExisting: 1,
          usersUpdated: 0,
          usersDeactivated: 0,
          membershipsAssigned: 2,
        });
      }
      return jsonResponse({});
    },
  });

  const plan = await client.iam.previewWeComDirectorySync({
    externalOrgId: "ww_corp_sync",
    deactivateMissing: false,
  });
  assert.equal(plan.departmentsToCreate.length, 1);
  assert.equal(plan.usersToLinkExisting.length, 1);
  assert.equal(plan.usersToLinkExisting[0].matchedBy, "phone");

  const execRes = await client.iam.executeWeComDirectorySync({
    externalOrgId: "ww_corp_sync",
    deactivateMissing: false,
  });
  assert.equal(execRes.departmentsCreated, 1);
  assert.equal(execRes.usersLinkedExisting, 1);
  assert.equal(execRes.membershipsAssigned, 2);

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "POST /api/v1/admin/enterprise-auth/wecom/sync/preview",
      "POST /api/v1/admin/enterprise-auth/wecom/sync/execute",
    ]
  );
});

test("Personal account self-service SDK endpoints (email, phone, identities bind/unbind)", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    token: "usr-tok",
    tenantId: "ten-strip",
    workspaceId: "ws-strip",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: parsed.pathname, headers: init.headers ?? {}, body });
      if (parsed.pathname === "/api/v1/auth/email-change") return jsonResponse({ enabled: true });
      if (parsed.pathname === "/api/v1/auth/email-change/send") return jsonResponse({ status: "accepted", expiresInSeconds: 600, retryAfterSeconds: 60 }, 202);
      if (parsed.pathname === "/api/v1/auth/email-change/confirm") return jsonResponse({ status: "email_changed", reauthenticationRequired: true });
      if (parsed.pathname === "/api/v1/auth/email/unbind") return jsonResponse({ status: "email_unbound", email: "" });
      if (parsed.pathname === "/api/v1/auth/phone-change") return jsonResponse({ enabled: true, smsVerificationAvailable: true, reasonCode: "available", codeLength: 6, cooldownSeconds: 60, expiresInSeconds: 300 });
      if (parsed.pathname === "/api/v1/auth/phone-change/send") return jsonResponse({ status: "accepted", expiresInSeconds: 300, cooldownSeconds: 60 }, 202);
      if (parsed.pathname === "/api/v1/auth/phone-change/confirm") return jsonResponse({ status: "phone_changed", phone: "13911112222" });
      if (parsed.pathname === "/api/v1/auth/phone/unbind") return jsonResponse({ status: "phone_unbound", phone: "" });
      if (parsed.pathname === "/api/v1/auth/identities") {
        return jsonResponse({
          items: [{ id: 12, provider: "logto", providerSubject: "sub-1", linkedAt: "2026-12-01T16:00:00Z" }],
          canUnbind: true,
          channels: {
            logto: { available: true, bound: true, methods: ["wechat", "wecom"] },
            feishu: { available: true, boundCount: 0 },
            wecom: { available: true, boundCount: 0, orgs: [{ orgId: "ww_1", displayName: "Org 1", allowLogin: true, allowRegister: true }] },
          },
        });
      }
      if (parsed.pathname === "/api/v1/auth/identities/enterprise/wecom/start") return jsonResponse({ authorizationUrl: "https://login.work.weixin.qq.com/...", provider: "wecom" });
      if (parsed.pathname === "/api/v1/auth/identities/12/unbind") return jsonResponse({ status: "identity_unbound", id: 12, provider: "logto" });
      return jsonResponse({});
    },
  });

  assert.equal((await client.iam.getPersonalEmailChangeOptions()).enabled, true);
  await client.iam.sendPersonalEmailChangeCode({ email: "new@bimcc.com", currentPassword: "Pwd!" });
  await client.iam.confirmPersonalEmailChange({ email: "new@bimcc.com", code: "123456" });
  await client.iam.unbindPersonalEmail("Pwd!");
  assert.equal((await client.iam.getPersonalPhoneChangeOptions()).smsVerificationAvailable, true);
  await client.iam.sendPersonalPhoneChangeCode({ phone: "13911112222", currentPassword: "Pwd!" });
  assert.equal((await client.iam.confirmPersonalPhoneChange({ phone: "13911112222", code: "654321" })).phone, "13911112222");
  await client.iam.unbindPersonalPhone("Pwd!");
  const idList = await client.iam.listPersonalIdentities();
  assert.equal(idList.items.length, 1);
  assert.equal((await client.iam.startPersonalEnterpriseBinding("wecom", { currentPassword: "Pwd!", orgId: "ww_1" })).provider, "wecom");
  assert.equal((await client.iam.unbindPersonalIdentity(12, "Pwd!")).status, "identity_unbound");
  for (const r of requests) {
    assert.equal(r.headers["X-Tenant-Id"], undefined);
    assert.equal(r.headers["X-Workspace-Id"], undefined);
  }
});

test("FyraBox embed bridge rejects wildcard origins and handles fyra.mfe.v1 handshake + theme sync", async () => {
  const { createFyraEmbedBridge, FYRA_MFE_PROTOCOL } = await import("../dist/embed.js");
  assert.throws(() => createFyraEmbedBridge({ allowedHostOrigins: ["*"], onInitContext: () => {} }));

  const listeners = [];
  const posted = [];
  const fakeParent = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const fakeWin = {
    self: {},
    top: fakeParent,
    parent: fakeParent,
    location: { search: "?embed=fyrabox" },
    addEventListener: (evt, fn) => { if (evt === "message") listeners.push(fn); },
    removeEventListener: (evt, fn) => {
      const idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    },
  };
  const prevWin = globalThis.window;
  globalThis.window = fakeWin;
  try {
    let receivedCtx = null;
    let receivedTheme = null;
    const handle = createFyraEmbedBridge({
      allowedHostOrigins: ["https://fyra.bimcc.com:8444"],
      onInitContext: (ctx) => { receivedCtx = ctx; },
      onThemeChange: (t) => { receivedTheme = t; },
    });
    assert.equal(handle.isEmbedded, true);
    assert.equal(posted.length, 2);
    assert.equal(posted[0].origin, "https://fyra.bimcc.com:8444");
    assert.equal(posted[0].msg.protocol, FYRA_MFE_PROTOCOL);
    assert.equal(posted[0].msg.type, "fyra:mfe:ready");
    assert.equal(posted[1].origin, "https://fyra.bimcc.com:8444");
    assert.equal(posted[1].msg.protocol, FYRA_MFE_PROTOCOL);
    assert.equal(posted[1].msg.type, "MFE_READY");

    listeners[0]({
      origin: "https://evil.example.com",
      source: fakeParent,
      data: { protocol: FYRA_MFE_PROTOCOL, type: "MFE_INIT_CONTEXT", payload: { ticket: "bad" } },
    });
    assert.equal(receivedCtx, null);

    listeners[0]({
      origin: "https://fyra.bimcc.com:8444",
      source: fakeParent,
      data: {
        protocol: FYRA_MFE_PROTOCOL,
        type: "MFE_INIT_CONTEXT",
        payload: {
          ticket: "tkt_one_shot_123",
          clientId: "erp-client",
          moduleKey: "orders",
          tenantId: "ten-1",
          tenantCode: "acme",
          workspaceId: "ws-1",
          theme: "dark",
          locale: "zh-CN",
          verifyEndpoint: "https://fyra.bimcc.com:8444/api/v1/oauth2/embed-tickets:verify",
        },
      },
    });
    assert.equal(receivedCtx?.ticket, "tkt_one_shot_123");
    assert.equal(receivedCtx?.theme, "dark");

    listeners[0]({
      origin: "https://fyra.bimcc.com:8444",
      source: fakeParent,
      data: { protocol: FYRA_MFE_PROTOCOL, type: "MFE_THEME_CHANGE", theme: "light" },
    });
    assert.equal(receivedTheme, "light");
    handle.destroy();
    assert.equal(listeners.length, 0);
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test("R14 platform cross-tenant users, session force-revoke, org unit memberships, and platform/tenant audit filter mapping", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.example.com",
    token: "tok",
    fetch: async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ status: "ok", items: [], memberships: [], totalRevoked: 3 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  await client.iam.listTenants({ search: "fyra", status: "active", limit: 20, offset: 0 });
  assert.ok(requests[requests.length - 1].url.includes("/api/v1/platform/tenants?search=fyra&status=active&limit=20&offset=0"));

  await client.iam.updateTenant("acme", { expectedUpdatedAt: "2026-12-01T00:00:00Z", name: "Acme Corp", planCode: "enterprise" });
  await client.iam.listPlatformTenantUsers("acme", { search: "alice", status: "active", limit: 20, offset: 0 });
  await client.iam.listPlatformTenantRoles("acme");
  await client.iam.createPlatformTenantUser("acme", { username: "alice", password: "Password123!", roles: ["tenant_admin"] });
  await client.iam.updatePlatformTenantUser("acme", "42", { disabled: true });
  await client.iam.resetPlatformTenantUserPassword("acme", "42", "NewPass123!");
  const platRevoke = await client.iam.revokePlatformTenantUserSessions("acme", "42");
  assert.equal(platRevoke.totalRevoked, 3);
  const tenantRevoke = await client.iam.revokeUserSessions("42");
  assert.equal(tenantRevoke.totalRevoked, 3);

  await client.iam.listOrgUnitMembers("s1", "u1", { includeInactive: true, limit: 50 });
  await client.iam.addOrgUnitMember("s1", "u1", { userId: "42", title: "Lead", isPrimary: true, startsAt: "2026-12-01T00:00:00Z" });
  await client.iam.updateOrgUnitMember("s1", "u1", "m1", { expectedUpdatedAt: "2026-12-01T00:00:00Z", title: "Director", isPrimary: true, startsAt: "2026-12-01T00:00:00Z" });
  await client.iam.archiveOrgUnitMember("s1", "u1", "m1", "2026-12-01T00:00:00Z");
  await client.iam.rejoinOrgUnitMember("s1", "u1", "m1", { expectedUpdatedAt: "2026-12-01T00:00:00Z", isPrimary: false, startsAt: "2026-12-02T00:00:00Z" });

  await client.iam.listAuditEvents(true, {
    action: "tenant_user",
    tenantCode: "acme",
    actorScope: "platform",
    correlationId: "corr-99",
    from: "2026-12-01T00:00:00Z",
    limit: 50,
    offset: 50,
  });
  await client.iam.listAuditEvents(false, {
    action: "tenant_user.update",
    correlationId: "corr-99",
    from: "2026-12-01T00:00:00Z",
    limit: 50,
    offset: 100,
  });

  const platAuditReq = requests[requests.length - 2];
  assert.ok(platAuditReq.url.includes("/api/v1/platform/audit-events?"));
  assert.ok(platAuditReq.url.includes("actionPrefix=tenant_user"));
  assert.ok(platAuditReq.url.includes("tenantCode=acme"));
  assert.ok(platAuditReq.url.includes("pageSize=50"));
  assert.ok(platAuditReq.url.includes("page=2"));
  assert.ok(platAuditReq.url.includes("correlationId=corr-99"));

  const tenantAuditReq = requests[requests.length - 1];
  assert.ok(tenantAuditReq.url.includes("/api/v1/audit/events?"));
  assert.ok(tenantAuditReq.url.includes("action=tenant_user.update"));
  assert.ok(tenantAuditReq.url.includes("occurredAfter=2026-12-01T00%3A00%3A00Z"));
  assert.ok(tenantAuditReq.url.includes("offset=100"));
});

test("Cookie session 401 auto-refresh: single-flight deduplication across concurrent requests, scope header propagation, and no-loop failure semantics", async () => {
  // 1. Concurrent 3 requests hitting 401 trigger exactly ONE /api/v1/auth/refresh and retry once to 200
  let cookieRenewed = false;
  let refreshCount = 0;
  let refreshInitCaptured = null;
  const endpointAttempts = new Map();

  const concurrentFetch = async (url, init = {}) => {
    const pathname = new URL(String(url)).pathname;
    if (pathname === "/api/v1/auth/refresh") {
      refreshCount++;
      refreshInitCaptured = init;
      // Delay slightly so all 3 concurrent 401 callers join the same single-flight promise
      await new Promise((resolve) => setTimeout(resolve, 25));
      cookieRenewed = true;
      return jsonResponse({ authenticated: true, user: { id: 1, username: "admin", scope: "platform" } });
    }

    const attempt = (endpointAttempts.get(pathname) ?? 0) + 1;
    endpointAttempts.set(pathname, attempt);
    if (!cookieRenewed) {
      return jsonResponse({ code: "session_expired", message: "Cookie session expired" }, 401);
    }
    return jsonResponse({ items: [{ endpoint: pathname, attempt }] });
  };

  const client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    headers: { "X-Fyraxbase-Session-Scope": "platform" },
    fetch: concurrentFetch,
  });

  // Also create a second client sharing the same fetch/baseUrl/scope (mirrors consoleStore.getSdkClient())
  const siblingClient = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    headers: { "X-Fyraxbase-Session-Scope": "platform" },
    fetch: concurrentFetch,
  });

  const [usersRes, rolesRes, workspacesRes] = await Promise.all([
    client.iam.listUsers(),
    client.iam.listRoles(),
    siblingClient.iam.listWorkspaces(),
  ]);

  assert.equal(refreshCount, 1, "concurrent 401 requests must deduplicate to a single /api/v1/auth/refresh");
  assert.equal(refreshInitCaptured?.method, "POST");
  assert.equal(refreshInitCaptured?.credentials, "include");
  assert.equal(refreshInitCaptured?.headers?.["X-Fyraxbase-Session-Scope"], "platform");
  assert.equal(usersRes.items[0].endpoint, "/api/v1/identity/users");
  assert.equal(rolesRes.items[0].endpoint, "/api/v1/identity/roles");
  assert.equal(workspacesRes.items[0].endpoint, "/api/v1/workspaces");
  assert.equal(endpointAttempts.get("/api/v1/identity/users"), 2);
  assert.equal(endpointAttempts.get("/api/v1/identity/roles"), 2);
  assert.equal(endpointAttempts.get("/api/v1/workspaces"), 2);

  // 2. Refresh failure throws the ORIGINAL 401 FyraxbaseApiError without retrying original endpoint
  let failedRefreshCalls = 0;
  let failedEndpointCalls = 0;
  const failRefreshClient = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    headers: { "X-Fyraxbase-Session-Scope": "tenant" },
    fetch: async (url) => {
      const pathname = new URL(String(url)).pathname;
      if (pathname === "/api/v1/auth/refresh") {
        failedRefreshCalls++;
        return jsonResponse({ code: "session_refresh_denied", message: "Refresh denied" }, 401);
      }
      failedEndpointCalls++;
      return jsonResponse({ code: "original_expired", message: "Original 401 error" }, 401);
    },
  });

  await assert.rejects(
    () => failRefreshClient.iam.listUsers(),
    (err) => {
      assert.ok(err instanceof FyraxbaseApiError);
      assert.equal(err.status, 401);
      assert.equal(err.code, "original_expired");
      assert.equal(err.message, "Original 401 error");
      return true;
    }
  );
  assert.equal(failedRefreshCalls, 1);
  assert.equal(failedEndpointCalls, 1);

  // 3. Refresh succeeds (200) but retried request still returns 401 -> stops after 1 retry (never infinite loop)
  let loopRefreshCalls = 0;
  let loopEndpointCalls = 0;
  const persistent401Client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    fetch: async (url) => {
      const pathname = new URL(String(url)).pathname;
      if (pathname === "/api/v1/auth/refresh") {
        loopRefreshCalls++;
        return jsonResponse({ authenticated: true });
      }
      loopEndpointCalls++;
      return jsonResponse({ code: "still_unauthorized", message: "Still unauthorized" }, 401);
    },
  });

  await assert.rejects(
    () => persistent401Client.iam.listRoles(),
    (err) => err instanceof FyraxbaseApiError && err.status === 401 && err.code === "still_unauthorized"
  );
  assert.equal(loopRefreshCalls, 1);
  assert.equal(loopEndpointCalls, 2);

  // 4. Excluded auth endpoints (/login, /refresh, /logout) and Bearer-token / non-cookie clients must NOT trigger auto-refresh
  let unexpectedRefreshCalls = 0;
  const exclusionFetch = async (url) => {
    const pathname = new URL(String(url)).pathname;
    if (pathname === "/api/v1/auth/refresh") {
      unexpectedRefreshCalls++;
    }
    return jsonResponse({ code: "unauthorized", message: "Unauthorized" }, 401);
  };

  const cookieAuthClient = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    fetch: exclusionFetch,
  });
  await assert.rejects(() => cookieAuthClient.iam.login({ username: "u", password: "bad" }));
  await assert.rejects(() => cookieAuthClient.iam.logout());
  assert.equal(unexpectedRefreshCalls, 0);

  // Direct refreshSession hits /api/v1/auth/refresh once and never recursively calls refresh again
  await assert.rejects(() => cookieAuthClient.iam.refreshSession());
  assert.equal(unexpectedRefreshCalls, 1);

  const bearerClient = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "include",
    token: "manual_bearer_tok",
    fetch: exclusionFetch,
  });
  await assert.rejects(() => bearerClient.iam.listUsers());
  assert.equal(unexpectedRefreshCalls, 1);

  const nonCookieClient = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    credentials: "omit",
    fetch: exclusionFetch,
  });
  await assert.rejects(() => nonCookieClient.iam.listUsers());
  assert.equal(unexpectedRefreshCalls, 1);
});

test("Final Governance APIs: Workspace hierarchy/disable, dual-axis app publishing, tenant governance profile, and Level 3 appAdmin delegation & workbench", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 170);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    token: "tok_gov_v2",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const pathWithQuery = `${parsed.pathname}${parsed.search}`;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: pathWithQuery, body });

      if (parsed.pathname === "/api/v1/workspaces" && method === "POST") {
        return jsonResponse(
          {
            id: "ws-child-1",
            code: body.code,
            name: body.name,
            ownerOrgUnitId: body.ownerOrgUnitId,
            parentWorkspaceId: body.parentWorkspaceId,
            updatedAt: "2026-12-03T08:00:00Z",
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/workspaces/ws-child-1" && method === "PUT") {
        return jsonResponse({
          id: "ws-child-1",
          code: "branch-ws",
          name: body.name,
          updatedAt: "2026-12-03T08:01:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/workspaces/ws-child-1/apps/fyravms" && method === "DELETE") {
        return jsonResponse({ workspaceId: "ws-child-1", appKey: "fyravms", enabled: false });
      }
      if (parsed.pathname === "/api/v1/tenant/app-publishing" && method === "GET") {
        return jsonResponse({
          workspaceApps: [
            { workspaceId: "ws-child-1", appKey: "fyravms", enabled: true, updatedAt: "2026-12-03T08:00:00Z" },
          ],
          orgUnitApps: [
            { orgUnitId: "ou-1", appKey: "fyravms", enabled: true, updatedAt: "2026-12-03T08:00:00Z" },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/org-units/ou-1/apps/fyravms" && method === "PUT") {
        return jsonResponse({ orgUnitId: "ou-1", appKey: "fyravms", enabled: body.enabled, updatedAt: "2026-12-03T08:02:00Z" });
      }
      if (parsed.pathname === "/api/v1/tenant/governance-profile") {
        return jsonResponse({
          tenantId: "ten-1",
          workspacesEnabled: body?.workspacesEnabled ?? true,
          organizationsEnabled: body?.organizationsEnabled ?? true,
          customAppPoolEnabled: body?.customAppPoolEnabled ?? false,
          externalCollabEnabled: body?.externalCollabEnabled ?? true,
          defaultResources: body?.defaultResources ?? { ai_model: "prov-ai-1", storage: "prov-s3-1", mail: "", sms: "" },
          appResourceOverrides: body?.appResourceOverrides ?? { fyravms: { storage: "prov-s3-vms" } },
          byocCapabilities: { ai_model: true, storage: true, mail: false, sms: false },
          authOverrideAllowed: false,
          updatedAt: "2026-12-03T08:03:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/tenant/app-admins" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "adm-1",
              tenantId: "ten-1",
              appKey: "fyravms",
              userId: "42",
              username: "alice",
              displayName: "Alice",
              scopeMode: "selected_orgs",
              scopedOrgUnitIds: ["ou-1"],
              orgStructureKey: "management",
              canManageModules: true,
              canManageRoles: true,
              canManagePublishing: true,
              status: "active",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/tenant/app-admins" && method === "PUT") {
        return jsonResponse({
          id: "adm-1",
          tenantId: "ten-1",
          ...body,
          status: body.status ?? "active",
        });
      }
      if (parsed.pathname === "/api/v1/tenant/app-admins/adm-1" && method === "DELETE") {
        return jsonResponse({ id: "adm-1", status: "revoked" });
      }
      if (parsed.pathname === "/api/v1/app-admin/my-apps" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "adm-1",
              tenantId: "ten-1",
              appKey: "fyravms",
              userId: "42",
              scopeMode: "all_orgs",
              scopedOrgUnitIds: [],
              canManageModules: true,
              canManageRoles: true,
              canManagePublishing: true,
              status: "active",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/overview" && method === "GET") {
        return jsonResponse({
          appKey: "fyravms",
          displayName: "FyraVMS",
          version: "1.0.0",
          status: "active",
          scopeMode: "all_orgs",
          scopedOrgUnitIds: [],
          canManageModules: true,
          canManageRoles: true,
          canManagePublishing: true,
          availablePermissions: [{ key: "vms.devices.read", scope: "tenant", description: "Read devices" }],
          stats: {
            orgUnitCount: 3,
            workspaceCount: 2,
            publishedOrgUnitCount: 1,
            publishedWorkspaceCount: 2,
            roleCount: 2,
            memberCount: 10,
          },
          resourceReadiness: [
            { resourceType: "storage", mode: "required", status: "ready", source: "app_override" },
            { resourceType: "ai_model", mode: "optional", status: "unconfigured", source: "none" },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/roles" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "101",
              name: "app:fyravms:operator",
              displayName: "operator",
              permissions: ["vms.devices.read"],
              memberCount: 3,
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/roles" && method === "POST") {
        return jsonResponse(
          {
            id: "102",
            name: `app:fyravms:${body.name}`,
            displayName: body.name,
            description: body.description,
            permissions: body.permissions,
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/roles/102" && method === "PUT") {
        return jsonResponse({
          id: "102",
          name: `app:fyravms:${body.name}`,
          displayName: body.name,
          description: body.description,
          permissions: body.permissions,
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/roles/102" && method === "DELETE") {
        return jsonResponse({ id: "102", deleted: true });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/members" && method === "GET") {
        return jsonResponse({
          items: [
            {
              userId: "42",
              username: "alice",
              displayName: "Alice",
              orgUnitIds: ["ou-1"],
              roleIds: ["101"],
              roleNames: ["app:fyravms:operator"],
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/members/42/roles" && method === "PUT") {
        return jsonResponse({
          userId: "42",
          appKey: "fyravms",
          roleIds: body.roleIds,
          roleNames: ["app:fyravms:operator"],
        });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/publishing/workspace/ws-child-1" && method === "PUT") {
        return jsonResponse({ workspaceId: "ws-child-1", appKey: "fyravms", enabled: body.enabled });
      }
      if (parsed.pathname === "/api/v1/app-admin/fyravms/publishing/org-unit/ou-1" && method === "PUT") {
        return jsonResponse({ orgUnitId: "ou-1", appKey: "fyravms", enabled: body.enabled });
      }
      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${pathWithQuery}` }, 404);
    },
  });

  // 1. Workspace hierarchy & disable app
  const createdWs = await client.iam.createWorkspace({
    code: "branch-ws",
    name: "Branch Workspace",
    ownerOrgUnitId: "ou-1",
    parentWorkspaceId: "ws-root",
  });
  assert.equal(createdWs.ownerOrgUnitId, "ou-1");
  assert.equal(createdWs.parentWorkspaceId, "ws-root");

  await client.iam.updateWorkspace("ws-child-1", {
    name: "Branch Workspace Updated",
    expectedUpdatedAt: "2026-12-03T08:00:00Z",
    clearOwnerOrgUnit: true,
    clearParentWorkspace: true,
  });

  const disabledWsApp = await client.apps.disableWorkspaceApp("ws-child-1", "fyravms");
  assert.equal(disabledWsApp.enabled, false);

  // 2. Dual-axis app publishing (Single Source of Truth)
  const pubSnap = await client.iam.getTenantAppPublishing({ appKey: "fyravms", orgUnitId: "ou-1" });
  assert.equal(pubSnap.workspaceApps.length, 1);
  assert.equal(pubSnap.orgUnitApps[0].orgUnitId, "ou-1");

  const ouPub = await client.iam.setOrgUnitAppPublishing("ou-1", "fyravms", true);
  assert.equal(ouPub.enabled, true);

  // 3. Tenant governance profile
  const profile = await client.iam.getTenantGovernanceProfile();
  assert.equal(profile.byocCapabilities.ai_model, true);
  assert.equal(profile.byocCapabilities.mail, false);

  const updatedProfile = await client.iam.updateTenantGovernanceProfile({
    workspacesEnabled: true,
    organizationsEnabled: true,
    customAppPoolEnabled: false,
    externalCollabEnabled: false,
    defaultResources: { ai_model: "prov-ai-2", storage: "prov-s3-1", mail: "", sms: "" },
    appResourceOverrides: { fyravms: { storage: "prov-s3-vms" } },
  });
  assert.equal(updatedProfile.externalCollabEnabled, false);
  assert.equal(updatedProfile.defaultResources.ai_model, "prov-ai-2");

  // 4. Tenant admin -> Level 3 app-admin delegations
  const appAdmins = await client.iam.listAppAdmins("fyravms");
  assert.equal(appAdmins.items[0].scopeMode, "selected_orgs");

  const upsertedAdmin = await client.iam.upsertAppAdmin({
    appKey: "fyravms",
    userId: "42",
    scopeMode: "selected_orgs",
    scopedOrgUnitIds: ["ou-1"],
    orgStructureKey: "management",
    canManageModules: true,
    canManageRoles: true,
    canManagePublishing: true,
  });
  assert.equal(upsertedAdmin.id, "adm-1");

  const revokedAdmin = await client.iam.deleteAppAdmin("adm-1");
  assert.equal(revokedAdmin.status, "revoked");

  // 5. Level 3 appAdmin workbench namespace
  const myApps = await client.appAdmin.listMyApps();
  assert.equal(myApps.items[0].appKey, "fyravms");

  const overview = await client.appAdmin.getOverview("fyravms");
  assert.equal(overview.resourceReadiness.length, 2);
  assert.equal(overview.resourceReadiness[0].status, "ready");
  assert.equal(overview.resourceReadiness[0].source, "app_override");
  assert.equal(overview.stats.publishedWorkspaceCount, 2);

  const appRoles = await client.appAdmin.listRoles("fyravms");
  assert.equal(appRoles.items[0].id, "101");

  const createdRole = await client.appAdmin.createRole("fyravms", {
    name: "viewer",
    description: "Read-only viewer",
    permissions: ["vms.devices.read"],
  });
  assert.equal(createdRole.id, "102");

  const updatedRole = await client.appAdmin.updateRole("fyravms", "102", {
    name: "viewer-v2",
    permissions: ["vms.devices.read"],
  });
  assert.equal(updatedRole.displayName, "viewer-v2");

  const deletedRole = await client.appAdmin.deleteRole("fyravms", "102");
  assert.equal(deletedRole.deleted, true);

  const members = await client.appAdmin.listMembers("fyravms");
  assert.equal(members.items[0].userId, "42");

  const memberRolesRes = await client.appAdmin.setMemberRoles("fyravms", "42", ["101"]);
  assert.deepEqual(memberRolesRes.roleIds, ["101"]);

  const wsPub = await client.appAdmin.setWorkspacePublishing("fyravms", "ws-child-1", true);
  assert.equal(wsPub.enabled, true);

  const orgPub = await client.appAdmin.setOrgUnitPublishing("fyravms", "ou-1", false);
  assert.equal(orgPub.enabled, false);

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "POST /api/v1/workspaces",
      "PUT /api/v1/workspaces/ws-child-1",
      "DELETE /api/v1/workspaces/ws-child-1/apps/fyravms",
      "GET /api/v1/tenant/app-publishing?appKey=fyravms&orgUnitId=ou-1",
      "PUT /api/v1/org-units/ou-1/apps/fyravms",
      "GET /api/v1/tenant/governance-profile",
      "PUT /api/v1/tenant/governance-profile",
      "GET /api/v1/tenant/app-admins?appKey=fyravms",
      "PUT /api/v1/tenant/app-admins",
      "DELETE /api/v1/tenant/app-admins/adm-1",
      "GET /api/v1/app-admin/my-apps",
      "GET /api/v1/app-admin/fyravms/overview",
      "GET /api/v1/app-admin/fyravms/roles",
      "POST /api/v1/app-admin/fyravms/roles",
      "PUT /api/v1/app-admin/fyravms/roles/102",
      "DELETE /api/v1/app-admin/fyravms/roles/102",
      "GET /api/v1/app-admin/fyravms/members",
      "PUT /api/v1/app-admin/fyravms/members/42/roles",
      "PUT /api/v1/app-admin/fyravms/publishing/workspace/ws-child-1",
      "PUT /api/v1/app-admin/fyravms/publishing/org-unit/ou-1",
    ]
  );
  assert.deepEqual(requests[1].body, {
    name: "Branch Workspace Updated",
    expectedUpdatedAt: "2026-12-03T08:00:00Z",
    clearOwnerOrgUnit: true,
    clearParentWorkspace: true,
  });
  assert.deepEqual(requests[4].body, { enabled: true });
  assert.deepEqual(requests[17].body, { roleIds: ["101"] });
  assert.deepEqual(requests[18].body, { enabled: true });
  assert.deepEqual(requests[19].body, { enabled: false });
});

test("Dual-Mode SaaS: tenantKind filtering, self-service createTeamTenant, personal/enterprise listMyTenants & switchTenant, and maxCollaborators governance profile", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 173);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://cp.example.com",
    token: "tok_dual_saas",
    tenantId: "ten-personal-1",
    workspaceId: "ws-personal-1",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const pathWithQuery = `${parsed.pathname}${parsed.search}`;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: pathWithQuery, headers: init.headers ?? {}, body });

      if (parsed.pathname === "/api/v1/platform/tenants" && method === "GET") {
        const kind = parsed.searchParams.get("tenantKind");
        const allItems = [
          {
            id: "ten-ent-1",
            code: "acme-studio",
            name: "Acme Studio",
            status: "active",
            tenantKind: "enterprise",
            planCode: "enterprise",
          },
          {
            id: "ten-personal-1",
            code: "u-alice",
            name: "Alice Personal Space",
            status: "active",
            tenantKind: "personal",
            ownerUserId: 101,
            planCode: "personal_free",
          },
        ];
        const filtered =
          kind && kind !== "all" ? allItems.filter((t) => t.tenantKind === kind) : allItems;
        return jsonResponse({ items: filtered, total: filtered.length });
      }
      if (parsed.pathname === "/api/v1/tenant/create-team" && method === "POST") {
        const template = body.template ?? "enterprise_full";
        return jsonResponse(
          {
            tenantId: "ten-team-new",
            tenantCode: body.code ?? "acme-studio",
            tenantName: body.name,
            tenantKind: "enterprise",
            ...(template === "crm_no_workspace" ? {} : { workspaceId: "ws-team-default" }),
            template,
            createdAt: "2026-12-03T12:00:00Z",
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/auth/tenants" && method === "GET") {
        return jsonResponse({
          activeTenantId: "ten-personal-1",
          homeTenantId: "ten-personal-1",
          items: [
            {
              tenantId: "ten-personal-1",
              tenantCode: "u-alice",
              tenantName: "Alice Personal Space",
              tenantKind: "personal",
              membershipType: "home",
              status: "active",
              workspaceCount: 1,
              active: true,
            },
            {
              tenantId: "ten-team-new",
              tenantCode: "acme-studio",
              tenantName: "Acme Studio",
              tenantKind: "enterprise",
              membershipType: "guest",
              status: "active",
              workspaceCount: 1,
              active: false,
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/auth/switch-tenant" && method === "POST") {
        return jsonResponse({
          authenticated: true,
          activeTenantId: body.tenantId,
          homeTenantId: "ten-personal-1",
          tenantKind: "enterprise",
          membershipType: "guest",
          user: {
            id: 101,
            username: "alice",
            displayName: "Alice",
            tenantId: body.tenantId,
            tenantCode: "acme-studio",
            tenantKind: "enterprise",
            homeTenantId: "ten-personal-1",
            membershipType: "guest",
            scope: "tenant",
            roles: ["tenant_admin"],
            permissions: ["workspaces.read", "settings.write"],
          },
          session: { expiresAt: "2026-12-04T12:00:00Z", scope: "tenant" },
        });
      }
      if (parsed.pathname === "/api/v1/tenant/governance-profile" && method === "GET") {
        return jsonResponse({
          tenantId: "ten-personal-1",
          tenantKind: "personal",
          maxCollaborators: 3,
          workspacesEnabled: false,
          organizationsEnabled: false,
          customAppPoolEnabled: false,
          externalCollabEnabled: true,
          defaultResources: { ai_model: "prov-platform-ai" },
          appResourceOverrides: {},
          byocCapabilities: { ai_model: false, storage: false, mail: false, sms: false },
          authOverrideAllowed: false,
          updatedAt: "2026-12-03T12:00:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/tenant/governance-profile" && method === "PUT") {
        return jsonResponse({
          tenantId: "ten-personal-1",
          tenantKind: "personal",
          maxCollaborators: body.maxCollaborators ?? 3,
          workspacesEnabled: body.workspacesEnabled ?? false,
          organizationsEnabled: body.organizationsEnabled ?? false,
          customAppPoolEnabled: body.customAppPoolEnabled ?? false,
          externalCollabEnabled: body.externalCollabEnabled ?? true,
          defaultResources: { ai_model: "prov-platform-ai" },
          appResourceOverrides: {},
          byocCapabilities: { ai_model: false, storage: false, mail: false, sms: false },
          authOverrideAllowed: false,
          updatedAt: "2026-12-03T12:05:00Z",
        });
      }
      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${pathWithQuery}` }, 404);
    },
  });

  // 1. Platform tenant listing with tenantKind filter
  const allTenants = await client.iam.listTenants({ tenantKind: "all" });
  assert.equal(allTenants.items.length, 2);

  const enterpriseTenants = await client.iam.listTenants({ tenantKind: "enterprise" });
  assert.equal(enterpriseTenants.items.length, 1);
  assert.equal(enterpriseTenants.items[0].tenantKind, "enterprise");

  const personalTenants = await client.iam.listTenants({
    search: "alice",
    tenantKind: "personal",
    limit: 10,
  });
  assert.equal(personalTenants.items.length, 1);
  assert.equal(personalTenants.items[0].tenantKind, "personal");
  assert.equal(personalTenants.items[0].ownerUserId, 101);

  // 2. Self-service createTeamTenant
  const createdFull = await client.iam.createTeamTenant({
    name: "Acme Studio",
    code: "acme-studio",
    template: "enterprise_full",
  });
  assert.equal(createdFull.tenantId, "ten-team-new");
  assert.equal(createdFull.tenantCode, "acme-studio");
  assert.equal(createdFull.tenantName, "Acme Studio");
  assert.equal(createdFull.tenantKind, "enterprise");
  assert.equal(createdFull.workspaceId, "ws-team-default");
  assert.equal(createdFull.template, "enterprise_full");
  assert.equal(createdFull.createdAt, "2026-12-03T12:00:00Z");

  const createdCrm = await client.iam.createTeamTenant({
    name: "Quick CRM",
    template: "crm_no_workspace",
  });
  assert.equal(createdCrm.tenantKind, "enterprise");
  assert.equal(createdCrm.workspaceId, undefined);
  assert.equal(createdCrm.template, "crm_no_workspace");

  // 3. listMyTenants & switchTenant with tenantKind
  const myTenants = await client.iam.listMyTenants();
  assert.equal(myTenants.items[0].tenantKind, "personal");
  assert.equal(myTenants.items[1].tenantKind, "enterprise");

  const switched = await client.iam.switchTenant("ten-team-new");
  assert.equal(switched.activeTenantId, "ten-team-new");
  assert.equal(switched.tenantKind, "enterprise");
  assert.equal(switched.user.tenantKind, "enterprise");

  // 4. TenantGovernanceProfile tenantKind & maxCollaborators
  const profile = await client.iam.getTenantGovernanceProfile();
  assert.equal(profile.tenantKind, "personal");
  assert.equal(profile.maxCollaborators, 3);

  const updatedProfile = await client.iam.updateTenantGovernanceProfile({
    maxCollaborators: 8,
    externalCollabEnabled: true,
  });
  assert.equal(updatedProfile.tenantKind, "personal");
  assert.equal(updatedProfile.maxCollaborators, 8);

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/platform/tenants?tenantKind=all",
      "GET /api/v1/platform/tenants?tenantKind=enterprise",
      "GET /api/v1/platform/tenants?search=alice&tenantKind=personal&limit=10",
      "POST /api/v1/tenant/create-team",
      "POST /api/v1/tenant/create-team",
      "GET /api/v1/auth/tenants",
      "POST /api/v1/auth/switch-tenant",
      "GET /api/v1/tenant/governance-profile",
      "PUT /api/v1/tenant/governance-profile",
    ]
  );
  assert.deepEqual(requests[3].body, {
    name: "Acme Studio",
    code: "acme-studio",
    template: "enterprise_full",
  });
  assert.deepEqual(requests[4].body, {
    name: "Quick CRM",
    template: "crm_no_workspace",
  });
  assert.deepEqual(requests[8].body, {
    maxCollaborators: 8,
    externalCollabEnabled: true,
  });
});

test("R19 Governance & B2B Collaboration APIs: AppAdminOverview scopedWorkspaces and ExternalOrg lifecycle & workspace binding", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 176);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_b2b_admin",
    tenantId: "ten-host-1",
    workspaceId: "ws-proj-a",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({
        method,
        path: `${parsed.pathname}${parsed.search}`,
        headers: init?.headers,
        body,
      });

      if (parsed.pathname === "/api/v1/app-admin/fyravms/overview" && method === "GET") {
        return jsonResponse({
          appKey: "fyravms",
          displayName: "FyraVMS",
          version: "1.2.0",
          status: "active",
          scopeMode: "selected_orgs",
          scopedOrgUnitIds: ["ou-east"],
          scopedWorkspaces: [
            {
              id: "ws-proj-a",
              code: "proj-a",
              name: "Project A",
              workspaceType: "project",
              ownerOrgUnitId: "ou-east",
              published: true,
            },
            {
              id: "ws-proj-a-sub",
              code: "proj-a-sub",
              name: "Project A Subsite",
              workspaceType: "sub_project",
              ownerOrgUnitId: "ou-east",
              parentWorkspaceId: "ws-proj-a",
              published: false,
            },
          ],
          canManageModules: true,
          canManageRoles: true,
          canManagePublishing: true,
          availablePermissions: [{ key: "vms.devices.read", scope: "tenant" }],
          stats: {
            orgUnitCount: 1,
            workspaceCount: 2,
            publishedOrgUnitCount: 1,
            publishedWorkspaceCount: 1,
            roleCount: 2,
            memberCount: 5,
          },
          resourceReadiness: [
            { resourceType: "storage", mode: "required", status: "ready", source: "tenant_default" },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/external-orgs" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "ext-org-1",
              tenantId: "ten-host-1",
              code: "partner-alpha",
              name: "Alpha Engineering Ltd.",
              orgType: "contractor",
              linkedTenantId: "ten-alpha-9",
              linkedTenantCode: "alpha-corp",
              linkedTenantName: "Alpha Corp",
              contactName: "Bob Li",
              contactPhone: "+8613800138000",
              contactEmail: "bob@alpha.example",
              status: "active",
              workspaceIds: ["ws-proj-a"],
              createdAt: "2026-12-03T10:00:00Z",
              updatedAt: "2026-12-03T10:05:00Z",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/external-orgs" && method === "POST") {
        const isUpdate = body.code === "partner-alpha";
        return jsonResponse(
          {
            id: isUpdate ? "ext-org-1" : "ext-org-2",
            tenantId: "ten-host-1",
            code: body.code ?? "partner-beta",
            name: body.name,
            orgType: body.orgType ?? "supplier",
            linkedTenantId: body.linkedTenantId ?? "ten-beta-2",
            linkedTenantCode: body.linkedTenantCode,
            linkedTenantName: "Beta Co.",
            contactName: body.contactName,
            contactPhone: body.contactPhone,
            contactEmail: body.contactEmail,
            status: "active",
            workspaceIds: body.workspaceIds ?? [],
            createdAt: "2026-12-03T11:00:00Z",
            updatedAt: "2026-12-03T11:00:00Z",
          },
          isUpdate ? 200 : 201
        );
      }

      if (
        parsed.pathname === "/api/v1/workspaces/ws-proj-a/external-orgs/ext-org-2" &&
        method === "PUT"
      ) {
        return jsonResponse({
          workspaceId: "ws-proj-a",
          externalOrgId: "ext-org-2",
          enabled: Boolean(body.enabled),
          updatedAt: "2026-12-03T11:10:00Z",
        });
      }

      if (parsed.pathname === "/api/v1/tenant/external-orgs/ext-org-2" && method === "DELETE") {
        return jsonResponse({
          deleted: true,
          id: "ext-org-2",
        });
      }

      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${parsed.pathname}` }, 404);
    },
  });

  // 1. AppAdminOverview includes scopedWorkspaces
  const overview = await client.appAdmin.getOverview("fyravms");
  assert.equal(overview.scopedWorkspaces?.length, 2);
  assert.equal(overview.scopedWorkspaces?.[0].id, "ws-proj-a");
  assert.equal(overview.scopedWorkspaces?.[0].published, true);
  assert.equal(overview.scopedWorkspaces?.[1].parentWorkspaceId, "ws-proj-a");
  assert.equal(overview.scopedWorkspaces?.[1].published, false);

  // 2. List external orgs
  const listRes = await client.iam.listExternalOrgs();
  assert.equal(listRes.items.length, 1);
  assert.equal(listRes.items[0].code, "partner-alpha");
  assert.equal(listRes.items[0].linkedTenantCode, "alpha-corp");
  assert.deepEqual(listRes.items[0].workspaceIds, ["ws-proj-a"]);

  // 3. Upsert external org (create 201 & update 200)
  const created = await client.iam.upsertExternalOrg({
    code: "partner-beta",
    name: "Beta Construction",
    orgType: "supplier",
    linkedTenantCode: "beta-corp",
    contactName: "Carol Zhang",
    contactPhone: "+8613900139000",
    contactEmail: "carol@beta.example",
    workspaceIds: ["ws-proj-a"],
  });
  assert.equal(created.id, "ext-org-2");
  assert.equal(created.name, "Beta Construction");
  assert.equal(created.orgType, "supplier");
  assert.deepEqual(created.workspaceIds, ["ws-proj-a"]);

  const updated = await client.iam.upsertExternalOrg({
    code: "partner-alpha",
    name: "Alpha Engineering Group",
    linkedTenantId: "ten-alpha-9",
  });
  assert.equal(updated.id, "ext-org-1");
  assert.equal(updated.name, "Alpha Engineering Group");

  // 4. Workspace <-> ExternalOrg binding toggle
  const bound = await client.iam.setWorkspaceExternalOrg("ws-proj-a", "ext-org-2", true);
  assert.equal(bound.workspaceId, "ws-proj-a");
  assert.equal(bound.externalOrgId, "ext-org-2");
  assert.equal(bound.enabled, true);
  assert.equal(bound.updatedAt, "2026-12-03T11:10:00Z");

  const unbound = await client.iam.setWorkspaceExternalOrg("ws-proj-a", "ext-org-2", false);
  assert.equal(unbound.enabled, false);

  // 5. Delete external org
  const deleted = await client.iam.deleteExternalOrg("ext-org-2");
  assert.deepEqual(deleted, { deleted: true, id: "ext-org-2" });

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/app-admin/fyravms/overview",
      "GET /api/v1/tenant/external-orgs",
      "POST /api/v1/tenant/external-orgs",
      "POST /api/v1/tenant/external-orgs",
      "PUT /api/v1/workspaces/ws-proj-a/external-orgs/ext-org-2",
      "PUT /api/v1/workspaces/ws-proj-a/external-orgs/ext-org-2",
      "DELETE /api/v1/tenant/external-orgs/ext-org-2",
    ]
  );
  assert.equal(requests[1].headers["Authorization"], "Bearer tok_b2b_admin");
  assert.equal(requests[1].headers["X-Tenant-Id"], "ten-host-1");
  assert.deepEqual(requests[4].body, { enabled: true });
  assert.deepEqual(requests[5].body, { enabled: false });
});

test("R21 ADR-005 Workspace Admin & Project Teams APIs: listMyManagedWorkspaces, workspace teams CRUD, and team members lifecycle", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 181);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_ws_admin",
    tenantId: "ten-host-1",
    workspaceId: "ws-proj-a",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({
        method,
        path: `${parsed.pathname}${parsed.search}`,
        headers: init?.headers ?? {},
        body,
      });

      if (parsed.pathname === "/api/v1/workspace-admin/my-workspaces" && method === "GET") {
        return jsonResponse({
          items: [
            {
              workspaceId: "ws-proj-a",
              code: "proj-a",
              name: "Project A",
              workspaceType: "project",
              status: "active",
              ownerOrgUnitId: "ou-east",
              ownerOrgUnitName: "East Engineering",
              apps: ["fyravms", "rafter-pro"],
              roleKeys: ["workspace_admin", "project_manager"],
              memberCount: 12,
              teamCount: 3,
              externalOrgCount: 2,
            },
            {
              workspaceId: "ws-proj-a-sub",
              code: "proj-a-sub",
              name: "Project A Subsite",
              workspaceType: "sub_project",
              status: "active",
              parentWorkspaceId: "ws-proj-a",
              apps: ["fyravms"],
              roleKeys: ["workspace_admin"],
              memberCount: 4,
              teamCount: 1,
              externalOrgCount: 1,
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams" && method === "GET") {
        return jsonResponse({
          workspaceId: "ws-proj-a",
          items: [
            {
              id: "team-1",
              tenantId: "ten-host-1",
              workspaceId: "ws-proj-a",
              code: "mgmt",
              name: "Project Management Office",
              teamType: "management",
              leadUserId: "42",
              leadDisplayName: "Alice Manager",
              description: "Overall project command",
              sortOrder: 10,
              status: "active",
              members: [
                {
                  id: "tm-1",
                  teamId: "team-1",
                  workspaceId: "ws-proj-a",
                  principalType: "user",
                  principalId: "42",
                  displayName: "Alice Manager",
                  username: "alice",
                  email: "alice@host.example",
                  title: "Project Director",
                  roleLabel: "lead",
                  status: "active",
                  createdAt: "2026-12-04T08:00:00Z",
                },
              ],
              createdAt: "2026-12-04T08:00:00Z",
              updatedAt: "2026-12-04T08:00:00Z",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams" && method === "POST") {
        return jsonResponse(
          {
            id: "team-2",
            tenantId: "ten-host-1",
            workspaceId: "ws-proj-a",
            parentTeamId: body.parentTeamId,
            code: body.code ?? "contractor-alpha",
            name: body.name,
            teamType: body.teamType ?? "contractor",
            externalOrgId: body.externalOrgId,
            externalOrgName: "Alpha Engineering Ltd.",
            linkedTenantCode: "alpha-corp",
            leadUserId: body.leadUserId,
            leadDisplayName: "Bob Li",
            description: body.description,
            sortOrder: body.sortOrder ?? 20,
            status: "active",
            members: [],
            createdAt: "2026-12-04T08:05:00Z",
            updatedAt: "2026-12-04T08:05:00Z",
          },
          201
        );
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams/team-2" && method === "PUT") {
        return jsonResponse({
          id: "team-2",
          tenantId: "ten-host-1",
          workspaceId: "ws-proj-a",
          parentTeamId: body.parentTeamId,
          code: body.code ?? "contractor-alpha",
          name: body.name,
          teamType: body.teamType ?? "supervision",
          externalOrgId: body.externalOrgId,
          externalOrgName: "Alpha Engineering Ltd.",
          linkedTenantCode: "alpha-corp",
          leadUserId: body.leadUserId,
          description: body.description,
          sortOrder: body.sortOrder ?? 25,
          status: "active",
          members: [],
          createdAt: "2026-12-04T08:05:00Z",
          updatedAt: "2026-12-04T08:06:00Z",
        });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams/team-2/members" && method === "POST") {
        const isOrg = body.principalType === "external_org";
        return jsonResponse(
          {
            id: isOrg ? "tm-3" : "tm-2",
            teamId: "team-2",
            workspaceId: "ws-proj-a",
            principalType: body.principalType,
            principalId: body.principalId,
            sourceTenantId: body.sourceTenantId,
            sourceTenantCode: body.sourceTenantId ? "alpha-corp" : undefined,
            sourceTenantName: body.sourceTenantId ? "Alpha Corp" : undefined,
            displayName: isOrg ? "Alpha Engineering Ltd." : "Bob Li",
            username: isOrg ? undefined : "bob.li",
            email: isOrg ? undefined : "bob@alpha.example",
            title: body.title,
            roleLabel: body.roleLabel,
            status: "active",
            createdAt: "2026-12-04T08:07:00Z",
          },
          isOrg ? 200 : 201
        );
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams/team-2/members/tm-2" && method === "DELETE") {
        return jsonResponse({ deleted: true, id: "tm-2" });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/teams/team-2" && method === "DELETE") {
        return jsonResponse({ deleted: true, id: "team-2" });
      }

      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${parsed.pathname}` }, 404);
    },
  });

  // 1. List managed workspaces
  const managed = await client.iam.listMyManagedWorkspaces();
  assert.equal(managed.items.length, 2);
  assert.equal(managed.items[0].workspaceId, "ws-proj-a");
  assert.equal(managed.items[0].ownerOrgUnitName, "East Engineering");
  assert.deepEqual(managed.items[0].apps, ["fyravms", "rafter-pro"]);
  assert.deepEqual(managed.items[0].roleKeys, ["workspace_admin", "project_manager"]);
  assert.equal(managed.items[0].memberCount, 12);
  assert.equal(managed.items[0].teamCount, 3);
  assert.equal(managed.items[0].externalOrgCount, 2);
  assert.equal(managed.items[1].parentWorkspaceId, "ws-proj-a");

  // 2. List workspace teams
  const teamsRes = await client.iam.listWorkspaceTeams("ws-proj-a");
  assert.equal(teamsRes.workspaceId, "ws-proj-a");
  assert.equal(teamsRes.items.length, 1);
  assert.equal(teamsRes.items[0].teamType, "management");
  assert.equal(teamsRes.items[0].members.length, 1);
  assert.equal(teamsRes.items[0].members[0].principalType, "user");

  // 3. Create workspace team
  const createdTeam = await client.iam.createWorkspaceTeam("ws-proj-a", {
    code: "contractor-alpha",
    name: "Alpha Contractor Team",
    parentTeamId: "team-1",
    teamType: "contractor",
    externalOrgId: "ext-org-1",
    leadUserId: "88",
    description: "Site civil construction team",
    sortOrder: 20,
  });
  assert.equal(createdTeam.id, "team-2");
  assert.equal(createdTeam.parentTeamId, "team-1");
  assert.equal(createdTeam.teamType, "contractor");
  assert.equal(createdTeam.linkedTenantCode, "alpha-corp");
  assert.deepEqual(createdTeam.members, []);

  // 4. Update workspace team
  const updatedTeam = await client.iam.updateWorkspaceTeam("ws-proj-a", "team-2", {
    code: "supervision-alpha",
    name: "Alpha Supervision Team",
    parentTeamId: "team-1",
    teamType: "supervision",
    externalOrgId: "ext-org-1",
    description: "Updated supervision unit",
    sortOrder: 25,
  });
  assert.equal(updatedTeam.id, "team-2");
  assert.equal(updatedTeam.name, "Alpha Supervision Team");
  assert.equal(updatedTeam.teamType, "supervision");
  assert.equal(updatedTeam.sortOrder, 25);

  // 5. Add workspace team members (201 external_tenant_user + 200 external_org)
  const addedUser = await client.iam.addWorkspaceTeamMember("ws-proj-a", "team-2", {
    principalType: "external_tenant_user",
    principalId: "88",
    sourceTenantId: "ten-alpha-9",
    title: "Site Engineer",
    roleLabel: "engineer",
  });
  assert.equal(addedUser.id, "tm-2");
  assert.equal(addedUser.principalType, "external_tenant_user");
  assert.equal(addedUser.sourceTenantCode, "alpha-corp");
  assert.equal(addedUser.title, "Site Engineer");

  const addedOrg = await client.iam.addWorkspaceTeamMember("ws-proj-a", "team-2", {
    principalType: "external_org",
    principalId: "ext-org-1",
    roleLabel: "contractor_org",
  });
  assert.equal(addedOrg.id, "tm-3");
  assert.equal(addedOrg.principalType, "external_org");

  // 6. Remove workspace team member
  const removedMember = await client.iam.removeWorkspaceTeamMember("ws-proj-a", "team-2", "tm-2");
  assert.deepEqual(removedMember, { deleted: true, id: "tm-2" });

  // 7. Delete workspace team
  const deletedTeam = await client.iam.deleteWorkspaceTeam("ws-proj-a", "team-2");
  assert.deepEqual(deletedTeam, { deleted: true, id: "team-2" });

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/workspace-admin/my-workspaces",
      "GET /api/v1/workspaces/ws-proj-a/teams",
      "POST /api/v1/workspaces/ws-proj-a/teams",
      "PUT /api/v1/workspaces/ws-proj-a/teams/team-2",
      "POST /api/v1/workspaces/ws-proj-a/teams/team-2/members",
      "POST /api/v1/workspaces/ws-proj-a/teams/team-2/members",
      "DELETE /api/v1/workspaces/ws-proj-a/teams/team-2/members/tm-2",
      "DELETE /api/v1/workspaces/ws-proj-a/teams/team-2",
    ]
  );
  assert.equal(requests[0].headers["Authorization"], "Bearer tok_ws_admin");
  assert.equal(requests[0].headers["X-Tenant-Id"], "ten-host-1");
  assert.deepEqual(requests[2].body, {
    code: "contractor-alpha",
    name: "Alpha Contractor Team",
    parentTeamId: "team-1",
    teamType: "contractor",
    externalOrgId: "ext-org-1",
    leadUserId: "88",
    description: "Site civil construction team",
    sortOrder: 20,
  });
  assert.deepEqual(requests[4].body, {
    principalType: "external_tenant_user",
    principalId: "88",
    sourceTenantId: "ten-alpha-9",
    title: "Site Engineer",
    roleLabel: "engineer",
  });
});

test("R22 4-Tier Rights, Delegated Managing External Org, Federated External Links & L4 Scoped Invitations APIs", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 187);

  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_r22_mgr",
    tenantId: "ten-host-1",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      const method = init?.method || "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({
        method,
        path: parsed.pathname,
        query: parsed.search,
        body,
        headers: init?.headers || {},
      });

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/hierarchy" && method === "PATCH") {
        const cleared = Boolean(body?.clearManagingExternalOrg);
        return jsonResponse({
          id: "ws-proj-a",
          tenantId: "ten-host-1",
          code: "proj-a",
          name: "Project A",
          type: "project",
          status: "active",
          ownerOrgUnitId: body?.ownerOrgUnitId || "ou-10",
          parentWorkspaceId: body?.parentWorkspaceId || undefined,
          managingExternalOrgId: cleared ? undefined : body?.managingExternalOrgId,
          managingExternalOrgName: cleared ? undefined : "Chongqing Urban Construction Group",
          updatedAt: "2026-12-04T09:00:00Z",
        });
      }

      if (parsed.pathname === "/api/v1/workspace-admin/my-accessible-workspaces" && method === "GET") {
        return jsonResponse({
          isTenantAdmin: false,
          managed: [
            {
              workspaceId: "ws-proj-a",
              code: "proj-a",
              name: "Project A",
              workspaceType: "project",
              status: "active",
              accessLevel: "manage",
              ownerOrgUnitId: "ou-10",
              ownerOrgUnitName: "East Engineering",
              parentWorkspaceId: "ws-root",
              parentWorkspaceName: "Flagship Program",
              managingExternalOrgId: "ext-org-cj",
              managingExternalOrgName: "Chongqing Urban Construction Group",
              ownerTenantId: "ten-host-1",
              ownerTenantCode: "owner-corp",
              ownerTenantName: "Owner Corp",
              canDeleteWorkspace: false,
              apps: ["fyravms", "rafter-pro"],
              roleKeys: ["workspace_admin"],
              memberCount: 15,
              teamCount: 4,
              externalOrgCount: 2,
            },
          ],
          collaborating: [
            {
              workspaceId: "ws-bridge-b",
              code: "bridge-b",
              name: "Bridge B",
              workspaceType: "project",
              status: "active",
              accessLevel: "edit",
              ownerTenantId: "ten-host-1",
              ownerTenantCode: "owner-corp",
              ownerTenantName: "Owner Corp",
              canDeleteWorkspace: false,
              apps: ["fyravms"],
              roleKeys: ["editor"],
              memberCount: 8,
              teamCount: 2,
              externalOrgCount: 1,
            },
          ],
          linkedExternal: [
            {
              id: "link-1",
              tenantId: "ten-host-1",
              parentWorkspaceId: "ws-proj-a",
              parentWorkspaceName: "Project A",
              remoteTenantId: "ten-partner-2",
              remoteTenantCode: "cj-group",
              remoteTenantName: "Chongqing Urban Construction Group",
              remoteWorkspaceId: "ws-remote-9",
              remoteWorkspaceCode: "sec-1",
              remoteWorkspaceName: "Section 1 EPC",
              externalOrgId: "ext-org-cj",
              externalOrgName: "Chongqing Urban Construction Group",
              displayName: "Section 1 EPC (Mounted)",
              accessLevel: "view",
              moduleGrants: [{ appKey: "fyravms", moduleKey: "live-view", access: "view" }],
              notes: "Read-only owner supervision link",
              status: "active",
              remoteAccessible: true,
              remoteApps: ["fyravms", "cubesite"],
              remoteTeamCount: 5,
              createdAt: "2026-12-04T09:05:00Z",
              updatedAt: "2026-12-04T09:05:00Z",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/workspace-external-links" && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: "link-1",
              tenantId: "ten-host-1",
              parentWorkspaceId: "ws-proj-a",
              parentWorkspaceName: "Project A",
              remoteTenantId: "ten-partner-2",
              remoteTenantCode: "cj-group",
              remoteTenantName: "Chongqing Urban Construction Group",
              remoteWorkspaceId: "ws-remote-9",
              remoteWorkspaceCode: "sec-1",
              remoteWorkspaceName: "Section 1 EPC",
              externalOrgId: "ext-org-cj",
              externalOrgName: "Chongqing Urban Construction Group",
              displayName: "Section 1 EPC (Mounted)",
              accessLevel: "view",
              moduleGrants: [{ appKey: "fyravms", moduleKey: "live-view", access: "view" }],
              status: "active",
              remoteAccessible: true,
              remoteApps: ["fyravms", "cubesite"],
              remoteTeamCount: 5,
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/workspace-external-links/discover" && method === "GET") {
        return jsonResponse({
          items: [
            {
              remoteTenantId: "ten-partner-2",
              remoteTenantCode: "cj-group",
              remoteTenantName: "Chongqing Urban Construction Group",
              remoteWorkspaceId: "ws-remote-10",
              remoteWorkspaceCode: "sec-2",
              remoteWorkspaceName: "Section 2 EPC",
              externalOrgId: "ext-org-cj",
              externalOrgName: "Chongqing Urban Construction Group",
              grantedAccessLevel: "edit",
              remoteApps: ["fyravms"],
              alreadyMounted: false,
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/workspace-external-links" && method === "POST") {
        return jsonResponse(
          {
            id: "link-2",
            tenantId: "ten-host-1",
            parentWorkspaceId: body.parentWorkspaceId,
            parentWorkspaceName: "Project A",
            remoteTenantId: body.remoteTenantId,
            remoteTenantCode: "cj-group",
            remoteTenantName: "Chongqing Urban Construction Group",
            remoteWorkspaceId: body.remoteWorkspaceId,
            remoteWorkspaceCode: "sec-2",
            remoteWorkspaceName: "Section 2 EPC",
            externalOrgId: body.externalOrgId,
            externalOrgName: "Chongqing Urban Construction Group",
            displayName: body.displayName || "Section 2 EPC",
            accessLevel: body.accessLevel || "view",
            moduleGrants: body.moduleGrants || [],
            notes: body.notes,
            status: "active",
            remoteAccessible: true,
            remoteApps: ["fyravms"],
            remoteTeamCount: 3,
            createdAt: "2026-12-04T09:10:00Z",
            updatedAt: "2026-12-04T09:10:00Z",
          },
          201
        );
      }

      if (parsed.pathname === "/api/v1/tenant/workspace-external-links/link-2" && method === "DELETE") {
        return jsonResponse({ deleted: true, id: "link-2" });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/scoped-invitations" && method === "GET") {
        return jsonResponse({
          workspaceId: "ws-proj-a",
          items: [
            {
              id: "inv-ws-1",
              tenantId: "ten-host-1",
              workspaceId: "ws-proj-a",
              workspaceName: "Project A",
              targetEmail: "supervisor@partner.example",
              workspaceRoleKey: "viewer",
              accessLevel: "view",
              tokenPrefix: "fyra_wsi_ab12",
              maxUses: 1,
              usedCount: 0,
              status: "active",
              expiresAt: "2026-12-11T09:15:00Z",
              createdAt: "2026-12-04T09:15:00Z",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/workspaces/ws-proj-a/scoped-invitations" && method === "POST") {
        if (body?.workspaceRoleKey === "workspace_admin") {
          return jsonResponse(
            {
              code: "workspace_scoped_invite_role_forbidden",
              message: "workspace-scoped invitations cannot grant management roles",
            },
            403
          );
        }
        return jsonResponse(
          {
            invitation: {
              id: "inv-ws-2",
              tenantId: "ten-host-1",
              workspaceId: "ws-proj-a",
              workspaceName: "Project A",
              targetEmail: body.targetEmail,
              workspaceRoleKey: body.workspaceRoleKey || "member",
              accessLevel: "edit",
              tokenPrefix: "fyra_wsi_cd34",
              maxUses: body.maxUses || 1,
              usedCount: 0,
              status: "active",
              expiresAt: "2026-12-07T09:20:00Z",
              createdAt: "2026-12-04T09:20:00Z",
            },
            inviteToken: "fyra_wsi_cd34_secret_token",
            invitePath: "/join?token=fyra_wsi_cd34_secret_token",
          },
          201
        );
      }

      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${parsed.pathname}` }, 404);
    },
  });

  // 1. Update workspace hierarchy with delegated managingExternalOrgId & clear
  const delegatedWs = await client.iam.updateWorkspaceHierarchy("ws-proj-a", {
    ownerOrgUnitId: "ou-10",
    managingExternalOrgId: "ext-org-cj",
  });
  assert.equal(delegatedWs.id, "ws-proj-a");
  assert.equal(delegatedWs.managingExternalOrgId, "ext-org-cj");
  assert.equal(delegatedWs.managingExternalOrgName, "Chongqing Urban Construction Group");

  const clearedWs = await client.iam.updateWorkspaceHierarchy("ws-proj-a", {
    clearManagingExternalOrg: true,
  });
  assert.equal(clearedWs.managingExternalOrgId, undefined);

  // 2. List my accessible workspaces (4-tier overview)
  const overview = await client.iam.listMyAccessibleWorkspaces();
  assert.equal(overview.isTenantAdmin, false);
  assert.equal(overview.managed.length, 1);
  assert.equal(overview.managed[0].accessLevel, "manage");
  assert.equal(overview.managed[0].parentWorkspaceName, "Flagship Program");
  assert.equal(overview.managed[0].managingExternalOrgId, "ext-org-cj");
  assert.equal(overview.managed[0].ownerTenantCode, "owner-corp");
  assert.equal(overview.managed[0].canDeleteWorkspace, false);
  assert.equal(overview.collaborating.length, 1);
  assert.equal(overview.collaborating[0].accessLevel, "edit");
  assert.equal(overview.linkedExternal.length, 1);
  assert.equal(overview.linkedExternal[0].remoteAccessible, true);
  assert.equal(overview.linkedExternal[0].moduleGrants[0].appKey, "fyravms");

  // 3. List, discover, create (201), and delete (200) federated external links
  const links = await client.iam.listWorkspaceExternalLinks();
  assert.equal(links.items.length, 1);
  assert.equal(links.items[0].remoteWorkspaceCode, "sec-1");

  const discovered = await client.iam.discoverExternalWorkspaces();
  assert.equal(discovered.items.length, 1);
  assert.equal(discovered.items[0].grantedAccessLevel, "edit");
  assert.equal(discovered.items[0].alreadyMounted, false);

  const createdLink = await client.iam.createWorkspaceExternalLink({
    parentWorkspaceId: "ws-proj-a",
    remoteTenantId: "ten-partner-2",
    remoteWorkspaceId: "ws-remote-10",
    externalOrgId: "ext-org-cj",
    displayName: "Section 2 EPC (Mounted)",
    accessLevel: "edit",
    moduleGrants: [{ appKey: "fyravms", moduleKey: "cameras", access: "edit" }],
    notes: "Active EPC collaboration",
  });
  assert.equal(createdLink.id, "link-2");
  assert.equal(createdLink.accessLevel, "edit");
  assert.equal(createdLink.moduleGrants.length, 1);
  assert.equal(createdLink.remoteTeamCount, 3);

  const deletedLink = await client.iam.deleteWorkspaceExternalLink("link-2");
  assert.deepEqual(deletedLink, { deleted: true, id: "link-2" });

  // 4. List & create workspace-scoped invitations (L4 non-management whitelist)
  const scopedInvs = await client.iam.listWorkspaceScopedInvitations("ws-proj-a");
  assert.equal(scopedInvs.workspaceId, "ws-proj-a");
  assert.equal(scopedInvs.items.length, 1);
  assert.equal(scopedInvs.items[0].workspaceRoleKey, "viewer");
  assert.equal(scopedInvs.items[0].accessLevel, "view");

  const createdInv = await client.iam.createWorkspaceScopedInvitation("ws-proj-a", {
    targetEmail: "engineer@partner.example",
    workspaceRoleKey: "editor",
    maxUses: 3,
    expiresInHours: 72,
  });
  assert.equal(createdInv.invitation.id, "inv-ws-2");
  assert.equal(createdInv.invitation.workspaceRoleKey, "editor");
  assert.equal(createdInv.invitation.maxUses, 3);
  assert.equal(createdInv.inviteToken, "fyra_wsi_cd34_secret_token");
  assert.equal(createdInv.invitePath, "/join?token=fyra_wsi_cd34_secret_token");

  await assert.rejects(
    () =>
      client.iam.createWorkspaceScopedInvitation("ws-proj-a", {
        workspaceRoleKey: "workspace_admin",
      }),
    (err) => {
      assert.ok(err instanceof FyraxbaseApiError);
      assert.equal(err.status, 403);
      assert.equal(err.code, "workspace_scoped_invite_role_forbidden");
      return true;
    }
  );

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "PATCH /api/v1/workspaces/ws-proj-a/hierarchy",
      "PATCH /api/v1/workspaces/ws-proj-a/hierarchy",
      "GET /api/v1/workspace-admin/my-accessible-workspaces",
      "GET /api/v1/tenant/workspace-external-links",
      "GET /api/v1/tenant/workspace-external-links/discover",
      "POST /api/v1/tenant/workspace-external-links",
      "DELETE /api/v1/tenant/workspace-external-links/link-2",
      "GET /api/v1/workspaces/ws-proj-a/scoped-invitations",
      "POST /api/v1/workspaces/ws-proj-a/scoped-invitations",
      "POST /api/v1/workspaces/ws-proj-a/scoped-invitations",
    ]
  );
  assert.equal(requests[0].headers["Authorization"], "Bearer tok_r22_mgr");
  assert.equal(requests[0].headers["X-Tenant-Id"], "ten-host-1");
  assert.deepEqual(requests[0].body, {
    ownerOrgUnitId: "ou-10",
    managingExternalOrgId: "ext-org-cj",
  });
  assert.deepEqual(requests[5].body, {
    parentWorkspaceId: "ws-proj-a",
    remoteTenantId: "ten-partner-2",
    remoteWorkspaceId: "ws-remote-10",
    externalOrgId: "ext-org-cj",
    displayName: "Section 2 EPC (Mounted)",
    accessLevel: "edit",
    moduleGrants: [{ appKey: "fyravms", moduleKey: "cameras", access: "edit" }],
    notes: "Active EPC collaboration",
  });
  assert.deepEqual(requests[8].body, {
    targetEmail: "engineer@partner.example",
    workspaceRoleKey: "editor",
    maxUses: 3,
    expiresInHours: 72,
  });
});

test("R23 Tenant Auth Config Override: getTenantGovernanceProfile/updateTenantGovernanceProfile authConfig roundtrip and 403 tenant_auth_override_forbidden propagation", async () => {
  const requests = [];
  let authOverrideAllowed = true;
  let storedAuthConfig = {
    loginMethods: {
      sms: {
        enabled: true,
        providerInstanceId: "prov-sms-byoc-1",
        templateRef: "SMS_LOGIN_V1",
        cooldownSeconds: 60,
      },
      wecom: {
        enabled: true,
        identitySourceId: "idsrc-wecom-corp-a",
      },
    },
    registrationMode: "invite_only",
    registerSmsProviderId: "prov-sms-byoc-1",
    registerMailProviderId: "prov-mail-byoc-1",
    requireEmailCode: true,
    requireAdminApproval: false,
  };

  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "tok_r23_tenant_admin",
    tenantId: "ten-r23-1",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      const method = init?.method || "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({
        method,
        path: parsed.pathname,
        body,
        headers: init?.headers || {},
      });

      if (parsed.pathname === "/api/v1/tenant/governance-profile" && method === "GET") {
        return jsonResponse({
          tenantId: "ten-r23-1",
          tenantKind: "enterprise",
          maxCollaborators: 200,
          workspacesEnabled: true,
          organizationsEnabled: true,
          customAppPoolEnabled: true,
          externalCollabEnabled: true,
          defaultResources: {
            ai_model: "prov-ai-1",
            storage: "prov-s3-1",
            mail: "prov-mail-byoc-1",
            sms: "prov-sms-byoc-1",
          },
          appResourceOverrides: {},
          byocCapabilities: { ai_model: true, storage: true, mail: true, sms: true },
          authOverrideAllowed,
          authConfig: storedAuthConfig,
          updatedAt: "2026-12-04T12:00:00Z",
        });
      }

      if (parsed.pathname === "/api/v1/tenant/governance-profile" && method === "PUT") {
        if (!authOverrideAllowed && body?.authConfig !== undefined) {
          return jsonResponse(
            {
              code: "tenant_auth_override_forbidden",
              message: "tenant auth config override is disabled by platform policy",
            },
            403
          );
        }
        if (body?.authConfig !== undefined) {
          storedAuthConfig = body.authConfig;
        }
        return jsonResponse({
          tenantId: "ten-r23-1",
          tenantKind: "enterprise",
          maxCollaborators: 200,
          workspacesEnabled: true,
          organizationsEnabled: true,
          customAppPoolEnabled: true,
          externalCollabEnabled: true,
          defaultResources: {
            ai_model: "prov-ai-1",
            storage: "prov-s3-1",
            mail: "prov-mail-byoc-1",
            sms: "prov-sms-byoc-1",
          },
          appResourceOverrides: {},
          byocCapabilities: { ai_model: true, storage: true, mail: true, sms: true },
          authOverrideAllowed,
          authConfig: storedAuthConfig,
          updatedAt: "2026-12-04T12:05:00Z",
        });
      }

      return jsonResponse({ code: "not_found", message: `Unhandled ${method} ${parsed.pathname}` }, 404);
    },
  });

  // 1. Read existing governance profile with authConfig
  const initialProfile = await client.iam.getTenantGovernanceProfile();
  assert.equal(initialProfile.authOverrideAllowed, true);
  assert.equal(initialProfile.authConfig?.registrationMode, "invite_only");
  assert.equal(initialProfile.authConfig?.loginMethods?.sms?.providerInstanceId, "prov-sms-byoc-1");
  assert.equal(initialProfile.authConfig?.loginMethods?.sms?.templateRef, "SMS_LOGIN_V1");
  assert.equal(initialProfile.authConfig?.loginMethods?.sms?.cooldownSeconds, 60);
  assert.equal(initialProfile.authConfig?.loginMethods?.wecom?.identitySourceId, "idsrc-wecom-corp-a");
  assert.equal(initialProfile.authConfig?.requireEmailCode, true);
  assert.equal(initialProfile.authConfig?.requireAdminApproval, false);

  // 2. Update governance profile with full authConfig payload passthrough
  const nextAuthConfig = {
    loginMethods: {
      sms: {
        enabled: true,
        providerInstanceId: "prov-sms-byoc-2",
        templateRef: "SMS_LOGIN_V2",
        cooldownSeconds: 90,
      },
      feishu: {
        enabled: true,
        identitySourceId: "idsrc-feishu-corp-a",
      },
      password: {
        enabled: false,
      },
    },
    registrationMode: "domain_claim",
    registerSmsProviderId: "prov-sms-byoc-2",
    registerMailProviderId: "prov-mail-byoc-2",
    requireEmailCode: true,
    requireAdminApproval: true,
  };

  const updatedProfile = await client.iam.updateTenantGovernanceProfile({
    authConfig: nextAuthConfig,
  });
  assert.deepEqual(updatedProfile.authConfig, nextAuthConfig);
  assert.equal(updatedProfile.updatedAt, "2026-12-04T12:05:00Z");

  // 3. Re-read to confirm persisted authConfig roundtrip
  const refreshedProfile = await client.iam.getTenantGovernanceProfile();
  assert.deepEqual(refreshedProfile.authConfig, nextAuthConfig);

  // 4. Platform disables auth override -> PUT with authConfig propagates 403 tenant_auth_override_forbidden
  authOverrideAllowed = false;
  await assert.rejects(
    () =>
      client.iam.updateTenantGovernanceProfile({
        authConfig: {
          registrationMode: "open",
          requireAdminApproval: false,
        },
      }),
    (err) => {
      assert.ok(err instanceof FyraxbaseApiError);
      assert.equal(err.status, 403);
      assert.equal(err.code, "tenant_auth_override_forbidden");
      assert.match(err.message, /auth config override is disabled/i);
      return true;
    }
  );

  // Verify wire requests, headers, and exact JSON body passthrough
  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "GET /api/v1/tenant/governance-profile",
      "PUT /api/v1/tenant/governance-profile",
      "GET /api/v1/tenant/governance-profile",
      "PUT /api/v1/tenant/governance-profile",
    ]
  );
  assert.equal(requests[1].headers["Authorization"], "Bearer tok_r23_tenant_admin");
  assert.equal(requests[1].headers["X-Tenant-Id"], "ten-r23-1");
  assert.deepEqual(requests[1].body, { authConfig: nextAuthConfig });
  assert.deepEqual(requests[3].body, {
    authConfig: {
      registrationMode: "open",
      requireAdminApproval: false,
    },
  });
});

test("QR Login, TOTP 2FA, and member-safe Colleague Directory SDK helpers", async () => {
  const requests = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    accessToken: "tok_member",
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      requests.push({
        method: init?.method || "GET",
        path: parsed.pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (parsed.pathname === "/api/v1/auth/qr/challenges") {
        return jsonResponse(
          {
            challenge_id: "chg_123",
            user_code: "ABCD-EFGH",
            qr_uri: "fyrax://qr-login?c=chg_123&h=fyra.bimcc.com:8444&v=1",
            expires_at: "2026-12-08T08:02:00Z",
            poll_interval_ms: 2000,
          },
          201
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/chg_123/status") {
        return jsonResponse({
          challenge_id: "chg_123",
          status: "scanned",
          confirm_code: "42",
          expires_at: "2026-12-08T08:02:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/chg_123/exchange") {
        return jsonResponse({
          authenticated: true,
          access_token: "dsk_jwt",
          token_type: "Bearer",
          session_id: "dsk_abc",
          active_tenant_id: "ten-1",
        });
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/status") {
        return jsonResponse({ enabled: false, recovery_codes_remaining: 0 });
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/enroll") {
        return jsonResponse({
          secret_base32: "JBSWY3DPEHPK3PXP",
          otpauth_uri: "otpauth://totp/FyraX:alice?secret=JBSWY3DPEHPK3PXP&issuer=FyraX",
          issuer: "FyraX",
          account_name: "alice",
          recovery_codes: ["ABCD-EFGH"],
        });
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify-enrollment") {
        return jsonResponse({ enrolled: true, verified: true });
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify") {
        return jsonResponse({ verified: true, authenticated: true, active_tenant_id: "ten-1" });
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp") {
        return jsonResponse({ disabled: true });
      }
      if (parsed.pathname === "/api/v1/directory/colleagues") {
        return jsonResponse({
          tenantId: "ten-1",
          tenantName: "Acme Corp",
          structures: [{ id: "s1", name: "Org", code: "default" }],
          units: [{ id: "u1", structureId: "s1", parentId: "", code: "eng", name: "Eng", sortOrder: 1, status: "active" }],
          members: [{ userId: "10", username: "alice", displayName: "Alice", avatarUrl: "", title: "Engineer", status: "active", unitIds: ["u1"] }],
          memberships: [{ unitId: "u1", userId: "10", title: "Engineer", roleLabel: "member", status: "active" }],
        });
      }
      return jsonResponse({});
    },
  });

  const qr = await client.iam.createQrChallenge({
    client_id: "fyrax-desktop",
    client_type: "desktop",
    device_name: "Win11",
    code_challenge: "challenge_43_chars_abcdefghijklmnopqrstuvwxyz",
    code_challenge_method: "S256",
  });
  assert.equal(qr.challenge_id, "chg_123");
  const qrStatus = await client.iam.pollQrChallengeStatus("chg_123");
  assert.equal(qrStatus.confirm_code, "42");
  const exchanged = await client.iam.exchangeQrChallenge("chg_123", {
    code_verifier: "verifier_43_chars_abcdefghijklmnopqrstuvwxyz",
  });
  assert.equal(exchanged.session_id, "dsk_abc");

  const totpStatus = await client.iam.getTotpStatus();
  assert.equal(totpStatus.enabled, false);
  const enrolled = await client.iam.enrollTotp();
  assert.equal(enrolled.issuer, "FyraX");
  const verifiedEnroll = await client.iam.verifyTotpEnrollment("123456");
  assert.equal(verifiedEnroll.enrolled, true);
  const verified = await client.iam.verifyTotp({ code: "654321", mfa_challenge_token: "mfa1.tok" });
  assert.equal(verified.verified, true);
  const disabled = await client.iam.disableTotp({ current_password: "Secret" });
  assert.equal(disabled.disabled, true);

  const dir = await client.iam.getDirectoryColleagues();
  assert.equal(dir.tenantId, "ten-1");
  assert.equal(dir.members.length, 1);

  assert.deepEqual(
    requests.map((r) => `${r.method} ${r.path}`),
    [
      "POST /api/v1/auth/qr/challenges",
      "GET /api/v1/auth/qr/challenges/chg_123/status",
      "POST /api/v1/auth/qr/challenges/chg_123/exchange",
      "GET /api/v1/auth/mfa/totp/status",
      "POST /api/v1/auth/mfa/totp/enroll",
      "POST /api/v1/auth/mfa/totp/verify-enrollment",
      "POST /api/v1/auth/mfa/totp/verify",
      "DELETE /api/v1/auth/mfa/totp",
      "GET /api/v1/directory/colleagues",
    ]
  );
});

test("Wave 101 reconciliation: standalone QR & TOTP helpers and FyraxbaseClient compatibility", async () => {
  const { createHash } = await import("node:crypto");
  const pair = await generatePkceS256Pair();
  assert.equal(pair.codeChallengeMethod, "S256");
  assert.equal(
    pair.codeChallenge,
    createHash("sha256").update(pair.codeVerifier).digest("base64url")
  );
  assert.equal(normalizeQrUserCode(" abcd-efgh "), "ABCDEFGH");
  assert.throws(() => normalizeQrUserCode("!!"), /pairing code/i);

  const requests = [];
  const baseUrl = "https://fyra.bimcc.com:8444";
  const mockFetch = async (url, init = {}) => {
    const parsed = new URL(String(url));
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, path: parsed.pathname, headers: init.headers ?? {}, body });

    if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
      return jsonResponse(
        {
          challenge_id: "qr_chal_01",
          user_code: "ABCD-EFGH",
          qr_uri: "fyrax://qr-login?c=qr_chal_01&h=fyra.bimcc.com&v=1",
          expires_at: "2026-12-08T08:02:00Z",
          poll_interval_ms: 2000,
        },
        201
      );
    }
    if (method === "GET" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_chal_01/status") {
      return jsonResponse({
        challenge_id: "qr_chal_01",
        status: "scanned",
        confirm_code: "42",
        expires_at: "2026-12-08T08:02:00Z",
      });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_chal_01/scan") {
      return jsonResponse({
        challenge_id: "qr_chal_01",
        user_code: "ABCD-EFGH",
        client_id: "fyrax-web",
        client_type: "web",
        device_name: "Chrome",
        confirm_code: "42",
        requires_confirm_code: true,
        status: "scanned",
        expires_at: "2026-12-08T08:02:00Z",
      });
    }
    if (method === "GET" && parsed.pathname === "/api/v1/auth/qr/challenges/by-code/ABCDEFGH") {
      return jsonResponse({
        challenge_id: "qr_chal_01",
        user_code: "ABCD-EFGH",
        client_id: "fyrax-desktop",
        client_type: "desktop",
        device_name: "PC",
        confirm_code: "42",
        requires_confirm_code: true,
        status: "scanned",
        expires_at: "2026-12-08T08:02:00Z",
      });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_chal_01/approve") {
      return jsonResponse({ challenge_id: "qr_chal_01", status: "approved", approved: true });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_chal_01/reject") {
      return jsonResponse({ challenge_id: "qr_chal_01", status: "rejected", approved: false });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_chal_01/exchange") {
      return jsonResponse({ authenticated: true, active_tenant_id: "ten_01" });
    }
    if (method === "GET" && parsed.pathname === "/api/v1/auth/mfa/totp/status") {
      return jsonResponse({ enabled: false, recovery_codes_remaining: 0 });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/mfa/totp/enroll") {
      return jsonResponse({
        secret_base32: "JBSWY3DPEHPK3PXP",
        otpauth_uri: "otpauth://totp/FyraX:alice",
        issuer: "FyraX",
        account_name: "alice",
        recovery_codes: ["RC01-AAAA"],
      });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/mfa/totp/verify-enrollment") {
      return jsonResponse({ enrolled: true, verified: true });
    }
    if (method === "POST" && parsed.pathname === "/api/v1/auth/mfa/totp/verify") {
      return jsonResponse({ verified: true, authenticated: true });
    }
    if (method === "DELETE" && parsed.pathname === "/api/v1/auth/mfa/totp") {
      return jsonResponse({ disabled: true, enabled: false });
    }
    return jsonResponse({ code: "not_found", message: "Not found" }, 404);
  };

  const anonTarget = { baseUrl, fetch: mockFetch, credentials: "include" };
  const client = createFyraxbaseClient({ baseUrl, token: "mob_tok", fetch: mockFetch });

  const created = await createQrChallenge(anonTarget, {
    clientId: "fyrax-web",
    clientType: "web",
    deviceName: "Chrome",
    codeChallenge: pair.codeChallenge,
    codeChallengeMethod: "S256",
  });
  assert.equal(created.challenge_id, "qr_chal_01");
  await pollQrChallengeStatus(anonTarget, created.challenge_id);
  await scanQrChallenge(client, created.challenge_id);
  const byCode = await getQrChallengeByCode(client, "abcd-efgh");
  assert.equal(byCode.challenge_id, "qr_chal_01");
  await approveQrChallenge(client, created.challenge_id, { confirmCode: "42", tenantId: "ten_01" });
  await rejectQrChallenge(client, created.challenge_id, { reason: "not_me" });
  await exchangeQrChallenge(anonTarget, created.challenge_id, { codeVerifier: pair.codeVerifier });

  await getTotpStatus(client);
  await enrollTotp(client);
  const enrollObj = await verifyTotpEnrollment(client, { code: "123456" });
  assert.equal(enrollObj.verified, true);
  const enrollStr = await client.iam.verifyTotpEnrollment("654321");
  assert.equal(enrollStr.verified, true);
  await verifyTotp(anonTarget, { code: "111222", mfaChallengeToken: "mfa_tok_99" });
  await disableTotp(client, { currentPassword: "StrongPassword1!", code: "111222" });
  assert.throws(() => disableTotp(client, {}), /current_password or code/i);

  assert.equal(requests[11].headers["Authorization"], "Bearer mfa_tok_99");
  assert.deepEqual(requests[11].body, { code: "111222", mfa_challenge_token: "mfa_tok_99" });
  assert.deepEqual(requests[12].body, { current_password: "StrongPassword1!", code: "111222" });
});

test("HANDOFF-005 & HANDOFF-006: multi-tenant desktop switching, app-token exchange, and FyraConvert commercial/metering/governance SDK methods", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 264);
  const calls = [];
  const tenantId = purchaseTenant;
  const workspaceId = purchaseWorkspace;
  const holdId = "44444444-4444-4444-8444-444444444444";
  const grantId = "55555555-5555-4555-8555-555555555555";
  const offerId = "66666666-6666-4666-8666-666666666666";

  const client = createFyraxbaseClient({
    baseUrl: "https://api.fyraxbase.local",
    token: "dsk_live_tok",
    tenantId: "ambient-tenant",
    workspaceId: "ambient-workspace",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        method,
        path: parsed.pathname + parsed.search,
        headers: init.headers ?? {},
        body,
      });
      if (parsed.pathname === "/api/v1/auth/switch-tenant") {
        return jsonResponse({
          authenticated: true,
          accessToken: "dsk_rotated_tok",
          tokenType: "Bearer",
          tenantId,
          tenantCode: "acme",
          activeTenantId: tenantId,
          homeTenantId: tenantId,
          membershipType: "home",
          user: { id: "7", username: "alice", roles: ["member"], permissions: [] },
          session: { sessionId: "dsk_1", clientId: "fyraconvert-desktop", generation: 2, scope: "tenant", expiresAt: "2026-12-09T00:00:00Z" },
        });
      }
      if (parsed.pathname === "/api/v1/auth/desktop/app-token") {
        return jsonResponse({
          accessToken: "rs256_app_tok",
          tokenType: "Bearer",
          expiresIn: 300,
          expiresAt: "2026-12-08T12:05:00Z",
          audience: "fyraconvert-api",
          tenantId,
          workspaceId,
        });
      }
      if (parsed.pathname === "/api/v1/auth/entitlement-lease/jwks") {
        return jsonResponse({
          keys: [{ kty: "OKP", crv: "Ed25519", use: "sig", alg: "EdDSA", kid: "lease-1", x: "abc" }],
        });
      }
      if (parsed.pathname === "/api/v1/apps/fyraconvert/entitlement") {
        return jsonResponse({
          appKey: "fyraconvert",
          tenantId,
          userId: "7",
          edition: "pro",
          source: "enterprise_seat",
          allowedPackIds: ["pack:core", "pack:bim-ifc"],
          addonPackIds: ["pack:bim-rvt"],
          localUnlimited: true,
          dailyFreeLimit: 50,
          dailyFreeUsed: 3,
          dailyFreeRemaining: 47,
          quotaBalances: [{ unitKey: "conversion_job", totalUnits: 100, heldUnits: 2, consumedUnits: 10, availableUnits: 88 }],
          availableCredits: 500,
          purchaseUrl: `https://console.test/#/purchase/fyraconvert?tenantId=${tenantId}&userId=7`,
        });
      }
      if (parsed.pathname === "/api/v1/apps/fyraconvert/entitlement-lease") {
        return jsonResponse({
          schema: "fyrax.convert.entitlement-lease/v1",
          kid: "lease-1",
          leaseToken: "h.p.s",
          payload: {
            leaseId: "lease-id-1",
            iss: "https://api.fyraxbase.local",
            sub: "7",
            tenantId,
            edition: "pro",
            allowedPackIds: ["pack:core"],
            localUnlimited: true,
            offlineGraceUntil: "2026-12-09T00:00:00Z",
            issuedAt: "2026-12-08T00:00:00Z",
            expiresAt: "2026-12-09T00:00:00Z",
          },
          signature: "s",
        });
      }
      if (parsed.pathname === "/api/v1/apps/fyraconvert/metering/quote") {
        return jsonResponse({
          allowed: true,
          fundingSource: "quota_pack",
          packId: "pack:bim-ifc",
          executionMode: "cloud",
          unitKey: "conversion_job",
          estimatedUnits: 2,
          estimatedCredits: 0,
          dailyFreeRemaining: 0,
          quotaAvailableUnits: 88,
          availableCredits: 500,
          retryProtected: false,
        });
      }
      if (parsed.pathname.startsWith("/api/v1/apps/fyraconvert/metering/holds")) {
        return jsonResponse({
          holdId,
          tenantId,
          appKey: "fyraconvert",
          userId: "7",
          idempotencyKey: "idem-1",
          packId: "pack:bim-ifc",
          executionMode: "cloud",
          fundingSource: "quota_pack",
          unitKey: "conversion_job",
          reservedUnits: 2,
          reservedCredits: 0,
          status: parsed.pathname.endsWith(":capture")
            ? "captured"
            : parsed.pathname.endsWith(":refund")
              ? "refunded"
              : "reserved",
          createdAt: "2026-12-08T10:00:00Z",
          expiresAt: "2026-12-08T10:30:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/apps/fyraconvert/metering/ledger") {
        return jsonResponse({ items: [], total: 0, limit: 20, offset: 0, hasMore: false });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses`) {
        return jsonResponse({ appKey: "fyraconvert", tenantId, inventory: [], grants: [] });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses/grants`) {
        return jsonResponse({
          id: grantId,
          licenseKey: "pro",
          contractRef: "CNT-1",
          lineRef: "L-1",
          quantity: 10,
          startsAt: "2026-12-08T00:00:00Z",
          endsAt: "2027-12-08T00:00:00Z",
          status: "active",
        });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses/grants/${grantId}/revoke`) {
        return jsonResponse({
          id: grantId,
          licenseKey: "pro",
          contractRef: "CNT-1",
          lineRef: "L-1",
          quantity: 10,
          startsAt: "2026-12-08T00:00:00Z",
          endsAt: "2027-12-08T00:00:00Z",
          status: "revoked",
        });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/quota-packs`) {
        return jsonResponse({ appKey: "fyraconvert", tenantId, items: [] });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/quota-packs/grants`) {
        return jsonResponse({
          id: "qp-1",
          tenantId,
          appKey: "fyraconvert",
          unitKey: "conversion_job",
          contractRef: "CNT-Q",
          lineRef: "L-1",
          productKey: "fyraconvert_quota_pack",
          totalUnits: 500,
          heldUnits: 0,
          consumedUnits: 0,
          availableUnits: 500,
          status: "active",
          effectiveAt: "2026-12-08T00:00:00Z",
          expiresAt: "2027-12-08T00:00:00Z",
          createdAt: "2026-12-08T00:00:00Z",
        });
      }
      if (parsed.pathname === "/api/v1/tenant/apps/fyraconvert/seats") {
        return jsonResponse({ appKey: "fyraconvert", tenantId, inventory: [], assignments: [] });
      }
      if (parsed.pathname === "/api/v1/tenant/apps/fyraconvert/seats/candidates") {
        return jsonResponse({ items: [] });
      }
      if (parsed.pathname === "/api/v1/tenant/apps/fyraconvert/seats/assignments/7") {
        return method === "GET"
          ? jsonResponse({ tenantId, appKey: "fyraconvert", userId: "7", edition: "pro", addonPacks: ["pack:bim-rvt"] })
          : jsonResponse({ appKey: "fyraconvert", tenantId, inventory: [], assignments: [] });
      }
      if (parsed.pathname === `/api/v1/platform/tenants/${tenantId}/apps/fyraconvert/offers`) {
        return jsonResponse({
          id: offerId,
          tenantId,
          userId: "7",
          offerKind: "edition_subscription",
          productKey: "personal_convert_license",
          contractRef: "P-1",
          lineRef: "1",
          priceCnyFen: 9900,
          acceptBefore: "2026-12-10T00:00:00Z",
          status: "pending",
          createdAt: "2026-12-08T00:00:00Z",
          licenseKey: "pro",
          billingPeriod: "month",
        });
      }
      if (parsed.pathname === "/api/v1/me/apps/fyraconvert/offers") {
        return jsonResponse({ items: [] });
      }
      if (parsed.pathname === `/api/v1/me/apps/fyraconvert/offers/${offerId}/accept`) {
        return jsonResponse({
          id: offerId,
          tenantId,
          userId: "7",
          offerKind: "edition_subscription",
          productKey: "personal_convert_license",
          contractRef: "P-1",
          lineRef: "1",
          priceCnyFen: 9900,
          acceptBefore: "2026-12-10T00:00:00Z",
          status: "accepted",
          createdAt: "2026-12-08T00:00:00Z",
          acceptedAt: "2026-12-08T10:00:00Z",
        });
      }
      return jsonResponse({ managed: [], collaborating: [], linkedExternal: [] });
    },
  });

  // Multi-tenant desktop switching + app-token exchange + accessible workspaces
  const swCode = await client.iam.switchDesktopTenant({ tenantCode: "acme" });
  assert.equal(swCode.accessToken, "dsk_rotated_tok");
  assert.equal(swCode.session?.generation, 2);
  await client.iam.switchTenant(tenantId);
  const appTok = await client.iam.exchangeDesktopAppToken({
    targetClientId: "fyraconvert-api",
    tenantId,
    workspaceId,
    scope: "openid profile fyraxbase.tenant",
  });
  assert.equal(appTok.accessToken, "rs256_app_tok");
  assert.equal(appTok.audience, "fyraconvert-api");
  await client.iam.listAccessibleWorkspaces({ tenantId });

  // Convert entitlement, lease, JWKS, metering waterfall, ledger
  const jwks = await client.convert.getEntitlementLeaseJwks();
  assert.equal(jwks.keys[0].crv, "Ed25519");
  const ent = await client.apps.getConvertEntitlement({ tenantId, workspaceId });
  assert.equal(ent.edition, "pro");
  assert.equal(ent.availableCredits, 500);
  const lease = await client.convert.issueConvertEntitlementLease({ workspaceId, ttlSeconds: 3600 });
  assert.equal(lease.kid, "lease-1");
  const quote = await client.apps.quoteConvertMetering({
    packId: "pack:bim-ifc",
    executionMode: "cloud",
    estimatedUnits: 2,
  });
  assert.equal(quote.fundingSource, "quota_pack");
  const hold = await client.convert.createConvertMeteringHold({
    idempotencyKey: "idem-1",
    packId: "pack:bim-ifc",
    executionMode: "cloud",
    estimatedUnits: 2,
  });
  assert.equal(hold.status, "reserved");
  const captured = await client.convert.captureConvertMeteringHold(holdId, { actualUnits: 1 });
  assert.equal(captured.status, "captured");
  const refunded = await client.convert.refundConvertMeteringHold(holdId, { reason: "canceled" });
  assert.equal(refunded.status, "refunded");
  await client.apps.listConvertMeteringLedger({ limit: 20, offset: 0, status: "captured", workspaceId });

  // Platform & Tenant governance + Personal offers
  await client.licenses.getPlatformConvertLicenses(tenantId);
  await client.apps.grantPlatformConvertLicense(tenantId, {
    licenseKey: "pro",
    contractRef: "CNT-1",
    lineRef: "L-1",
    quantity: 10,
    startsAt: "2026-12-08T00:00:00Z",
    endsAt: "2027-12-08T00:00:00Z",
  });
  await client.convert.revokePlatformConvertLicenseGrant(tenantId, grantId);
  await client.convert.listPlatformConvertQuotaPacks(tenantId);
  await client.licenses.grantPlatformConvertQuotaPack(tenantId, {
    unitKey: "conversion_job",
    contractRef: "CNT-Q",
    lineRef: "L-1",
    totalUnits: 500,
    expiresAt: "2027-12-08T00:00:00Z",
  });
  await client.convert.getTenantConvertSeats({ includeCandidates: false });
  await client.apps.listTenantConvertSeatCandidates({ q: "ali", limit: 10, offset: 0 });
  const assigned = await client.convert.getTenantConvertSeatAssignment("7");
  assert.equal(assigned.edition, "pro");
  await client.licenses.setTenantConvertSeatAssignment("7", { edition: "pro", addonPacks: ["pack:bim-rvt"] }, { includeCandidates: false });
  await client.convert.createPersonalConvertOffer(tenantId, {
    userId: 7,
    offerKind: "edition_subscription",
    contractRef: "P-1",
    lineRef: "1",
    priceCnyFen: 9900,
    acceptBefore: "2026-12-10T00:00:00Z",
    licenseKey: "pro",
    billingPeriod: "month",
    startsAt: "2026-12-08T00:00:00Z",
    endsAt: "2027-01-08T00:00:00Z",
  });
  await client.convert.listMyConvertOffers();
  const accepted = await client.apps.acceptMyConvertOffer(offerId);
  assert.equal(accepted.status, "accepted");

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      "POST /api/v1/auth/switch-tenant",
      "POST /api/v1/auth/switch-tenant",
      "POST /api/v1/auth/desktop/app-token",
      `GET /api/v1/workspace-admin/my-accessible-workspaces?tenantId=${tenantId}`,
      "GET /api/v1/auth/entitlement-lease/jwks",
      `GET /api/v1/apps/fyraconvert/entitlement?tenantId=${tenantId}&workspaceId=${workspaceId}`,
      "POST /api/v1/apps/fyraconvert/entitlement-lease",
      "POST /api/v1/apps/fyraconvert/metering/quote",
      "POST /api/v1/apps/fyraconvert/metering/holds",
      `POST /api/v1/apps/fyraconvert/metering/holds/${holdId}:capture`,
      `POST /api/v1/apps/fyraconvert/metering/holds/${holdId}:refund`,
      `GET /api/v1/apps/fyraconvert/metering/ledger?limit=20&offset=0&status=captured&workspaceId=${workspaceId}`,
      `GET /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses`,
      `POST /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses/grants`,
      `POST /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/licenses/grants/${grantId}/revoke`,
      `GET /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/quota-packs`,
      `POST /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/quota-packs/grants`,
      "GET /api/v1/tenant/apps/fyraconvert/seats?includeCandidates=false",
      "GET /api/v1/tenant/apps/fyraconvert/seats/candidates?q=ali&limit=10&offset=0",
      "GET /api/v1/tenant/apps/fyraconvert/seats/assignments/7",
      "PUT /api/v1/tenant/apps/fyraconvert/seats/assignments/7?includeCandidates=false",
      `POST /api/v1/platform/tenants/${tenantId}/apps/fyraconvert/offers`,
      "GET /api/v1/me/apps/fyraconvert/offers",
      `POST /api/v1/me/apps/fyraconvert/offers/${offerId}/accept`,
    ]
  );
  assert.deepEqual(calls[0].body, { tenantCode: "acme" });
  assert.deepEqual(calls[1].body, { tenantId });
  // Ambient X-Tenant-Id / X-Workspace-Id headers must be omitted on switch/app-token/convert calls
  assert.equal(calls[2].headers["X-Tenant-Id"], undefined);
  assert.equal(calls[5].headers["X-Workspace-Id"], undefined);
  assert.equal(calls[22].body, undefined);
  assert.equal(calls[23].body, undefined);
});

test("System Config SDK covers all 6 endpoints, step-up TOTP header/body, CAS 409, and 403 step-up errors", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 270);

  const calls = [];
  const sampleConfig = {
    version: 3,
    lockedByHostConfig: false,
    updatedAt: "2026-12-08T10:00:00Z",
    updatedBy: 1,
    updatedUsername: "admin",
    updatedReason: "wave 104 rollout",
    bootstrapSummary: {
      environment: "production",
      profile: "enterprise",
      tenantModel: "saas_multi_tenant",
      controlPlaneTopology: "single_node",
      defaultTenantCode: "default",
      consoleBaseUrl: "https://fyra.example.test/admin/",
      cookieDomain: ".example.test",
      jwtIssuer: "fyraxbase-control-plane",
      lockRuntimeSettings: false,
    },
    staticDefaults: {
      personalChronSubscriptionsEnabled: false,
      personalXCodeSubscriptionsEnabled: false,
      personalFileBoxSubscriptionsEnabled: false,
      personalConvertSubscriptionsEnabled: false,
      personalTokenPurchasesEnabled: false,
    },
    featureFlags: {
      personalChronSubscriptionsEnabled: true,
    },
    effectiveFeatureFlags: {
      personalChronSubscriptionsEnabled: true,
      personalXCodeSubscriptionsEnabled: false,
      personalFileBoxSubscriptionsEnabled: false,
      personalConvertSubscriptionsEnabled: false,
      personalTokenPurchasesEnabled: false,
    },
    portalCatalog: {
      enabled: true,
      brandName: "FyraBox",
      brandTagline: "Unified Cloud Workspace",
      desktopDownloadUrl: "https://downloads.example.test/fyrax",
      allowedRedirectOrigins: ["https://app.example.test"],
      announcements: [
        { id: "ann-1", level: "info", title: "Maintenance", body: "Scheduled window." },
      ],
      apps: [
        {
          appKey: "fyrachron",
          name: "FyraChron",
          subtitle: "Schedule Workbench",
          category: "productivity",
          categoryLabel: "效率协同",
          launchUrl: "https://app.example.test/chron",
          oidcClientId: "fyrachron-web",
          embedMode: "iframe",
          icon: "chron",
          accent: "indigo",
          passWorkspaceParam: true,
          tags: ["schedule"],
        },
      ],
    },
    harnessPolicy: {
      agentRuntimeEnabled: true,
      agentTeamEnabled: false,
      maxPoolWorkers: 8,
      maxActiveSubagents: 3,
      rateLimitPerMin: 120,
      maxConcurrentRuns: 32,
      allowedMcpEndpoints: ["https://mcp.example.test/sse"],
    },
    stepUpStatus: {
      totpEnrolled: true,
      stepUpVerified: false,
    },
  };

  const client = createFyraxbaseClient({
    baseUrl: "https://control.test",
    tenantId: "ambient-tenant",
    workspaceId: "ambient-workspace",
    headers: { "X-Fyraxbase-Session-Scope": "platform" },
    fetch: async (url, init) => {
      const parsed = new URL(url);
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({
        method: init.method,
        path: parsed.pathname + parsed.search,
        headers: init.headers,
        body,
      });
      if (parsed.pathname === "/api/v1/platform/system-config" && init.method === "GET") {
        return jsonResponse(sampleConfig);
      }
      if (parsed.pathname === "/api/v1/platform/system-config" && init.method === "PUT") {
        if (body.expectedVersion === 99) {
          return jsonResponse(
            {
              code: "version_conflict",
              message: "system configuration was modified concurrently; reload and retry",
            },
            409
          );
        }
        if (!body.totpCode && !init.headers["X-Fyra-StepUp-TOTP"]) {
          return jsonResponse(
            {
              code: "step_up_totp_required",
              message: "TOTP step-up verification is required",
              details: { totpEnrolled: true, stepUpRequired: true },
            },
            403
          );
        }
        return jsonResponse({ ...sampleConfig, version: body.expectedVersion + 1 });
      }
      if (parsed.pathname === "/api/v1/platform/system-config/revisions") {
        return jsonResponse({
          items: [
            {
              id: 12,
              version: 3,
              featureFlags: sampleConfig.featureFlags,
              portalCatalog: sampleConfig.portalCatalog,
              harnessPolicy: sampleConfig.harnessPolicy,
              actorId: 1,
              actorUsername: "admin",
              reason: "wave 104 rollout",
              createdAt: "2026-12-08T10:00:00Z",
            },
          ],
          total: 3,
          limit: 10,
          offset: 5,
          hasMore: false,
        });
      }
      if (parsed.pathname === "/api/v1/platform/system-config/rollback") {
        return jsonResponse({ ...sampleConfig, version: 5, updatedReason: body.reason || "rollback" });
      }
      if (parsed.pathname === "/api/v1/platform/system-config/health-topology") {
        return jsonResponse({
          checkedAt: "2026-12-08T10:05:00Z",
          services: [
            {
              key: "fyraxbase",
              name: "FyraBase Control Plane",
              status: "healthy",
              latencyMs: 3,
              version: "config-v3",
              configSource: "runtime_db",
              summary: "control plane ready",
            },
          ],
        });
      }
      if (parsed.pathname === "/api/v1/public/portal-catalog") {
        return jsonResponse({
          enabled: true,
          version: 3,
          updatedAt: "2026-12-08T10:00:00Z",
          brandName: "FyraBox",
          brandTagline: "Unified Cloud Workspace",
          allowedRedirectOrigins: ["https://app.example.test"],
          announcements: [],
          apps: sampleConfig.portalCatalog.apps,
        });
      }
      return jsonResponse({ code: "not_found", message: "unexpected" }, 404);
    },
  });

  const current = await client.systemConfig.getSystemConfig();
  assert.equal(current.version, 3);
  assert.equal(current.effectiveFeatureFlags.personalChronSubscriptionsEnabled, true);

  const updatedViaBody = await client.systemConfig.updateSystemConfig({
    expectedVersion: 3,
    featureFlags: { personalChronSubscriptionsEnabled: true },
    reason: "enable chron",
    totpCode: "112233",
  });
  assert.equal(updatedViaBody.version, 4);

  const updatedViaHeader = await client.systemConfig.updateSystemConfig({
    expectedVersion: 4,
    reason: "header step-up",
    stepUpTotpHeader: "445566",
  });
  assert.equal(updatedViaHeader.version, 5);

  const revisions = await client.systemConfig.listSystemConfigRevisions({ limit: 10, offset: 5 });
  assert.equal(revisions.items.length, 1);
  assert.equal(revisions.total, 3);

  const rolledBack = await client.systemConfig.rollbackSystemConfig(
    { expectedVersion: 4, targetVersion: 2, reason: "revert regression" },
    { stepUpTotpHeader: "778899" }
  );
  assert.equal(rolledBack.version, 5);

  const topology = await client.systemConfig.getEcosystemHealthTopology();
  assert.equal(topology.services.length, 1);
  assert.equal(topology.services[0].status, "healthy");

  const publicCatalog = await client.systemConfig.getPublicPortalCatalog({
    ifNoneMatch: 'W/"portal-catalog-v2"',
  });
  assert.equal(publicCatalog.enabled, true);
  assert.equal(publicCatalog.apps?.length, 1);

  await assert.rejects(
    () => client.systemConfig.updateSystemConfig({ expectedVersion: 99, reason: "stale" }),
    (err) =>
      err instanceof FyraxbaseApiError &&
      err.status === 409 &&
      err.code === "version_conflict"
  );

  await assert.rejects(
    () => client.systemConfig.updateSystemConfig({ expectedVersion: 3, reason: "missing totp" }),
    (err) =>
      err instanceof FyraxbaseApiError &&
      err.status === 403 &&
      err.code === "step_up_totp_required" &&
      err.details?.stepUpRequired === true
  );

  assert.deepEqual(
    calls.slice(0, 7).map((c) => `${c.method} ${c.path}`),
    [
      "GET /api/v1/platform/system-config",
      "PUT /api/v1/platform/system-config",
      "PUT /api/v1/platform/system-config",
      "GET /api/v1/platform/system-config/revisions?limit=10&offset=5",
      "POST /api/v1/platform/system-config/rollback",
      "GET /api/v1/platform/system-config/health-topology",
      "GET /api/v1/public/portal-catalog",
    ]
  );

  // Ambient workload headers stripped, platform session scope preserved
  assert.equal(calls[0].headers["X-Tenant-Id"], undefined);
  assert.equal(calls[0].headers["X-Workspace-Id"], undefined);
  assert.equal(calls[0].headers["X-Fyraxbase-Session-Scope"], "platform");

  // stepUpTotpHeader sent as HTTP header and stripped from strict JSON payload
  assert.equal(calls[2].headers["X-Fyra-StepUp-TOTP"], "445566");
  assert.equal("stepUpTotpHeader" in calls[2].body, false);
  assert.equal(calls[4].headers["X-Fyra-StepUp-TOTP"], "778899");
  assert.equal("stepUpTotpHeader" in calls[4].body, false);
  assert.equal(calls[6].headers["If-None-Match"], 'W/"portal-catalog-v2"');
});

test("Wave 105 Commerce SDK covers all 12 unified commerce, tenant billing read, and platform control-plane methods", async () => {
  assert.ok(OPENAPI_V2_CORE_PATH_COUNT >= 284);

  const tenantId = "50000000-0000-4000-8000-000000000022";
  const workspaceId = "60000000-0000-4000-8000-000000000033";
  const foreignWsId = "70000000-0000-4000-8000-000000000044";
  const deploymentRef = "provider:deepseek/chat-v3";
  const encodedDeploymentRef = encodeURIComponent(deploymentRef);
  const calls = [];

  const featureFlags = {
    personalChronSubscriptionsEnabled: true,
    personalXCodeSubscriptionsEnabled: true,
    personalFileBoxSubscriptionsEnabled: true,
    personalConvertSubscriptionsEnabled: true,
    personalTokenPurchasesEnabled: true,
  };

  const client = createFyraxbaseClient({
    baseUrl: "https://commerce.example.test",
    tenantId: "ambient-tenant",
    workspaceId: "ambient-workspace",
    headers: { "X-Fyraxbase-Session-Scope": "platform" },
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        method,
        pathname: parsed.pathname,
        search: parsed.search,
        path: parsed.pathname + parsed.search,
        headers: init.headers ?? {},
        body,
      });

      if (parsed.pathname === "/api/v1/me/entitlements" && method === "GET") {
        const ws = parsed.searchParams.get("workspaceId");
        if (ws === foreignWsId) {
          return jsonResponse(
            {
              code: "workspace_access_denied",
              message: "workspace does not belong to actor tenant or access is denied",
            },
            403
          );
        }
        return jsonResponse({
          tenantId,
          tenantCode: "u-alice",
          tenantKind: "personal",
          userId: 101,
          workspaceId: ws || workspaceId,
          featureFlags,
          aiCredits: {
            fundedCredits: 5000,
            heldCredits: 200,
            spentCredits: 800,
            availableCredits: 4000,
            personalTokenPacks: [
              {
                offerId: "11111111-1111-4111-8111-111111111111",
                packId: "22222222-2222-4222-8222-222222222222",
                deploymentRef: "deepseek-chat",
                status: "fulfilled",
                tokens: 100000,
                heldTokens: 0,
                spentTokens: 25000,
                availableTokens: 75000,
                effectiveAt: "2026-12-01T00:00:00Z",
                expiresAt: "2027-01-01T00:00:00Z",
                acceptedAt: "2026-12-01T00:05:00Z",
              },
            ],
            totalAvailableTokens: 75000,
          },
          apps: [
            {
              appKey: "fyrachron",
              name: "FyraChron",
              entitled: true,
              edition: "editor",
              status: "active",
              summary: "Editor seat active",
              effectiveEndsAt: "2027-01-01T00:00:00Z",
              purchaseSupported: true,
              purchaseEnabled: true,
              availableOfferCount: 1,
              purchaseUrl: "https://commerce.example.test/#/purchase/fyrachron?tenantId=50000000-0000-4000-8000-000000000022&userId=101",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/me/orders" && method === "GET") {
        return jsonResponse({
          items: [
            {
              orderId: "33333333-3333-4333-8333-333333333333",
              productKey: "token_pack",
              productName: "AI Token Pack",
              scope: parsed.searchParams.get("includeWorkspace") === "true" ? "workspace" : "personal",
              offerKind: "workspace_token_pack",
              title: "Workspace AI Token Pack deepseek-chat (500000 tokens)",
              summary: "Workspace token pack for deepseek-chat (500000 tokens)",
              status: "available",
              priceCnyFen: 6000,
              contractRef: "WTP-1",
              lineRef: "L1",
              workspaceId,
              acceptBefore: "2026-12-31T00:00:00Z",
              effectiveStartsAt: "2026-12-08T00:00:00Z",
              effectiveEndsAt: "2027-01-08T00:00:00Z",
              acceptEndpoint: `/api/v1/workspaces/${workspaceId}/token-pack-offers/33333333-3333-4333-8333-333333333333/accept`,
              canAccept: true,
            },
          ],
          total: 1,
          pendingCount: 1,
          fulfilledCount: 0,
        });
      }

      if (parsed.pathname === "/api/v1/tenant/ai-credits/balance" && method === "GET") {
        return jsonResponse({
          tenantId,
          appKey: parsed.searchParams.get("appKey") ?? "",
          enrolled: true,
          hasPostpaidContract: true,
          priceVersion: "ent-2026/v1",
          creditsPerToken: 2,
          fundedCredits: 100000,
          heldCredits: 1000,
          spentCredits: 24000,
          availableCredits: 75000,
        });
      }

      if (parsed.pathname === "/api/v1/tenant/ai-credits/charges" && method === "GET") {
        return jsonResponse({
          items: [
            {
              journalId: "44444444-4444-4444-8444-444444444444",
              requestKind: "user_chat",
              tenantId,
              requestAppKey: parsed.searchParams.get("appKey") ?? "",
              budgetAppKey: "",
              billingClass: "platform_billable",
              state: "settled",
              prepaid: true,
              deploymentRef: "deepseek-chat",
              reservedCredits: 100,
              spentCredits: 84,
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/ai-credits/monthly-statement" && method === "GET") {
        return jsonResponse({
          tenantId,
          month: parsed.searchParams.get("month") ?? "2026-12",
          currency: "CNY",
          totalMicros: "42000000",
          settledCount: 12,
          pendingCount: 1,
          limit: Number(parsed.searchParams.get("limit") ?? 20),
          offset: Number(parsed.searchParams.get("offset") ?? 0),
          items: [],
        });
      }

      if (parsed.pathname === "/api/v1/tenant/apps/fyrafilebox/capacity" && method === "GET") {
        const ws = parsed.searchParams.get("workspaceId");
        if (ws === foreignWsId) {
          return jsonResponse(
            { code: "workspace_not_found", message: "workspace was not found in active tenant" },
            404
          );
        }
        return jsonResponse({
          tenantId,
          workspaceId: ws,
          workspaceName: "Acme Main",
          mode: "workspace",
          quotaBytes: "500000000000",
          grants: [
            {
              id: "55555555-5555-4555-8555-555555555555",
              tenantId,
              workspaceId: ws,
              contractRef: "ACME-FB",
              lineRef: "L1",
              version: 1,
              quotaBytes: "500000000000",
              startsAt: "2026-12-01T00:00:00Z",
              endsAt: "2027-12-01T00:00:00Z",
            },
          ],
        });
      }

      if (parsed.pathname === "/api/v1/platform/commerce/overview" && method === "GET") {
        return jsonResponse({
          effectiveFeatureFlags: featureFlags,
          lockedByHostConfig: false,
          modelPrices: [
            {
              tenantId,
              tenantCode: "acme-corp",
              appKey: "",
              deploymentRef: "deepseek-chat",
              priceVersion: "v1",
              inputCreditsPerToken: 1,
              outputCreditsPerToken: 3,
              inputCreditsPer1k: 1000,
              outputCreditsPer1k: 3000,
              postedBy: "platform:user:1",
              postedAt: "2026-12-08T10:00:00Z",
              active: true,
            },
          ],
          recentOrderStats: { total: 14, pending: 4, fulfilled: 10 },
          stepUpStatus: {
            totpEnrolled: true,
            stepUpVerified: true,
            stepUpExpiresAt: "2026-12-08T10:15:00Z",
          },
        });
      }

      if (parsed.pathname === "/api/v1/platform/commerce/orders" && method === "GET") {
        return jsonResponse({
          items: [
            {
              tenantId,
              tenantCode: "acme-corp",
              tenantName: "Acme Corp",
              ownerUserId: 701,
              workspaceId,
              orderId: "66666666-6666-4666-8666-666666666666",
              productKey: "fyraconvert",
              productName: "FyraConvert",
              scope: "personal",
              offerKind: "edition_subscription",
              title: "FyraConvert pro (month)",
              status: "available",
              priceCnyFen: 9900,
              contractRef: "C1",
              lineRef: "L1",
              acceptBefore: "2026-12-31T00:00:00Z",
              createdAt: "2026-12-08T09:00:00Z",
            },
          ],
          total: 1,
          pendingCount: 1,
          fulfilledCount: 0,
          limit: 25,
          offset: 5,
          hasMore: false,
        });
      }

      if (
        parsed.pathname === `/api/v1/platform/tenants/${tenantId}/ai-credits/top-up` &&
        method === "POST"
      ) {
        if (body.contractRef === "CONFLICT-REF") {
          return jsonResponse(
            {
              code: "credit_idempotency_conflict",
              message: "contract line or price version conflicts with existing record",
            },
            409
          );
        }
        if (!body.totpCode && !init.headers?.["X-Fyra-StepUp-TOTP"]) {
          return jsonResponse(
            {
              code: "step_up_totp_required",
              message: "TOTP step-up verification is required",
              details: { totpEnrolled: true, stepUpRequired: true },
            },
            403
          );
        }
        return jsonResponse({
          tenantId,
          appKey: body.appKey ?? "",
          contractRef: body.contractRef,
          lineRef: body.lineRef,
          priceVersion: body.priceVersion ?? "standard/v1",
          amountCredits: body.amountCredits,
          credits: body.amountCredits,
          creditsPerToken: body.creditsPerToken ?? 1,
          effectiveStartsAt: body.effectiveStartsAt,
          effectiveEndsAt: body.effectiveEndsAt,
          reason: body.reason,
          postedBy: "platform:user:1",
          postedAt: "2026-12-08T10:10:00Z",
          alreadyPosted: false,
        });
      }

      if (
        parsed.pathname === `/api/v1/platform/tenants/${tenantId}/token-pack-offers` &&
        method === "POST"
      ) {
        if (!body.totpCode && !init.headers?.["X-Fyra-StepUp-TOTP"]) {
          return jsonResponse(
            {
              code: "step_up_totp_required",
              message: "TOTP step-up verification is required",
              details: { totpEnrolled: true, stepUpRequired: true },
            },
            403
          );
        }
        return jsonResponse({
          offerId: "77777777-7777-4777-8777-777777777777",
          scope: body.scope,
          tenantId,
          ownerUserId: body.ownerUserId ?? body.delegatedUserId,
          workspaceId: body.workspaceId,
          delegatedUserId: body.delegatedUserId,
          appKey: body.appKey,
          deploymentRef: body.deploymentRef,
          tokens: body.tokens,
          priceCnyFen: body.priceCnyFen,
          contractRef: body.contractRef,
          lineRef: body.lineRef,
          status: "available",
          acceptBefore: body.acceptBefore,
          effectiveStartsAt: body.effectiveStartsAt,
          effectiveEndsAt: body.effectiveEndsAt,
        });
      }

      if (parsed.pathname === "/api/v1/platform/ai-credits/model-prices" && method === "GET") {
        return jsonResponse({
          items: [
            {
              tenantId,
              tenantCode: "acme-corp",
              appKey: parsed.searchParams.get("appKey") ?? "",
              deploymentRef,
              priceVersion: "v2",
              inputCreditsPerToken: 2,
              outputCreditsPerToken: 6,
              inputCreditsPer1k: 2000,
              outputCreditsPer1k: 6000,
              postedBy: "platform:user:1",
              postedAt: "2026-12-08T10:12:00Z",
              active: true,
            },
          ],
        });
      }

      if (
        parsed.pathname === `/api/v1/platform/ai-credits/model-prices/${encodedDeploymentRef}` &&
        method === "PUT"
      ) {
        if (body.reason?.includes("sk-")) {
          return jsonResponse(
            { code: "secret_rejected", message: "forbidden secret pattern in reason" },
            400
          );
        }
        return jsonResponse({
          tenantId: body.tenantId,
          appKey: body.appKey ?? "",
          deploymentRef,
          priceVersion: body.priceVersion ?? "v-20261208",
          inputCreditsPerToken: 2,
          outputCreditsPerToken: 6,
          inputCreditsPer1k: body.inputCreditsPer1k ?? 2000,
          outputCreditsPer1k: body.outputCreditsPer1k ?? 6000,
          postedBy: "platform:user:1",
          postedAt: "2026-12-08T10:15:00Z",
          active: true,
          alreadyPosted: false,
          reason: body.reason,
        });
      }

      return jsonResponse({ code: "not_found", message: `Unexpected ${method} ${parsed.pathname}` }, 404);
    },
  });

  // 1. GET /api/v1/me/entitlements (no query + with workspaceId)
  const myEntDefault = await client.commerce.getMyEntitlements();
  assert.equal(myEntDefault.tenantKind, "personal");
  assert.equal(myEntDefault.aiCredits.availableCredits, 4000);
  assert.equal(myEntDefault.aiCredits.totalAvailableTokens, 75000);
  assert.equal(myEntDefault.apps[0].appKey, "fyrachron");

  const myEntWs = await client.commerce.getMyEntitlements({ workspaceId });
  assert.equal(myEntWs.workspaceId, workspaceId);

  // 2. GET /api/v1/me/orders
  const myOrders = await client.commerce.listMyOrders({
    product: "token_pack",
    status: "available",
    workspaceId,
    includeWorkspace: true,
    limit: 20,
    offset: 10,
  });
  assert.equal(myOrders.total, 1);
  assert.equal(myOrders.pendingCount, 1);
  assert.equal(myOrders.items[0].scope, "workspace");
  assert.equal(myOrders.items[0].canAccept, true);

  // 3. GET /api/v1/tenant/ai-credits/balance
  const tenantBal = await client.commerce.getTenantAiCreditsBalance({ appKey: "fyraconvert" });
  assert.equal(tenantBal.availableCredits, 75000);
  assert.equal(tenantBal.appKey, "fyraconvert");

  // 4. GET /api/v1/tenant/ai-credits/charges
  const tenantCharges = await client.commerce.listTenantAiCreditsCharges({
    limit: 50,
    appKey: "fyraconvert",
  });
  assert.equal(tenantCharges.items.length, 1);
  assert.equal(tenantCharges.items[0].spentCredits, 84);

  // 5. GET /api/v1/tenant/ai-credits/monthly-statement
  const tenantStatement = await client.commerce.getTenantMonthlyStatement({
    month: "2026-11",
    limit: 30,
    offset: 10,
  });
  assert.equal(tenantStatement.month, "2026-11");
  assert.equal(tenantStatement.totalMicros, "42000000");

  // 6. GET /api/v1/tenant/apps/fyrafilebox/capacity
  const tenantCapacity = await client.commerce.getTenantFileBoxCapacity(workspaceId);
  assert.equal(tenantCapacity.quotaBytes, "500000000000");
  assert.equal(tenantCapacity.grants.length, 1);

  // 7. GET /api/v1/platform/commerce/overview
  const platOverview = await client.commerce.getPlatformCommerceOverview();
  assert.equal(platOverview.lockedByHostConfig, false);
  assert.equal(platOverview.recentOrderStats.total, 14);
  assert.equal(platOverview.stepUpStatus.stepUpVerified, true);
  assert.equal(platOverview.modelPrices[0].inputCreditsPer1k, 1000);

  // 8. GET /api/v1/platform/commerce/orders
  const platOrders = await client.commerce.listPlatformCommerceOrders({
    tenantId,
    product: "fyraconvert",
    status: "pending",
    limit: 25,
    offset: 5,
  });
  assert.equal(platOrders.total, 1);
  assert.equal(platOrders.items[0].productKey, "fyraconvert");

  // 9. POST /api/v1/platform/tenants/{tenantId}/ai-credits/top-up (body totpCode & header stepUpTotpHeader)
  const topUpBodyTotp = await client.commerce.topUpTenantAiCredits(tenantId, {
    amountCredits: 50000,
    contractRef: "TOP-2026",
    lineRef: "L1",
    reason: "Q4 prepaid",
    totpCode: "123456",
  });
  assert.equal(topUpBodyTotp.amountCredits, 50000);
  assert.equal(topUpBodyTotp.alreadyPosted, false);

  const topUpHeaderTotp = await client.commerce.topUpTenantAiCredits(tenantId, {
    amountCredits: 25000,
    appKey: "fyraconvert",
    contractRef: "TOP-2026",
    lineRef: "L2",
    stepUpTotpHeader: "654321",
  });
  assert.equal(topUpHeaderTotp.credits, 25000);

  // 10. POST /api/v1/platform/tenants/{tenantId}/token-pack-offers (options stepUpTotpHeader)
  const offerRes = await client.commerce.registerPlatformTokenPackOffer(
    tenantId,
    {
      scope: "workspace",
      workspaceId,
      delegatedUserId: 701,
      deploymentRef: "deepseek-chat",
      tokens: 500000,
      priceCnyFen: 8800,
      contractRef: "WTP-2026",
      lineRef: "L1",
      acceptBefore: "2026-12-31T00:00:00Z",
      effectiveStartsAt: "2026-12-08T00:00:00Z",
      effectiveEndsAt: "2027-01-08T00:00:00Z",
    },
    { stepUpTotpHeader: "778899" }
  );
  assert.equal(offerRes.scope, "workspace");
  assert.equal(offerRes.workspaceId, workspaceId);

  // 11. GET /api/v1/platform/ai-credits/model-prices
  const prices = await client.commerce.listPlatformModelPrices({ tenantId, appKey: "fyraconvert" });
  assert.equal(prices.items.length, 1);
  assert.equal(prices.items[0].deploymentRef, deploymentRef);

  // 12. PUT /api/v1/platform/ai-credits/model-prices/{deploymentRef} (URL encoding + stepUpTotpHeader)
  const upsertedPrice = await client.commerce.upsertPlatformModelPrice(deploymentRef, {
    tenantId,
    inputCreditsPer1k: 2000,
    outputCreditsPer1k: 6000,
    reason: "2026 Q4 rate card",
    stepUpTotpHeader: "990011",
  });
  assert.equal(upsertedPrice.inputCreditsPerToken, 2);
  assert.equal(upsertedPrice.outputCreditsPerToken, 6);
  assert.equal(upsertedPrice.alreadyPosted, false);

  // Error propagation checks across commerce endpoints
  await assert.rejects(
    () => client.commerce.getMyEntitlements({ workspaceId: foreignWsId }),
    (err) => err instanceof FyraxbaseApiError && err.status === 403 && err.code === "workspace_access_denied"
  );
  await assert.rejects(
    () => client.commerce.getTenantFileBoxCapacity(foreignWsId),
    (err) => err instanceof FyraxbaseApiError && err.status === 404 && err.code === "workspace_not_found"
  );
  await assert.rejects(
    () =>
      client.commerce.topUpTenantAiCredits(tenantId, {
        amountCredits: 1000,
        contractRef: "TOP-NO-TOTP",
        lineRef: "L1",
      }),
    (err) =>
      err instanceof FyraxbaseApiError &&
      err.status === 403 &&
      err.code === "step_up_totp_required" &&
      err.details?.stepUpRequired === true
  );
  await assert.rejects(
    () =>
      client.commerce.topUpTenantAiCredits(tenantId, {
        amountCredits: 1000,
        contractRef: "CONFLICT-REF",
        lineRef: "L1",
        totpCode: "123456",
      }),
    (err) => err instanceof FyraxbaseApiError && err.status === 409 && err.code === "credit_idempotency_conflict"
  );
  await assert.rejects(
    () =>
      client.commerce.upsertPlatformModelPrice(deploymentRef, {
        tenantId,
        inputCreditsPer1k: 1000,
        outputCreditsPer1k: 3000,
        reason: "leaked sk-1234567890",
      }),
    (err) => err instanceof FyraxbaseApiError && err.status === 400 && err.code === "secret_rejected"
  );

  // Verify exact HTTP methods, URLs, path encoding, and query strings for all 12 methods
  assert.deepEqual(
    calls.slice(0, 14).map((c) => `${c.method} ${c.path}`),
    [
      "GET /api/v1/me/entitlements",
      `GET /api/v1/me/entitlements?workspaceId=${workspaceId}`,
      `GET /api/v1/me/orders?product=token_pack&status=available&workspaceId=${workspaceId}&includeWorkspace=true&limit=20&offset=10`,
      "GET /api/v1/tenant/ai-credits/balance?appKey=fyraconvert",
      "GET /api/v1/tenant/ai-credits/charges?limit=50&appKey=fyraconvert",
      "GET /api/v1/tenant/ai-credits/monthly-statement?month=2026-11&limit=30&offset=10",
      `GET /api/v1/tenant/apps/fyrafilebox/capacity?workspaceId=${workspaceId}`,
      "GET /api/v1/platform/commerce/overview",
      `GET /api/v1/platform/commerce/orders?tenantId=${tenantId}&product=fyraconvert&status=pending&limit=25&offset=5`,
      `POST /api/v1/platform/tenants/${tenantId}/ai-credits/top-up`,
      `POST /api/v1/platform/tenants/${tenantId}/ai-credits/top-up`,
      `POST /api/v1/platform/tenants/${tenantId}/token-pack-offers`,
      `GET /api/v1/platform/ai-credits/model-prices?tenantId=${tenantId}&appKey=fyraconvert`,
      `PUT /api/v1/platform/ai-credits/model-prices/${encodedDeploymentRef}`,
    ]
  );

  // Ambient workload headers stripped, platform session scope preserved
  for (const c of calls.slice(0, 14)) {
    assert.equal(c.headers["X-Tenant-Id"], undefined);
    assert.equal(c.headers["X-Workspace-Id"], undefined);
    assert.equal(c.headers["X-Fyraxbase-Session-Scope"], "platform");
  }

  // Step-Up TOTP header forwarding & strict JSON body stripping
  assert.equal(calls[9].body.totpCode, "123456");
  assert.equal(calls[9].headers["X-Fyra-StepUp-TOTP"], undefined);
  assert.equal(calls[10].headers["X-Fyra-StepUp-TOTP"], "654321");
  assert.equal("stepUpTotpHeader" in calls[10].body, false);
  assert.equal(calls[11].headers["X-Fyra-StepUp-TOTP"], "778899");
  assert.equal("stepUpTotpHeader" in calls[11].body, false);
  assert.equal(calls[13].headers["X-Fyra-StepUp-TOTP"], "990011");
  assert.equal("stepUpTotpHeader" in calls[13].body, false);
});

test("ADR-016 Captcha challenge, client branding, email password reset, MFA login & OIDC provider/login_hint", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    fetch: async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path: `${parsed.pathname}${parsed.search}`, body });

      if (parsed.pathname === "/api/v1/auth/options") {
        return jsonResponse({
          mode: "session",
          passwordLoginEnabled: true,
          emailPasswordResetEnabled: true,
          captcha: {
            policy: "risk_based",
            enabled: true,
            challengeEndpoint: "/api/v1/auth/captcha/challenge",
            riskFailureThreshold: 3,
            length: 4,
            expiresInSeconds: 180,
            scenes: { login: true, smsSend: true, register: true, passwordReset: true },
          },
          clientBranding: {
            clientId: "erp-web",
            displayName: "Nebula ERP",
            description: "Enterprise Resource Planning",
            appKey: "nebula-erp",
            logoUrl: "https://erp.example.test/logo.png",
            accentColor: "#2563eb",
          },
        });
      }
      if (parsed.pathname === "/api/v1/auth/captcha/challenge") {
        return jsonResponse({
          captchaId: "cap_01",
          imageDataUrl: "data:image/svg+xml;base64,PHN2Zy8+",
          imageSvg: "<svg/>",
          expiresInSeconds: 180,
          expiresAt: "2026-12-14T16:00:00Z",
          length: 4,
          scene: body?.scene ?? "login",
        });
      }
      if (parsed.pathname === "/api/v1/auth/login") {
        return jsonResponse({
          authenticated: false,
          mfa_required: true,
          mfa_challenge_token: "mfa_tok_01",
          methods: ["totp"],
        });
      }
      if (parsed.pathname === "/api/v1/auth/sms/send") {
        return jsonResponse({ status: "accepted", expiresInSeconds: 300, cooldownSeconds: 60 });
      }
      if (parsed.pathname === "/api/v1/auth/password-reset/sms/send") {
        return jsonResponse({ status: "accepted", expiresInSeconds: 300, cooldownSeconds: 60 });
      }
      if (parsed.pathname === "/api/v1/auth/password-reset/email/send") {
        return jsonResponse({ status: "accepted", expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      if (parsed.pathname === "/api/v1/auth/password-reset/email/confirm") {
        return jsonResponse({ status: "ok", reauthenticationRequired: true });
      }
      if (parsed.pathname === "/api/v1/auth/register/email/send") {
        return jsonResponse({ status: "accepted", expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      if (parsed.pathname === "/api/v1/auth/register") {
        return jsonResponse({ status: "pending_approval", requestId: "reg_1" });
      }
      return jsonResponse({ code: "not_found", message: "unexpected" }, 404);
    },
  });

  const opts = await client.iam.getAuthOptions({ clientId: "erp-web" });
  assert.equal(opts.captcha?.policy, "risk_based");
  assert.equal(opts.captcha?.riskFailureThreshold, 3);
  assert.equal(opts.clientBranding?.displayName, "Nebula ERP");

  const challenge = await client.iam.createCaptchaChallenge({ scene: "login" });
  assert.equal(challenge.captchaId, "cap_01");
  assert.equal(challenge.scene, "login");

  const loginRes = await client.iam.login({
    username: "alice",
    password: "Password123!",
    captchaId: "cap_01",
    captchaAnswer: "AB12",
  });
  assert.equal(loginRes.mfa_required, true);
  assert.equal(loginRes.mfa_challenge_token, "mfa_tok_01");
  assert.deepEqual(loginRes.methods, ["totp"]);

  await client.iam.sendSmsLoginCode({ phone: "13800138000", captchaId: "cap_01", captchaAnswer: "AB12" });
  await client.iam.sendSmsLoginCode("13800138001", { captchaId: "cap_02", captchaAnswer: "CD34" });
  await client.iam.sendSmsPasswordResetCode({
    phone: "13800138000",
    username: "alice",
    captchaId: "cap_01",
    captchaAnswer: "AB12",
  });
  await client.iam.sendEmailPasswordResetCode({
    username: "alice",
    email: "alice@bimcc.com",
    captchaId: "cap_01",
    captchaAnswer: "AB12",
  });
  const resetConfirm = await client.iam.confirmEmailPasswordReset({
    username: "alice",
    email: "alice@bimcc.com",
    code: "123456",
    newPassword: "NewStrongPassword2026!",
  });
  assert.equal(resetConfirm.status, "ok");

  await client.iam.sendRegistrationEmailCode({
    email: "newuser@bimcc.com",
    captchaId: "cap_01",
    captchaAnswer: "AB12",
  });
  await client.iam.register({
    email: "newuser@bimcc.com",
    password: "NewStrongPassword2026!",
    code: "654321",
    captchaId: "cap_01",
    captchaAnswer: "AB12",
  });

  assert.equal(calls[0].path, "/api/v1/auth/options?capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding&client_id=erp-web");
  assert.deepEqual(calls[1], { method: "POST", path: "/api/v1/auth/captcha/challenge", body: { scene: "login" } });
  assert.equal(calls[2].body.captchaId, "cap_01");
  assert.equal(calls[3].body.captchaId, "cap_01");
  assert.deepEqual(calls[4].body, { phone: "13800138001", captchaId: "cap_02", captchaAnswer: "CD34" });
  assert.equal(calls[5].body.captchaAnswer, "AB12");
  assert.equal(calls[6].path, "/api/v1/auth/password-reset/email/send");
  assert.equal(calls[6].body.captchaId, "cap_01");
  assert.equal(calls[7].path, "/api/v1/auth/password-reset/email/confirm");
  assert.equal(calls[8].body.captchaId, "cap_01");
  assert.equal(calls[9].body.captchaAnswer, "AB12");

  // External app OIDC authorize URL with loginHint + provider
  const ext = createFyraxbaseExternalAppClient({
    baseUrl: "https://fyra.bimcc.com:8444",
    clientId: "erp-web",
    redirectUri: "https://erp.example.test/auth/callback",
  });
  const authUrl = new URL(
    ext.buildAuthorizeUrl({
      state: "st-adr016",
      codeChallenge: "cc-adr016",
      loginHint: "alice@bimcc.com",
      provider: "wecom",
    })
  );
  assert.equal(authUrl.pathname, "/api/v1/oauth2/authorize");
  assert.equal(authUrl.searchParams.get("login_hint"), "alice@bimcc.com");
  assert.equal(authUrl.searchParams.get("provider"), "wecom");
});
