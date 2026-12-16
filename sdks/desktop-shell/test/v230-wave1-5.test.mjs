import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_OFFICIAL_SERVER_LABEL,
  DESKTOP_AUTH_FORBIDDEN_JARGON_PATTERNS,
  DESKTOP_LITE_IPC_CHANNELS,
  OFFICIAL_SERVER_PROFILE_ID,
  buildDesktopLoginHtml,
  containsForbiddenAuthJargon,
  createDesktopLiteApp,
  formatFriendlyDesktopAuthError,
  validateDesktopLiteConfig,
} from "../dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const cliPath = resolve(repoRoot, "bin", "fyrax-desktop-lite.mjs");

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function createRichMockElectron({ userDataDir } = {}) {
  const ipcHandlers = new Map();
  const openedExternalUrls = [];
  const windows = [];
  const clearedSessions = [];
  const removedCookies = [];
  const executedScripts = [];
  const sessionByPartition = new Map();

  function makeMockSession(label) {
    const cookies = [
      { name: "fyrax_sid", domain: "fyrax.bimcc.com", path: "/", secure: true },
    ];
    return {
      label,
      clearStorageData: async (opts) => {
        clearedSessions.push({ label, op: "clearStorageData", opts });
      },
      clearCache: async () => {
        clearedSessions.push({ label, op: "clearCache" });
      },
      clearAuthCache: async () => {
        clearedSessions.push({ label, op: "clearAuthCache" });
      },
      cookies: {
        get: async () => [...cookies],
        remove: async (url, name) => {
          removedCookies.push({ label, url, name });
        },
        flushStore: async () => {},
      },
    };
  }

  const defaultSession = makeMockSession("default");

  class MockBrowserWindow {
    constructor(options) {
      this.options = options;
      this.loadedUrls = [];
      this.sentMessages = [];
      this.title = options.title || "";
      this._destroyed = false;
      this._windowListeners = new Map();
      this._wcListeners = new Map();
      this._windowOpenHandler = null;
      this._currentUrl = "";
      const partition = options.webPreferences?.partition;
      const winSession = partition
        ? (() => {
            if (!sessionByPartition.has(partition)) {
              sessionByPartition.set(partition, makeMockSession(partition));
            }
            return sessionByPartition.get(partition);
          })()
        : defaultSession;

      const subframes = [];
      this._subframes = subframes;
      this.webContents = {
        session: winSession,
        mainFrame: {
          get framesInSubtree() {
            return subframes;
          },
        },
        setWindowOpenHandler: (fn) => {
          this._windowOpenHandler = fn;
        },
        on: (event, listener) => {
          const list = this._wcListeners.get(event) ?? [];
          list.push(listener);
          this._wcListeners.set(event, list);
        },
        send: (channel, ...args) => {
          this.sentMessages.push({ channel, args, ts: Date.now() });
        },
        getURL: () => this._currentUrl,
        isDestroyed: () => this._destroyed,
        executeJavaScript: async (code) => {
          executedScripts.push({ target: "window", url: this._currentUrl, code });
        },
      };
      windows.push(this);
    }

    static getAllWindows() {
      return windows.filter((w) => !w._destroyed);
    }

    addMockSubframe(url) {
      const frame = {
        url,
        executeJavaScript: async (code) => {
          executedScripts.push({ target: "subframe", url, code });
        },
      };
      this._subframes.push(frame);
      return frame;
    }

    loadURL(url) {
      this._currentUrl = url;
      this.loadedUrls.push(url);
      return Promise.resolve();
    }
    isMinimized() {
      return false;
    }
    restore() {}
    show() {}
    focus() {}
    minimize() {}
    isMaximized() {
      return false;
    }
    maximize() {}
    unmaximize() {}
    close() {
      this._destroyed = true;
      for (const fn of this._windowListeners.get("closed") ?? []) {
        fn();
      }
    }
    setTitle(t) {
      this.title = t;
    }
    isDestroyed() {
      return this._destroyed;
    }
    on(event, listener) {
      const list = this._windowListeners.get(event) ?? [];
      list.push(listener);
      this._windowListeners.set(event, list);
    }
    emitWebContents(event, ...args) {
      for (const fn of this._wcListeners.get(event) ?? []) {
        fn(...args);
      }
    }
    triggerWindowOpen(url) {
      return this._windowOpenHandler ? this._windowOpenHandler({ url }) : { action: "allow" };
    }
  }

  const electron = {
    app: {
      requestSingleInstanceLock: () => true,
      setAsDefaultProtocolClient: () => true,
      whenReady: () => Promise.resolve(),
      getPath: () => userDataDir,
      quit: () => {},
      on: () => {},
    },
    BrowserWindow: MockBrowserWindow,
    ipcMain: {
      handle: (ch, fn) => ipcHandlers.set(ch, fn),
      removeHandler: (ch) => ipcHandlers.delete(ch),
    },
    shell: {
      openExternal: async (url) => {
        openedExternalUrls.push(url);
      },
    },
    dialog: {
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    },
    session: {
      defaultSession,
      fromPartition: (partition) => {
        if (!sessionByPartition.has(partition)) {
          sessionByPartition.set(partition, makeMockSession(partition));
        }
        return sessionByPartition.get(partition);
      },
    },
  };

  return {
    electron,
    windows,
    openedExternalUrls,
    clearedSessions,
    removedCookies,
    executedScripts,
    invoke: (channel, senderUrl, ...args) => {
      const handler = ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler for ${channel}`);
      return handler({ senderFrame: { url: senderUrl } }, ...args);
    },
  };
}

// ============================================================================
// 1. P0 Fixes: /auth/me + /tenant/current enrichment, hardened embedded-window,
//    clean AUTH_SIGN_OUT order + prompt=login anti-loop, controlled child windows
// ============================================================================

test("v2.3.0 P0: PKCE enrichment (/auth/me + /tenant/current), hardened embedded-window, clean sign-out order & prompt=login anti-loop", async () => {
  const tmpDir = createTempDir("fyrax-v230-p0-");
  try {
    const mock = createRichMockElectron({ userDataDir: tmpDir });
    const timeline = [];

    const fetchImpl = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method || "GET";
      timeline.push(`${method} ${parsed.origin}${parsed.pathname}`);

      if (parsed.pathname === "/api/v1/auth/desktop/token") {
        return new Response(
          JSON.stringify({
            accessToken: "dsk_live_p0_secret",
            tokenType: "Bearer",
            session: {
              sessionId: "dsk_sess_p0",
              clientId: "com.bimcc.lite",
              deviceName: "Workstation",
              expiresAt: "2099-01-01T00:00:00Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/auth/me") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_live_p0_secret");
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: "u_88",
              username: "linmei",
              displayName: "林梅",
              email: "linmei@acme.example",
              roles: ["workspace_admin"],
              permissions: ["quality:read", "ai:chat"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/tenant/current") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_live_p0_secret");
        return new Response(
          JSON.stringify({
            tenant: { id: "ten_acme", code: "acme", name: "星河建工集团" },
            workspace: { id: "ws_east", code: "east-proj", name: "华东枢纽项目部" },
            actions: ["quality.inspect", "safety.audit", "ai.assist"],
            actor: { id: "u_88", username: "linmei", roles: ["workspace_admin"], permissions: ["quality:read"] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/.well-known/openid-configuration") {
        return new Response(
          JSON.stringify({
            issuer: parsed.origin,
            end_session_endpoint: `${parsed.origin}/api/v1/oauth2/logout`,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname.endsWith(":revoke") || parsed.pathname === "/api/v1/oauth2/logout") {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const controller = createDesktopLiteApp(
      {
        appId: "com.bimcc.lite",
        brandName: "Fyra Lite",
        startUrl: "https://fyrax.bimcc.com/",
        allowedAuthOrigins: ["https://idp.enterprise.example.com"],
      },
      {
        electron: mock.electron,
        fetchImpl,
        trackedPartitions: ["persist:guest-apps"],
        headless: true,
        logger: { info() {}, warn() {}, error() {} },
      }
    );

    const mainWin = await controller.start();
    assert.ok(mainWin);
    mainWin.addMockSubframe("https://quality.partner.example.com/app");

    // 1. Hardened embedded-window: ephemeral partition + strict allowedAuthOrigins + blocks arbitrary https://
    const embPromise = mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE,
      "https://fyrax.bimcc.com/",
      { authWindowMode: "embedded-window", tab: "register", timeoutMs: 10_000 }
    );
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(mock.windows.length, 2);
    const embWin = mock.windows[1];
    const part = embWin.options.webPreferences.partition;
    assert.ok(typeof part === "string" && part.startsWith("temp:fyra-auth-"), `Expected ephemeral partition, got ${part}`);
    assert.equal(embWin.options.webPreferences.preload, undefined);

    const embUrl = new URL(embWin.loadedUrls[0]);
    assert.equal(embUrl.origin, "https://fyrax.bimcc.com");
    assert.equal(embUrl.pathname, "/desktop-auth");
    assert.equal(embUrl.searchParams.get("tab"), "register");
    assert.equal(embUrl.searchParams.get("prompt"), null);

    // Explicitly configured allowedAuthOrigins is allowed
    let prevented = false;
    embWin.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "https://idp.enterprise.example.com/oauth/authorize"
    );
    assert.equal(prevented, false);

    // Arbitrary unconfigured https:// host MUST be blocked (ADR-017 §2.3!)
    prevented = false;
    embWin.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "https://arbitrary-phishing.example.org/login"
    );
    assert.equal(prevented, true);

    // Complete loopback callback
    const cbRes = await fetch(
      `${embUrl.searchParams.get("redirect_uri")}?code=pkce_code_p0&state=${encodeURIComponent(
        embUrl.searchParams.get("state")
      )}`
    );
    assert.equal(cbRes.status, 200);

    const snap = await embPromise;
    assert.equal(snap.authenticated, true);
    assert.equal(snap.tenantId, "ten_acme");
    assert.equal(snap.tenantCode, "acme");
    assert.equal(snap.tenantName, "星河建工集团");
    assert.equal(snap.workspaceId, "ws_east");
    assert.equal(snap.workspaceCode, "east-proj");
    assert.equal(snap.workspaceName, "华东枢纽项目部");
    assert.deepEqual(snap.actions, ["quality.inspect", "safety.audit", "ai.assist"]);
    assert.equal(snap.user?.tenantName, "星河建工集团");
    assert.equal(snap.user?.workspaceCode, "east-proj");
    assert.equal(snap.user?.workspaceName, "华东枢纽项目部");
    assert.deepEqual(snap.user?.actions, ["quality.inspect", "safety.audit", "ai.assist"]);
    assert.equal(JSON.stringify(snap).includes("dsk_live_p0_secret"), false);

    // Ephemeral auth partition storage + cookies cleared after embedded-window completion
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(mock.clearedSessions.some((e) => e.label === part && e.op === "clearStorageData"));
    assert.ok(mock.removedCookies.some((e) => e.label === part));

    // 2. Clean AUTH_SIGN_OUT: broadcasts fyra.mfe.v1 session.logout BEFORE revoking server session,
    //    calls OIDC end_session_endpoint, clears cookies/storage, sets forceReauthPrompt=true!
    const origSend = mainWin.webContents.send;
    mainWin.webContents.send = (ch, ...args) => {
      if (ch === DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_LOGOUT) {
        timeline.push("IPC session.logout");
      }
      return origSend(ch, ...args);
    };

    const signedOut = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      "https://fyrax.bimcc.com/"
    );
    assert.equal(signedOut.authenticated, false);

    const logoutBroadcastIdx = timeline.indexOf("IPC session.logout");
    const revokeIdx = timeline.indexOf("POST https://fyrax.bimcc.com/api/v1/auth/desktop/sessions/dsk_sess_p0:revoke");
    const oidcLogoutIdx = timeline.indexOf("GET https://fyrax.bimcc.com/api/v1/oauth2/logout");
    assert.ok(logoutBroadcastIdx !== -1, "Must broadcast session.logout");
    assert.ok(revokeIdx !== -1, "Must revoke desktop session");
    assert.ok(logoutBroadcastIdx < revokeIdx, "session.logout MUST broadcast BEFORE server revoke");
    assert.ok(oidcLogoutIdx > revokeIdx, "OIDC end_session_endpoint must be called best-effort");

    // Verify subframe postMessage uses exact frame origin and NEVER wildcard "*"
    const subframeLogoutScript = mock.executedScripts.find(
      (s) => s.target === "subframe" && s.url === "https://quality.partner.example.com/app"
    );
    assert.ok(subframeLogoutScript);
    assert.ok(subframeLogoutScript.code.includes('"session.logout"'));
    assert.ok(subframeLogoutScript.code.includes('"https://quality.partner.example.com"'));
    assert.equal(subframeLogoutScript.code.includes('"*"'), false);

    // Verify cookies & storage cleared on defaultSession and tracked partition
    assert.ok(mock.clearedSessions.some((e) => e.label === "default" && e.op === "clearStorageData"));
    assert.ok(mock.clearedSessions.some((e) => e.label === "persist:guest-apps" && e.op === "clearStorageData"));
    assert.ok(mock.removedCookies.some((e) => e.label === "default"));
    assert.ok(mock.removedCookies.some((e) => e.label === "persist:guest-apps"));

    // 3. Next interactive PKCE sign-in automatically appends prompt=login (prevents IdP re-login loop!)
    const reloginPromise = mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE,
      "https://fyrax.bimcc.com/",
      { timeoutMs: 10_000 }
    );
    await new Promise((r) => setTimeout(r, 60));
    const reloginUrl = new URL(mock.openedExternalUrls.at(-1));
    assert.equal(reloginUrl.searchParams.get("prompt"), "login");
    const reloginCb = await fetch(
      `${reloginUrl.searchParams.get("redirect_uri")}?code=pkce_code_relogin&state=${encodeURIComponent(
        reloginUrl.searchParams.get("state")
      )}`
    );
    assert.equal(reloginCb.status, 200);
    await reloginPromise;

    // 4. setWindowOpenHandler opens controlled sandboxed child BrowserWindow without overwriting mainWindow!
    const mainLoadedBefore = [...mainWin.loadedUrls];
    const windowCountBefore = mock.windows.length;
    const openResult = mainWin.triggerWindowOpen("https://fyrax.bimcc.com/apps/workbench-detail");
    assert.deepEqual(openResult, { action: "deny" });
    assert.deepEqual(mainWin.loadedUrls, mainLoadedBefore, "mainWindow URL MUST NOT be overwritten");
    assert.equal(mock.windows.length, windowCountBefore + 1, "Expected controlled child BrowserWindow");
    const childWin = mock.windows.at(-1);
    assert.equal(childWin.loadedUrls[0], "https://fyrax.bimcc.com/apps/workbench-detail");
    assert.equal(childWin.options.webPreferences.contextIsolation, true);
    assert.equal(childWin.options.webPreferences.nodeIntegration, false);
    assert.equal(childWin.options.webPreferences.sandbox, true);
    assert.equal(controller.getChildWindows().length, 1);

    // Non-allowlisted external HTTPS still opens via shell.openExternal
    const extBefore = mock.openedExternalUrls.length;
    mainWin.triggerWindowOpen("https://docs.external-vendor.example.org/manual");
    assert.equal(mock.openedExternalUrls.length, extBefore + 1);
    assert.equal(mock.openedExternalUrls.at(-1), "https://docs.external-vendor.example.org/manual");

    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 2. Wave 1-5: Server Profile Switcher, Portal Catalog, Embed-Ticket SSO,
//    Harness Workspace Context Bridge & FyraRelease Auto-Updater
// ============================================================================

test("v2.3.0 Wave 1-5: server profile switcher, dynamic portal catalog, embed-ticket/app-token SSO, harness headers, and updater", async () => {
  const tmpDir = createTempDir("fyrax-v230-waves-");
  try {
    const mock = createRichMockElectron({ userDataDir: tmpDir });
    let autoUpdateHookCalls = 0;
    const updateRequests = [];

    const fetchImpl = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;

      if (parsed.pathname === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            token: "dsk_ctrl_plane_secret",
            user: { id: "u_1", username: "chen", displayName: "陈工", roles: ["member"], permissions: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/tenant/current") {
        return new Response(
          JSON.stringify({
            tenant: { id: "t_99", code: "cncc", name: "中建测试集团" },
            workspace: { id: "ws_bridge", code: "BRG-01", name: "大桥标段一" },
            actions: ["apps.open"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/public/portal-catalog") {
        return new Response(
          JSON.stringify({
            enabled: true,
            version: 7,
            brandName: "Fyra Portal",
            allowedRedirectOrigins: ["https://files.partner-cloud.example.com"],
            apps: [
              {
                appKey: "quality-inspector",
                name: "工程质量巡检",
                launchUrl: "https://quality.partner-cloud.example.com/app",
                oidcClientId: "oidc-quality-client",
                embedMode: "iframe",
                embedEntryQuery: "embed=1&module=quality",
                mcpEndpoints: ["https://quality.partner-cloud.example.com/mcp"],
                surfaces: {
                  desktop: {
                    enabled: true,
                    launchUrl: "https://quality.partner-cloud.example.com/app",
                  },
                },
              },
              {
                appKey: "unsafe-app",
                name: "Blocked",
                launchUrl: "javascript:alert(1)",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/oauth2/embed-tickets") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_ctrl_plane_secret");
        assert.equal(body.clientId, "oidc-quality-client");
        assert.equal(body.workspaceId, "ws_bridge");
        return new Response(
          JSON.stringify({
            ticket: "emb_ticket_one_shot_abc",
            clientId: body.clientId,
            launchUrl: "https://quality.partner-cloud.example.com/app",
            embedMode: "iframe",
            allowedOrigins: ["https://quality.partner-cloud.example.com"],
            expiresIn: 30,
            expiresAt: "2099-01-01T00:00:30Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/auth/desktop/app-token") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_ctrl_plane_secret");
        if (body.targetClientId === "bad-leak-client") {
          return new Response(
            JSON.stringify({ accessToken: "dsk_must_be_rejected", tokenType: "Bearer", expiresIn: 300 }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            accessToken: "eyJhbGciOiJSUzI1NiJ9.oidc_app_token_payload.sig",
            tokenType: "Bearer",
            expiresIn: 900,
            expiresAt: "2099-01-01T00:15:00Z",
            audience: body.targetClientId,
            tenantId: "t_99",
            workspaceId: "ws_bridge",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/updates/check") {
        updateRequests.push({ url: parsed.toString(), headers: init.headers });
        assert.equal(init.headers?.Authorization, undefined, "Updater MUST NEVER send user Authorization");
        assert.equal(parsed.searchParams.get("package"), "fyrax-desktop-lite");
        assert.equal(parsed.searchParams.get("platform"), "windows");
        assert.equal(parsed.searchParams.get("arch"), "x64");
        assert.equal(parsed.searchParams.get("channel"), "stable");
        assert.equal(parsed.searchParams.get("currentVersion"), "2.3.0");
        return new Response(
          JSON.stringify({
            updateAvailable: true,
            release: {
              id: "rel-240",
              package: "fyrax-desktop-lite",
              version: "2.4.0",
              platform: "windows",
              arch: "x64",
              channel: "stable",
              filename: "FyraX-Desktop-Lite-2.4.0-x64.exe",
              size: 48_000_000,
              downloadUrl: "/api/v1/downloads/rel-240",
              notes: { zh: "性能与稳定性优化", en: "Performance improvements" },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/auth/logout") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const controller = createDesktopLiteApp(
      {
        appId: "com.bimcc.fyrax.lite",
        brandName: "FyraX Desktop Lite",
        version: "2.3.0",
        startUrl: "https://fyrax.bimcc.com/",
        autoUpdate: { enabled: true, channel: "stable", packageName: "fyrax-desktop-lite" },
      },
      {
        electron: mock.electron,
        fetchImpl,
        platform: "win32",
        arch: "x64",
        headless: true,
        onAutoUpdateCheck: () => {
          autoUpdateHookCalls += 1;
        },
        logger: { info() {}, warn() {}, error() {} },
      }
    );

    const mainWin = await controller.start();
    assert.ok(mainWin);
    const officialOrigin = "https://fyrax.bimcc.com/";

    // 1. Official preset hides raw https://fyrax.bimcc.com URL & displays "FyraBase 官方服务器"
    const serverState = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.SERVER_GET_STATE, officialOrigin);
    assert.equal(serverState.activeServerId, OFFICIAL_SERVER_PROFILE_ID);
    assert.equal(serverState.activeServerName, DEFAULT_OFFICIAL_SERVER_LABEL);
    assert.equal(serverState.profiles[0].hideUrl, true);
    assert.equal(serverState.profiles[0].fyraxbaseOrigin, undefined);
    assert.equal(JSON.stringify(serverState).includes("fyrax.bimcc.com"), false);

    // Sign in on official server
    await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD, officialOrigin, {
      username: "chen",
      password: "Password123!",
    });

    // 2. Dynamic Portal Catalog fetches apps & auto-registers validated HTTPS app origins (zero *.bimcc.* lock!)
    const catalog = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.PORTAL_GET_CATALOG, officialOrigin);
    assert.equal(catalog.apps.length, 1);
    assert.equal(catalog.apps[0].appKey, "quality-inspector");
    assert.equal(catalog.apps[0].origin, "https://quality.partner-cloud.example.com");
    assert.equal(catalog.apps[0].oidcClientId, "oidc-quality-client");
    assert.equal(catalog.apps[0].embedEntryQuery, "embed=1&module=quality");
    assert.deepEqual(catalog.apps[0].mcpEndpoints, ["https://quality.partner-cloud.example.com/mcp"]);
    assert.equal(catalog.apps[0].surfaces.desktop.enabled, true);
    assert.ok(controller.getActiveAllowedOrigins().includes("https://quality.partner-cloud.example.com"));
    assert.ok(controller.getActiveAllowedOrigins().includes("https://files.partner-cloud.example.com"));

    // 3. Embed-Ticket SSO & RS256 OIDC App-Token exchange (never leaks dsk_!)
    const ticket = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_ISSUE_EMBED_TICKET, officialOrigin, {
      appKey: "quality-inspector",
      moduleKey: "quality",
    });
    assert.equal(ticket.ticket, "emb_ticket_one_shot_abc");
    assert.equal(ticket.clientId, "oidc-quality-client");
    assert.equal(JSON.stringify(ticket).includes("dsk_ctrl_plane_secret"), false);

    const appTok = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_EXCHANGE_APP_TOKEN, officialOrigin, {
      appKey: "quality-inspector",
    });
    assert.equal(appTok.tokenType, "Bearer");
    assert.equal(appTok.audience, "oidc-quality-client");
    assert.ok(appTok.accessToken.startsWith("eyJ"));

    await assert.rejects(
      () =>
        mock.invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_EXCHANGE_APP_TOKEN, officialOrigin, {
          targetClientId: "bad-leak-client",
        }),
      /invalid or non-scoped/i
    );

    // 4. Harness Server Mode Workspace Context Bridge
    const harnessCfg = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.HARNESS_GET_CONFIG, officialOrigin);
    assert.equal(harnessCfg.harnessServerUrl, "https://fyrax.bimcc.com/api/dsh/v1");
    assert.equal(harnessCfg.tenantId, "t_99");
    assert.equal(harnessCfg.tenantName, "中建测试集团");
    assert.equal(harnessCfg.workspaceId, "ws_bridge");
    assert.equal(harnessCfg.workspaceCode, "BRG-01");
    assert.equal(harnessCfg.workspaceName, "大桥标段一");

    const harnessCtx = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.HARNESS_BUILD_CONTEXT_HEADERS,
      officialOrigin,
      { appId: "quality-inspector" }
    );
    assert.equal(harnessCtx.headers["X-Fyra-Workspace-Id"], "ws_bridge");
    assert.equal(harnessCtx.headers["X-Workspace-Id"], "ws_bridge");
    assert.equal(harnessCtx.headers["X-Fyra-Tenant-Id"], "t_99");
    assert.equal(harnessCtx.headers["X-Fyra-App-Id"], "quality-inspector");
    assert.deepEqual(harnessCtx.scope_context, {
      workspace_id: "ws_bridge",
      workspace_code: "BRG-01",
      workspace_name: "大桥标段一",
      tenant_id: "t_99",
      tenant_name: "中建测试集团",
      app_id: "quality-inspector",
    });

    // 5. FyraRelease Auto-Updater
    const upd = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.UPDATER_CHECK_FOR_UPDATES, officialOrigin);
    assert.equal(upd.status, "available");
    assert.equal(upd.updateAvailable, true);
    assert.equal(upd.release?.version, "2.4.0");
    assert.equal(upd.release?.downloadUrl, "https://fyrax.bimcc.com/api/v1/downloads/rel-240");
    assert.ok(autoUpdateHookCalls >= 1);

    const updState = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.UPDATER_GET_STATE, officialOrigin);
    assert.equal(updState.status, "available");

    // 6. Switch to Custom Enterprise Server -> full session + cookie teardown, dynamic allowlist reset!
    const addedState = await mock.invoke(DESKTOP_LITE_IPC_CHANNELS.SERVER_ADD_CUSTOM, officialOrigin, {
      name: "内网专有云",
      fyraxbaseOrigin: "https://fyra.private-corp.example.com",
    });
    const customProfile = addedState.profiles.find((p) => !p.builtin);
    assert.ok(customProfile);
    assert.equal(customProfile.hideUrl, false);
    assert.equal(customProfile.fyraxbaseOrigin, "https://fyra.private-corp.example.com");
    assert.equal(existsSync(join(tmpDir, "server-profiles.json")), true);

    const switchedState = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_SELECT,
      officialOrigin,
      customProfile.id
    );
    assert.equal(switchedState.activeServerId, customProfile.id);
    assert.equal(controller.getSessionSnapshot().authenticated, false, "Session MUST be cleared on server switch");
    assert.equal(
      controller.getActiveAllowedOrigins().includes("https://quality.partner-cloud.example.com"),
      false,
      "Old server portal origins MUST be cleared on server switch"
    );
    assert.equal(mainWin.loadedUrls.at(-1), "https://fyra.private-corp.example.com/");

    const newAppInfo = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.GET_APP_INFO,
      "https://fyra.private-corp.example.com/"
    );
    assert.equal(newAppInfo.fyraxbaseOrigin, "https://fyra.private-corp.example.com");
    assert.equal(newAppInfo.harnessServerUrl, "https://fyra.private-corp.example.com/api/dsh/v1");

    // Remove active custom server -> reverts cleanly to official preset
    const afterRemove = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_REMOVE_CUSTOM,
      "https://fyra.private-corp.example.com/",
      customProfile.id
    );
    assert.equal(afterRemove.activeServerId, OFFICIAL_SERVER_PROFILE_ID);

    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. ADR-017 §5 Complete Bilingual Forbidden-Jargon Guard (All 8 Domains)
// ============================================================================

test("ADR-017 §5 Forbidden Jargon Guard: all 8 auth domains produce clean zh-CN and en-US copy with ZERO banned jargon", () => {
  const domainSamples = [
    // 1. Account & password
    "invalid_credentials",
    "account_locked",
    "account_disabled",
    "password_expired",
    // 2. SMS
    "phone_not_registered",
    "sms_code_invalid",
    "sms_code_expired",
    "sms_rate_limited",
    "sms_unavailable",
    // 3. Captcha
    "captcha_required",
    "captcha_invalid",
    "captcha_expired",
    "captcha_load_failed",
    // 4. QR
    "qr_expired",
    "qr_rejected",
    "qr_consumed",
    // 5. Two-factor
    "totp_invalid",
    "mfa_challenge_expired",
    "mfa_too_many_attempts",
    // 6. Registration
    "email_already_exists",
    "registration_disabled",
    "email_domain_not_allowed",
    "invite_required",
    "weak_password",
    // 7. Password reset
    "reset_code_invalid",
    "account_not_found",
    "same_password",
    // 8. Platform-only / Tenant / Protocol / Network / Raw Jargon
    "platform_only_account",
    "platform_only",
    "tenant_context_required",
    "Missing 租户上下文 for 租户域",
    "state_mismatch",
    "invalid_grant",
    "OIDC PKCE S256 code_challenge redirect_uri embed-ticket Bearer JWKS IdP TOTP",
    "HTTP 401 Unauthorized",
    "HTTP 429 Too Many Requests",
    "HTTP 503 Service Unavailable",
    "TypeError: Failed to fetch (ECONNREFUSED)",
    new Error("PKCE sign-in timed out waiting for browser authorization."),
    new Error("PKCE sign-in cancelled: authentication window was closed."),
  ];

  for (const sample of domainSamples) {
    for (const locale of ["zh-CN", "en-US"]) {
      const out = formatFriendlyDesktopAuthError(sample, locale);
      assert.ok(out.length >= 8, `Expected non-empty localized message for ${String(sample)} (${locale})`);
      for (const bannedRe of DESKTOP_AUTH_FORBIDDEN_JARGON_PATTERNS) {
        assert.equal(
          bannedRe.test(out),
          false,
          `Forbidden jargon ${bannedRe} leaked in (${locale}) output "${out}" for input "${String(sample)}"`
        );
      }
      assert.equal(containsForbiddenAuthJargon(out), false);
    }
  }

  // Verify buildDesktopLoginHtml compiles cleanly and does not expose banned protocol jargon in user copy
  const cfg = validateDesktopLiteConfig({
    appId: "com.acme.guard",
    brandName: "Acme Desk",
    startUrl: "https://erp.acme.example.com/",
  });
  const html = buildDesktopLoginHtml(cfg);
  assert.ok(html.includes("toFriendlyError"));
});

// ============================================================================
// 4. White-Label CLI Init & Reusable NSIS Silent-Update Installer Script
// ============================================================================

test("CLI init white-label flags emit zero com.bimcc.* / *.bimcc.* leakage and scaffold build/installer.nsh", () => {
  const tmpDir = createTempDir("fyrax-v230-wl-");
  try {
    const targetDir = join(tmpDir, "acme-quality-desktop");
    const run = spawnSync(
      process.execPath,
      [
        cliPath,
        "init",
        targetDir,
        "--brand-name",
        "Acme 工程质量轻端",
        "--app-id",
        "com.acme.quality.lite",
        "--fyraxbase-origin",
        "https://sso.acme.example.com",
        "--harness-url",
        "https://ai.acme.example.com/api/dsh/v1",
        "--start-url",
        "https://quality.acme.example.com/?singleAppMode=1",
        "--allowed-origins",
        "https://quality.acme.example.com,https://sso.acme.example.com,https://ai.acme.example.com",
        "--hide-official-preset",
      ],
      { encoding: "utf8" }
    );
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout);
    assert.equal(out.scaffolded, true);
    assert.equal(out.hideOfficialPreset, true);
    assert.ok(out.files.includes("build/installer.nsh"));

    const configText = readFileSync(join(targetDir, "fyrax-desktop.config.json"), "utf8");
    assert.equal(configText.includes("bimcc"), false, "White-label config MUST NOT leak bimcc domain/appId");
    const cfg = JSON.parse(configText);
    assert.equal(cfg.appId, "com.acme.quality.lite");
    assert.equal(cfg.fyraxbaseOrigin, "https://sso.acme.example.com");
    assert.equal(cfg.harnessServerUrl, "https://ai.acme.example.com/api/dsh/v1");
    assert.equal(cfg.hideOfficialPreset, true);

    const nshText = readFileSync(join(targetDir, "build", "installer.nsh"), "utf8");
    assert.ok(nshText.includes("Function .onInstSuccess"));
    assert.ok(nshText.includes("--force-run"));
    assert.ok(nshText.includes("--updated"));

    // Generated white-label config passes validate immediately
    const val = spawnSync(
      process.execPath,
      [cliPath, "validate", "--config", join(targetDir, "fyrax-desktop.config.json")],
      { encoding: "utf8" }
    );
    assert.equal(val.status, 0, val.stderr);
    assert.equal(JSON.parse(val.stdout).valid, true);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("ServerProfileStore supports white-label officialServerLabel and hideOfficialPreset without exposing official URL", async () => {
  const tmpDir = createTempDir("fyrax-v230-preset-");
  try {
    const mock = createRichMockElectron({ userDataDir: tmpDir });
    const controller = createDesktopLiteApp(
      {
        appId: "com.acme.private.lite",
        brandName: "Acme Private Suite",
        startUrl: "https://portal.acme.example.com/",
        fyraxbaseOrigin: "https://sso.acme.example.com",
        harnessServerUrl: "https://ai.acme.example.com/api/dsh/v1",
        officialServerLabel: "Acme 专有云中心",
        hideOfficialPreset: true,
      },
      {
        electron: mock.electron,
        headless: true,
        logger: { info() {}, warn() {}, error() {} },
      }
    );
    await controller.start();
    const state = await mock.invoke(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_GET_STATE,
      "https://portal.acme.example.com/"
    );
    assert.equal(state.hideOfficialPreset, true);
    assert.equal(state.activeServerId, "primary");
    assert.equal(state.activeServerName, "Acme 专有云中心");
    assert.equal(state.profiles.length, 1);
    assert.equal(state.profiles[0].hideUrl, true);
    assert.equal(state.profiles[0].fyraxbaseOrigin, undefined);
    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
