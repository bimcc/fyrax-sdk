import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createFyraxbaseClient,
  resolveEffectiveMobileSurface,
  resolveEffectiveWorkspaceMode,
} from "../dist/index.js";

test("resolveEffectiveMobileSurface enforces ADR-012 precedence: tenant override > catalog explicit > mode default", () => {
  // Desktop-only app hidden on mobile by default
  const desktopDefault = resolveEffectiveMobileSurface({
    appKey: "fyraxcode-studio",
    launchUrl: "https://studio.bimcc.com",
    surfaces: { mobile: { mode: "desktop_only" } },
  });
  assert.deepEqual(desktopDefault, {
    mode: "desktop_only",
    enabled: false,
    launchUrl: "https://studio.bimcc.com",
  });

  // Tenant override enables mobile and points to dedicated H5 URL
  const tenantEnabled = resolveEffectiveMobileSurface(
    {
      appKey: "fyraxcode-studio",
      launchUrl: "https://studio.bimcc.com",
      surfaces: { mobile: { mode: "desktop_only", enabled: false } },
    },
    {
      mobileEnabled: true,
      mobileLaunchUrl: "https://m.studio.bimcc.com",
    }
  );
  assert.deepEqual(tenantEnabled, {
    mode: "desktop_only",
    enabled: true,
    launchUrl: "https://m.studio.bimcc.com",
  });

  // Dedicated H5 app uses catalog mobile launchUrl, and tenant override can disable it
  const h5Default = resolveEffectiveMobileSurface({
    appKey: "crm-pro",
    launchUrl: "https://crm.example.com",
    surfaces: { mobile: { mode: "dedicated_h5", launchUrl: "https://m.crm.example.com" } },
  });
  assert.deepEqual(h5Default, {
    mode: "dedicated_h5",
    enabled: true,
    launchUrl: "https://m.crm.example.com",
  });

  const h5Disabled = resolveEffectiveMobileSurface(
    {
      appKey: "crm-pro",
      launchUrl: "https://crm.example.com",
      surfaces: { mobile: { mode: "dedicated_h5", enabled: true, launchUrl: "https://m.crm.example.com" } },
    },
    { mobileEnabled: false }
  );
  assert.equal(h5Disabled.enabled, false);
  assert.equal(h5Disabled.launchUrl, "https://m.crm.example.com");

  // Native fallback when surfaces omitted for known native apps
  const nativeChat = resolveEffectiveMobileSurface({
    appKey: "fyrachat",
    launchUrl: "https://chat.bimcc.com",
  });
  assert.equal(nativeChat.mode, "native");
  assert.equal(nativeChat.enabled, true);
});

test("resolveEffectiveWorkspaceMode prefers tenant override over catalog declaration over fallback", () => {
  assert.equal(
    resolveEffectiveWorkspaceMode({ workspaceMode: "required" }, { workspaceModeOverride: "optional" }),
    "optional"
  );
  assert.equal(
    resolveEffectiveWorkspaceMode({ workspaceMode: "not_required" }, { workspaceModeOverride: "" }),
    "not_required"
  );
  assert.equal(resolveEffectiveWorkspaceMode({}, null, "optional"), "optional");
});

test("tenantAppSurfacePolicies SDK client calls list, upsert, and remove routes accurately", async () => {
  const calls = [];
  const client = createFyraxbaseClient({
    baseUrl: "https://identity.example.test",
    token: "tenant-admin-token",
    fetch: async (url, init) => {
      const target = new URL(url);
      calls.push({
        method: init.method,
        pathname: target.pathname,
        body: init.body ? JSON.parse(init.body) : undefined,
      });
      if (init.method === "GET") {
        return Response.json({
          tenantId: "t-1",
          items: [
            {
              tenantId: "t-1",
              appKey: "fyravms",
              mobileEnabled: true,
              mobileLaunchUrl: "https://m.vms.bimcc.com",
              workspaceModeOverride: "optional",
              updatedAt: "2026-12-09T00:00:00Z",
            },
          ],
        });
      }
      if (init.method === "PUT") {
        return Response.json({
          tenantId: "t-1",
          appKey: "fyravms",
          mobileEnabled: false,
          updatedAt: "2026-12-09T00:01:00Z",
        });
      }
      return Response.json({ deleted: true, appKey: "fyravms" });
    },
  });

  const listed = await client.tenantAppSurfacePolicies.list();
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].mobileLaunchUrl, "https://m.vms.bimcc.com");

  const updated = await client.tenantAppSurfacePolicies.upsert("FyraVMS", {
    mobileEnabled: false,
    workspaceModeOverride: "optional",
  });
  assert.equal(updated.mobileEnabled, false);

  const removed = await client.tenantAppSurfacePolicies.remove("FyraVMS");
  assert.equal(removed.deleted, true);

  assert.deepEqual(calls, [
    { method: "GET", pathname: "/api/v1/tenant/app-surface-policies", body: undefined },
    {
      method: "PUT",
      pathname: "/api/v1/tenant/app-surface-policies/fyravms",
      body: { mobileEnabled: false, workspaceModeOverride: "optional" },
    },
    { method: "DELETE", pathname: "/api/v1/tenant/app-surface-policies/fyravms", body: undefined },
  ]);
});
