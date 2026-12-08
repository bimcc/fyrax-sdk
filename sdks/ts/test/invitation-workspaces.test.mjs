import assert from "node:assert/strict";
import { test } from "node:test";
import { createFyraxbaseClient } from "../dist/index.js";

test("invitation workspace reads carry the explicit target tenant and page", async () => {
  const tenantId = "9729b215-1148-4e8d-867d-94a1b70330c2";
  const page = {
    items: [{ id: "target-workspace", code: "project", name: "Project" }],
    pagination: { limit: 100, offset: 100, total: 101, hasMore: false },
  };
  const client = createFyraxbaseClient({
    baseUrl: "https://identity.example.test",
    token: "operator-session",
    fetch: async (url, init) => {
      const target = new URL(url);
      assert.equal(init.method, "GET");
      assert.equal(target.pathname, "/api/v1/iam/invitations/workspaces");
      assert.deepEqual(Object.fromEntries(target.searchParams), { tenantId, limit: "100", offset: "100" });
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer operator-session");
      return Response.json(page);
    },
  });

  assert.deepEqual(
    await client.iam.listInvitationWorkspaces(` ${tenantId} `, { limit: 100, offset: 100 }),
    page
  );
});

test("tenant invitation workspace reads use the current session when no tenant is supplied", async () => {
  const page = { items: [], pagination: { limit: 50, offset: 0, total: 0, hasMore: false } };
  const client = createFyraxbaseClient({
    baseUrl: "https://identity.example.test",
    fetch: async (url) => {
      assert.equal(new URL(url).pathname, "/api/v1/iam/invitations/workspaces");
      assert.equal(new URL(url).search, "");
      return Response.json(page);
    },
  });

  assert.deepEqual(await client.iam.listInvitationWorkspaces(), page);
});
