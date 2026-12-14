import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { hostname as osHostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DESKTOP_LITE_BRIDGE_SCHEMA_VERSION,
  DESKTOP_LITE_IPC_CHANNELS,
  type DesktopLiteAppInfo,
  type DesktopLiteAuthWindowMode,
  type DesktopLiteCancelQrResult,
  type DesktopLiteDeviceSessionsResult,
  type DesktopLiteDisableTotpInput,
  type DesktopLiteDisableTotpResult,
  type DesktopLiteNotifyInput,
  type DesktopLitePasswordSignInInput,
  type DesktopLitePickFilesOptions,
  type DesktopLitePickFilesResult,
  type DesktopLitePkceProvider,
  type DesktopLitePkceSignInOptions,
  type DesktopLitePkceTab,
  type DesktopLiteQrChallengeCreateOptions,
  type DesktopLiteQrChallengeSnapshot,
  type DesktopLiteQrExchangeInput,
  type DesktopLiteQrSignInOptions,
  type DesktopLiteQrStatusEvent,
  type DesktopLiteQrStatusSnapshot,
  type DesktopLiteRevokeSessionResult,
  type DesktopLiteSendSmsCodeInput,
  type DesktopLiteSendSmsCodeResult,
  type DesktopLiteSessionSnapshot,
  type DesktopLiteSmsSignInInput,
  type DesktopLiteTotpEnrollResult,
  type DesktopLiteTotpVerifyEnrollmentInput,
  type DesktopLiteTotpVerifyEnrollmentResult,
  type DesktopLiteVerifyTotpInput,
  type DesktopLiteVerifyTotpResult,
} from "./bridge-types.js";
import {
  isOriginAllowed,
  isSafeExternalUrl,
  validateDesktopLiteConfig,
  type DesktopLiteConfig,
  type DesktopLiteConfigInput,
} from "./config.js";
import { listDesktopSessions, revokeDesktopSession } from "./desktop-sessions.js";
import type {
  ElectronBrowserWindowLike,
  ElectronIpcMainInvokeEventLike,
  ElectronModuleLike,
  ElectronTrayInstanceLike,
} from "./electron-types.js";
import {
  buildStoredDesktopSession,
  createPkceChallengePair,
  extractUserSnapshot,
  isCaptchaRequiredError,
  requestFyraxbaseJson as sendFyraxbaseJson,
  toCaptchaBrowserRequiredError,
  type PkceChallengePair,
} from "./http-client.js";
import {
  DesktopQrAuthEngine,
  createDesktopQrLoginChallenge,
  exchangeDesktopQrLogin,
  pollDesktopQrLoginStatus,
  type DesktopQrHelperOptions,
} from "./qr-auth.js";
import {
  STORED_DESKTOP_SESSION_SCHEMA_VERSION,
  SecureSessionStore,
  type StoredDesktopSession,
} from "./secure-session-store.js";
import { DesktopTotpMfaManager, parseMfaRequiredResponse } from "./totp-mfa.js";

export {
  createDesktopQrLoginChallenge,
  createPkceChallengePair,
  exchangeDesktopQrLogin,
  pollDesktopQrLoginStatus,
  type PkceChallengePair,
};

export type DesktopLiteAuthHelperOptions = DesktopQrHelperOptions;

/**
 * Standalone helper verifying RFC 6238 TOTP 2FA / Step-Up MFA (`POST /api/v1/auth/mfa/totp/verify`).
 */
export async function verifyDesktopTotp(
  opts: DesktopLiteAuthHelperOptions,
  input: DesktopLiteVerifyTotpInput,
  authHeaders?: { accessToken?: string; cookieHeader?: string }
): Promise<{ data: Record<string, unknown>; cookieHeader?: string }> {
  const origin = String(opts.fyraxbaseOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) {
    throw new Error("fyraxbaseOrigin is required.");
  }
  const code = String(input.code ?? "").trim().replace(/\s+/g, "");
  if (!code || code.length < 6 || code.length > 32) {
    throw new Error("A valid TOTP or recovery code is required.");
  }
  const challengeId =
    typeof input.challengeId === "string" && input.challengeId.trim()
      ? input.challengeId.trim()
      : undefined;
  const mfaToken =
    typeof input.mfaChallengeToken === "string" && input.mfaChallengeToken.trim()
      ? input.mfaChallengeToken.trim()
      : undefined;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const res = await sendFyraxbaseJson(
    origin,
    fetchImpl,
    "POST",
    "/api/v1/auth/mfa/totp/verify",
    {
      code,
      ...(challengeId ? { challenge_id: challengeId } : {}),
      ...(mfaToken ? { mfa_challenge_token: mfaToken } : {}),
      ...(input.purpose ? { purpose: input.purpose } : {}),
    },
    mfaToken ? undefined : authHeaders,
    { timeoutMs: opts.timeoutMs }
  );
  return { data: res.data, cookieHeader: res.cookieHeader };
}

/**
 * Standalone helper listing unified online desktop sessions (`GET /api/v1/auth/desktop/sessions`).
 */
export async function listOnlineDesktopSessions(
  opts: DesktopLiteAuthHelperOptions,
  authHeaders: { accessToken?: string; cookieHeader?: string },
  currentSessionId?: string
): Promise<DesktopLiteDeviceSessionsResult> {
  return listDesktopSessions({
    fyraxbaseOrigin: opts.fyraxbaseOrigin,
    fetchImpl: opts.fetchImpl,
    accessToken: authHeaders.accessToken,
    cookieHeader: authHeaders.cookieHeader,
    currentSessionId,
  });
}

/**
 * Standalone helper revoking an online desktop session (`POST /api/v1/auth/desktop/sessions/:id:revoke`).
 */
export async function revokeOnlineDesktopSession(
  opts: DesktopLiteAuthHelperOptions,
  authHeaders: { accessToken?: string; cookieHeader?: string },
  sessionId: string
): Promise<DesktopLiteRevokeSessionResult> {
  return revokeDesktopSession(sessionId, {
    fyraxbaseOrigin: opts.fyraxbaseOrigin,
    fetchImpl: opts.fetchImpl,
    accessToken: authHeaders.accessToken,
    cookieHeader: authHeaders.cookieHeader,
  });
}

export interface DesktopLiteLogger {
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}

export interface CreateDesktopLiteAppOptions {
  /** Optional injected Electron module (useful for tests or custom host wiring). */
  electron?: ElectronModuleLike;
  /** Optional injected fetch implementation (defaults to globalThis.fetch). */
  fetchImpl?: typeof fetch;
  /** Explicit path to preload script (defaults to packaged dist/preload.cjs). */
  preloadPath?: string;
  /** Explicit encrypted session file path (defaults to `<userData>/fyrax-desktop-lite-session.enc.json`). */
  sessionFilePath?: string;
  /** Hook invoked when a validated `<deepLinkScheme>://` URL arrives. */
  onDeepLink?: (url: string) => void;
  /** Optional auto-update check hook invoked when `config.autoUpdate.enabled === true`. */
  onAutoUpdateCheck?: (config: DesktopLiteConfig) => Promise<void> | void;
  /** Optional logger (defaults to console). */
  logger?: DesktopLiteLogger;
  /** When true, creates BrowserWindow with `show: false` (headless smoke / CI verification). */
  headless?: boolean;
  /** Override platform reported by `getAppInfo()` (defaults to `process.platform`). */
  platform?: string;
}

export interface DesktopLiteAppController {
  readonly config: DesktopLiteConfig;
  start(): Promise<ElectronBrowserWindowLike | null>;
  getMainWindow(): ElectronBrowserWindowLike | null;
  getSessionStore(): SecureSessionStore | null;
  getQrAuthEngine(): DesktopQrAuthEngine | null;
  getSessionSnapshot(): DesktopLiteSessionSnapshot;
  handleDeepLink(rawUrl: string): Promise<boolean>;
  dispose(): Promise<void>;
}

interface PendingPkceAuth {
  state: string;
  resolve: (result: { code: string; state: string }) => void;
  reject: (err: Error) => void;
  cleanup: () => void;
}

const DEFAULT_PKCE_TIMEOUT_MS = 180_000;
const MAX_PKCE_TIMEOUT_MS = 600_000;

const VALID_PKCE_PROVIDERS = new Set<DesktopLitePkceProvider>(["wecom", "wechat", "feishu"]);
const VALID_PKCE_TABS = new Set<DesktopLitePkceTab>(["password", "sms", "qr"]);
const VALID_AUTH_WINDOW_MODES = new Set<DesktopLiteAuthWindowMode>([
  "system-browser",
  "embedded-window",
]);

function normalizeOptionalPkceProvider(raw: unknown): DesktopLitePkceProvider | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error('PKCE option "provider" must be a string ("wecom", "wechat", or "feishu").');
  }
  const normalized = raw.trim().toLowerCase() as DesktopLitePkceProvider;
  if (!normalized) {
    return undefined;
  }
  if (!VALID_PKCE_PROVIDERS.has(normalized)) {
    throw new Error(
      `Unsupported PKCE provider "${raw}". Allowed providers: wecom, wechat, feishu.`
    );
  }
  return normalized;
}

function normalizeOptionalPkceTab(raw: unknown): DesktopLitePkceTab | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error('PKCE option "tab" must be a string ("password", "sms", or "qr").');
  }
  const normalized = raw.trim().toLowerCase() as DesktopLitePkceTab;
  if (!normalized) {
    return undefined;
  }
  if (!VALID_PKCE_TABS.has(normalized)) {
    throw new Error(`Unsupported PKCE tab "${raw}". Allowed tabs: password, sms, qr.`);
  }
  return normalized;
}

function normalizeOptionalAuthWindowMode(raw: unknown): DesktopLiteAuthWindowMode | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error(
      'PKCE option "authWindowMode" must be "system-browser" or "embedded-window".'
    );
  }
  const normalized = raw.trim() as DesktopLiteAuthWindowMode;
  if (!normalized) {
    return undefined;
  }
  if (!VALID_AUTH_WINDOW_MODES.has(normalized)) {
    throw new Error(
      `Unsupported authWindowMode "${raw}". Allowed modes: system-browser, embedded-window.`
    );
  }
  return normalized;
}

function isSafeEmbeddedAuthNavigationUrl(
  rawUrl: string,
  config: DesktopLiteConfig,
  allowedLoopbackOrigin?: string
): boolean {
  if (!isSafeExternalUrl(rawUrl)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  const proto = parsed.protocol.toLowerCase();
  if (proto === "https:") {
    // Allow first-party /desktop-auth, FyraBase, and enterprise SSO/IdP HTTPS redirects inside the zero-preload sandbox.
    return Boolean(parsed.hostname);
  }
  if (proto === "http:") {
    if (allowedLoopbackOrigin && parsed.origin === allowedLoopbackOrigin) {
      return true;
    }
    return isOriginAllowed(rawUrl, config);
  }
  return false;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a self-contained branded offline recovery page rendered via data URL on `did-fail-load`.
 * Never leaks internal stack traces, filesystem paths, or tokens.
 */
export function buildOfflineRecoveryHtml(
  config: DesktopLiteConfig,
  details: { errorCode?: number } = {}
): string {
  const safeBrand = escapeHtml(config.brandName);
  const safeSubtitle = escapeHtml(config.productSubtitle || "Fyra Desktop Lite");
  const safeStartUrl = escapeHtml(config.startUrl);
  const safeErrorCode =
    typeof details.errorCode === "number" && Number.isFinite(details.errorCode)
      ? `ERR_${Math.abs(Math.trunc(details.errorCode))}`
      : "NETWORK_UNAVAILABLE";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeBrand} — 连接中断</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: linear-gradient(145deg, #0f172a 0%, #1e293b 100%);
    color: #e2e8f0;
  }
  .card {
    width: 100%;
    max-width: 460px;
    padding: 32px;
    border-radius: 16px;
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(148, 163, 184, 0.24);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
  }
  .badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    letter-spacing: 0.02em;
    background: rgba(56, 189, 248, 0.16);
    color: #7dd3fc;
    margin-bottom: 14px;
  }
  h1 { margin: 0 0 8px; font-size: 22px; font-weight: 600; color: #f8fafc; }
  .subtitle { margin: 0 0 18px; font-size: 13px; color: #94a3b8; }
  p { margin: 0 0 16px; font-size: 14px; line-height: 1.65; color: #cbd5e1; }
  .meta {
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(30, 41, 59, 0.8);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    color: #94a3b8;
    margin-bottom: 22px;
    word-break: break-all;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 11px 18px;
    border-radius: 10px;
    background: #2563eb;
    color: #ffffff;
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
  }
  .btn:hover { background: #1d4ed8; }
</style>
</head>
<body>
  <main class="card">
    <div class="badge">${safeSubtitle}</div>
    <h1>无法连接到 ${safeBrand}</h1>
    <p class="subtitle">当前网络不可用或目标服务暂时无响应，您的本地安全会话凭据仍受系统加密保护。</p>
    <p>请检查网络连接、VPN 或企业内网代理设置后点击下方按钮重新加载应用。</p>
    <div class="meta">状态码：${safeErrorCode}</div>
    <a class="btn" href="${safeStartUrl}">重新连接</a>
  </main>
</body>
</html>`;
}

function buildPkceCallbackHtml(brandName: string, success: boolean): string {
  const safeBrand = escapeHtml(brandName);
  const heading = success ? "登录授权已完成" : "登录授权未完成";
  const body = success
    ? `您已完成 ${safeBrand} 的桌面端身份验证，现在可以关闭此浏览器标签并返回桌面应用。`
    : `未收到有效的授权参数，请返回 ${safeBrand} 重试登录。`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<title>${safeBrand}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; background:#f1f5f9; color:#0f172a; }
  .box { max-width:420px; padding:28px; border-radius:16px; background:#ffffff; border:1px solid rgba(15,23,42,0.1); box-shadow:0 18px 40px rgba(15,23,42,0.1); text-align:center; }
  h1 { margin:0 0 12px; font-size:20px; }
  p { margin:0; font-size:14px; color:#475569; line-height:1.6; }
  @media (prefers-color-scheme: dark) {
    body { background:#0f172a; color:#f8fafc; }
    .box { background:#1e293b; border-color:#334155; box-shadow:0 20px 44px rgba(0,0,0,0.45); }
    p { color:#cbd5e1; }
  }
</style>
</head>
<body><div class="box"><h1>${heading}</h1><p>${body}</p></div></body>
</html>`;
}

async function resolveElectronModule(provided?: ElectronModuleLike): Promise<ElectronModuleLike> {
  if (provided) {
    return provided;
  }
  const moduleId: string = "electron";
  const imported = (await import(moduleId)) as { default?: ElectronModuleLike } & Partial<ElectronModuleLike>;
  const resolved = imported.default ?? imported;
  if (!resolved || !resolved.app || !resolved.BrowserWindow || !resolved.ipcMain || !resolved.shell) {
    throw new Error(
      "Electron runtime APIs are unavailable. Launch the Fyra Desktop Shell inside an Electron main process."
    );
  }
  return resolved as ElectronModuleLike;
}

function resolveDefaultPreloadPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const distCandidate = resolve(here, "preload.cjs");
  if (existsSync(distCandidate)) {
    return distCandidate;
  }
  return resolve(here, "..", "dist", "preload.cjs");
}

function assertAuthorizedSender(
  event: ElectronIpcMainInvokeEventLike | undefined,
  config: DesktopLiteConfig
): string {
  const senderUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || "";
  if (!senderUrl || !isOriginAllowed(senderUrl, config)) {
    throw new Error("IPC caller origin is not allowlisted.");
  }
  return senderUrl;
}

function sanitizeFileFilters(
  filters: DesktopLitePickFilesOptions["filters"]
): Array<{ name: string; extensions: string[] }> | undefined {
  if (!Array.isArray(filters)) {
    return undefined;
  }
  const result: Array<{ name: string; extensions: string[] }> = [];
  for (const item of filters.slice(0, 16)) {
    if (!item || typeof item.name !== "string" || !Array.isArray(item.extensions)) {
      continue;
    }
    const name = item.name.trim().slice(0, 64);
    const extensions = item.extensions
      .filter((ext): ext is string => typeof ext === "string")
      .map((ext) => ext.trim().replace(/^\./, "").toLowerCase())
      .filter((ext) => /^[a-z0-9]{1,16}$/.test(ext));
    if (name && extensions.length > 0) {
      result.push({ name, extensions });
    }
  }
  return result.length > 0 ? result : undefined;
}

export function createDesktopLiteApp(
  configInput: DesktopLiteConfigInput | DesktopLiteConfig,
  options: CreateDesktopLiteAppOptions = {}
): DesktopLiteAppController {
  // Validate fail-closed immediately at construction time.
  const config = validateDesktopLiteConfig(configInput);
  const logger: DesktopLiteLogger = options.logger ?? console;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const platform = options.platform ?? process.platform;

  let electronRef: ElectronModuleLike | null = null;
  let mainWindow: ElectronBrowserWindowLike | null = null;
  let activeAuthWindow: ElectronBrowserWindowLike | null = null;
  let sessionStore: SecureSessionStore | null = null;
  let qrAuthEngine: DesktopQrAuthEngine | null = null;
  let totpMfaManager: DesktopTotpMfaManager | null = null;
  let trayRef: ElectronTrayInstanceLike | null = null;
  let pendingPkce: PendingPkceAuth | null = null;
  let registeredChannels: string[] = [];
  let started = false;

  async function requestFyraxbaseJson(
    method: "GET" | "POST" | "DELETE" | "PATCH",
    apiPath: string,
    body?: Record<string, unknown>,
    authHeaders?: { accessToken?: string; cookieHeader?: string }
  ): Promise<{ status: number; data: Record<string, unknown>; cookieHeader?: string }> {
    const res = await sendFyraxbaseJson(
      config.fyraxbaseOrigin,
      fetchImpl,
      method,
      apiPath,
      body,
      authHeaders
    );
    return { status: res.status, data: res.data, cookieHeader: res.cookieHeader };
  }

  function broadcastSessionSnapshot(snapshot: DesktopLiteSessionSnapshot): void {
    if (!electronRef) {
      return;
    }
    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (win.isDestroyed() || win === activeAuthWindow) {
        continue;
      }
      const currentUrl = win.webContents.getURL();
      if (currentUrl && isOriginAllowed(currentUrl, config)) {
        win.webContents.send(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED, snapshot);
      }
    }
  }

  function broadcastQrStatusEvent(event: DesktopLiteQrStatusEvent): void {
    if (!electronRef) {
      return;
    }
    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (win.isDestroyed() || win === activeAuthWindow) {
        continue;
      }
      const currentUrl = win.webContents.getURL();
      if (currentUrl && isOriginAllowed(currentUrl, config)) {
        win.webContents.send(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_STATUS_CHANGED, event);
      }
    }
  }

  async function finalizeAuthSession(
    authMethod: "password" | "sms",
    payload: Record<string, unknown>,
    cookieHeader: string | undefined,
    fallbackUsername: string
  ): Promise<DesktopLiteSessionSnapshot> {
    if (!sessionStore) {
      throw new Error("Session store is not initialized.");
    }

    const stored = await buildStoredDesktopSession({
      fyraxbaseOrigin: config.fyraxbaseOrigin,
      fetchImpl,
      authMethod,
      payload,
      cookieHeader,
      fallbackUsername,
    });

    sessionStore.saveSession(stored);
    const snapshot = sessionStore.toPublicSessionSnapshot(stored);
    broadcastSessionSnapshot(snapshot);
    return snapshot;
  }

  async function runPkceSignIn(
    pkceOptions: DesktopLitePkceSignInOptions = {}
  ): Promise<DesktopLiteSessionSnapshot> {
    if (!electronRef || !sessionStore) {
      throw new Error("Desktop shell is not started.");
    }

    const validatedProvider = normalizeOptionalPkceProvider(pkceOptions.provider);
    const validatedTab = normalizeOptionalPkceTab(pkceOptions.tab);
    const authWindowMode =
      normalizeOptionalAuthWindowMode(pkceOptions.authWindowMode) ?? config.authWindowMode;

    const defaultAuthorizeOrigin = new URL(config.startUrl).origin;
    const authorizeOrigin =
      typeof pkceOptions.authorizeBaseUrl === "string" && pkceOptions.authorizeBaseUrl.trim()
        ? pkceOptions.authorizeBaseUrl.trim().replace(/\/+$/, "")
        : defaultAuthorizeOrigin;

    if (!isOriginAllowed(authorizeOrigin, config)) {
      throw new Error("PKCE authorizeBaseUrl is not in allowedOrigins.");
    }

    if (pendingPkce) {
      pendingPkce.reject(new Error("Previous PKCE sign-in superseded by a new request."));
      pendingPkce.cleanup();
      pendingPkce = null;
    }

    const pkce = createPkceChallengePair();
    const clientId =
      typeof pkceOptions.clientId === "string" && pkceOptions.clientId.trim()
        ? pkceOptions.clientId.trim().slice(0, 128)
        : config.appId;
    const deviceName =
      typeof pkceOptions.deviceName === "string" && pkceOptions.deviceName.trim()
        ? pkceOptions.deviceName.trim().slice(0, 128)
        : `${config.brandName} (${osHostname()})`;
    const timeoutMs =
      typeof pkceOptions.timeoutMs === "number" &&
      Number.isFinite(pkceOptions.timeoutMs) &&
      pkceOptions.timeoutMs >= 5_000
        ? Math.min(pkceOptions.timeoutMs, MAX_PKCE_TIMEOUT_MS)
        : DEFAULT_PKCE_TIMEOUT_MS;

    let redirectUri: string;
    let allowedLoopbackOrigin: string | undefined;
    let loopbackServer: Server | null = null;
    let authWindow: ElectronBrowserWindowLike | null = null;
    let closingAuthWindowProgrammatically = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupPkce = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (loopbackServer) {
        loopbackServer.close();
        loopbackServer = null;
      }
      if (authWindow) {
        const winToClose = authWindow;
        authWindow = null;
        if (activeAuthWindow === winToClose) {
          activeAuthWindow = null;
        }
        if (!winToClose.isDestroyed()) {
          closingAuthWindowProgrammatically = true;
          try {
            winToClose.close();
          } finally {
            closingAuthWindowProgrammatically = false;
          }
        }
      }
      if (pendingPkce?.state === pkce.state) {
        pendingPkce = null;
      }
    };

    const callbackPromise = new Promise<{ code: string; state: string }>((resolveCb, rejectCb) => {
      pendingPkce = {
        state: pkce.state,
        resolve: (val) => {
          cleanupPkce();
          resolveCb(val);
        },
        reject: (err) => {
          cleanupPkce();
          rejectCb(err);
        },
        cleanup: cleanupPkce,
      };

      timer = setTimeout(() => {
        pendingPkce?.reject(new Error("PKCE sign-in timed out waiting for browser authorization."));
      }, timeoutMs);
    });

    if (pkceOptions.useDeepLink) {
      redirectUri = `${config.deepLinkScheme}://auth/callback`;
    } else {
      loopbackServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
        if (reqUrl.pathname !== "/callback") {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not Found");
          return;
        }
        const code = reqUrl.searchParams.get("code") ?? "";
        const returnedState = reqUrl.searchParams.get("state") ?? "";
        const ok = Boolean(code && returnedState && timingSafeEqualStrings(returnedState, pkce.state));
        res.writeHead(ok ? 200 : 400, {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        });
        res.end(buildPkceCallbackHtml(config.brandName, ok));

        if (ok) {
          pendingPkce?.resolve({ code, state: returnedState });
        } else {
          pendingPkce?.reject(new Error("PKCE callback validation failed (invalid code or state)."));
        }
      });

      try {
        await new Promise<void>((resolveListen, rejectListen) => {
          loopbackServer!.once("error", rejectListen);
          loopbackServer!.listen(0, "127.0.0.1", () => resolveListen());
        });
      } catch (err) {
        cleanupPkce();
        throw err;
      }
      const address = loopbackServer.address();
      if (!address || typeof address === "string") {
        cleanupPkce();
        throw new Error("Failed to bind ephemeral loopback port for PKCE callback.");
      }
      allowedLoopbackOrigin = `http://127.0.0.1:${address.port}`;
      redirectUri = `${allowedLoopbackOrigin}/callback`;
    }

    const authorizeUrl = new URL("/desktop-auth", authorizeOrigin);
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("code_challenge", pkce.codeChallenge);
    authorizeUrl.searchParams.set("code_challenge_method", pkce.codeChallengeMethod);
    authorizeUrl.searchParams.set("state", pkce.state);
    authorizeUrl.searchParams.set("device_name", deviceName);
    if (validatedProvider) {
      authorizeUrl.searchParams.set("provider", validatedProvider);
    }
    if (validatedTab) {
      authorizeUrl.searchParams.set("tab", validatedTab);
    }

    const authorizeUrlStr = authorizeUrl.toString();
    if (!isSafeExternalUrl(authorizeUrlStr)) {
      cleanupPkce();
      throw new Error("Constructed PKCE authorization URL failed safety validation.");
    }

    if (authWindowMode === "embedded-window") {
      try {
        const embeddedWin = new electronRef.BrowserWindow({
          width: 520,
          height: 700,
          minWidth: 420,
          minHeight: 560,
          title: `${config.brandName} — 安全登录`,
          show: !options.headless,
          autoHideMenuBar: true,
          ...(mainWindow && !mainWindow.isDestroyed() ? { parent: mainWindow } : {}),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            webviewTag: false,
          },
        });
        authWindow = embeddedWin;
        activeAuthWindow = embeddedWin;

        const deepLinkCallbackPrefix = `${config.deepLinkScheme}://auth/callback`;
        const handleEmbeddedNavigation = (url: string, preventDefault: () => void) => {
          if (
            pkceOptions.useDeepLink &&
            typeof url === "string" &&
            url.trim().toLowerCase().startsWith(deepLinkCallbackPrefix)
          ) {
            preventDefault();
            void handleDeepLink(url);
            return;
          }
          if (isSafeEmbeddedAuthNavigationUrl(url, config, allowedLoopbackOrigin)) {
            return;
          }
          preventDefault();
          logger.warn(`[fyrax-desktop-lite] Blocked disallowed embedded auth navigation: ${url}`);
        };

        embeddedWin.webContents.setWindowOpenHandler(({ url }) => {
          if (isSafeEmbeddedAuthNavigationUrl(url, config, allowedLoopbackOrigin)) {
            void Promise.resolve(embeddedWin.loadURL(url)).catch((err) => {
              logger.warn("[fyrax-desktop-lite] Failed to load embedded auth popup URL.", err);
            });
          } else {
            logger.warn(`[fyrax-desktop-lite] Blocked disallowed embedded auth popup URL: ${url}`);
          }
          return { action: "deny" };
        });

        embeddedWin.webContents.on("will-navigate", (event, url) => {
          handleEmbeddedNavigation(url, () => event.preventDefault());
        });

        embeddedWin.webContents.on("will-redirect", (event, url) => {
          handleEmbeddedNavigation(url, () => event.preventDefault());
        });

        embeddedWin.on("closed", () => {
          if (authWindow === embeddedWin) {
            authWindow = null;
          }
          if (activeAuthWindow === embeddedWin) {
            activeAuthWindow = null;
          }
          if (!closingAuthWindowProgrammatically && pendingPkce?.state === pkce.state) {
            pendingPkce.reject(new Error("PKCE sign-in cancelled: authentication window was closed."));
          }
        });

        await Promise.resolve(embeddedWin.loadURL(authorizeUrlStr));
      } catch (err) {
        cleanupPkce();
        throw err;
      }
    } else {
      try {
        await electronRef.shell.openExternal(authorizeUrlStr);
      } catch (err) {
        cleanupPkce();
        throw err;
      }
    }

    const { code } = await callbackPromise;

    const exchanged = await requestFyraxbaseJson("POST", "/api/v1/auth/desktop/token", {
      clientId,
      code,
      codeVerifier: pkce.codeVerifier,
      redirectUri,
    });

    const accessToken =
      typeof exchanged.data.accessToken === "string" ? exchanged.data.accessToken.trim() : "";
    if (!accessToken) {
      throw new Error("FyraBase desktop token exchange did not return an accessToken.");
    }

    const desktopSession =
      typeof exchanged.data.session === "object" && exchanged.data.session !== null
        ? (exchanged.data.session as Record<string, unknown>)
        : {};
    const user = extractUserSnapshot(desktopSession);
    const stored: StoredDesktopSession = {
      schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
      authenticated: true,
      authMethod: "pkce",
      accessToken,
      ...(typeof desktopSession.sessionId === "string"
        ? { sessionId: desktopSession.sessionId }
        : {}),
      ...(typeof desktopSession.expiresAt === "string"
        ? { expiresAt: desktopSession.expiresAt }
        : {}),
      ...(typeof desktopSession.tenantId === "string"
        ? { tenantId: desktopSession.tenantId }
        : user.tenantId
          ? { tenantId: user.tenantId }
          : {}),
      ...(user.tenantCode ? { tenantCode: user.tenantCode } : {}),
      ...(user.workspaceId ? { workspaceId: user.workspaceId } : {}),
      user,
      updatedAt: new Date().toISOString(),
    };

    sessionStore.saveSession(stored);
    const snapshot = sessionStore.toPublicSessionSnapshot(stored);
    broadcastSessionSnapshot(snapshot);
    focusMainWindow();
    return snapshot;
  }

  async function handleDeepLink(rawUrl: string): Promise<boolean> {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) {
      return false;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return false;
    }

    const expectedProtocol = `${config.deepLinkScheme}:`;
    if (parsed.protocol.toLowerCase() !== expectedProtocol) {
      return false;
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return false;
    }

    // Complete pending PKCE flow when callback matches `<scheme>://auth/callback`.
    if (
      pendingPkce &&
      parsed.hostname.toLowerCase() === "auth" &&
      parsed.pathname === "/callback"
    ) {
      const code = parsed.searchParams.get("code") ?? "";
      const returnedState = parsed.searchParams.get("state") ?? "";
      if (code && returnedState && timingSafeEqualStrings(returnedState, pendingPkce.state)) {
        pendingPkce.resolve({ code, state: returnedState });
        focusMainWindow();
        return true;
      }
      pendingPkce.reject(new Error("Deep-link PKCE callback state mismatch."));
      return false;
    }

    focusMainWindow();
    options.onDeepLink?.(parsed.toString());
    return true;
  }

  function focusMainWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  }

  function registerIpcHandlers(electron: ElectronModuleLike): void {
    const { ipcMain, shell, dialog, Notification } = electron;

    const handleAuthorized = (
      channel: string,
      handler: (event: ElectronIpcMainInvokeEventLike, ...args: unknown[]) => unknown
    ) => {
      ipcMain.handle(channel, (event, ...args) => {
        assertAuthorizedSender(event, config);
        return handler(event, ...args);
      });
      registeredChannels.push(channel);
    };

    handleAuthorized(DESKTOP_LITE_IPC_CHANNELS.GET_APP_INFO, (): DesktopLiteAppInfo => ({
      schemaVersion: DESKTOP_LITE_BRIDGE_SCHEMA_VERSION,
      appId: config.appId,
      brandName: config.brandName,
      productSubtitle: config.productSubtitle,
      version: config.version,
      platform,
      mode: "lite",
      fyraxbaseOrigin: config.fyraxbaseOrigin,
      harnessServerUrl: config.harnessServerUrl,
      deepLinkScheme: config.deepLinkScheme,
      authWindowMode: config.authWindowMode,
      features: { ...config.features },
    }));

    handleAuthorized(DESKTOP_LITE_IPC_CHANNELS.AUTH_GET_SESSION, (): DesktopLiteSessionSnapshot => {
      if (!sessionStore) {
        return {
          authenticated: false,
          user: null,
          storageMode: "memory-only",
          updatedAt: new Date().toISOString(),
        };
      }
      return sessionStore.toPublicSessionSnapshot();
    });

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PASSWORD,
      async (_event, rawInput): Promise<DesktopLiteSessionSnapshot> => {
        const input = (rawInput ?? {}) as Partial<DesktopLitePasswordSignInInput>;
        const username = typeof input.username === "string" ? input.username.trim() : "";
        const password = typeof input.password === "string" ? input.password : "";
        const scope =
          typeof input.scope === "string" && input.scope.trim()
            ? input.scope.trim().slice(0, 64)
            : undefined;
        if (!username || username.length > 256 || !password || password.length > 512) {
          throw new Error("Username and password are required.");
        }

        let res;
        try {
          res = await requestFyraxbaseJson("POST", "/api/v1/auth/login", {
            username,
            password,
            ...(scope ? { scope } : {}),
          });
        } catch (err) {
          if (isCaptchaRequiredError(err)) {
            throw toCaptchaBrowserRequiredError(err, "password");
          }
          throw err;
        }
        const mfaRequired = parseMfaRequiredResponse(res.data);
        if (mfaRequired) {
          if (!totpMfaManager) {
            throw new Error("MFA manager is not initialized.");
          }
          return totpMfaManager.registerLoginChallenge(mfaRequired, "password", username);
        }
        return finalizeAuthSession("password", res.data, res.cookieHeader, username);
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SEND_SMS_CODE,
      async (_event, rawInput): Promise<DesktopLiteSendSmsCodeResult> => {
        const input = (rawInput ?? {}) as Partial<DesktopLiteSendSmsCodeInput>;
        const phone = typeof input.phone === "string" ? input.phone.trim() : "";
        if (!phone || !/^[+0-9 -]{6,32}$/.test(phone)) {
          throw new Error("A valid phone number is required.");
        }
        let res;
        try {
          res = await requestFyraxbaseJson("POST", "/api/v1/auth/sms/send", { phone });
        } catch (err) {
          if (isCaptchaRequiredError(err)) {
            throw toCaptchaBrowserRequiredError(err, "sms_send");
          }
          throw err;
        }
        return {
          status: typeof res.data.status === "string" ? res.data.status : "accepted",
          expiresInSeconds:
            typeof res.data.expiresInSeconds === "number" ? res.data.expiresInSeconds : 300,
          cooldownSeconds:
            typeof res.data.cooldownSeconds === "number" ? res.data.cooldownSeconds : 60,
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_SMS,
      async (_event, rawInput): Promise<DesktopLiteSessionSnapshot> => {
        const input = (rawInput ?? {}) as Partial<DesktopLiteSmsSignInInput>;
        const phone = typeof input.phone === "string" ? input.phone.trim() : "";
        const code = typeof input.code === "string" ? input.code.trim() : "";
        if (!phone || !/^[+0-9 -]{6,32}$/.test(phone) || !code || code.length > 16) {
          throw new Error("Phone number and SMS verification code are required.");
        }
        let res;
        try {
          res = await requestFyraxbaseJson("POST", "/api/v1/auth/sms/login", { phone, code });
        } catch (err) {
          if (isCaptchaRequiredError(err)) {
            throw toCaptchaBrowserRequiredError(err, "sms_login");
          }
          throw err;
        }
        const mfaRequired = parseMfaRequiredResponse(res.data);
        if (mfaRequired) {
          if (!totpMfaManager) {
            throw new Error("MFA manager is not initialized.");
          }
          return totpMfaManager.registerLoginChallenge(mfaRequired, "sms", phone);
        }
        return finalizeAuthSession("sms", res.data, res.cookieHeader, phone);
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_IN_PKCE,
      async (_event, rawOptions): Promise<DesktopLiteSessionSnapshot> => {
        const pkceOptions =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as DesktopLitePkceSignInOptions)
            : {};
        return runPkceSignIn(pkceOptions);
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_START,
      async (_event, rawOptions): Promise<DesktopLiteQrChallengeSnapshot> => {
        if (!qrAuthEngine) {
          throw new Error("QR authentication engine is not initialized.");
        }
        const qrOptions =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as DesktopLiteQrSignInOptions)
            : {};
        // Cancel superseded pending challenges before starting a new QR session.
        qrAuthEngine.cancelChallenge();
        return qrAuthEngine.createChallenge(qrOptions);
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_STATUS,
      async (_event, rawChallengeId): Promise<DesktopLiteQrStatusSnapshot> => {
        if (!qrAuthEngine) {
          throw new Error("QR authentication engine is not initialized.");
        }
        return qrAuthEngine.pollStatus(String(rawChallengeId ?? ""));
      }
    );

    // Backwards-compatible v2.1 grouped QR channels (`qrLogin.createChallenge` / `qrLogin.pollStatus`)
    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CREATE,
      async (_event, rawOptions): Promise<DesktopLiteQrChallengeSnapshot> => {
        if (!qrAuthEngine) {
          throw new Error("QR authentication engine is not initialized.");
        }
        const opts =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as DesktopLiteQrChallengeCreateOptions)
            : {};
        return qrAuthEngine.createChallenge({
          clientId: opts.clientId,
          deviceName: opts.deviceName,
          autoPoll: false,
        });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_POLL,
      async (_event, rawChallengeId): Promise<DesktopLiteQrStatusSnapshot> => {
        if (!qrAuthEngine) {
          throw new Error("QR authentication engine is not initialized.");
        }
        return qrAuthEngine.pollStatus(String(rawChallengeId ?? ""));
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_EXCHANGE,
      async (_event, rawChallengeOrInput): Promise<DesktopLiteSessionSnapshot> => {
        if (!qrAuthEngine) {
          throw new Error("QR authentication engine is not initialized.");
        }
        if (
          typeof rawChallengeOrInput === "object" &&
          rawChallengeOrInput !== null &&
          !Array.isArray(rawChallengeOrInput)
        ) {
          const input = rawChallengeOrInput as Partial<DesktopLiteQrExchangeInput>;
          return qrAuthEngine.exchangeChallenge(
            String(input.challengeId ?? ""),
            typeof input.deviceName === "string" ? input.deviceName : undefined
          );
        }
        return qrAuthEngine.exchangeChallenge(String(rawChallengeOrInput ?? ""));
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CANCEL,
      (_event, rawChallengeId): DesktopLiteCancelQrResult => {
        if (!qrAuthEngine) {
          return { cancelled: false, canceled: false };
        }
        const id =
          typeof rawChallengeId === "string" && rawChallengeId.trim() ? rawChallengeId : undefined;
        const cancelled = qrAuthEngine.cancelChallenge(id);
        return { cancelled, canceled: cancelled };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY,
      async (_event, rawInput): Promise<DesktopLiteVerifyTotpResult> => {
        if (!totpMfaManager) {
          throw new Error("MFA manager is not initialized.");
        }
        const input = (rawInput ?? {}) as Partial<DesktopLiteVerifyTotpInput>;
        return totpMfaManager.verifyTotp({
          code: String(input.code ?? ""),
          ...(typeof input.challengeId === "string" ? { challengeId: input.challengeId } : {}),
          ...(typeof input.mfaChallengeToken === "string"
            ? { mfaChallengeToken: input.mfaChallengeToken }
            : {}),
          ...(input.purpose === "login_2fa" || input.purpose === "step_up"
            ? { purpose: input.purpose }
            : {}),
        });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_ENROLL,
      async (): Promise<DesktopLiteTotpEnrollResult> => {
        if (!totpMfaManager) {
          throw new Error("MFA manager is not initialized.");
        }
        return totpMfaManager.enrollTotp();
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY_ENROLLMENT,
      async (_event, rawInput): Promise<DesktopLiteTotpVerifyEnrollmentResult> => {
        if (!totpMfaManager) {
          throw new Error("MFA manager is not initialized.");
        }
        const input = (rawInput ?? {}) as Partial<DesktopLiteTotpVerifyEnrollmentInput>;
        return totpMfaManager.verifyTotpEnrollment({ code: String(input.code ?? "") });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_DISABLE,
      async (_event, rawInput): Promise<DesktopLiteDisableTotpResult> => {
        if (!totpMfaManager) {
          throw new Error("MFA manager is not initialized.");
        }
        const input = (rawInput ?? {}) as Partial<DesktopLiteDisableTotpInput>;
        return totpMfaManager.disableTotp({
          ...(typeof input.currentPassword === "string"
            ? { currentPassword: input.currentPassword }
            : {}),
          ...(typeof input.code === "string" ? { code: input.code } : {}),
        });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_LIST_DESKTOP_SESSIONS,
      async (): Promise<DesktopLiteDeviceSessionsResult> => {
        const existing = sessionStore?.loadSession();
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("An authenticated session is required to list online devices.");
        }
        return listDesktopSessions({
          fyraxbaseOrigin: config.fyraxbaseOrigin,
          fetchImpl,
          accessToken: existing.accessToken,
          cookieHeader: existing.cookieHeader,
          currentSessionId: existing.sessionId,
        });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      async (_event, rawSessionId): Promise<DesktopLiteRevokeSessionResult> => {
        const existing = sessionStore?.loadSession();
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("An authenticated session is required to revoke an online device.");
        }
        const result = await revokeDesktopSession(String(rawSessionId ?? ""), {
          fyraxbaseOrigin: config.fyraxbaseOrigin,
          fetchImpl,
          accessToken: existing.accessToken,
          cookieHeader: existing.cookieHeader,
          currentSessionId: existing.sessionId,
        });
        if (result.revokedCurrentSession && sessionStore) {
          sessionStore.clearSession();
          broadcastSessionSnapshot(sessionStore.toPublicSessionSnapshot(null));
        }
        return result;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      async (): Promise<DesktopLiteSessionSnapshot> => {
        qrAuthEngine?.cancelChallenge();
        totpMfaManager?.dispose();
        if (!sessionStore) {
          return {
            authenticated: false,
            user: null,
            storageMode: "memory-only",
            updatedAt: new Date().toISOString(),
          };
        }
        const existing = sessionStore.loadSession();
        try {
          if (
            (existing?.authMethod === "pkce" || existing?.authMethod === "qr") &&
            existing.sessionId &&
            (existing.accessToken || existing.cookieHeader)
          ) {
            await revokeDesktopSession(existing.sessionId, {
              fyraxbaseOrigin: config.fyraxbaseOrigin,
              fetchImpl,
              accessToken: existing.accessToken,
              cookieHeader: existing.cookieHeader,
              currentSessionId: existing.sessionId,
            });
          } else if (existing?.accessToken || existing?.cookieHeader) {
            await requestFyraxbaseJson("POST", "/api/v1/auth/logout", undefined, {
              accessToken: existing.accessToken,
              cookieHeader: existing.cookieHeader,
            });
          }
        } catch (err) {
          logger.warn("[fyrax-desktop-lite] Remote sign-out request failed; clearing local session.", err);
        } finally {
          sessionStore.clearSession();
        }
        const snapshot = sessionStore.toPublicSessionSnapshot(null);
        broadcastSessionSnapshot(snapshot);
        return snapshot;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
      async (_event, rawUrl): Promise<{ opened: boolean }> => {
        if (typeof rawUrl !== "string" || !isSafeExternalUrl(rawUrl)) {
          throw new Error("Blocked unsafe external URL.");
        }
        await shell.openExternal(rawUrl.trim());
        return { opened: true };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SHELL_NOTIFY,
      (_event, rawInput): { shown: boolean } => {
        const input = (rawInput ?? {}) as Partial<DesktopLiteNotifyInput>;
        const title =
          typeof input.title === "string"
            ? input.title.replace(/[\r\n\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120)
            : "";
        const body =
          typeof input.body === "string"
            ? input.body.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500)
            : "";
        if (!title || !body) {
          throw new Error("Notification title and body are required.");
        }
        if (!Notification || (Notification.isSupported && !Notification.isSupported())) {
          return { shown: false };
        }
        const instance = new Notification({
          title,
          body,
          silent: Boolean(input.silent),
        });
        instance.show();
        return { shown: true };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SHELL_PICK_FILES,
      async (_event, rawOptions): Promise<DesktopLitePickFilesResult> => {
        const opts =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as DesktopLitePickFilesOptions)
            : {};
        const properties: Array<"openFile" | "openDirectory" | "multiSelections"> = [
          opts.directories ? "openDirectory" : "openFile",
        ];
        if (opts.multiSelections) {
          properties.push("multiSelections");
        }
        const filters = sanitizeFileFilters(opts.filters);
        const dialogResult = await dialog.showOpenDialog(mainWindow ?? undefined, {
          ...(typeof opts.title === "string" && opts.title.trim()
            ? { title: opts.title.trim().slice(0, 120) }
            : {}),
          ...(typeof opts.buttonLabel === "string" && opts.buttonLabel.trim()
            ? { buttonLabel: opts.buttonLabel.trim().slice(0, 48) }
            : {}),
          properties,
          ...(filters ? { filters } : {}),
        });
        return {
          canceled: Boolean(dialogResult.canceled),
          filePaths: Array.isArray(dialogResult.filePaths)
            ? dialogResult.filePaths.map((p) => String(p))
            : [],
        };
      }
    );

    handleAuthorized(DESKTOP_LITE_IPC_CHANNELS.WINDOW_MINIMIZE, (): void => {
      mainWindow?.minimize();
    });

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE,
      (): { maximized: boolean } => {
        if (!mainWindow) {
          return { maximized: false };
        }
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
          return { maximized: false };
        }
        mainWindow.maximize();
        return { maximized: true };
      }
    );

    handleAuthorized(DESKTOP_LITE_IPC_CHANNELS.WINDOW_CLOSE, (): void => {
      mainWindow?.close();
    });

    handleAuthorized(DESKTOP_LITE_IPC_CHANNELS.WINDOW_SET_TITLE, (_event, rawTitle): void => {
      if (typeof rawTitle !== "string") {
        throw new Error("Window title must be a string.");
      }
      const cleaned = rawTitle.replace(/[\r\n\u0000-\u001f\u007f]/g, " ").trim().slice(0, 160);
      if (!cleaned) {
        throw new Error("Window title must not be empty.");
      }
      mainWindow?.setTitle(cleaned);
    });
  }

  function createMainWindow(electron: ElectronModuleLike): ElectronBrowserWindowLike {
    const preloadPath = options.preloadPath ?? resolveDefaultPreloadPath();
    const win = new electron.BrowserWindow({
      width: config.window.width,
      height: config.window.height,
      minWidth: config.window.minWidth,
      minHeight: config.window.minHeight,
      title: config.brandName,
      show: !options.headless,
      autoHideMenuBar: true,
      titleBarStyle: config.window.titleBarStyle,
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInWorker: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
      },
    });

    const handleNavigationUrl = (url: string, preventDefault: () => void) => {
      if (isOriginAllowed(url, config)) {
        return;
      }
      preventDefault();
      if (isSafeExternalUrl(url)) {
        void electron.shell.openExternal(url).catch((err) => {
          logger.warn("[fyrax-desktop-lite] Failed to open external URL.", err);
        });
      } else {
        logger.warn(`[fyrax-desktop-lite] Blocked disallowed navigation target: ${url}`);
      }
    };

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isOriginAllowed(url, config)) {
        void Promise.resolve(win.loadURL(url)).catch((err) => {
          logger.warn("[fyrax-desktop-lite] Failed to load allowlisted URL.", err);
        });
      } else if (isSafeExternalUrl(url)) {
        void electron.shell.openExternal(url).catch((err) => {
          logger.warn("[fyrax-desktop-lite] Failed to open external popup URL.", err);
        });
      } else {
        logger.warn(`[fyrax-desktop-lite] Blocked disallowed popup URL: ${url}`);
      }
      return { action: "deny" };
    });

    win.webContents.on("will-navigate", (event, url) => {
      handleNavigationUrl(url, () => event.preventDefault());
    });

    win.webContents.on("will-redirect", (event, url) => {
      handleNavigationUrl(url, () => event.preventDefault());
    });

    win.webContents.on(
      "did-fail-load",
      (_event, errorCode, _errorDescription, _validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) {
          return;
        }
        const html = buildOfflineRecoveryHtml(config, { errorCode });
        const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
        void Promise.resolve(win.loadURL(dataUrl)).catch((err) => {
          logger.error("[fyrax-desktop-lite] Failed to render offline recovery page.", err);
        });
      }
    );

    win.on("closed", () => {
      if (mainWindow === win) {
        mainWindow = null;
      }
    });

    mainWindow = win;
    void Promise.resolve(win.loadURL(config.startUrl)).catch((err) => {
      logger.error("[fyrax-desktop-lite] Initial loadURL failed.", err);
    });

    return win;
  }

  function setupTrayIfConfigured(electron: ElectronModuleLike): void {
    if (!config.tray || options.headless || !electron.Tray) {
      return;
    }
    if (!config.trayIconPath || !existsSync(config.trayIconPath)) {
      return;
    }
    try {
      const tray = new electron.Tray(config.trayIconPath);
      tray.setToolTip(config.brandName);
      if (electron.Menu) {
        const menu = electron.Menu.buildFromTemplate([
          {
            label: `显示 ${config.brandName}`,
            click: () => focusMainWindow(),
          },
          {
            label: "重新加载",
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                void Promise.resolve(mainWindow.loadURL(config.startUrl));
              }
            },
          },
          { type: "separator" },
          {
            label: "退出",
            click: () => electron.app.quit(),
          },
        ]);
        tray.setContextMenu(menu);
      }
      tray.on("click", () => focusMainWindow());
      tray.on("double-click", () => focusMainWindow());
      trayRef = tray;
    } catch (err) {
      logger.warn("[fyrax-desktop-lite] Tray initialization skipped.", err);
    }
  }

  function findDeepLinkArg(argv: string[]): string | undefined {
    const prefix = `${config.deepLinkScheme}://`;
    return argv.find((arg) => typeof arg === "string" && arg.toLowerCase().startsWith(prefix));
  }

  async function start(): Promise<ElectronBrowserWindowLike | null> {
    if (started && mainWindow && !mainWindow.isDestroyed()) {
      focusMainWindow();
      return mainWindow;
    }

    const electron = await resolveElectronModule(options.electron);
    electronRef = electron;

    electron.app.setName?.(config.brandName);
    electron.app.setAppUserModelId?.(config.appId);

    if (config.singleInstance) {
      const gotLock = electron.app.requestSingleInstanceLock();
      if (!gotLock) {
        electron.app.quit();
        return null;
      }
      electron.app.on("second-instance", (_event, argv) => {
        const deepLink = findDeepLinkArg(argv);
        if (deepLink) {
          void handleDeepLink(deepLink);
        } else {
          focusMainWindow();
        }
      });
    }

    try {
      electron.app.setAsDefaultProtocolClient(config.deepLinkScheme);
    } catch (err) {
      logger.warn("[fyrax-desktop-lite] Protocol registration skipped.", err);
    }

    electron.app.on("open-url", (event, url) => {
      event.preventDefault();
      void handleDeepLink(url);
    });

    await electron.app.whenReady();

    const sessionFilePath =
      options.sessionFilePath ??
      join(electron.app.getPath("userData"), "fyrax-desktop-lite-session.enc.json");
    sessionStore = new SecureSessionStore({
      filePath: sessionFilePath,
      safeStorage: electron.safeStorage ?? null,
    });

    qrAuthEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: config.fyraxbaseOrigin,
      sessionStore,
      fetchImpl,
      onSessionChange: broadcastSessionSnapshot,
      onQrStatusChange: broadcastQrStatusEvent,
    });

    totpMfaManager = new DesktopTotpMfaManager({
      fyraxbaseOrigin: config.fyraxbaseOrigin,
      sessionStore,
      fetchImpl,
      onSessionChange: broadcastSessionSnapshot,
    });

    registerIpcHandlers(electron);
    const win = createMainWindow(electron);
    setupTrayIfConfigured(electron);

    electron.app.on("window-all-closed", () => {
      if (platform !== "darwin") {
        electron.app.quit();
      }
    });

    electron.app.on("activate", () => {
      if (electron.BrowserWindow.getAllWindows().length === 0) {
        createMainWindow(electron);
      } else {
        focusMainWindow();
      }
    });

    const initialDeepLink = findDeepLinkArg(process.argv);
    if (initialDeepLink) {
      void handleDeepLink(initialDeepLink);
    }

    if (config.autoUpdate.enabled && options.onAutoUpdateCheck) {
      void Promise.resolve(options.onAutoUpdateCheck(config)).catch((err) => {
        logger.warn("[fyrax-desktop-lite] Auto-update hook failed.", err);
      });
    }

    started = true;
    return win;
  }

  async function dispose(): Promise<void> {
    if (pendingPkce) {
      pendingPkce.reject(new Error("Desktop shell disposed."));
      pendingPkce.cleanup();
      pendingPkce = null;
    }
    if (activeAuthWindow && !activeAuthWindow.isDestroyed()) {
      activeAuthWindow.close();
    }
    activeAuthWindow = null;
    if (qrAuthEngine) {
      qrAuthEngine.dispose();
      qrAuthEngine = null;
    }
    if (totpMfaManager) {
      totpMfaManager.dispose();
      totpMfaManager = null;
    }
    if (electronRef) {
      for (const channel of registeredChannels) {
        electronRef.ipcMain.removeHandler(channel);
      }
    }
    registeredChannels = [];
    if (trayRef) {
      trayRef.destroy();
      trayRef = null;
    }
    started = false;
  }

  return {
    config,
    start,
    getMainWindow: () => mainWindow,
    getSessionStore: () => sessionStore,
    getQrAuthEngine: () => qrAuthEngine,
    getSessionSnapshot: () =>
      sessionStore
        ? sessionStore.toPublicSessionSnapshot()
        : {
            authenticated: false,
            user: null,
            storageMode: "memory-only",
            updatedAt: new Date().toISOString(),
          },
    handleDeepLink,
    dispose,
  };
}
