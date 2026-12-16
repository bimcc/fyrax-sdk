import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import {
  DEFAULT_DEEP_LINK_SCHEME,
  DEFAULT_FYRAXBASE_ORIGIN,
  DEFAULT_HARNESS_SERVER_URL,
  DESKTOP_LITE_BRIDGE_SCHEMA_VERSION,
  DESKTOP_LITE_CONFIG_SCHEMA_VERSION,
  DESKTOP_LITE_IPC_CHANNELS,
  DesktopLiteConfigError,
  STORED_DESKTOP_SESSION_SCHEMA_VERSION,
  SecureSessionStore,
  buildOfflineRecoveryHtml,
  createDesktopLiteApp,
  createPkceChallengePair,
  isOriginAllowed,
  isSafeExternalUrl,
  loadConfigFromFile,
  toPublicSessionSnapshot,
  validateDesktopLiteConfig,
} from "../dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const cliPath = resolve(repoRoot, "bin", "fyrax-desktop-lite.mjs");
const exampleConfigPath = resolve(
  repoRoot,
  "examples",
  "erp-lite-demo",
  "fyrax-desktop.config.json"
);

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function createMockSafeStorage(available = true) {
  const key = 0x5a;
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText) => {
      const raw = Buffer.from(plainText, "utf8");
      const out = Buffer.alloc(raw.length + 4);
      out.write("ENC1", 0, "ascii");
      for (let i = 0; i < raw.length; i += 1) {
        out[i + 4] = raw[i] ^ key;
      }
      return out;
    },
    decryptString: (encrypted) => {
      if (encrypted.length < 4 || encrypted.subarray(0, 4).toString("ascii") !== "ENC1") {
        throw new Error("Invalid ciphertext header");
      }
      const out = Buffer.alloc(encrypted.length - 4);
      for (let i = 0; i < out.length; i += 1) {
        out[i] = encrypted[i + 4] ^ key;
      }
      return out.toString("utf8");
    },
  };
}

function createMockElectron({
  singleInstanceLock = true,
  encryptionAvailable = true,
  userDataDir,
} = {}) {
  const appListeners = new Map();
  const ipcHandlers = new Map();
  const openedExternalUrls = [];
  const notifications = [];
  const windows = [];
  let quitCalled = false;
  let registeredProtocol = null;
  let appName = null;
  let appUserModelId = null;

  class MockBrowserWindow {
    constructor(options) {
      this.options = options;
      this.loadedUrls = [];
      this.sentMessages = [];
      this.title = options.title || "";
      this._maximized = false;
      this._minimized = false;
      this._closed = false;
      this._destroyed = false;
      this._windowListeners = new Map();
      this._wcListeners = new Map();
      this._windowOpenHandler = null;
      this._currentUrl = "";

      this.webContents = {
        setWindowOpenHandler: (fn) => {
          this._windowOpenHandler = fn;
        },
        on: (event, listener) => {
          const list = this._wcListeners.get(event) ?? [];
          list.push(listener);
          this._wcListeners.set(event, list);
        },
        send: (channel, ...args) => {
          this.sentMessages.push({ channel, args });
        },
        getURL: () => this._currentUrl,
        isDestroyed: () => this._destroyed,
      };
      windows.push(this);
    }

    static getAllWindows() {
      return windows.filter((w) => !w._destroyed);
    }

    loadURL(url) {
      this._currentUrl = url;
      this.loadedUrls.push(url);
      return Promise.resolve();
    }

    isMinimized() {
      return this._minimized;
    }
    restore() {
      this._minimized = false;
    }
    show() {}
    focus() {}
    minimize() {
      this._minimized = true;
    }
    isMaximized() {
      return this._maximized;
    }
    maximize() {
      this._maximized = true;
    }
    unmaximize() {
      this._maximized = false;
    }
    close() {
      this._closed = true;
      this._destroyed = true;
      for (const fn of this._windowListeners.get("closed") ?? []) {
        fn();
      }
    }
    setTitle(title) {
      this.title = title;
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

  class MockNotification {
    constructor(opts) {
      this.opts = opts;
    }
    static isSupported() {
      return true;
    }
    show() {
      notifications.push(this.opts);
    }
  }

  const electron = {
    app: {
      requestSingleInstanceLock: () => singleInstanceLock,
      setAsDefaultProtocolClient: (scheme) => {
        registeredProtocol = scheme;
        return true;
      },
      whenReady: () => Promise.resolve(),
      getPath: () => userDataDir,
      quit: () => {
        quitCalled = true;
      },
      setName: (name) => {
        appName = name;
      },
      setAppUserModelId: (id) => {
        appUserModelId = id;
      },
      on: (event, listener) => {
        const list = appListeners.get(event) ?? [];
        list.push(listener);
        appListeners.set(event, list);
      },
    },
    BrowserWindow: MockBrowserWindow,
    ipcMain: {
      handle: (channel, listener) => {
        ipcHandlers.set(channel, listener);
      },
      removeHandler: (channel) => {
        ipcHandlers.delete(channel);
      },
    },
    shell: {
      openExternal: async (url) => {
        openedExternalUrls.push(url);
      },
    },
    dialog: {
      showOpenDialog: async (_win, opts) => ({
        canceled: false,
        filePaths: ["/tmp/spec-sheet.pdf"],
        receivedOptions: opts,
      }),
    },
    safeStorage: createMockSafeStorage(encryptionAvailable),
    Notification: MockNotification,
  };

  return {
    electron,
    state: {
      appListeners,
      ipcHandlers,
      openedExternalUrls,
      notifications,
      windows,
      get quitCalled() {
        return quitCalled;
      },
      get registeredProtocol() {
        return registeredProtocol;
      },
      get appName() {
        return appName;
      },
      get appUserModelId() {
        return appUserModelId;
      },
    },
    async invokeIpc(channel, senderUrl, ...args) {
      const handler = ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler for ${channel}`);
      return handler({ senderFrame: { url: senderUrl } }, ...args);
    },
  };
}

// ============================================================================
// 1. Config Validation & Security Tests
// ============================================================================

test("validateDesktopLiteConfig applies canonical defaults and auto-populates allowedOrigins", () => {
  const cfg = validateDesktopLiteConfig({
    appId: "com.bimcc.erp.lite",
    brandName: "ERP Lite",
    startUrl: "https://erp.example.com/app",
  });

  assert.equal(cfg.schemaVersion, DESKTOP_LITE_CONFIG_SCHEMA_VERSION);
  assert.equal(DEFAULT_FYRAXBASE_ORIGIN, "https://fyrax.bimcc.com");
  assert.equal(DEFAULT_HARNESS_SERVER_URL, "https://fyrax.bimcc.com/api/dsh/v1");
  assert.equal(cfg.fyraxbaseOrigin, DEFAULT_FYRAXBASE_ORIGIN);
  assert.equal(cfg.harnessServerUrl, DEFAULT_HARNESS_SERVER_URL);
  assert.equal(cfg.deepLinkScheme, DEFAULT_DEEP_LINK_SCHEME);
  assert.equal(cfg.authWindowMode, "system-browser");
  assert.equal(cfg.singleInstance, true);
  assert.equal(cfg.tray, true);
  assert.deepEqual(cfg.window, {
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    titleBarStyle: "default",
  });
  assert.deepEqual(cfg.features, {
    chat: true,
    filebox: true,
    aiSidecar: true,
    singleAppMode: false,
  });
  assert.ok(cfg.allowedOrigins.includes("https://erp.example.com"));
  assert.ok(cfg.allowedOrigins.includes(DEFAULT_FYRAXBASE_ORIGIN));
  assert.ok(cfg.allowedOrigins.includes("https://fyrax.bimcc.com"));
});

test("validateDesktopLiteConfig permits loopback HTTP startUrl for local development", () => {
  const cfg1 = validateDesktopLiteConfig({
    appId: "com.bimcc.dev",
    brandName: "Dev Shell",
    startUrl: "http://127.0.0.1:5174/?singleAppMode=1",
  });
  assert.equal(cfg1.startUrl, "http://127.0.0.1:5174/?singleAppMode=1");
  assert.ok(cfg1.allowedOrigins.includes("http://127.0.0.1:5174"));

  const cfg2 = validateDesktopLiteConfig({
    appId: "com.bimcc.dev2",
    brandName: "Dev Shell 2",
    startUrl: "http://localhost:3000/dashboard",
  });
  assert.ok(cfg2.allowedOrigins.includes("http://localhost:3000"));
});

test("validateDesktopLiteConfig rejects missing fields, unsafe URL schemes, credentials, and bad schemes", () => {
  assert.throws(
    () => validateDesktopLiteConfig({ brandName: "Missing AppId", startUrl: "https://a.com" }),
    (err) => err instanceof DesktopLiteConfigError && err.code === "INVALID_APP_ID"
  );

  assert.throws(
    () => validateDesktopLiteConfig({ appId: "com.a.b", brandName: "   ", startUrl: "https://a.com" }),
    (err) => err instanceof DesktopLiteConfigError && err.code === "INVALID_BRAND_NAME"
  );

  const dangerousStartUrls = [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///C:/Windows/System32/calc.exe",
    "vbscript:msgbox(1)",
    "http://unencrypted.example.com/app",
    "http://127.0.0.1.evil.com:5174/",
    "https://user:secret@erp.example.com/",
    "https://erp.example.com/\r\nX-Injected: 1",
  ];
  for (const badUrl of dangerousStartUrls) {
    assert.throws(
      () =>
        validateDesktopLiteConfig({
          appId: "com.bimcc.bad",
          brandName: "Bad URL Test",
          startUrl: badUrl,
        }),
      DesktopLiteConfigError,
      `Expected startUrl "${badUrl}" to be rejected`
    );
  }

  const badSchemes = ["javascript", "file", "data", "http", "https", "vbscript", "cmd", "bad:scheme", "1invalid"];
  for (const scheme of badSchemes) {
    assert.throws(
      () =>
        validateDesktopLiteConfig({
          appId: "com.bimcc.scheme",
          brandName: "Bad Scheme Test",
          startUrl: "https://erp.example.com",
          deepLinkScheme: scheme,
        }),
      DesktopLiteConfigError,
      `Expected deepLinkScheme "${scheme}" to be rejected`
    );
  }

  assert.throws(
    () =>
      validateDesktopLiteConfig({
        appId: "com.bimcc.win",
        brandName: "Bad Window",
        startUrl: "https://erp.example.com",
        window: { width: 800, minWidth: 1000 },
      }),
    (err) => err instanceof DesktopLiteConfigError && err.code === "INVALID_DIMENSION"
  );

  // authWindowMode validation (additive schema field)
  const embeddedCfg = validateDesktopLiteConfig({
    appId: "com.bimcc.intranet",
    brandName: "Intranet Shell",
    startUrl: "https://erp.example.com",
    authWindowMode: "embedded-window",
  });
  assert.equal(embeddedCfg.authWindowMode, "embedded-window");

  assert.throws(
    () =>
      validateDesktopLiteConfig({
        appId: "com.bimcc.intranet",
        brandName: "Intranet Shell",
        startUrl: "https://erp.example.com",
        authWindowMode: "popup",
      }),
    (err) => err instanceof DesktopLiteConfigError && err.code === "INVALID_AUTH_WINDOW_MODE"
  );
});

test("validateDesktopLiteConfig and loadConfigFromFile reject prototype pollution attacks", () => {
  const pollutedJson =
    '{"appId":"com.bimcc.safe","brandName":"Safe","startUrl":"https://erp.example.com","__proto__":{"polluted":true}}';
  const parsed = JSON.parse(pollutedJson);

  assert.throws(
    () => validateDesktopLiteConfig(parsed),
    (err) => err instanceof DesktopLiteConfigError && err.code === "PROTOTYPE_POLLUTION_REJECTED"
  );

  const nestedPolluted = JSON.parse(
    '{"appId":"com.bimcc.safe","brandName":"Safe","startUrl":"https://erp.example.com","features":{"constructor":{"prototype":{"p":1}}}}'
  );
  assert.throws(
    () => validateDesktopLiteConfig(nestedPolluted),
    (err) => err instanceof DesktopLiteConfigError && err.code === "PROTOTYPE_POLLUTION_REJECTED"
  );

  const tmpDir = createTempDir("fyrax-proto-");
  try {
    const file = join(tmpDir, "polluted.json");
    writeFileSync(file, pollutedJson, "utf8");
    assert.throws(
      () => loadConfigFromFile(file),
      (err) => err instanceof DesktopLiteConfigError && err.code === "PROTOTYPE_POLLUTION_REJECTED"
    );
    assert.equal({}.polluted, undefined);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 2. isOriginAllowed & isSafeExternalUrl Tests
// ============================================================================

test("isOriginAllowed enforces exact origins, loopback ports, and scoped HTTPS wildcards", () => {
  const cfg = validateDesktopLiteConfig({
    appId: "com.bimcc.nebula",
    brandName: "Nebula",
    startUrl: "http://127.0.0.1:5174/?app=nebula",
    allowedOrigins: ["https://*.bimcc.*", "https://partner.example.com:8443"],
  });

  assert.equal(isOriginAllowed("http://127.0.0.1:5174/workspace", cfg), true);
  assert.equal(isOriginAllowed("http://127.0.0.1:5175/workspace", cfg), false);
  assert.equal(isOriginAllowed("https://fyrax.bimcc.com/api/v1/auth/me", cfg), true);
  assert.equal(isOriginAllowed("https://erp.bimcc.com/orders", cfg), true);
  assert.equal(isOriginAllowed("https://sub.erp.bimcc.cn:9443/orders", cfg), true);
  assert.equal(isOriginAllowed("https://partner.example.com:8443/sso", cfg), true);
  assert.equal(isOriginAllowed("https://partner.example.com/sso", cfg), false);

  // Spoof & scheme downgrade attacks must fail closed.
  assert.equal(isOriginAllowed("http://erp.bimcc.com/orders", cfg), false);
  assert.equal(isOriginAllowed("https://bimcc.evil.com/", cfg), false);
  assert.equal(isOriginAllowed("https://erp.bimcc.evil.com/", cfg), false);
  assert.equal(isOriginAllowed("https://user:pass@erp.bimcc.com/", cfg), false);
  assert.equal(isOriginAllowed("javascript:alert(1)", cfg), false);
  assert.equal(isOriginAllowed("file:///etc/passwd", cfg), false);
  assert.equal(isOriginAllowed("data:text/html,<h1>hi</h1>", cfg), false);
});

test("isSafeExternalUrl allows only https:// and loopback http:// without credentials", () => {
  assert.equal(isSafeExternalUrl("https://docs.bimcc.com/guide?ref=1"), true);
  assert.equal(isSafeExternalUrl("http://127.0.0.1:8080/callback"), true);
  assert.equal(isSafeExternalUrl("http://localhost:5174/desktop-auth"), true);
  assert.equal(isSafeExternalUrl("http://[::1]:4321/cb"), true);

  assert.equal(isSafeExternalUrl("http://example.com"), false);
  assert.equal(isSafeExternalUrl("https://user:pass@docs.bimcc.com"), false);
  assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
  assert.equal(isSafeExternalUrl("file:///C:/Windows/win.ini"), false);
  assert.equal(isSafeExternalUrl("data:text/html,<script>1</script>"), false);
  assert.equal(isSafeExternalUrl("vbscript:msgbox(1)"), false);
  assert.equal(isSafeExternalUrl("blob:https://docs.bimcc.com/123"), false);
  assert.equal(isSafeExternalUrl("about:blank"), false);
  assert.equal(isSafeExternalUrl("https://docs.bimcc.com/\\evil"), false);
});

// ============================================================================
// 3. SecureSessionStore Tests
// ============================================================================

test("SecureSessionStore persists OS-encrypted sessions without plaintext tokens and sanitizes snapshots", () => {
  const tmpDir = createTempDir("fyrax-session-");
  try {
    const filePath = join(tmpDir, "session.enc.json");
    const safeStorage = createMockSafeStorage(true);
    const store = new SecureSessionStore({ filePath, safeStorage });

    assert.equal(store.isEncryptedPersistenceAvailable(), true);
    assert.equal(store.getStorageMode(), "os-encrypted");

    const secretSession = {
      schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
      authenticated: true,
      authMethod: "pkce",
      accessToken: "dsk_live_super_secret_token_99999",
      refreshToken: "rft_live_super_secret_refresh_88888",
      cookieHeader: "fyraxbase_session=top_secret_cookie_77777",
      sessionId: "sess_abc123",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      tenantId: "tenant_01",
      tenantCode: "bimcc",
      workspaceId: "ws_01",
      user: {
        id: "42",
        username: "alice",
        displayName: "Alice Wang",
        email: "alice@bimcc.com",
        tenantId: "tenant_01",
        roles: ["tenant_admin"],
        permissions: ["apps:read"],
      },
      updatedAt: new Date().toISOString(),
    };

    store.saveSession(secretSession);
    assert.equal(existsSync(filePath), true);

    const diskContent = readFileSync(filePath, "utf8");
    const envelope = JSON.parse(diskContent);
    assert.equal(envelope.version, 1);
    assert.equal(envelope.alg, "electron-safeStorage");
    assert.equal(diskContent.includes("dsk_live_super_secret_token_99999"), false);
    assert.equal(diskContent.includes("rft_live_super_secret_refresh_88888"), false);
    assert.equal(diskContent.includes("top_secret_cookie_77777"), false);

    // Reload from a fresh store instance backed by the same OS safeStorage.
    const reloadedStore = new SecureSessionStore({ filePath, safeStorage });
    const loaded = reloadedStore.loadSession();
    assert.ok(loaded);
    assert.equal(loaded.accessToken, "dsk_live_super_secret_token_99999");
    assert.equal(loaded.user.username, "alice");

    // Public snapshot must NEVER contain raw tokens or cookies.
    const snapshot = toPublicSessionSnapshot(loaded, "os-encrypted");
    assert.equal(snapshot.authenticated, true);
    assert.equal(snapshot.user?.username, "alice");
    assert.equal(snapshot.sessionId, "sess_abc123");
    assert.equal(snapshot.storageMode, "os-encrypted");
    const serialized = JSON.stringify(snapshot);
    assert.equal(serialized.includes("dsk_live_super_secret_token_99999"), false);
    assert.equal(serialized.includes("rft_live_super_secret_refresh_88888"), false);
    assert.equal(serialized.includes("top_secret_cookie_77777"), false);
    assert.equal("accessToken" in snapshot, false);
    assert.equal("refreshToken" in snapshot, false);
    assert.equal("cookieHeader" in snapshot, false);

    // Clearing removes disk ciphertext as well.
    reloadedStore.clearSession();
    assert.equal(existsSync(filePath), false);
    assert.equal(reloadedStore.loadSession(), null);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("SecureSessionStore fails closed to memory-only when OS encryption is unavailable", () => {
  const tmpDir = createTempDir("fyrax-memonly-");
  try {
    const filePath = join(tmpDir, "must-not-exist.enc.json");
    const store = new SecureSessionStore({
      filePath,
      safeStorage: createMockSafeStorage(false),
    });

    assert.equal(store.isEncryptedPersistenceAvailable(), false);
    assert.equal(store.getStorageMode(), "memory-only");

    store.saveSession({
      schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
      authenticated: true,
      authMethod: "password",
      accessToken: "secret_never_on_disk",
      user: {
        id: "7",
        username: "bob",
        displayName: "Bob",
        roles: [],
        permissions: [],
      },
      updatedAt: new Date().toISOString(),
    });

    // Fail-closed: disk file MUST NOT exist.
    assert.equal(existsSync(filePath), false);
    assert.equal(store.loadSession()?.user.username, "bob");

    // Fresh store instance has no persisted plaintext session.
    const fresh = new SecureSessionStore({
      filePath,
      safeStorage: createMockSafeStorage(false),
    });
    assert.equal(fresh.loadSession(), null);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("SecureSessionStore handles corrupt ciphertext and expired sessions fail-closed", () => {
  const tmpDir = createTempDir("fyrax-corrupt-");
  try {
    const filePath = join(tmpDir, "session.enc.json");
    const safeStorage = createMockSafeStorage(true);

    // Corrupt ciphertext envelope must fail closed without throwing.
    writeFileSync(
      filePath,
      JSON.stringify({ version: 1, alg: "electron-safeStorage", payload: "bm90LXZhbGlk" }),
      "utf8"
    );
    const store1 = new SecureSessionStore({ filePath, safeStorage });
    assert.equal(store1.loadSession(), null);

    // Expired session auto-clears from memory and disk.
    const fixedNow = new Date("2026-12-07T12:00:00.000Z");
    const store2 = new SecureSessionStore({ filePath, safeStorage, now: () => fixedNow });
    store2.saveSession({
      schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
      authenticated: true,
      authMethod: "pkce",
      accessToken: "expired_secret_token",
      expiresAt: "2026-12-07T11:59:59.000Z",
      user: {
        id: "9",
        username: "expired_user",
        displayName: "Expired",
        roles: [],
        permissions: [],
      },
      updatedAt: "2026-12-07T11:00:00.000Z",
    });
    assert.equal(existsSync(filePath), true);
    assert.equal(store2.loadSession(), null);
    assert.equal(existsSync(filePath), false);
    assert.equal(store2.toPublicSessionSnapshot().authenticated, false);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 4. Main Process App, Navigation Isolation, Auth IPC, Offline UI & Preload
// ============================================================================

test("createDesktopLiteApp enforces single-instance lock, hardened BrowserWindow, origin guards, and auth IPC", async () => {
  const tmpDir = createTempDir("fyrax-main-");
  try {
    // 4a. Single-instance lock denied -> quits immediately
    const deniedMock = createMockElectron({ singleInstanceLock: false, userDataDir: tmpDir });
    const deniedApp = createDesktopLiteApp(
      {
        appId: "com.bimcc.lock",
        brandName: "Lock Test",
        startUrl: "https://erp.bimcc.com/app",
      },
      { electron: deniedMock.electron, headless: true }
    );
    const deniedWin = await deniedApp.start();
    assert.equal(deniedWin, null);
    assert.equal(deniedMock.state.quitCalled, true);

    // 4b. Full running shell with mock FyraBase HTTP endpoints
    const fetchCalls = [];
    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      fetchCalls.push({ method: init.method || "GET", pathname: parsed.pathname, body, headers: init.headers });

      if (parsed.pathname === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            token: "tok_password_secret_123",
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            user: {
              id: 101,
              username: body.username,
              displayName: "Zhang San",
              tenantId: "t_1",
              tenantCode: "bimcc",
              roles: ["member"],
              permissions: ["project:read"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (parsed.pathname === "/api/v1/auth/sms/send") {
        return new Response(
          JSON.stringify({ status: "accepted", expiresInSeconds: 300, cooldownSeconds: 60 }),
          { status: 202, headers: { "Content-Type": "application/json" } }
        );
      }
      if (parsed.pathname === "/api/v1/auth/sms/login") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            token: "tok_sms_secret_456",
            user: {
              id: 102,
              username: "sms_user",
              displayName: "Li Si",
              phone: body.phone,
              roles: ["member"],
              permissions: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (parsed.pathname === "/api/v1/auth/desktop/token") {
        return new Response(
          JSON.stringify({
            accessToken: "dsk_pkce_secret_789",
            tokenType: "Bearer",
            session: {
              sessionId: "dsk_sess_99",
              clientId: body.clientId,
              deviceName: "Test PC",
              subjectId: "103",
              tenantId: "t_1",
              username: "pkce_user",
              roles: ["tenant_admin"],
              permissions: ["*"],
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (parsed.pathname.includes(":revoke") || parsed.pathname === "/api/v1/auth/logout") {
        return new Response(JSON.stringify({ revoked: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const mock = createMockElectron({
      singleInstanceLock: true,
      encryptionAvailable: true,
      userDataDir: tmpDir,
    });
    const sessionFilePath = join(tmpDir, "main-session.enc.json");
    const deepLinks = [];
    const controller = createDesktopLiteApp(
      {
        appId: "com.bimcc.nebula.erp.lite",
        brandName: "星云项目管理系统 <Lite>",
        productSubtitle: "企业工程协同",
        startUrl: "https://fyrax.bimcc.com/?app=nebula-erp&singleAppMode=1",
        allowedOrigins: ["https://*.bimcc.*"],
        deepLinkScheme: "nebula-erp",
      },
      {
        electron: mock.electron,
        fetchImpl: mockFetch,
        sessionFilePath,
        headless: true,
        onDeepLink: (url) => deepLinks.push(url),
      }
    );

    const win = await controller.start();
    assert.ok(win);
    assert.equal(mock.state.registeredProtocol, "nebula-erp");
    assert.equal(win.options.webPreferences.contextIsolation, true);
    assert.equal(win.options.webPreferences.nodeIntegration, false);
    assert.equal(win.options.webPreferences.sandbox, true);
    assert.equal(win.options.webPreferences.webSecurity, true);
    assert.equal(win.options.webPreferences.webviewTag, false);
    assert.equal(win.options.webPreferences.allowRunningInsecureContent, false);

    // Navigation & window open enforcement
    let prevented = false;
    win.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "https://sub.bimcc.com/projects"
    );
    assert.equal(prevented, false);

    prevented = false;
    win.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "https://external-docs.example.org/help"
    );
    assert.equal(prevented, true);
    assert.ok(mock.state.openedExternalUrls.includes("https://external-docs.example.org/help"));

    prevented = false;
    const prevExternalCount = mock.state.openedExternalUrls.length;
    win.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "javascript:alert(1)"
    );
    assert.equal(prevented, true);
    assert.equal(mock.state.openedExternalUrls.length, prevExternalCount);

    assert.deepEqual(win.triggerWindowOpen("file:///C:/Windows/win.ini"), { action: "deny" });
    assert.equal(mock.state.openedExternalUrls.length, prevExternalCount);

    // IPC sender-origin guard MUST block untrusted origins and data: pages
    const trustedOrigin = "https://fyrax.bimcc.com/?app=nebula-erp";
    await assert.rejects(
      () => mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.GET_APP_INFO, "https://evil.example.com/"),
      /not allowlisted/i
    );
    await assert.rejects(
      () =>
        mock.invokeIpc(
          DESKTOP_LITE_IPC_CHANNELS.AUTH_GET_SESSION,
          "data:text/html,<h1>offline</h1>"
        ),
      /not allowlisted/i
    );

    // Authorized getAppInfo
    const appInfo = await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.GET_APP_INFO, trustedOrigin);
    assert.equal(appInfo.schemaVersion, DESKTOP_LITE_BRIDGE_SCHEMA_VERSION);
    assert.equal(appInfo.mode, "lite");
    assert.equal(appInfo.appId, "com.bimcc.nebula.erp.lite");
    assert.equal(appInfo.authWindowMode, "system-browser");

    // Authorized password sign-in -> encrypted on disk, zero token in snapshot or broadcast
    const pwdSnap = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD,
      trustedOrigin,
      { username: "zhangsan", password: "Password123!" }
    );
    assert.equal(pwdSnap.authenticated, true);
    assert.equal(pwdSnap.authMethod, "password");
    assert.equal(pwdSnap.user?.username, "zhangsan");
    assert.equal(JSON.stringify(pwdSnap).includes("tok_password_secret_123"), false);
    assert.equal(
      readFileSync(sessionFilePath, "utf8").includes("tok_password_secret_123"),
      false
    );
    const lastBroadcast = win.sentMessages.at(-1);
    assert.equal(lastBroadcast.channel, DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED);
    assert.equal(JSON.stringify(lastBroadcast.args).includes("tok_password_secret_123"), false);

    // Authorized SMS code & SMS sign-in
    const smsRes = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SEND_SMS_CODE,
      trustedOrigin,
      { phone: "+8613800138000" }
    );
    assert.equal(smsRes.status, "accepted");
    const smsSnap = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_SMS,
      trustedOrigin,
      { phone: "+8613800138000", code: "123456" }
    );
    assert.equal(smsSnap.authenticated, true);
    assert.equal(smsSnap.authMethod, "sms");
    assert.equal(JSON.stringify(smsSnap).includes("tok_sms_secret_456"), false);

    // Authorized PKCE loopback flow end-to-end
    const externalBeforePkce = mock.state.openedExternalUrls.length;
    const pkcePromise = mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE,
      trustedOrigin,
      { clientId: "nebula-desktop", timeoutMs: 10_000 }
    );
    // Wait briefly for loopback server + openExternal
    await new Promise((r) => setTimeout(r, 80));
    const authorizeUrlStr = mock.state.openedExternalUrls[externalBeforePkce];
    assert.ok(authorizeUrlStr, "Expected PKCE authorize URL to be opened in external browser");
    const authorizeUrl = new URL(authorizeUrlStr);
    assert.equal(authorizeUrl.origin, DEFAULT_FYRAXBASE_ORIGIN);
    assert.equal(authorizeUrl.pathname, "/desktop-auth");
    assert.equal(authorizeUrl.searchParams.get("code_challenge_method"), "S256");
    assert.ok((authorizeUrl.searchParams.get("code_challenge") || "").length >= 43);
    const redirectUri = authorizeUrl.searchParams.get("redirect_uri");
    const state = authorizeUrl.searchParams.get("state");
    assert.ok(redirectUri.startsWith("http://127.0.0.1:"));

    // Simulate browser completing callback against the ephemeral loopback server
    const cbRes = await fetch(`${redirectUri}?code=pkce_auth_code_1&state=${encodeURIComponent(state)}`);
    assert.equal(cbRes.status, 200);
    const pkceSnap = await pkcePromise;
    assert.equal(pkceSnap.authenticated, true);
    assert.equal(pkceSnap.authMethod, "pkce");
    assert.equal(pkceSnap.sessionId, "dsk_sess_99");
    assert.equal(pkceSnap.user?.username, "pkce_user");
    assert.equal(JSON.stringify(pkceSnap).includes("dsk_pkce_secret_789"), false);

    // Sign out revokes PKCE session & removes disk file
    const signedOutSnap = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      trustedOrigin
    );
    assert.equal(signedOutSnap.authenticated, false);
    assert.equal(existsSync(sessionFilePath), false);
    assert.ok(
      fetchCalls.some((c) => c.pathname === "/api/v1/auth/desktop/sessions/dsk_sess_99:revoke")
    );

    // Shell IPC guards
    await assert.rejects(
      () =>
        mock.invokeIpc(
          DESKTOP_LITE_IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
          trustedOrigin,
          "javascript:alert(1)"
        ),
      /unsafe external URL/i
    );
    const openedRes = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
      trustedOrigin,
      "https://fyrax.bimcc.com/docs"
    );
    assert.deepEqual(openedRes, { opened: true });

    const notifyRes = await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.SHELL_NOTIFY, trustedOrigin, {
      title: "任务提醒",
      body: "审批已通过",
    });
    assert.deepEqual(notifyRes, { shown: true });
    assert.equal(mock.state.notifications.length, 1);

    const pickRes = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.SHELL_PICK_FILES,
      trustedOrigin,
      { multiSelections: true, filters: [{ name: "PDF", extensions: [".pdf", "bad/ext"] }] }
    );
    assert.equal(pickRes.canceled, false);
    assert.deepEqual(pickRes.filePaths, ["/tmp/spec-sheet.pdf"]);

    // Window IPC
    await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.WINDOW_SET_TITLE, trustedOrigin, "星云工作台");
    assert.equal(win.title, "星云工作台");
    assert.deepEqual(
      await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, trustedOrigin),
      { maximized: true }
    );
    assert.deepEqual(
      await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, trustedOrigin),
      { maximized: false }
    );

    // Deep-link handling
    assert.equal(await controller.handleDeepLink("nebula-erp://project/42"), true);
    assert.equal(await controller.handleDeepLink("javascript:alert(1)"), false);
    assert.deepEqual(deepLinks, ["nebula-erp://project/42"]);

    // Deep-link PKCE flow (`useDeepLink: true`) completes via handleDeepLink
    const externalBeforeDlPkce = mock.state.openedExternalUrls.length;
    const dlPkcePromise = mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE,
      trustedOrigin,
      { clientId: "nebula-dl", useDeepLink: true, timeoutMs: 10_000 }
    );
    await new Promise((r) => setTimeout(r, 30));
    const dlAuthUrl = new URL(mock.state.openedExternalUrls[externalBeforeDlPkce]);
    assert.equal(dlAuthUrl.searchParams.get("redirect_uri"), "nebula-erp://auth/callback");
    const dlState = dlAuthUrl.searchParams.get("state");
    assert.equal(
      await controller.handleDeepLink(
        `nebula-erp://auth/callback?code=dl_code_2&state=${encodeURIComponent(dlState)}`
      ),
      true
    );
    const dlSnap = await dlPkcePromise;
    assert.equal(dlSnap.authenticated, true);
    assert.equal(dlSnap.authMethod, "pkce");
    assert.equal(JSON.stringify(dlSnap).includes("dsk_pkce_secret_789"), false);

    // Offline recovery UI triggered on did-fail-load (and escapes HTML safely)
    win.emitWebContents("did-fail-load", {}, -106, "ERR_INTERNET_DISCONNECTED", controller.config.startUrl, true);
    const offlineUrl = win.loadedUrls.at(-1);
    assert.ok(offlineUrl.startsWith("data:text/html;charset=utf-8,"));
    const decodedHtml = decodeURIComponent(offlineUrl.slice("data:text/html;charset=utf-8,".length));
    assert.ok(decodedHtml.includes("星云项目管理系统 &lt;Lite&gt;"));
    assert.ok(decodedHtml.includes("ERR_106"));
    assert.ok(decodedHtml.includes("重新连接"));
    assert.equal(decodedHtml.includes("<Lite>"), false);

    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("createPkceChallengePair generates valid RFC 7636 S256 verifier/challenge pair", () => {
  const pair = createPkceChallengePair();
  assert.equal(pair.codeChallengeMethod, "S256");
  assert.ok(pair.codeVerifier.length >= 43);
  assert.ok(pair.codeChallenge.length >= 43);
  const recomputed = createHash("sha256").update(pair.codeVerifier).digest("base64url");
  assert.equal(pair.codeChallenge, recomputed);
});

test("buildOfflineRecoveryHtml escapes XSS payloads and omits raw stack traces", () => {
  const cfg = validateDesktopLiteConfig({
    appId: "com.bimcc.xss",
    brandName: 'Brand <script>alert("xss")</script>',
    startUrl: "https://fyrax.bimcc.com/",
  });
  const html = buildOfflineRecoveryHtml(cfg, { errorCode: -105 });
  assert.equal(html.includes("<script>"), false);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("ERR_105"));
});

test("dist/preload.cjs exposes strictly allowlisted window.fyraDesktop bridge matching DESKTOP_LITE_IPC_CHANNELS", async () => {
  const preloadCode = readFileSync(resolve(repoRoot, "dist", "preload.cjs"), "utf8");
  const exposed = new Map();
  const invoked = [];
  const listeners = new Map();

  const mockElectronCjs = {
    contextBridge: {
      exposeInMainWorld: (key, value) => {
        exposed.set(key, value);
      },
    },
    ipcRenderer: {
      invoke: async (channel, ...args) => {
        invoked.push({ channel, args });
        return { ok: true, channel };
      },
      on: (channel, fn) => {
        const list = listeners.get(channel) ?? [];
        list.push(fn);
        listeners.set(channel, list);
      },
      removeListener: (channel, fn) => {
        const list = listeners.get(channel) ?? [];
        listeners.set(
          channel,
          list.filter((item) => item !== fn)
        );
      },
    },
  };

  const sandbox = {
    require: (id) => {
      if (id === "electron") return mockElectronCjs;
      throw new Error(`Unexpected require("${id}") in preload`);
    },
    Object,
    TypeError,
  };
  vm.runInNewContext(preloadCode, sandbox, { filename: "dist/preload.cjs" });

  assert.deepEqual(Array.from(exposed.keys()), ["fyraDesktop"]);
  const bridge = exposed.get("fyraDesktop");
  assert.equal(bridge.schemaVersion, DESKTOP_LITE_BRIDGE_SCHEMA_VERSION);
  assert.equal("ipcRenderer" in bridge, false);

  await bridge.getAppInfo();
  await bridge.auth.getSession();
  await bridge.auth.signInPassword({ username: "a", password: "b" });
  await bridge.auth.sendSmsCode({ phone: "13800138000" });
  await bridge.auth.signInSms({ phone: "13800138000", code: "123456" });
  await bridge.auth.signInPkce({});
  await bridge.auth.startQrLogin({ autoPoll: false });
  await bridge.auth.getQrLoginStatus("qr-1");
  await bridge.auth.qrLogin.createChallenge({});
  await bridge.auth.qrLogin.pollStatus("qr-1");
  await bridge.auth.exchangeQrLogin("qr-1");
  await bridge.auth.qrLogin.exchange({ challengeId: "qr-1" });
  await bridge.auth.cancelQrLogin("qr-1");
  await bridge.auth.qrLogin.cancel("qr-1");
  await bridge.auth.verifyTotp({ code: "123456" });
  await bridge.auth.totpVerify({ code: "123456" });
  await bridge.auth.enrollTotp();
  await bridge.auth.verifyTotpEnrollment({ code: "123456" });
  await bridge.auth.disableTotp({ code: "123456" });
  await bridge.auth.listDesktopSessions();
  await bridge.auth.revokeDesktopSession("dsk-1");
  await bridge.auth.issueEmbedTicket({ clientId: "erp-demo" });
  await bridge.auth.exchangeAppToken({ targetClientId: "erp-demo" });
  await bridge.auth.signOut();
  await bridge.server.getState();
  await bridge.server.selectServer("official");
  await bridge.server.addCustomServer({ name: "Private", fyraxbaseOrigin: "https://sso.example.com" });
  await bridge.server.removeCustomServer("custom-1");
  await bridge.portal.getCatalog();
  await bridge.portal.refreshCatalog();
  await bridge.harness.getConfig();
  await bridge.harness.buildContextHeaders({});
  await bridge.updater.getState();
  await bridge.updater.checkForUpdates();
  await bridge.shell.openExternal("https://example.com");
  await bridge.shell.notify({ title: "Hi", body: "Body" });
  await bridge.shell.pickFiles({});
  await bridge.window.minimize();
  await bridge.window.toggleMaximize();
  await bridge.window.close();
  await bridge.window.setTitle("Title");

  const eventChannels = new Set([
    DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED,
    DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_LOGOUT,
    DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_STATUS_CHANGED,
    DESKTOP_LITE_IPC_CHANNELS.SERVER_CHANGED,
  ]);
  const expectedInvokeChannels = Object.values(DESKTOP_LITE_IPC_CHANNELS).filter(
    (ch) => !eventChannels.has(ch)
  );
  assert.deepEqual(
    Array.from(new Set(invoked.map((i) => i.channel))).sort(),
    expectedInvokeChannels.sort()
  );

  // Verify onSessionChange strips Electron's event object and unsubscribes cleanly
  const received = [];
  const unsubscribe = bridge.auth.onSessionChange((...args) => received.push(args));
  const registered = listeners.get(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED) ?? [];
  assert.equal(registered.length, 1);
  registered[0]({ sender: "MUST_NOT_LEAK" }, { authenticated: true });
  assert.deepEqual(received, [[{ authenticated: true }]]);
  unsubscribe();
  assert.equal((listeners.get(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED) ?? []).length, 0);
});

// ============================================================================
// 5. CLI (`fyrax-desktop-lite validate`, `init`, `run --dry-run`) Tests
// ============================================================================

test("CLI validate passes on examples/erp-lite-demo and fails cleanly on invalid config", () => {
  const okRun = spawnSync(process.execPath, [cliPath, "validate", "--config", exampleConfigPath], {
    encoding: "utf8",
  });
  assert.equal(okRun.status, 0, okRun.stderr);
  const okJson = JSON.parse(okRun.stdout);
  assert.equal(okJson.valid, true);
  assert.equal(okJson.summary.appId, "com.bimcc.nebula.erp.lite");
  assert.equal(okJson.summary.deepLinkScheme, "nebula-erp");
  assert.equal(okJson.summary.features.singleAppMode, true);

  const tmpDir = createTempDir("fyrax-cli-bad-");
  try {
    const badPath = join(tmpDir, "bad.json");
    writeFileSync(
      badPath,
      JSON.stringify({
        appId: "com.bimcc.bad",
        brandName: "Bad",
        startUrl: "javascript:alert(1)",
      }),
      "utf8"
    );
    const badRun = spawnSync(process.execPath, [cliPath, "validate", "--config", badPath], {
      encoding: "utf8",
    });
    assert.equal(badRun.status, 1);
    const errJson = JSON.parse(badRun.stderr);
    assert.equal(errJson.valid, false);
    assert.equal(errJson.code, "UNTRUSTED_SCHEME");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("CLI init scaffolds a white-label project that immediately passes validate and run --dry-run", () => {
  const tmpDir = createTempDir("fyrax-cli-init-");
  try {
    const projectDir = join(tmpDir, "nebula-desktop");
    const initRun = spawnSync(
      process.execPath,
      [
        cliPath,
        "init",
        projectDir,
        "--brand",
        "星云协同轻端",
        "--app-id",
        "com.bimcc.nebula.collab",
        "--start-url",
        "https://fyrax.bimcc.com/?app=nebula&singleAppMode=1",
        "--scheme",
        "nebula-collab",
      ],
      { encoding: "utf8" }
    );
    assert.equal(initRun.status, 0, initRun.stderr);
    const initJson = JSON.parse(initRun.stdout);
    assert.equal(initJson.scaffolded, true);
    assert.equal(initJson.appId, "com.bimcc.nebula.collab");

    const generatedConfig = join(projectDir, "fyrax-desktop.config.json");
    const generatedAuthHtml = join(projectDir, "desktop-auth.html");
    assert.equal(existsSync(generatedAuthHtml), true);
    const authHtmlText = readFileSync(generatedAuthHtml, "utf8");
    assert.ok(authHtmlText.includes("星云协同轻端"));
    assert.ok(authHtmlText.includes("打开浏览器安全登录"));
    assert.ok(authHtmlText.includes("企业微信"));
    assert.ok(authHtmlText.includes("微信扫码"));
    assert.ok(authHtmlText.includes("短信登录"));
    assert.ok(authHtmlText.includes("手机扫码直登"));
    assert.ok(authHtmlText.includes("startQrLogin"));
    assert.ok(authHtmlText.includes("qrSvgDataUrl"));
    assert.equal(authHtmlText.includes("signInPassword"), false);
    assert.equal(authHtmlText.includes('type="password"'), false);
    const generatedPkg = JSON.parse(readFileSync(join(projectDir, "package.json"), "utf8"));
    assert.equal(generatedPkg.dependencies["@fyraopen/desktop-shell"], "^2.3.0");
    assert.equal(JSON.stringify(generatedPkg).includes("file:.."), false);
    assert.equal(JSON.stringify(generatedPkg).includes("workspace:*"), false);

    const validateRun = spawnSync(
      process.execPath,
      [cliPath, "validate", "--config", generatedConfig],
      { encoding: "utf8" }
    );
    assert.equal(validateRun.status, 0, validateRun.stderr);
    assert.equal(JSON.parse(validateRun.stdout).valid, true);

    const dryRun = spawnSync(
      process.execPath,
      [
        cliPath,
        "run",
        "--config",
        generatedConfig,
        "--electron",
        process.execPath,
        "--dry-run",
        "--headless",
      ],
      { encoding: "utf8" }
    );
    assert.equal(dryRun.status, 0, dryRun.stderr);
    const dryJson = JSON.parse(dryRun.stdout);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.appId, "com.bimcc.nebula.collab");
    assert.equal(dryJson.headless, true);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("package exports, zero runtime deps, and self-contained .d.ts declarations", async () => {
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf8"));
  assert.equal(pkg.name, "@fyraopen/desktop-shell");
  assert.equal(pkg.version, "2.3.0");
  assert.deepEqual(pkg.dependencies, {});
  assert.equal(pkg.publishConfig?.access, "public");
  assert.equal(pkg.repository?.directory, "sdks/desktop-shell");
  assert.equal(pkg.peerDependencies.electron, ">=30.0.0");
  assert.equal(pkg.peerDependenciesMeta.electron.optional, true);
  assert.equal(JSON.stringify(pkg).includes("file:.."), false);
  assert.equal(JSON.stringify(pkg).includes("workspace:*"), false);

  const configMod = await import("../dist/config.js");
  const bridgeMod = await import("../dist/bridge-types.js");
  const qrSvgMod = await import("../dist/qr-svg.js");
  assert.equal(typeof configMod.validateDesktopLiteConfig, "function");
  assert.equal(bridgeMod.DESKTOP_LITE_BRIDGE_SCHEMA_VERSION, "fyra.desktop-lite.v1");
  assert.equal(typeof qrSvgMod.renderQrCodeSvg, "function");
  assert.equal(typeof qrSvgMod.renderQrCodeSvgDataUrl, "function");

  // Ensure emitted .d.ts files never require `@types/electron` or `electron` at compile time.
  for (const dts of [
    "dist/index.d.ts",
    "dist/config.d.ts",
    "dist/bridge-types.d.ts",
    "dist/secure-session-store.d.ts",
    "dist/electron-types.d.ts",
    "dist/http-client.d.ts",
    "dist/qr-auth.d.ts",
    "dist/qr-svg.d.ts",
    "dist/totp-mfa.d.ts",
    "dist/desktop-sessions.d.ts",
    "dist/desktop-auth-ui.d.ts",
    "dist/error-messages.d.ts",
    "dist/server-profiles.d.ts",
    "dist/portal-catalog.d.ts",
    "dist/updater.d.ts",
    "dist/main.d.ts",
  ]) {
    const text = readFileSync(resolve(repoRoot, dts), "utf8");
    assert.equal(
      /from\s+["']electron["']/.test(text),
      false,
      `${dts} must not hard-import "electron"`
    );
  }
});

// ============================================================================
// 6. HANDOFF-002 [Desktop]: QR Login, TOTP 2FA & Online Desktop Sessions IPC
// ============================================================================

test("HANDOFF-002 Desktop-Lite IPC: qrLogin (client_type=desktop) PKCE flow, OS-encrypted storage, replay guard & desktop sessions management", async () => {
  const tmpDir = createTempDir("fyrax-desktop-qr-");
  try {
    const mockElectron = createMockElectron({ userDataDir: tmpDir, encryptionAvailable: true });
    let storedChallenge = null;
    const apiCalls = [];

    const fetchImpl = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      apiCalls.push({ method, path: parsed.pathname, headers: init.headers ?? {}, body });

      if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        assert.equal(body.client_type, "desktop");
        assert.equal(body.code_challenge_method, "S256");
        storedChallenge = body.code_challenge;
        return new Response(
          JSON.stringify({
            challenge_id: "qr_dsk_0123456789abcdef0123456789abcdef",
            user_code: "WXYZ-2345",
            qr_uri: "fyrax://qr-login?c=qr_dsk_0123456789abcdef0123456789abcdef&h=fyra.bimcc.com&v=1",
            expires_at: "2099-12-08T08:02:00Z",
            poll_interval_ms: 2000,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "GET" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_dsk_0123456789abcdef0123456789abcdef/status") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_dsk_0123456789abcdef0123456789abcdef",
            status: "approved",
            confirm_code: "73",
            expires_at: "2099-12-08T08:02:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges/qr_dsk_0123456789abcdef0123456789abcdef/exchange") {
        const computedChallenge = createHash("sha256").update(body.code_verifier).digest("base64url");
        assert.equal(computedChallenge, storedChallenge, "PKCE S256 verifier must match original challenge");
        return new Response(
          JSON.stringify({
            authenticated: true,
            accessToken: "dsk_qr_secret_token_xyz",
            tokenType: "Bearer",
            session: {
              sessionId: "dsk_sess_current",
              clientId: "fyrax-desktop",
              deviceName: "DEV-WORKSTATION",
              expiresAt: "2099-12-31T00:00:00Z",
              tenantId: "ten_01",
            },
            user: {
              id: "usr_42",
              username: "alice",
              displayName: "Alice",
              tenantId: "ten_01",
              roles: ["member"],
              permissions: ["ai:chat"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "GET" && parsed.pathname === "/api/v1/auth/desktop/sessions") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_qr_secret_token_xyz");
        return new Response(
          JSON.stringify({
            items: [
              {
                sessionId: "dsk_sess_current",
                clientId: "fyrax-desktop",
                deviceName: "DEV-WORKSTATION",
                createdAt: "2026-12-08T07:00:00Z",
                expiresAt: "2099-12-31T00:00:00Z",
              },
              {
                sessionId: "dsk_sess_other",
                clientId: "fyrax-desktop",
                deviceName: "OFFICE-LAPTOP",
                createdAt: "2026-12-07T09:00:00Z",
                expiresAt: "2099-12-31T00:00:00Z",
              },
            ],
            total: 2,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (method === "POST" && parsed.pathname.startsWith("/api/v1/auth/desktop/sessions/") && parsed.pathname.endsWith(":revoke")) {
        assert.equal(init.headers?.Authorization, "Bearer dsk_qr_secret_token_xyz");
        return new Response(JSON.stringify({ revoked: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const app = createDesktopLiteApp(
      {
        appId: "com.bimcc.fyrax.lite",
        brandName: "FyraX Desktop Lite",
        startUrl: "https://fyrax.bimcc.com/",
        fyraxbaseOrigin: "https://fyrax.bimcc.com",
      },
      {
        electron: mockElectron.electron,
        fetchImpl,
        headless: true,
        logger: { info() {}, warn() {}, error() {} },
      }
    );

    await app.start();
    const invoke = (channel, event, ...args) => {
      const handler = mockElectron.state.ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler for ${channel}`);
      return handler(event, ...args);
    };
    const trustedEvent = { senderFrame: { url: "https://fyrax.bimcc.com/login" } };
    const untrustedEvent = { senderFrame: { url: "https://evil.example.com/phish" } };

    // Untrusted renderer origin must be blocked on new channels
    await assert.rejects(
      async () => invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CREATE, untrustedEvent, {}),
      /not allowlisted/i
    );

    // 1. Create QR challenge (verifier never exposed to renderer!)
    const created = await invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CREATE, trustedEvent, {
      clientId: "fyrax-desktop",
      deviceName: "DEV-WORKSTATION",
    });
    assert.equal(created.userCode, "WXYZ-2345");
    assert.equal("codeVerifier" in created, false);

    // 2. Poll QR status
    const polled = await invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_POLL,
      trustedEvent,
      created.challengeId
    );
    assert.equal(polled.status, "approved");
    assert.equal(polled.confirmCode, "73");

    // 3. Exchange QR challenge -> saves encrypted dsk_ session, returns sanitized snapshot
    const snapshot = await invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_EXCHANGE, trustedEvent, {
      challengeId: created.challengeId,
    });
    assert.equal(snapshot.authenticated, true);
    assert.equal(snapshot.authMethod, "qr");
    assert.equal(snapshot.sessionId, "dsk_sess_current");
    assert.equal(snapshot.storageMode, "os-encrypted");
    assert.equal("accessToken" in snapshot, false);

    // 4. Single-use replay guard: second exchange must fail locally before hitting network
    await assert.rejects(
      () =>
        invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_EXCHANGE, trustedEvent, {
          challengeId: created.challengeId,
        }),
      /missing, expired, or already consumed/i
    );

    // 5. List unified online desktop sessions
    const sessions = await invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_LIST_DESKTOP_SESSIONS,
      trustedEvent
    );
    assert.equal(sessions.items.length, 2);
    assert.equal(sessions.items[0].current, true);
    assert.equal(sessions.items[1].current, false);

    // 6. Revoke another device keeps current session signed in
    const revokeOther = await invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      trustedEvent,
      "dsk_sess_other"
    );
    assert.equal(revokeOther.revoked, true);
    assert.equal(revokeOther.signedOutCurrent, false);
    assert.equal(app.getSessionSnapshot().authenticated, true);

    // 7. Revoke current device clears local session
    const revokeSelf = await invoke(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      trustedEvent,
      "dsk_sess_current"
    );
    assert.equal(revokeSelf.revoked, true);
    assert.equal(revokeSelf.signedOutCurrent, true);
    assert.equal(app.getSessionSnapshot().authenticated, false);

    await app.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("HANDOFF-002 Desktop-Lite IPC: password login -> mfa_required -> totpVerify completes 2FA without exposing mfa_challenge_token", async () => {
  const tmpDir = createTempDir("fyrax-desktop-totp-");
  try {
    const mockElectron = createMockElectron({ userDataDir: tmpDir, encryptionAvailable: true });
    let capturedTotpAuth = null;
    let capturedMfaBodyToken = null;

    const fetchImpl = async (url, init = {}) => {
      const parsed = new URL(String(url));
      if (parsed.pathname === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            mfa_required: true,
            mfa_challenge_token: "mfa_secret_challenge_tok_12345",
            methods: ["totp"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify") {
        capturedTotpAuth = init.headers?.Authorization;
        const body = JSON.parse(String(init.body));
        capturedMfaBodyToken = body.mfa_challenge_token;
        assert.equal(body.code, "123456");
        return new Response(
          JSON.stringify({
            verified: true,
            authenticated: true,
            access_token: "tok_after_totp_2fa",
            user: { id: "u_9", username: "bob", displayName: "Bob", roles: ["member"], permissions: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    };

    const app = createDesktopLiteApp(
      {
        appId: "com.bimcc.fyrax.lite",
        brandName: "FyraX Desktop Lite",
        startUrl: "https://fyrax.bimcc.com/",
        fyraxbaseOrigin: "https://fyrax.bimcc.com",
      },
      {
        electron: mockElectron.electron,
        fetchImpl,
        headless: true,
        logger: { info() {}, warn() {}, error() {} },
      }
    );

    await app.start();
    const invoke = (channel, event, ...args) => {
      const handler = mockElectron.state.ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler for ${channel}`);
      return handler(event, ...args);
    };
    const trustedEvent = { senderFrame: { url: "https://fyrax.bimcc.com/login" } };

    const loginSnap = await invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD, trustedEvent, {
      username: "bob",
      password: "Password123!",
    });
    assert.equal(loginSnap.authenticated, false);
    assert.equal(loginSnap.mfaRequired, true);
    assert.deepEqual(loginSnap.mfaMethods, ["totp"]);
    assert.equal("mfaChallengeToken" in loginSnap, false);
    assert.equal("mfa_challenge_token" in loginSnap, false);

    const totpRes = await invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY, trustedEvent, {
      code: "123456",
    });
    assert.equal(capturedTotpAuth, undefined);
    assert.equal(capturedMfaBodyToken, "mfa_secret_challenge_tok_12345");
    assert.equal(totpRes.verified, true);
    assert.equal(totpRes.authenticated, true);
    assert.equal(totpRes.session?.authenticated, true);
    assert.equal(totpRes.session?.user?.username, "bob");
    assert.equal("accessToken" in (totpRes.session ?? {}), false);

    await app.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

