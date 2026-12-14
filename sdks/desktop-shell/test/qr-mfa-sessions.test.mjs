import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { hostname as osHostname, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  DEFAULT_QR_CLIENT_ID,
  DEFAULT_QR_CLIENT_TYPE,
  DEFAULT_QR_POLL_INTERVAL_MS,
  DEFAULT_TOTP_PROMPT,
  DESKTOP_LITE_IPC_CHANNELS,
  DesktopQrAuthEngine,
  DesktopTotpMfaManager,
  FyraxbaseHttpError,
  SecureSessionStore,
  buildDesktopLoginHtml,
  buildDesktopSettingsHtml,
  buildQrSvgParts,
  createDesktopLiteApp,
  createDesktopQrLoginChallenge,
  encodeQrMatrix,
  formatFriendlyDesktopAuthError,
  formatQrUserCode,
  isValidQrLoginUri,
  listDesktopSessions,
  parseMfaRequiredResponse,
  renderQrCodeSvg,
  renderQrCodeSvgDataUrl,
  revokeDesktopSession,
  validateDesktopLiteConfig,
  validateTotpCode,
} from "../dist/index.js";

function createTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function createMockSafeStorage(available = true) {
  const key = 0x6b;
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText) => {
      const raw = Buffer.from(plainText, "utf8");
      const out = Buffer.alloc(raw.length + 4);
      out.write("DPAP", 0, "ascii");
      for (let i = 0; i < raw.length; i += 1) {
        out[i + 4] = raw[i] ^ key;
      }
      return out;
    },
    decryptString: (encrypted) => {
      if (encrypted.length < 4 || encrypted.subarray(0, 4).toString("ascii") !== "DPAP") {
        throw new Error("Invalid safeStorage payload");
      }
      const out = Buffer.alloc(encrypted.length - 4);
      for (let i = 0; i < out.length; i += 1) {
        out[i] = encrypted[i + 4] ^ key;
      }
      return out.toString("utf8");
    },
  };
}

function createMockElectron({ encryptionAvailable = true, userDataDir }) {
  const ipcHandlers = new Map();
  const windows = [];

  class MockBrowserWindow {
    constructor(options) {
      this.options = options;
      this.sentMessages = [];
      this._currentUrl = "";
      this._destroyed = false;
      this._wcListeners = new Map();
      this.webContents = {
        setWindowOpenHandler: () => {},
        on: (event, fn) => {
          const list = this._wcListeners.get(event) ?? [];
          list.push(fn);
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
    }
    setTitle() {}
    isDestroyed() {
      return this._destroyed;
    }
    on() {}
  }

  return {
    electron: {
      app: {
        requestSingleInstanceLock: () => true,
        setAsDefaultProtocolClient: () => true,
        whenReady: () => Promise.resolve(),
        getPath: () => userDataDir,
        quit: () => {},
        setName: () => {},
        setAppUserModelId: () => {},
        on: () => {},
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
      shell: { openExternal: async () => {} },
      dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
      safeStorage: createMockSafeStorage(encryptionAvailable),
    },
    windows,
    async invokeIpc(channel, senderUrl, ...args) {
      const handler = ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler for ${channel}`);
      return handler({ senderFrame: { url: senderUrl } }, ...args);
    },
  };
}

// ============================================================================
// 1. QR PKCE Challenge Creation, Validation & State Machine Tests
// ============================================================================

test("QR helpers validate safe URIs, block credential leakage, and format 8-char pairing codes", () => {
  assert.equal(formatQrUserCode("abcdefgh"), "ABCD-EFGH");
  assert.equal(formatQrUserCode(" abcd-efgh "), "ABCD-EFGH");

  assert.equal(
    isValidQrLoginUri("fyrax://qr-login?c=chl_12345678&h=fyra.bimcc.com&v=1"),
    true
  );
  assert.equal(
    isValidQrLoginUri("fyrabox://qr-login?c=chl_12345678&h=fyra.bimcc.com&v=1"),
    true
  );
  assert.equal(isValidQrLoginUri("https://fyra.bimcc.com:8450/qr-login?c=chl_12345678"), true);
  assert.equal(isValidQrLoginUri("http://127.0.0.1:5174/qr-login?c=chl_12345678"), true);

  // Reject unsafe schemes, non-loopback HTTP, and any URI carrying credentials/tokens.
  assert.equal(isValidQrLoginUri("javascript:alert(1)"), false);
  assert.equal(isValidQrLoginUri("file:///etc/passwd"), false);
  assert.equal(isValidQrLoginUri("data:text/html,<h1>phish</h1>"), false);
  assert.equal(isValidQrLoginUri("http://evil.example.com/qr-login?c=chl_12345678"), false);
  assert.equal(
    isValidQrLoginUri("fyrax://qr-login?c=chl_12345678&access_token=dsk_leaked"),
    false
  );
  assert.equal(
    isValidQrLoginUri("https://user:pass@fyra.bimcc.com/qr-login?c=chl_12345678"),
    false
  );
});

test("DesktopQrAuthEngine executes full PKCE S256 pending -> scanned -> approved -> exchanged flow with safeStorage persistence", async () => {
  const tmpDir = createTempDir("fyrax-qr-ok-");
  try {
    const filePath = join(tmpDir, "qr-session.enc.json");
    const safeStorage = createMockSafeStorage(true);
    const store = new SecureSessionStore({ filePath, safeStorage });

    const observedEvents = [];
    const sessionEvents = [];
    let capturedCreateBody = null;
    let capturedExchangeBody = null;
    const statusSequence = [
      { status: "pending" },
      { status: "scanned", confirm_code: "42", requires_confirm_code: true },
      { status: "approved", confirm_code: "42" },
    ];
    let pollIdx = 0;

    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;

      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        capturedCreateBody = body;
        return new Response(
          JSON.stringify({
            challenge_id: "qr_chl_abc123456789",
            user_code: "abcdefgh",
            qr_uri: "fyrax://qr-login?c=qr_chl_abc123456789&h=fyra.bimcc.com&v=1",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
            poll_interval_ms: 2000,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }

      if (
        init.method === "GET" &&
        parsed.pathname === "/api/v1/auth/qr/challenges/qr_chl_abc123456789/status"
      ) {
        const next = statusSequence[Math.min(pollIdx, statusSequence.length - 1)];
        pollIdx += 1;
        return new Response(
          JSON.stringify({
            challenge_id: "qr_chl_abc123456789",
            ...next,
            expires_at: new Date(Date.now() + 115_000).toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (
        init.method === "POST" &&
        parsed.pathname === "/api/v1/auth/qr/challenges/qr_chl_abc123456789/exchange"
      ) {
        capturedExchangeBody = body;
        // Verify PKCE S256 server-side just like FyraBase!
        const computedChallenge = createHash("sha256")
          .update(body.code_verifier)
          .digest("base64url");
        assert.equal(computedChallenge, capturedCreateBody.code_challenge);

        return new Response(
          JSON.stringify({
            authenticated: true,
            access_token: "dsk_qr_secret_desktop_token_001",
            refresh_token: "rft_qr_secret_refresh_001",
            session: {
              session_id: "dsk_sess_qr_001",
              client_id: DEFAULT_QR_CLIENT_ID,
              device_name: body.device_name,
              tenant_id: "tenant_bimcc",
              tenant_code: "bimcc",
              workspace_id: "ws_main",
              expires_at: new Date(Date.now() + 86_400_000).toISOString(),
            },
            user: {
              id: "42",
              username: "alice",
              display_name: "Alice Chen",
              email: "alice@bimcc.com",
              roles: ["tenant_admin"],
              permissions: ["apps:read", "sessions:manage"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const engine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: mockFetch,
      onQrStatusChange: (ev) => observedEvents.push(ev),
      onSessionChange: (snap) => sessionEvents.push(snap),
    });

    const challenge = await engine.createChallenge({ autoPoll: false });
    assert.equal(capturedCreateBody.client_type, DEFAULT_QR_CLIENT_TYPE);
    assert.equal(capturedCreateBody.client_id, DEFAULT_QR_CLIENT_ID);
    assert.equal(capturedCreateBody.device_name, osHostname());
    assert.equal(capturedCreateBody.code_challenge_method, "S256");
    assert.ok(capturedCreateBody.code_challenge.length >= 43);

    // Public snapshot must NEVER leak PKCE code_verifier!
    assert.equal("codeVerifier" in challenge, false);
    assert.equal("code_verifier" in challenge, false);
    assert.equal(challenge.challengeId, "qr_chl_abc123456789");
    assert.equal(challenge.userCode, "ABCD-EFGH");
    assert.equal(challenge.pollIntervalMs, DEFAULT_QR_POLL_INTERVAL_MS);
    assert.equal(challenge.status, "pending");
    assert.ok(challenge.qrSvg?.startsWith("<svg "));
    assert.ok(challenge.qrSvg?.includes("<path "));
    assert.ok(challenge.qrSvgDataUrl?.startsWith("data:image/svg+xml;charset=utf-8,"));

    const waitResult = await engine.waitForCompletion(challenge.challengeId, {
      pollIntervalMs: 15,
    });
    assert.equal(waitResult.status, "exchanged");
    assert.equal(waitResult.session.authenticated, true);
    assert.equal(waitResult.session.authMethod, "qr");
    assert.equal(waitResult.session.sessionId, "dsk_sess_qr_001");
    assert.equal(waitResult.session.user?.username, "alice");
    assert.equal(waitResult.session.user?.displayName, "Alice Chen");
    assert.equal(waitResult.session.tenantId, "tenant_bimcc");
    assert.equal(waitResult.session.workspaceId, "ws_main");
    assert.equal(waitResult.session.storageMode, "os-encrypted");

    // Verify observed state transitions including anti-phishing 2-digit confirmCode!
    assert.deepEqual(
      observedEvents.map((e) => e.status),
      ["scanned", "approved", "exchanged"]
    );
    assert.equal(observedEvents[0].confirmCode, "42");
    assert.equal(observedEvents[0].requiresConfirmCode, true);

    // Verify encrypted disk storage via safeStorage (NEVER plaintext token on disk!)
    assert.equal(existsSync(filePath), true);
    const rawDisk = readFileSync(filePath, "utf8");
    assert.equal(rawDisk.includes("dsk_qr_secret_desktop_token_001"), false);
    assert.equal(rawDisk.includes("rft_qr_secret_refresh_001"), false);
    assert.equal(rawDisk.includes(capturedExchangeBody.code_verifier), false);

    // Public snapshots and events NEVER leak raw tokens or code_verifier!
    const serializedOutputs = JSON.stringify({ waitResult, observedEvents, sessionEvents });
    assert.equal(serializedOutputs.includes("dsk_qr_secret_desktop_token_001"), false);
    assert.equal(serializedOutputs.includes("rft_qr_secret_refresh_001"), false);
    assert.equal(serializedOutputs.includes(capturedExchangeBody.code_verifier), false);

    // Reloading through a fresh SecureSessionStore decrypts the stored dsk_ token cleanly.
    const reloaded = new SecureSessionStore({ filePath, safeStorage }).loadSession();
    assert.equal(reloaded?.accessToken, "dsk_qr_secret_desktop_token_001");
    assert.equal(reloaded?.authMethod, "qr");
    assert.equal(reloaded?.sessionId, "dsk_sess_qr_001");

    // Single-use PKCE verifier: replaying exchangeChallenge must fail closed!
    assert.equal(engine.hasPendingChallenge(challenge.challengeId), false);
    await assert.rejects(
      () => engine.exchangeChallenge(challenge.challengeId),
      /not active|expired|consumed/i
    );

    engine.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DesktopQrAuthEngine handles rejected, expired (server + local clock), and memory-only safeStorage fallback fail-closed", async () => {
  const tmpDir = createTempDir("fyrax-qr-states-");
  try {
    const filePath = join(tmpDir, "must-not-write.enc.json");
    // Encryption unavailable -> fail-closed memory-only mode!
    const store = new SecureSessionStore({
      filePath,
      safeStorage: createMockSafeStorage(false),
    });

    // 1. Rejected flow: pending -> scanned -> rejected
    let rejectedPolls = 0;
    const rejectFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_reject_1",
            user_code: "WXYZ-2345",
            qr_uri: "fyrax://qr-login?c=qr_reject_1&h=fyra.bimcc.com&v=1",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_reject_1/status") {
        rejectedPolls += 1;
        const status = rejectedPolls === 1 ? "scanned" : "rejected";
        return new Response(
          JSON.stringify({ challenge_id: "qr_reject_1", status, confirm_code: "77" }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected request: ${init.method} ${parsed.pathname}`);
    };

    const rejectEvents = [];
    const rejectEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: rejectFetch,
      onQrStatusChange: (ev) => rejectEvents.push(ev.status),
    });
    const rejChallenge = await rejectEngine.createChallenge({ autoPoll: false });
    const rejOutcome = await rejectEngine.waitForCompletion(rejChallenge.challengeId, {
      pollIntervalMs: 10,
    });
    assert.equal(rejOutcome.status, "rejected");
    assert.deepEqual(rejectEvents, ["scanned", "rejected"]);
    assert.equal(rejectEngine.hasPendingChallenge("qr_reject_1"), false);
    assert.equal(store.loadSession(), null);
    await assert.rejects(() => rejectEngine.exchangeChallenge("qr_reject_1"));

    // 2. Expired flow (local clock expires after 120s without leaking verifier or calling exchange)
    let fakeNowMs = Date.parse("2026-12-08T08:00:00.000Z");
    const expireFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_expire_1",
            user_code: "JKLM-6789",
            qr_uri: "fyrax://qr-login?c=qr_expire_1&h=fyra.bimcc.com&v=1",
            expires_at: "2026-12-08T08:02:00.000Z",
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_expire_1/status") {
        // Advance clock past 120s TTL after first pending poll.
        fakeNowMs = Date.parse("2026-12-08T08:02:01.000Z");
        return new Response(
          JSON.stringify({ challenge_id: "qr_expire_1", status: "pending" }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected request: ${init.method} ${parsed.pathname}`);
    };

    const expireEvents = [];
    const expireEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: expireFetch,
      now: () => new Date(fakeNowMs),
      onQrStatusChange: (ev) => expireEvents.push(ev.status),
    });
    const expChallenge = await expireEngine.createChallenge({ autoPoll: false });
    const expOutcome = await expireEngine.waitForCompletion(expChallenge.challengeId, {
      pollIntervalMs: 10,
    });
    assert.equal(expOutcome.status, "expired");
    assert.deepEqual(expireEvents, ["expired"]);
    assert.equal(expireEngine.hasPendingChallenge("qr_expire_1"), false);

    // 3. Approved exchange when safeStorage is unavailable -> memory-only, NEVER writes plaintext to disk!
    const memOnlyFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_memonly_1",
            user_code: "PQRS-4567",
            qr_uri: "fyrax://qr-login?c=qr_memonly_1&h=fyra.bimcc.com&v=1",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_memonly_1/exchange") {
        return new Response(
          JSON.stringify({
            access_token: "dsk_memory_only_token_777",
            session_id: "dsk_sess_memonly_1",
            user: { id: "8", username: "memuser", display_name: "Mem User", roles: [], permissions: [] },
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    };
    const memEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: memOnlyFetch,
    });
    const memChallenge = await memEngine.createChallenge({ autoPoll: false });
    const memSnap = await memEngine.exchangeChallenge(memChallenge.challengeId);
    assert.equal(memSnap.authenticated, true);
    assert.equal(memSnap.storageMode, "memory-only");
    assert.equal(existsSync(filePath), false);
    assert.equal(store.loadSession()?.accessToken, "dsk_memory_only_token_777");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 2. TOTP 2FA Verification & Enrollment Tests
// ============================================================================

test("TOTP helpers strictly validate 6-digit codes and parse mfa_required responses", () => {
  assert.equal(validateTotpCode("123456"), "123456");
  assert.equal(validateTotpCode(" 654 321 "), "654321");
  assert.throws(() => validateTotpCode("12345"), /6 numeric digits/i);
  assert.throws(() => validateTotpCode("12345a"), /6 numeric digits/i);
  assert.throws(() => validateTotpCode(""), /6 numeric digits/i);

  assert.equal(parseMfaRequiredResponse({ authenticated: true }), null);
  const parsed = parseMfaRequiredResponse({
    mfa_required: true,
    mfa_challenge_token: "mfa_tok_123",
    methods: ["totp"],
  });
  assert.ok(parsed);
  assert.equal(parsed.mfaChallengeToken, "mfa_tok_123");
  assert.deepEqual(parsed.methods, ["totp"]);
  assert.equal(parsed.prompt, DEFAULT_TOTP_PROMPT);

  assert.throws(
    () => parseMfaRequiredResponse({ mfa_required: true, methods: ["totp"] }),
    /mfa_challenge_token/i
  );
});

test("DesktopTotpMfaManager handles login 2FA challenge, wrong-code retry, step-up verify, and enrollment", async () => {
  const tmpDir = createTempDir("fyrax-totp-");
  try {
    const filePath = join(tmpDir, "totp-session.enc.json");
    const store = new SecureSessionStore({
      filePath,
      safeStorage: createMockSafeStorage(true),
    });

    const requests = [];
    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method: init.method, pathname: parsed.pathname, body, headers: init.headers });

      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify") {
        if (body.purpose === "login_2fa") {
          // Ensure opaque mfa_challenge_token is NOT placed in Authorization Bearer header!
          assert.equal(init.headers?.Authorization, undefined);
          assert.equal(body.mfa_challenge_token, "mfa_secret_challenge_tok_abc");
          if (body.code === "000000") {
            return new Response(
              JSON.stringify({ code: "invalid_totp_code", message: "验证码错误或已使用" }),
              { status: 401, headers: { "Content-Type": "application/json" } }
            );
          }
          if (body.code === "654321") {
            return new Response(
              JSON.stringify({
                verified: true,
                authenticated: true,
                access_token: "dsk_totp_verified_token_888",
                session_id: "dsk_sess_totp_888",
                user: {
                  id: "55",
                  username: "bob",
                  display_name: "Bob Li",
                  tenant_id: "t_9",
                  roles: ["security_admin"],
                  permissions: ["*"],
                },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
        }
        if (body.purpose === "step_up") {
          assert.equal(init.headers?.Authorization, "Bearer dsk_totp_verified_token_888");
          return new Response(JSON.stringify({ verified: true }), { status: 200 });
        }
      }

      if (parsed.pathname === "/api/v1/auth/mfa/totp/enroll") {
        assert.equal(init.headers?.Authorization, "Bearer dsk_totp_verified_token_888");
        return new Response(
          JSON.stringify({
            secret_base32: "JBSWY3DPEHPK3PXP",
            otpauth_uri: "otpauth://totp/FyraX:bob?secret=JBSWY3DPEHPK3PXP&issuer=FyraX",
            issuer: "FyraX",
            account_name: "bob",
            recovery_codes: ["ABCD-1111", "EFGH-2222"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify-enrollment") {
        return new Response(JSON.stringify({ enrolled: true, verified: true }), { status: 200 });
      }

      if (init.method === "DELETE" && parsed.pathname === "/api/v1/auth/mfa/totp") {
        return new Response(JSON.stringify({ disabled: true }), { status: 200 });
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const manager = new DesktopTotpMfaManager({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: mockFetch,
    });

    const parsed = parseMfaRequiredResponse({
      mfa_required: true,
      mfa_challenge_token: "mfa_secret_challenge_tok_abc",
      methods: ["totp"],
    });
    const mfaSnap = manager.registerLoginChallenge(parsed, "password", "bob");
    assert.equal(mfaSnap.authenticated, false);
    assert.equal(mfaSnap.mfaRequired, true);
    assert.equal(mfaSnap.mfaChallenge?.required, true);
    assert.deepEqual(mfaSnap.mfaChallenge?.methods, ["totp"]);
    assert.equal(mfaSnap.mfaChallenge?.prompt, DEFAULT_TOTP_PROMPT);
    // Raw mfa_challenge_token MUST NOT leak into renderer snapshot!
    assert.equal(JSON.stringify(mfaSnap).includes("mfa_secret_challenge_tok_abc"), false);

    // Wrong / replayed 6-digit code fails cleanly and preserves challenge for retry.
    await assert.rejects(
      () => manager.verifyTotp({ code: "000000", challengeId: mfaSnap.mfaChallenge.challengeId }),
      /验证码错误/
    );
    assert.equal(manager.hasPendingChallenge(mfaSnap.mfaChallenge.challengeId), true);
    assert.equal(store.loadSession(), null);

    // Correct 6-digit code completes login, encrypts token via safeStorage, and clears pending challenge.
    const verified = await manager.verifyTotp({
      code: "654321",
      challengeId: mfaSnap.mfaChallenge.challengeId,
    });
    assert.equal(verified.verified, true);
    assert.equal(verified.authenticated, true);
    assert.equal(verified.session?.user?.username, "bob");
    assert.equal(JSON.stringify(verified).includes("dsk_totp_verified_token_888"), false);
    assert.equal(
      readFileSync(filePath, "utf8").includes("dsk_totp_verified_token_888"),
      false
    );
    assert.equal(manager.hasPendingChallenge(mfaSnap.mfaChallenge.challengeId), false);

    // Step-up verification, enrollment, activation, and disablement
    const stepUp = await manager.verifyTotp({ code: "112233", purpose: "step_up" });
    assert.equal(stepUp.verified, true);

    const enrolled = await manager.enrollTotp();
    assert.equal(enrolled.secretBase32, "JBSWY3DPEHPK3PXP");
    assert.ok(enrolled.otpauthUri.startsWith("otpauth://totp/"));
    assert.ok(enrolled.qrSvg?.startsWith("<svg "));
    assert.ok(enrolled.qrSvgDataUrl?.startsWith("data:image/svg+xml;charset=utf-8,"));
    assert.deepEqual(enrolled.recoveryCodes, ["ABCD-1111", "EFGH-2222"]);

    const activated = await manager.verifyTotpEnrollment({ code: "654321" });
    assert.deepEqual(activated, { enrolled: true, verified: true });

    const disabled = await manager.disableTotp({ code: "654321" });
    assert.deepEqual(disabled, { disabled: true });
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 3. Shared Online Device Management (`/api/v1/auth/desktop/sessions`) Tests
// ============================================================================

test("listDesktopSessions and revokeDesktopSession consume /api/v1/auth/desktop/sessions and support POST :revoke + DELETE fallback", async () => {
  const calls = [];
  const mockFetch = async (url, init = {}) => {
    const parsed = new URL(String(url));
    calls.push({ method: init.method, pathname: parsed.pathname, headers: init.headers });

    if (init.method === "GET" && parsed.pathname === "/api/v1/auth/desktop/sessions") {
      assert.equal(init.headers?.Authorization, "Bearer dsk_live_token");
      return new Response(
        JSON.stringify({
          items: [
            {
              sessionId: "dsk_pc_current",
              clientId: "fyrax-desktop",
              clientType: "desktop",
              deviceName: "WORKSTATION-01",
              ipAddress: "10.0.0.15",
              location: "Shanghai",
              accessToken: "MUST_BE_STRIPPED",
              createdAt: "2026-12-08T01:00:00Z",
              expiresAt: "2027-01-07T01:00:00Z",
            },
            {
              session_id: "dsk_mobile_other",
              client_id: "fyrax-mobile",
              client_type: "mobile",
              device_name: "iPhone 16 Pro",
              ip_address: "10.0.0.22",
              location: "Hangzhou",
              created_at: "2026-12-08T02:00:00Z",
            },
          ],
          total: 2,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (
      init.method === "POST" &&
      parsed.pathname === "/api/v1/auth/desktop/sessions/dsk_mobile_other:revoke"
    ) {
      return new Response(JSON.stringify({ revoked: true, sessionId: "dsk_mobile_other" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Simulate a server that exposes DELETE /api/v1/auth/desktop/sessions/:id instead of POST :revoke
    if (
      init.method === "POST" &&
      parsed.pathname === "/api/v1/auth/desktop/sessions/dsk_delete_only:revoke"
    ) {
      return new Response(JSON.stringify({ message: "Method Not Allowed" }), { status: 405 });
    }
    if (
      init.method === "DELETE" &&
      parsed.pathname === "/api/v1/auth/desktop/sessions/dsk_delete_only"
    ) {
      return new Response(JSON.stringify({ revoked: true }), { status: 200 });
    }

    // Genuine desktop_session_not_found 404 MUST NOT fall back to DELETE
    if (
      init.method === "POST" &&
      parsed.pathname === "/api/v1/auth/desktop/sessions/dsk_missing:revoke"
    ) {
      return new Response(
        JSON.stringify({ code: "desktop_session_not_found", message: "desktop session not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Not found", { status: 404 });
  };

  const listed = await listDesktopSessions({
    fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
    fetchImpl: mockFetch,
    accessToken: "dsk_live_token",
    currentSessionId: "dsk_pc_current",
  });
  assert.equal(listed.total, 2);
  assert.equal(listed.items.length, 2);
  assert.equal(listed.items[0].sessionId, "dsk_pc_current");
  assert.equal(listed.items[0].isCurrent, true);
  assert.equal(listed.items[1].sessionId, "dsk_mobile_other");
  assert.equal(listed.items[1].isCurrent, false);
  assert.equal(listed.items[1].clientType, "mobile");
  assert.equal(JSON.stringify(listed).includes("MUST_BE_STRIPPED"), false);

  const revokedOther = await revokeDesktopSession("dsk_mobile_other", {
    fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
    fetchImpl: mockFetch,
    accessToken: "dsk_live_token",
    currentSessionId: "dsk_pc_current",
  });
  assert.deepEqual(revokedOther, {
    revoked: true,
    sessionId: "dsk_mobile_other",
    revokedCurrentSession: false,
    signedOutCurrent: false,
  });

  const revokedViaDeleteFallback = await revokeDesktopSession("dsk_delete_only", {
    fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
    fetchImpl: mockFetch,
    accessToken: "dsk_live_token",
    currentSessionId: "dsk_pc_current",
  });
  assert.equal(revokedViaDeleteFallback.revoked, true);
  assert.ok(
    calls.some(
      (c) => c.method === "DELETE" && c.pathname === "/api/v1/auth/desktop/sessions/dsk_delete_only"
    )
  );

  // Genuine session not found stops cleanly without issuing DELETE
  await assert.rejects(
    () =>
      revokeDesktopSession("dsk_missing", {
        fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
        fetchImpl: mockFetch,
        accessToken: "dsk_live_token",
      }),
    /not found/i
  );
  assert.equal(
    calls.some((c) => c.method === "DELETE" && c.pathname === "/api/v1/auth/desktop/sessions/dsk_missing"),
    false
  );
});

// ============================================================================
// 4. End-to-End Main Process IPC Wiring & Auth/Settings UI Builder Tests
// ============================================================================

test("createDesktopLiteApp wires QR auto-poll IPC, 2FA password login IPC, desktop sessions IPC, and origin guards", async () => {
  const tmpDir = createTempDir("fyrax-e2e-ipc-");
  try {
    const sessionFilePath = join(tmpDir, "ipc-session.enc.json");
    const mock = createMockElectron({ encryptionAvailable: true, userDataDir: tmpDir });
    let qrPollCount = 0;
    const revokeCalls = [];

    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;

      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_ipc_1001",
            user_code: "MNOP-QRST",
            qr_uri: "fyrax://qr-login?c=qr_ipc_1001&h=fyra.bimcc.com&v=1",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_ipc_1001/status") {
        qrPollCount += 1;
        if (qrPollCount === 1) {
          return new Response(
            JSON.stringify({ challenge_id: "qr_ipc_1001", status: "scanned", confirm_code: "89" }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ challenge_id: "qr_ipc_1001", status: "approved", confirm_code: "89" }),
          { status: 200 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_ipc_1001/exchange") {
        return new Response(
          JSON.stringify({
            access_token: "dsk_ipc_qr_secret_1001",
            session: {
              session_id: "dsk_sess_ipc_1001",
              device_name: body.device_name,
              expires_at: new Date(Date.now() + 86_400_000).toISOString(),
            },
            user: { id: "77", username: "qr_ipc_user", display_name: "QR IPC", roles: [], permissions: [] },
          }),
          { status: 200 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/desktop/sessions") {
        return new Response(
          JSON.stringify({
            items: [
              { sessionId: "dsk_sess_ipc_1001", clientId: "fyrax-desktop", deviceName: "My PC" },
              { sessionId: "dsk_sess_web_2002", clientId: "fyrax-web", deviceName: "Chrome Web" },
            ],
            total: 2,
          }),
          { status: 200 }
        );
      }
      if (parsed.pathname.startsWith("/api/v1/auth/desktop/sessions/") && parsed.pathname.endsWith(":revoke")) {
        revokeCalls.push(parsed.pathname);
        return new Response(JSON.stringify({ revoked: true }), { status: 200 });
      }
      if (parsed.pathname === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            mfa_required: true,
            mfa_challenge_token: "mfa_ipc_secret_token_222",
            methods: ["totp"],
          }),
          { status: 200 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/mfa/totp/verify") {
        assert.equal(body.mfa_challenge_token, "mfa_ipc_secret_token_222");
        assert.equal(body.code, "987654");
        return new Response(
          JSON.stringify({
            verified: true,
            access_token: "tok_2fa_ipc_final_333",
            user: { id: "88", username: "mfa_user", display_name: "MFA User", roles: [], permissions: [] },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const controller = createDesktopLiteApp(
      {
        appId: "com.bimcc.qr.e2e",
        brandName: "Fyra QR E2E",
        startUrl: "https://fyra.bimcc.com:8450/",
        allowedOrigins: ["https://*.bimcc.*"],
      },
      {
        electron: mock.electron,
        fetchImpl: mockFetch,
        sessionFilePath,
        headless: true,
      }
    );

    const win = await controller.start();
    const trustedOrigin = "https://fyra.bimcc.com:8450/";

    // Untrusted origin MUST be blocked on all new IPC channels
    for (const channel of [
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_START,
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY,
      DESKTOP_LITE_IPC_CHANNELS.AUTH_LIST_DESKTOP_SESSIONS,
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
    ]) {
      await assert.rejects(
        () => mock.invokeIpc(channel, "https://evil.attacker.example/"),
        /not allowlisted/i
      );
    }

    // 1. Auto-polling QR flow via IPC -> pushes AUTH_QR_STATUS_CHANGED & AUTH_SESSION_CHANGED
    const qrStart = await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_START, trustedOrigin, {
      autoPoll: true,
      pollIntervalMs: 15,
    });
    assert.equal(qrStart.challengeId, "qr_ipc_1001");
    assert.equal(qrStart.userCode, "MNOP-QRST");

    // Wait briefly for auto-poll (scanned -> approved -> exchanged)
    await new Promise((r) => setTimeout(r, 120));

    const qrEvents = win.sentMessages
      .filter((m) => m.channel === DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_STATUS_CHANGED)
      .map((m) => m.args[0]);
    assert.deepEqual(
      qrEvents.map((e) => e.status),
      ["scanned", "approved", "exchanged"]
    );
    assert.equal(qrEvents[0].confirmCode, "89");
    assert.equal(controller.getSessionSnapshot().authenticated, true);
    assert.equal(controller.getSessionSnapshot().authMethod, "qr");
    assert.equal(readFileSync(sessionFilePath, "utf8").includes("dsk_ipc_qr_secret_1001"), false);

    // 2. List online devices & revoke remote Web session (keeps current desktop session)
    const sessions = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_LIST_DESKTOP_SESSIONS,
      trustedOrigin
    );
    assert.equal(sessions.items.length, 2);
    assert.equal(sessions.items[0].isCurrent, true);
    assert.equal(sessions.items[1].isCurrent, false);

    const revokeOther = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      trustedOrigin,
      "dsk_sess_web_2002"
    );
    assert.deepEqual(revokeOther, {
      revoked: true,
      sessionId: "dsk_sess_web_2002",
      revokedCurrentSession: false,
      signedOutCurrent: false,
    });
    assert.equal(controller.getSessionSnapshot().authenticated, true);

    // 3. Revoking current desktop session automatically clears encrypted file & signs out!
    const revokeSelf = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      trustedOrigin,
      "dsk_sess_ipc_1001"
    );
    assert.equal(revokeSelf.revokedCurrentSession, true);
    assert.equal(controller.getSessionSnapshot().authenticated, false);
    assert.equal(existsSync(sessionFilePath), false);
    assert.ok(revokeCalls.includes("/api/v1/auth/desktop/sessions/dsk_sess_ipc_1001:revoke"));

    // 4. Password login returning mfa_required -> verifyTotp completes login cleanly via IPC
    const loginPending = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD,
      trustedOrigin,
      { username: "mfa_user", password: "StrongPassword!1" }
    );
    assert.equal(loginPending.authenticated, false);
    assert.equal(loginPending.mfaRequired, true);
    assert.deepEqual(loginPending.mfaChallenge?.methods, ["totp"]);
    assert.equal(JSON.stringify(loginPending).includes("mfa_ipc_secret_token_222"), false);

    const totpCompleted = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY,
      trustedOrigin,
      { code: "987654", challengeId: loginPending.mfaChallenge.challengeId }
    );
    assert.equal(totpCompleted.verified, true);
    assert.equal(totpCompleted.authenticated, true);
    assert.equal(totpCompleted.session?.user?.username, "mfa_user");
    assert.equal(readFileSync(sessionFilePath, "utf8").includes("tok_2fa_ipc_final_333"), false);

    // 5. QR manual cancel & sign-out after QR login revokes dsk_ session on server
    const manualQr = await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_START, trustedOrigin, {
      autoPoll: false,
    });
    assert.equal(controller.getQrAuthEngine().hasPendingChallenge(manualQr.challengeId), true);
    const cancelRes = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CANCEL,
      trustedOrigin,
      manualQr.challengeId
    );
    assert.deepEqual(cancelRes, { cancelled: true, canceled: true });
    assert.equal(controller.getQrAuthEngine().hasPendingChallenge(manualQr.challengeId), false);

    // Start fresh QR challenge, exchange manually, then signOut -> must call :revoke and wipe disk
    const manualQr2 = await mock.invokeIpc(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_START, trustedOrigin, {
      autoPoll: false,
    });
    const exchangedSnap = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_EXCHANGE,
      trustedOrigin,
      manualQr2.challengeId
    );
    assert.equal(exchangedSnap.authenticated, true);
    assert.equal(exchangedSnap.authMethod, "qr");
    const revokeCountBeforeSignOut = revokeCalls.length;
    const afterSignOut = await mock.invokeIpc(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      trustedOrigin
    );
    assert.equal(afterSignOut.authenticated, false);
    assert.equal(existsSync(sessionFilePath), false);
    assert.equal(revokeCalls.length, revokeCountBeforeSignOut + 1);

    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DesktopQrAuthEngine auto-poll surfaces exchange errors and DesktopTotpMfaManager clears expired challenges", async () => {
  const tmpDir = createTempDir("fyrax-edge-");
  try {
    const filePath = join(tmpDir, "edge-session.enc.json");
    const store = new SecureSessionStore({
      filePath,
      safeStorage: createMockSafeStorage(true),
    });

    // Auto-poll exchange failure emits error status instead of hanging in "approved"
    const events = [];
    const failingExchangeFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      if (init.method === "POST" && parsed.pathname === "/api/v1/auth/qr/challenges") {
        return new Response(
          JSON.stringify({
            challenge_id: "qr_exfail_1",
            user_code: "TEST-9876",
            qr_uri: "fyrax://qr-login?c=qr_exfail_1&h=fyra.bimcc.com&v=1",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        );
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_exfail_1/status") {
        return new Response(JSON.stringify({ challenge_id: "qr_exfail_1", status: "approved" }), {
          status: 200,
        });
      }
      if (parsed.pathname === "/api/v1/auth/qr/challenges/qr_exfail_1/exchange") {
        return new Response(JSON.stringify({ message: "PKCE verifier mismatch" }), { status: 401 });
      }
      return new Response("Not found", { status: 404 });
    };

    const qrEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      fetchImpl: failingExchangeFetch,
      onQrStatusChange: (ev) => events.push(ev),
    });
    await qrEngine.createChallenge({ autoPoll: true, pollIntervalMs: 15 });
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(events.some((e) => e.status === "expired" && /PKCE verifier mismatch/.test(e.error || "")), true);
    assert.equal(qrEngine.hasPendingChallenge("qr_exfail_1"), false);
    qrEngine.dispose();

    // Expired MFA challenge is rejected and wiped before hitting the server
    let nowMs = Date.parse("2026-12-08T09:00:00.000Z");
    let fetchCalled = false;
    const mfaManager = new DesktopTotpMfaManager({
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      sessionStore: store,
      now: () => new Date(nowMs),
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("{}", { status: 200 });
      },
    });
    const parsed = parseMfaRequiredResponse({
      mfa_required: true,
      mfa_challenge_token: "mfa_exp_tok",
      methods: ["totp"],
      expires_at: "2026-12-08T09:05:00.000Z",
    });
    const snap = mfaManager.registerLoginChallenge(parsed, "sms", "+8613800138000");
    nowMs = Date.parse("2026-12-08T09:05:01.000Z");
    await assert.rejects(
      () => mfaManager.verifyTotp({ code: "123456", challengeId: snap.mfaChallenge.challengeId }),
      /expired/i
    );
    assert.equal(fetchCalled, false);
    assert.equal(mfaManager.hasPendingChallenge(snap.mfaChallenge.challengeId), false);
    mfaManager.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("buildDesktopLoginHtml and buildDesktopSettingsHtml escape XSS, enforce RFC 8252 passwordless SVG QR UI, and compile valid inline JS", () => {
  const cfg = validateDesktopLiteConfig({
    appId: "com.bimcc.ui.test",
    brandName: 'Fyra <script>alert("xss")</script>',
    productSubtitle: "Subtitle <b>bold</b>",
    startUrl: "https://fyra.bimcc.com:8450/",
  });

  const loginHtml = buildDesktopLoginHtml(cfg);
  assert.equal(loginHtml.includes('<script>alert("xss")</script>'), false);
  assert.ok(loginHtml.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));

  // RFC 8252 + ADR-017 compliance: zero embedded password/SMS inputs!
  assert.equal(loginHtml.includes("password-form"), false);
  assert.equal(loginHtml.includes('type="password"'), false);
  assert.equal(loginHtml.includes("signInPassword"), false);
  assert.equal(loginHtml.includes("signInSms"), false);

  // Primary CTA, quick channels, real SVG QR panel, countdown, 2-digit confirm, 8-char copy
  assert.ok(loginHtml.includes("打开浏览器安全登录"));
  assert.ok(loginHtml.includes("企业微信"));
  assert.ok(loginHtml.includes("微信扫码"));
  assert.ok(loginHtml.includes("短信登录"));
  assert.ok(loginHtml.includes("手机扫码直登"));
  assert.ok(loginHtml.includes('provider: "wecom"'));
  assert.ok(loginHtml.includes('provider: "wechat"'));
  assert.ok(loginHtml.includes('tab: "sms"'));
  assert.ok(loginHtml.includes("startQrLogin"));
  assert.ok(loginHtml.includes("onQrStatusChange"));
  assert.ok(loginHtml.includes("signInPkce"));
  assert.ok(loginHtml.includes("qrSvgDataUrl"));
  assert.ok(loginHtml.includes('id="qr-svg-img"'));
  assert.ok(loginHtml.includes("防钓鱼确认数字"));
  assert.ok(loginHtml.includes("8 位配对码"));
  assert.ok(loginHtml.includes("已复制"));
  assert.ok(loginHtml.includes("prefers-color-scheme: dark"));

  // Visible HTML outside <script> must contain zero PKCE/OIDC/raw code jargon
  const visibleHtml = loginHtml.replace(/<script>[\s\S]*?<\/script>/g, "");
  assert.equal(/\b(PKCE|OIDC|captcha_required)\b/i.test(visibleHtml), false);

  // Inline JS must be syntactically valid
  const scriptMatch = loginHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1], "Expected inline script block in login HTML");
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  const settingsHtml = buildDesktopSettingsHtml(cfg);
  assert.equal(settingsHtml.includes('<script>alert("xss")</script>'), false);
  assert.ok(settingsHtml.includes("listDesktopSessions"));
  assert.ok(settingsHtml.includes("revokeDesktopSession"));
  assert.ok(settingsHtml.includes("enrollTotp"));
  assert.ok(settingsHtml.includes("verifyTotpEnrollment"));
  assert.ok(settingsHtml.includes("qrSvgDataUrl"));
  const settingsScriptMatch = settingsHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(settingsScriptMatch && settingsScriptMatch[1]);
  assert.doesNotThrow(() => new Function(settingsScriptMatch[1]));
});

// ============================================================================
// 5. Workstream 4: Zero-Dependency QR SVG, RFC 8252 Provider/Tab,
//    Embedded First-Party Auth Window, and 403 captcha_required Handling
// ============================================================================

test("qr-svg generates standards-compliant ISO/IEC 18004 QR matrix, SVG markup, and CSP-safe data URL", async () => {
  const payload = "fyrax://qr-login?c=qr_chl_svg_verify_001&h=fyra.bimcc.com&v=1";
  const matrix = encodeQrMatrix(payload);
  assert.equal(matrix.eccLevel, "M");
  assert.ok(matrix.version >= 1 && matrix.version <= 20);
  assert.equal(matrix.size, matrix.version * 4 + 17);
  assert.ok(matrix.mask >= 0 && matrix.mask <= 7);
  assert.equal(matrix.modules.length, matrix.size);

  // Verify 7x7 finder pattern markers at top-left, top-right, bottom-left corners
  assert.equal(matrix.modules[0][0], true);
  assert.equal(matrix.modules[3][3], true);
  assert.equal(matrix.modules[1][1], false);
  assert.equal(matrix.modules[0][matrix.size - 1], true);
  assert.equal(matrix.modules[matrix.size - 1][0], true);
  // Fixed dark module at (size - 8, 8)
  assert.equal(matrix.modules[matrix.size - 8][8], true);

  const parts = buildQrSvgParts(payload, { quietZone: 4 });
  assert.equal(parts.viewBox, `0 0 ${matrix.size + 8} ${matrix.size + 8}`);
  assert.ok(parts.pathD.startsWith("M"));
  assert.ok(parts.pathD.includes("z"));

  const svg = renderQrCodeSvg(payload, { ariaLabel: 'QR <"safe">' });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.endsWith("</svg>"));
  assert.ok(svg.includes('aria-label="QR &lt;&quot;safe&quot;&gt;"'));
  assert.equal(svg.includes('<"safe">'), false);

  const dataUrl = renderQrCodeSvgDataUrl(payload);
  assert.ok(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,"));
  const decoded = decodeURIComponent(dataUrl.slice("data:image/svg+xml;charset=utf-8,".length));
  assert.ok(decoded.startsWith("<svg "));
  assert.ok(decoded.includes("<path "));

  // Reject empty or oversized payloads cleanly
  assert.throws(() => encodeQrMatrix(""), /non-empty/i);
  assert.throws(() => encodeQrMatrix("A".repeat(700)), /exceeds/i);

  // Standalone helper also includes qrSvg & qrSvgDataUrl
  const helperRes = await createDesktopQrLoginChallenge(
    {
      fyraxbaseOrigin: "https://fyra.bimcc.com:8444",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            challenge_id: "qr_helper_svg_1",
            user_code: "ABCD1234",
            qr_uri: payload,
            expires_at: "2099-01-01T00:00:00Z",
            poll_interval_ms: 2000,
          }),
          { status: 201 }
        ),
    },
    { clientId: "fyrax-desktop" }
  );
  assert.equal(helperRes.challenge.userCode, "ABCD-1234");
  assert.ok(helperRes.challenge.qrSvg?.startsWith("<svg "));
  assert.ok(helperRes.challenge.qrSvgDataUrl?.startsWith("data:image/svg+xml;charset=utf-8,"));
});

test("formatFriendlyDesktopAuthError removes technical codes and PKCE/OIDC jargon", () => {
  const samples = [
    new Error("403 captcha_required"),
    new Error("PKCE sign-in timed out waiting for browser authorization."),
    new Error("PKCE sign-in cancelled: authentication window was closed."),
    new Error("fetch failed: ECONNREFUSED 127.0.0.1:8444"),
    new Error("OIDC callback invalid_grant"),
    new Error("QR challenge has expired."),
  ];
  for (const err of samples) {
    const friendly = formatFriendlyDesktopAuthError(err);
    assert.ok(/[\u4e00-\u9fff]/.test(friendly), `Expected Chinese output for ${err.message}`);
    assert.equal(
      /\b(PKCE|OIDC|403|401|captcha_required|ECONNREFUSED)\b/i.test(friendly),
      false,
      `Unexpected jargon in "${friendly}"`
    );
  }
});

test("RFC 8252 PKCE supports provider/tab query params, isolated embedded-window mode with auto-close, manual close cancellation, and 403 captcha_required guidance", async () => {
  const tmpDir = createTempDir("fyrax-ws4-");
  try {
    const openedExternalUrls = [];
    const ipcHandlers = new Map();
    const windows = [];

    class TrackingBrowserWindow {
      constructor(options) {
        this.options = options;
        this.loadedUrls = [];
        this.sentMessages = [];
        this._currentUrl = "";
        this._destroyed = false;
        this._wcListeners = new Map();
        this._winListeners = new Map();
        this._windowOpenHandler = null;
        this.webContents = {
          setWindowOpenHandler: (fn) => {
            this._windowOpenHandler = fn;
          },
          on: (event, fn) => {
            const list = this._wcListeners.get(event) ?? [];
            list.push(fn);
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
        if (this._destroyed) return;
        this._destroyed = true;
        for (const fn of this._winListeners.get("closed") ?? []) {
          fn();
        }
      }
      setTitle() {}
      isDestroyed() {
        return this._destroyed;
      }
      on(event, fn) {
        const list = this._winListeners.get(event) ?? [];
        list.push(fn);
        this._winListeners.set(event, list);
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

    const mockElectron = {
      app: {
        requestSingleInstanceLock: () => true,
        setAsDefaultProtocolClient: () => true,
        whenReady: () => Promise.resolve(),
        getPath: () => tmpDir,
        quit: () => {},
        setName: () => {},
        setAppUserModelId: () => {},
        on: () => {},
      },
      BrowserWindow: TrackingBrowserWindow,
      ipcMain: {
        handle: (ch, fn) => ipcHandlers.set(ch, fn),
        removeHandler: (ch) => ipcHandlers.delete(ch),
      },
      shell: {
        openExternal: async (url) => {
          openedExternalUrls.push(url);
        },
      },
      dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
      safeStorage: createMockSafeStorage(true),
    };

    const invoke = (channel, ...args) => {
      const handler = ipcHandlers.get(channel);
      assert.ok(handler, `Missing IPC handler ${channel}`);
      return handler({ senderFrame: { url: "https://fyra.bimcc.com:8450/" } }, ...args);
    };

    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(String(url));
      const body = init.body ? JSON.parse(String(init.body)) : undefined;

      if (parsed.pathname === "/api/v1/auth/desktop/token") {
        return new Response(
          JSON.stringify({
            accessToken: "dsk_ws4_pkce_secret_token",
            tokenType: "Bearer",
            session: {
              sessionId: "dsk_ws4_sess_1",
              clientId: body.clientId,
              deviceName: "Intranet PC",
              subjectId: "201",
              tenantId: "t_ws4",
              username: "ws4_user",
              roles: ["member"],
              permissions: ["apps:read"],
              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (
        parsed.pathname === "/api/v1/auth/login" ||
        parsed.pathname === "/api/v1/auth/sms/send" ||
        parsed.pathname === "/api/v1/auth/sms/login"
      ) {
        return new Response(
          JSON.stringify({
            code: "captcha_required",
            message: "Interactive captcha challenge required",
            captcha_required: true,
          }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
    };

    const controller = createDesktopLiteApp(
      {
        appId: "com.bimcc.ws4.test",
        brandName: "WS4 Intranet",
        startUrl: "https://fyra.bimcc.com:8450/",
        allowedOrigins: ["https://*.bimcc.*"],
      },
      {
        electron: mockElectron,
        fetchImpl: mockFetch,
        sessionFilePath: join(tmpDir, "ws4.enc.json"),
        headless: true,
        logger: { info() {}, warn() {}, error() {} },
      }
    );

    await controller.start();
    assert.equal(windows.length, 1);

    // 1. System-browser PKCE with validated provider & tab query params
    const sysPromise = invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, {
      provider: "wecom",
      tab: "sms",
      timeoutMs: 10_000,
    });
    await new Promise((r) => setTimeout(r, 60));
    const sysUrl = new URL(openedExternalUrls.at(-1));
    assert.equal(sysUrl.pathname, "/desktop-auth");
    assert.equal(sysUrl.searchParams.get("provider"), "wecom");
    assert.equal(sysUrl.searchParams.get("tab"), "sms");
    const sysCb = await fetch(
      `${sysUrl.searchParams.get("redirect_uri")}?code=code_sys_1&state=${encodeURIComponent(
        sysUrl.searchParams.get("state")
      )}`
    );
    assert.equal(sysCb.status, 200);
    const sysSnap = await sysPromise;
    assert.equal(sysSnap.authenticated, true);
    assert.equal(sysSnap.authMethod, "pkce");

    // 2. Invalid provider / tab / authWindowMode rejected fail-closed
    await assert.rejects(
      () => invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, { provider: "evil_idp" }),
      /Unsupported PKCE provider/i
    );
    await assert.rejects(
      () => invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, { tab: "admin" }),
      /Unsupported PKCE tab/i
    );
    await assert.rejects(
      () => invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, { authWindowMode: "iframe" }),
      /Unsupported authWindowMode/i
    );

    // 3. Isolated first-party embedded-window mode (locked-down intranet):
    //    opens sandboxed BrowserWindow with NO preload, enforces nav guards, auto-closes on callback!
    const externalCountBefore = openedExternalUrls.length;
    const embeddedPromise = invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, {
      authWindowMode: "embedded-window",
      provider: "feishu",
      timeoutMs: 10_000,
    });
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(openedExternalUrls.length, externalCountBefore, "Must NOT call shell.openExternal");
    assert.equal(windows.length, 2, "Expected dedicated sandboxed auth BrowserWindow");
    const authWin = windows[1];
    assert.equal(authWin.options.webPreferences.nodeIntegration, false);
    assert.equal(authWin.options.webPreferences.contextIsolation, true);
    assert.equal(authWin.options.webPreferences.sandbox, true);
    assert.equal(authWin.options.webPreferences.webSecurity, true);
    assert.equal(authWin.options.webPreferences.webviewTag, false);
    assert.equal(authWin.options.webPreferences.preload, undefined);

    const embUrl = new URL(authWin.loadedUrls[0]);
    assert.equal(embUrl.pathname, "/desktop-auth");
    assert.equal(embUrl.searchParams.get("provider"), "feishu");
    const embRedirect = embUrl.searchParams.get("redirect_uri");
    const embState = embUrl.searchParams.get("state");

    // Verify navigation guards inside embedded auth window
    let prevented = false;
    authWin.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "javascript:alert(1)"
    );
    assert.equal(prevented, true);

    prevented = false;
    authWin.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      "http://evil-non-loopback.example.com/"
    );
    assert.equal(prevented, true);

    prevented = false;
    authWin.emitWebContents(
      "will-navigate",
      { preventDefault: () => (prevented = true) },
      `${embRedirect}?code=test&state=test`
    );
    assert.equal(prevented, false);

    assert.deepEqual(authWin.triggerWindowOpen("file:///etc/passwd"), { action: "deny" });

    // Completing loopback callback auto-closes the embedded auth window!
    const embCb = await fetch(`${embRedirect}?code=code_emb_1&state=${encodeURIComponent(embState)}`);
    assert.equal(embCb.status, 200);
    const embSnap = await embeddedPromise;
    assert.equal(embSnap.authenticated, true);
    assert.equal(embSnap.user?.username, "ws4_user");
    assert.equal(authWin.isDestroyed(), true, "Embedded auth window must auto-close on completion");

    // 4. User closing embedded auth window early rejects cleanly instead of hanging until timeout
    const cancelPromise = invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE, {
      authWindowMode: "embedded-window",
      timeoutMs: 10_000,
    });
    await new Promise((r) => setTimeout(r, 60));
    const cancelledAuthWin = windows[2];
    assert.ok(cancelledAuthWin);
    cancelledAuthWin.close();
    await assert.rejects(() => cancelPromise, /cancelled|closed/i);

    // 5. 403 captcha_required on password / SMS IPC returns structured friendly browser-login guidance
    await assert.rejects(
      () =>
        invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD, {
          username: "alice",
          password: "Password123!",
        }),
      (err) => {
        assert.ok(err instanceof FyraxbaseHttpError);
        assert.equal(err.status, 403);
        assert.equal(err.code, "captcha_required");
        assert.equal(err.payload?.recommendedAction, "signInPkce");
        assert.equal(err.payload?.fallbackTab, "password");
        assert.ok(err.message.includes("打开浏览器安全登录"));
        assert.equal(/captcha_required|PKCE|OIDC/i.test(err.message), false);
        return true;
      }
    );

    await assert.rejects(
      () =>
        invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SEND_SMS_CODE, {
          phone: "+8613800138000",
        }),
      (err) =>
        err instanceof FyraxbaseHttpError &&
        err.code === "captcha_required" &&
        err.payload?.recommendedAction === "signInPkce" &&
        err.payload?.fallbackTab === "sms"
    );

    await assert.rejects(
      () =>
        invoke(DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_SMS, {
          phone: "+8613800138000",
          code: "123456",
        }),
      (err) =>
        err instanceof FyraxbaseHttpError &&
        err.code === "captcha_required" &&
        err.payload?.recommendedAction === "signInPkce" &&
        err.payload?.fallbackTab === "sms"
    );

    await controller.dispose();
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
