import { randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { hostname as osHostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DESKTOP_LITE_BRIDGE_SCHEMA_VERSION,
  DESKTOP_LITE_IPC_CHANNELS,
  type DesktopLiteAddCustomServerInput,
  type DesktopLiteAppInfo,
  type DesktopLiteAppTokenResult,
  type DesktopLiteAuthWindowMode,
  type DesktopLiteCancelQrResult,
  type DesktopLiteDeviceSessionsResult,
  type DesktopLiteDisableTotpInput,
  type DesktopLiteDisableTotpResult,
  type DesktopLiteEmbedTicketResult,
  type DesktopLiteExchangeAppTokenInput,
  type DesktopLiteHarnessConfig,
  type DesktopLiteHarnessContextInput,
  type DesktopLiteHarnessContextResult,
  type DesktopLiteHarnessScopeContext,
  type DesktopLiteIssueEmbedTicketInput,
  type DesktopLiteNotifyInput,
  type DesktopLitePasswordSignInInput,
  type DesktopLitePickFilesOptions,
  type DesktopLitePickFilesResult,
  type DesktopLitePkcePrompt,
  type DesktopLitePkceProvider,
  type DesktopLitePkceSignInOptions,
  type DesktopLitePkceTab,
  type DesktopLitePortalCatalogResult,
  type DesktopLiteQrChallengeCreateOptions,
  type DesktopLiteQrChallengeSnapshot,
  type DesktopLiteQrExchangeInput,
  type DesktopLiteQrSignInOptions,
  type DesktopLiteQrStatusEvent,
  type DesktopLiteQrStatusSnapshot,
  type DesktopLiteRevokeSessionResult,
  type DesktopLiteSendSmsCodeInput,
  type DesktopLiteSendSmsCodeResult,
  type DesktopLiteServerProfilesState,
  type DesktopLiteSessionLogoutEvent,
  type DesktopLiteSessionSnapshot,
  type DesktopLiteSmsSignInInput,
  type DesktopLiteTotpEnrollResult,
  type DesktopLiteTotpVerifyEnrollmentInput,
  type DesktopLiteTotpVerifyEnrollmentResult,
  type DesktopLiteUpdaterState,
  type DesktopLiteVerifyTotpInput,
  type DesktopLiteVerifyTotpResult,
} from "./bridge-types.js";
import {
  isOriginMatchedByList,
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
  ElectronSessionLike,
  ElectronTrayInstanceLike,
  ElectronWebFrameLike,
} from "./electron-types.js";
import {
  buildStoredDesktopSession,
  createPkceChallengePair,
  isCaptchaRequiredError,
  readFirstNonEmptyString,
  requestFyraxbaseJson as sendFyraxbaseJson,
  toCaptchaBrowserRequiredError,
  type PkceChallengePair,
} from "./http-client.js";
import { PortalCatalogManager } from "./portal-catalog.js";
import {
  DesktopQrAuthEngine,
  createDesktopQrLoginChallenge,
  exchangeDesktopQrLogin,
  pollDesktopQrLoginStatus,
  type DesktopQrHelperOptions,
} from "./qr-auth.js";
import { SecureSessionStore } from "./secure-session-store.js";
import { ServerProfileStore } from "./server-profiles.js";
import { DesktopTotpMfaManager, parseMfaRequiredResponse } from "./totp-mfa.js";
import { DesktopUpdaterManager } from "./updater.js";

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
  /** Explicit server profiles file path (defaults to `<userData>/server-profiles.json`). */
  serverProfilesFilePath?: string;
  /** Optional extra Electron session partitions tracked for cookie/storage cleanup on sign-out & server switch. */
  trackedPartitions?: string[];
  /** Hook invoked when a validated `<deepLinkScheme>://` URL arrives. */
  onDeepLink?: (url: string) => void;
  /** Optional auto-update check hook invoked when `config.autoUpdate.enabled === true` or on `updater.checkForUpdates()`. */
  onAutoUpdateCheck?: (config: DesktopLiteConfig) => Promise<void> | void;
  /** Optional logger (defaults to console). */
  logger?: DesktopLiteLogger;
  /** When true, creates BrowserWindow with `show: false` (headless smoke / CI verification). */
  headless?: boolean;
  /** Override platform reported by `getAppInfo()` & updater (defaults to `process.platform`). */
  platform?: string;
  /** Override architecture reported to updater (defaults to `process.arch`). */
  arch?: string;
}

export interface DesktopLiteAppController {
  readonly config: DesktopLiteConfig;
  start(): Promise<ElectronBrowserWindowLike | null>;
  getMainWindow(): ElectronBrowserWindowLike | null;
  getChildWindows(): ElectronBrowserWindowLike[];
  getSessionStore(): SecureSessionStore | null;
  getServerProfileStore(): ServerProfileStore | null;
  getPortalCatalogManager(): PortalCatalogManager | null;
  getUpdaterManager(): DesktopUpdaterManager | null;
  getQrAuthEngine(): DesktopQrAuthEngine | null;
  getActiveAllowedOrigins(): string[];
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

const DEFAULT_PKCE_TIMEOUT_MS = 600_000;
const MAX_PKCE_TIMEOUT_MS = 600_000;

const VALID_PKCE_PROVIDERS = new Set<DesktopLitePkceProvider>(["wecom", "wechat", "feishu"]);
const VALID_PKCE_TABS = new Set<DesktopLitePkceTab>(["password", "sms", "qr", "register"]);
const VALID_PKCE_PROMPTS = new Set<DesktopLitePkcePrompt>(["login", "select_account"]);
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
    throw new Error('PKCE option "tab" must be a string ("password", "sms", "qr", or "register").');
  }
  const normalized = raw.trim().toLowerCase() as DesktopLitePkceTab;
  if (!normalized) {
    return undefined;
  }
  if (!VALID_PKCE_TABS.has(normalized)) {
    throw new Error(`Unsupported PKCE tab "${raw}". Allowed tabs: password, sms, qr, register.`);
  }
  return normalized;
}

function normalizeOptionalPkcePrompt(raw: unknown): DesktopLitePkcePrompt | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error('PKCE option "prompt" must be "login" or "select_account".');
  }
  const normalized = raw.trim().toLowerCase() as DesktopLitePkcePrompt;
  if (!normalized) {
    return undefined;
  }
  if (!VALID_PKCE_PROMPTS.has(normalized)) {
    throw new Error(`Unsupported PKCE prompt "${raw}". Allowed prompts: login, select_account.`);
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

/**
 * ADR-017 §2.3 Strict Embedded Auth Window Navigation Guard:
 * Permits ONLY `activeFyraxbaseOrigin`, explicitly configured `allowedAuthOrigins`,
 * and the current ephemeral loopback callback origin — NEVER arbitrary `https://` hosts.
 */
function isSafeEmbeddedAuthNavigationUrl(
  rawUrl: string,
  allowedAuthOrigins: readonly string[],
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
  if (allowedLoopbackOrigin && parsed.origin === allowedLoopbackOrigin) {
    return true;
  }
  return isOriginMatchedByList(rawUrl, allowedAuthOrigins);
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

function sanitizeHeaderValue(raw: unknown, maxLen = 128): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/[\r\n\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLen);
  return cleaned || undefined;
}

function extractSafeOrigin(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string" || !isSafeExternalUrl(rawUrl)) {
    return null;
  }
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return null;
  }
}

async function clearElectronSessionData(sessionLike: ElectronSessionLike | undefined): Promise<void> {
  if (!sessionLike) {
    return;
  }
  try {
    await sessionLike.clearStorageData?.({
      storages: [
        "cookies",
        "localstorage",
        "sessionstorage",
        "indexdb",
        "caches",
        "serviceworkers",
      ],
    });
  } catch {
    // Best-effort cleanup.
  }
  try {
    await sessionLike.clearCache?.();
  } catch {
    // Best-effort cleanup.
  }
  try {
    await sessionLike.clearAuthCache?.();
  } catch {
    // Best-effort cleanup.
  }
  try {
    if (sessionLike.cookies?.get && sessionLike.cookies?.remove) {
      const cookies = await sessionLike.cookies.get({});
      if (Array.isArray(cookies)) {
        for (const cookie of cookies) {
          if (!cookie || typeof cookie.name !== "string" || !cookie.name) continue;
          const domain = (cookie.domain ?? "").replace(/^\./, "");
          const cookiePath = cookie.path || "/";
          const cookieUrl =
            cookie.url ||
            (domain ? `${cookie.secure ? "https" : "http"}://${domain}${cookiePath}` : "");
          if (!cookieUrl) continue;
          try {
            await sessionLike.cookies.remove(cookieUrl, cookie.name);
          } catch {
            // Continue removing remaining cookies.
          }
        }
      }
      await sessionLike.cookies.flushStore?.();
    }
  } catch {
    // Best-effort cookie purge.
  }
}

function collectSubframes(mainFrame: ElectronWebFrameLike | undefined): ElectronWebFrameLike[] {
  if (!mainFrame) return [];
  if (Array.isArray(mainFrame.framesInSubtree)) {
    return mainFrame.framesInSubtree;
  }
  const out: ElectronWebFrameLike[] = [];
  const visit = (frame: ElectronWebFrameLike) => {
    out.push(frame);
    if (Array.isArray(frame.frames)) {
      for (const child of frame.frames) {
        visit(child);
      }
    }
  };
  visit(mainFrame);
  return out;
}

/**
 * Generates a self-contained branded offline recovery page rendered via data URL on `did-fail-load`.
 * Never leaks internal stack traces, filesystem paths, or tokens.
 */
export function buildOfflineRecoveryHtml(
  config: DesktopLiteConfig,
  details: { errorCode?: number; startUrlOverride?: string } = {}
): string {
  const safeBrand = escapeHtml(config.brandName);
  const safeSubtitle = escapeHtml(config.productSubtitle || "Fyra Desktop Lite");
  const safeStartUrl = escapeHtml(details.startUrlOverride || config.startUrl);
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
  const arch = options.arch ?? process.arch;

  let electronRef: ElectronModuleLike | null = null;
  let mainWindow: ElectronBrowserWindowLike | null = null;
  const childWindows = new Set<ElectronBrowserWindowLike>();
  let activeAuthWindow: ElectronBrowserWindowLike | null = null;
  let sessionStore: SecureSessionStore | null = null;
  let serverProfileStore: ServerProfileStore | null = null;
  let portalCatalogManager: PortalCatalogManager | null = null;
  let updaterManager: DesktopUpdaterManager | null = null;
  let qrAuthEngine: DesktopQrAuthEngine | null = null;
  let totpMfaManager: DesktopTotpMfaManager | null = null;
  let trayRef: ElectronTrayInstanceLike | null = null;
  let pendingPkce: PendingPkceAuth | null = null;
  let registeredChannels: string[] = [];
  let started = false;
  let forceReauthPrompt = false;

  const dynamicAllowedOrigins = new Set<string>();
  const trackedPartitions = new Set<string>(
    (options.trackedPartitions ?? []).filter((p): p is string => typeof p === "string" && Boolean(p.trim()))
  );
  const oidcEndSessionCache = new Map<string, string | null>();

  function getActiveFyraxbaseOrigin(): string {
    return serverProfileStore?.getActiveProfile().fyraxbaseOrigin ?? config.fyraxbaseOrigin;
  }

  function getActiveStartUrl(): string {
    return serverProfileStore?.getActiveProfile().startUrl ?? config.startUrl;
  }

  function getActiveHarnessServerUrl(): string {
    return serverProfileStore?.getActiveProfile().harnessServerUrl ?? config.harnessServerUrl;
  }

  function getActiveAllowedOrigins(): string[] {
    const activeProfile = serverProfileStore?.getActiveProfile();
    const out = new Set<string>();
    if (!activeProfile || activeProfile.builtin) {
      for (const entry of config.allowedOrigins) {
        out.add(entry);
      }
    }
    if (activeProfile) {
      out.add(activeProfile.fyraxbaseOrigin);
      const startOrigin = extractSafeOrigin(activeProfile.startUrl);
      if (startOrigin) out.add(startOrigin);
      const harnessOrigin = extractSafeOrigin(activeProfile.harnessServerUrl);
      if (harnessOrigin) out.add(harnessOrigin);
    }
    for (const dyn of dynamicAllowedOrigins) {
      out.add(dyn);
    }
    return Array.from(out);
  }

  function registerDynamicOrigins(origins: readonly string[]): void {
    for (const raw of origins) {
      const safeOrigin = extractSafeOrigin(raw);
      if (safeOrigin) {
        dynamicAllowedOrigins.add(safeOrigin);
      }
    }
  }

  function isRuntimeOriginAllowed(url: string): boolean {
    return isOriginMatchedByList(url, getActiveAllowedOrigins());
  }

  function assertAuthorizedSender(event: ElectronIpcMainInvokeEventLike | undefined): string {
    const senderUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || "";
    if (!senderUrl || !isRuntimeOriginAllowed(senderUrl)) {
      throw new Error("IPC caller origin is not allowlisted.");
    }
    return senderUrl;
  }

  async function requestFyraxbaseJson(
    method: "GET" | "POST" | "DELETE" | "PATCH",
    apiPath: string,
    body?: Record<string, unknown>,
    authHeaders?: { accessToken?: string; cookieHeader?: string }
  ): Promise<{ status: number; data: Record<string, unknown>; cookieHeader?: string }> {
    const res = await sendFyraxbaseJson(
      getActiveFyraxbaseOrigin(),
      fetchImpl,
      method,
      apiPath,
      body,
      authHeaders
    );
    return { status: res.status, data: res.data, cookieHeader: res.cookieHeader };
  }

  function broadcastToAuthorizedWindows(channel: string, payload: unknown): void {
    if (!electronRef) {
      return;
    }
    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (win.isDestroyed() || win === activeAuthWindow) {
        continue;
      }
      const currentUrl = win.webContents.getURL();
      if (currentUrl && isRuntimeOriginAllowed(currentUrl)) {
        win.webContents.send(channel, payload);
      }
    }
  }

  function broadcastSessionSnapshot(snapshot: DesktopLiteSessionSnapshot): void {
    broadcastToAuthorizedWindows(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED, snapshot);
  }

  function broadcastQrStatusEvent(event: DesktopLiteQrStatusEvent): void {
    broadcastToAuthorizedWindows(DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_STATUS_CHANGED, event);
  }

  function broadcastServerState(state: DesktopLiteServerProfilesState): void {
    broadcastToAuthorizedWindows(DESKTOP_LITE_IPC_CHANNELS.SERVER_CHANGED, state);
  }

  /**
   * Broadcasts `fyra.mfe.v1` `session.logout` to all open windows and subframes using exact
   * target origins (NEVER `"*"`) BEFORE revoking the server session or wiping storage.
   */
  async function broadcastMfeSessionLogout(
    reason: DesktopLiteSessionLogoutEvent["payload"]["reason"]
  ): Promise<void> {
    if (!electronRef) {
      return;
    }
    const logoutEvent: DesktopLiteSessionLogoutEvent = {
      protocol: "fyra.mfe.v1",
      type: "fyra:mfe:event",
      topic: "session.logout",
      event: "session.logout",
      payload: {
        reason,
        timestamp: new Date().toISOString(),
      },
    };
    const serializedEvent = JSON.stringify(logoutEvent);

    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (win.isDestroyed() || win === activeAuthWindow) {
        continue;
      }
      const currentUrl = win.webContents.getURL();
      if (currentUrl && isRuntimeOriginAllowed(currentUrl)) {
        win.webContents.send(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_LOGOUT, logoutEvent);
        const topOrigin = extractSafeOrigin(currentUrl);
        if (topOrigin && win.webContents.executeJavaScript) {
          try {
            await win.webContents.executeJavaScript(
              `window.postMessage(${serializedEvent}, ${JSON.stringify(topOrigin)});`,
              false
            );
          } catch {
            // Ignore frame execution failures during teardown.
          }
        }
      }

      const frames = collectSubframes(win.webContents.mainFrame);
      for (const frame of frames) {
        const frameOrigin = extractSafeOrigin(frame.url);
        if (!frameOrigin || !frame.executeJavaScript) {
          continue;
        }
        try {
          await frame.executeJavaScript(
            `window.postMessage(${serializedEvent}, ${JSON.stringify(frameOrigin)});`,
            false
          );
        } catch {
          // Ignore detached or cross-process frame teardown errors.
        }
      }
    }
  }

  async function discoverOidcEndSessionEndpoint(origin: string): Promise<string | null> {
    const cleanOrigin = origin.replace(/\/+$/, "");
    if (oidcEndSessionCache.has(cleanOrigin)) {
      return oidcEndSessionCache.get(cleanOrigin) ?? null;
    }
    try {
      const res = await sendFyraxbaseJson(
        cleanOrigin,
        fetchImpl,
        "GET",
        "/.well-known/openid-configuration",
        undefined,
        undefined,
        { timeoutMs: 4_000 }
      );
      const rawEndpoint = readFirstNonEmptyString(res.data, ["end_session_endpoint"]);
      const safeEndpoint = rawEndpoint && isSafeExternalUrl(rawEndpoint) ? rawEndpoint : null;
      oidcEndSessionCache.set(cleanOrigin, safeEndpoint);
      return safeEndpoint;
    } catch {
      oidcEndSessionCache.set(cleanOrigin, null);
      return null;
    }
  }

  async function clearAllAppSessionsAndCookies(): Promise<void> {
    if (!electronRef) {
      return;
    }
    const sessions = new Set<ElectronSessionLike>();
    if (electronRef.session?.defaultSession) {
      sessions.add(electronRef.session.defaultSession);
    }
    if (electronRef.session?.fromPartition) {
      for (const partition of trackedPartitions) {
        try {
          const partSession = electronRef.session.fromPartition(partition);
          if (partSession) {
            sessions.add(partSession);
          }
        } catch {
          // Ignore unavailable partition.
        }
      }
    }
    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed() && win.webContents.session) {
        sessions.add(win.webContents.session);
      }
    }
    for (const sess of sessions) {
      await clearElectronSessionData(sess);
    }
  }

  async function performFullSignOut(
    reason: DesktopLiteSessionLogoutEvent["payload"]["reason"] = "sign_out"
  ): Promise<DesktopLiteSessionSnapshot> {
    qrAuthEngine?.cancelChallenge();
    totpMfaManager?.dispose();
    if (pendingPkce) {
      pendingPkce.reject(new Error("Sign-in cancelled due to sign-out."));
      pendingPkce.cleanup();
      pendingPkce = null;
    }

    // 1. Broadcast `fyra.mfe.v1` `session.logout` to all open windows/frames BEFORE revoking server session.
    await broadcastMfeSessionLogout(reason);

    if (!sessionStore) {
      forceReauthPrompt = true;
      await clearAllAppSessionsAndCookies();
      return {
        authenticated: false,
        user: null,
        storageMode: "memory-only",
        updatedAt: new Date().toISOString(),
      };
    }

    const existing = sessionStore.loadSession();
    const activeOrigin = getActiveFyraxbaseOrigin();
    try {
      // 2. Revoke server session.
      if (
        (existing?.authMethod === "pkce" || existing?.authMethod === "qr") &&
        existing.sessionId &&
        (existing.accessToken || existing.cookieHeader)
      ) {
        await revokeDesktopSession(existing.sessionId, {
          fyraxbaseOrigin: activeOrigin,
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

      // 3. Best-effort OIDC RP-Initiated Logout (`end_session_endpoint`) if advertised.
      const endSessionUrl = await discoverOidcEndSessionEndpoint(activeOrigin);
      if (endSessionUrl) {
        try {
          const headers: Record<string, string> = { Accept: "application/json, text/html" };
          if (existing?.accessToken) {
            headers.Authorization = `Bearer ${existing.accessToken}`;
          }
          if (existing?.cookieHeader) {
            headers.Cookie = existing.cookieHeader;
          }
          await fetchImpl(endSessionUrl, {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(4_000),
          });
        } catch {
          // Best-effort OIDC end_session cleanup.
        }
      }
    } catch (err) {
      logger.warn("[fyrax-desktop-lite] Remote sign-out request failed; clearing local session.", err);
    } finally {
      // 4. Clear cookies & storage on defaultSession and tracked app partitions.
      await clearAllAppSessionsAndCookies();
      sessionStore.clearSession();
      // 5. Force interactive prompt=login on the next browser PKCE sign-in to prevent IdP re-login loops.
      forceReauthPrompt = true;
    }

    const snapshot = sessionStore.toPublicSessionSnapshot(null);
    broadcastSessionSnapshot(snapshot);
    return snapshot;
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
      fyraxbaseOrigin: getActiveFyraxbaseOrigin(),
      fetchImpl,
      authMethod,
      payload,
      cookieHeader,
      fallbackUsername,
    });

    forceReauthPrompt = false;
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
    const explicitPrompt = normalizeOptionalPkcePrompt(pkceOptions.prompt);
    const effectivePrompt = explicitPrompt ?? (forceReauthPrompt ? "login" : undefined);
    const authWindowMode =
      normalizeOptionalAuthWindowMode(pkceOptions.authWindowMode) ?? config.authWindowMode;

    const activeFyraxbaseOrigin = getActiveFyraxbaseOrigin();
    const defaultAuthorizeOrigin = activeFyraxbaseOrigin;
    const authorizeOrigin =
      typeof pkceOptions.authorizeBaseUrl === "string" && pkceOptions.authorizeBaseUrl.trim()
        ? pkceOptions.authorizeBaseUrl.trim().replace(/\/+$/, "")
        : defaultAuthorizeOrigin;

    if (!isRuntimeOriginAllowed(authorizeOrigin)) {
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
    let ephemeralPartition: string | null = null;
    let ephemeralSessionRef: ElectronSessionLike | undefined;
    let closingAuthWindowProgrammatically = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupEphemeralAuthSession = () => {
      const targetSession =
        ephemeralSessionRef ??
        (ephemeralPartition ? electronRef?.session?.fromPartition?.(ephemeralPartition) : undefined);
      ephemeralSessionRef = undefined;
      ephemeralPartition = null;
      if (targetSession) {
        void clearElectronSessionData(targetSession);
      }
    };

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
      cleanupEphemeralAuthSession();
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
    if (effectivePrompt) {
      authorizeUrl.searchParams.set("prompt", effectivePrompt);
    }

    const authorizeUrlStr = authorizeUrl.toString();
    if (!isSafeExternalUrl(authorizeUrlStr)) {
      cleanupPkce();
      throw new Error("Constructed PKCE authorization URL failed safety validation.");
    }

    if (authWindowMode === "embedded-window") {
      ephemeralPartition = `temp:fyra-auth-${randomUUID()}`;
      const embeddedAllowedAuthOrigins = Array.from(
        new Set([
          activeFyraxbaseOrigin,
          authorizeOrigin,
          ...(config.allowedAuthOrigins ?? []),
        ])
      );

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
            partition: ephemeralPartition,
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
        ephemeralSessionRef =
          embeddedWin.webContents.session ??
          electronRef.session?.fromPartition?.(ephemeralPartition);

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
          if (
            isSafeEmbeddedAuthNavigationUrl(url, embeddedAllowedAuthOrigins, allowedLoopbackOrigin)
          ) {
            return;
          }
          preventDefault();
          logger.warn(`[fyrax-desktop-lite] Blocked disallowed embedded auth navigation: ${url}`);
        };

        embeddedWin.webContents.setWindowOpenHandler(({ url }) => {
          if (
            isSafeEmbeddedAuthNavigationUrl(url, embeddedAllowedAuthOrigins, allowedLoopbackOrigin)
          ) {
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
          cleanupEphemeralAuthSession();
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
      readFirstNonEmptyString(exchanged.data, ["accessToken", "access_token", "token"]) ?? "";
    if (!accessToken) {
      throw new Error("FyraBase desktop token exchange did not return an accessToken.");
    }

    // Enrich right after PKCE exchange via /api/v1/auth/me + /api/v1/tenant/current.
    const stored = await buildStoredDesktopSession({
      fyraxbaseOrigin: activeFyraxbaseOrigin,
      fetchImpl,
      authMethod: "pkce",
      payload: exchanged.data,
      cookieHeader: exchanged.cookieHeader,
      requireCredential: true,
    });

    forceReauthPrompt = false;
    sessionStore.saveSession(stored);
    const snapshot = sessionStore.toPublicSessionSnapshot(stored);
    broadcastSessionSnapshot(snapshot);
    focusMainWindow();
    return snapshot;
  }

  async function resolveClientIdForApp(
    explicitClientId?: string,
    appKey?: string
  ): Promise<{ clientId: string; appKey?: string }> {
    const cleanClient = typeof explicitClientId === "string" ? explicitClientId.trim() : "";
    const cleanAppKey = typeof appKey === "string" ? appKey.trim() : "";
    if (cleanClient) {
      return { clientId: cleanClient, ...(cleanAppKey ? { appKey: cleanAppKey } : {}) };
    }
    if (cleanAppKey && portalCatalogManager) {
      let app = portalCatalogManager.findAppByKey(cleanAppKey);
      if (!app) {
        try {
          await portalCatalogManager.getCatalog();
          app = portalCatalogManager.findAppByKey(cleanAppKey);
        } catch {
          // Ignore lookup error and fail closed below.
        }
      }
      if (app?.oidcClientId) {
        return { clientId: app.oidcClientId, appKey: cleanAppKey };
      }
      return { clientId: cleanAppKey, appKey: cleanAppKey };
    }
    throw new Error("Either clientId or appKey is required.");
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

  function attachWindowGuards(
    electron: ElectronModuleLike,
    win: ElectronBrowserWindowLike
  ): void {
    const handleNavigationUrl = (url: string, preventDefault: () => void) => {
      if (isRuntimeOriginAllowed(url)) {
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
      if (isRuntimeOriginAllowed(url)) {
        openControlledChildWindow(electron, url);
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
  }

  /**
   * Opens an allowlisted app URL in a controlled sandboxed child `BrowserWindow`
   * instead of overwriting `mainWindow` (preserving the user's open workbench).
   */
  function openControlledChildWindow(
    electron: ElectronModuleLike,
    targetUrl: string
  ): ElectronBrowserWindowLike {
    const preloadPath = options.preloadPath ?? resolveDefaultPreloadPath();
    const childWin = new electron.BrowserWindow({
      width: Math.min(config.window.width, 1200),
      height: Math.min(config.window.height, 800),
      minWidth: Math.min(config.window.minWidth, 640),
      minHeight: Math.min(config.window.minHeight, 480),
      title: config.brandName,
      show: !options.headless,
      autoHideMenuBar: true,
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

    childWindows.add(childWin);
    attachWindowGuards(electron, childWin);
    childWin.on("closed", () => {
      childWindows.delete(childWin);
    });

    void Promise.resolve(childWin.loadURL(targetUrl)).catch((err) => {
      logger.warn("[fyrax-desktop-lite] Failed to load controlled child window URL.", err);
    });

    return childWin;
  }

  function registerIpcHandlers(electron: ElectronModuleLike): void {
    const { ipcMain, shell, dialog, Notification } = electron;

    const handleAuthorized = (
      channel: string,
      handler: (event: ElectronIpcMainInvokeEventLike, ...args: unknown[]) => unknown
    ) => {
      ipcMain.handle(channel, (event, ...args) => {
        assertAuthorizedSender(event);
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
      fyraxbaseOrigin: getActiveFyraxbaseOrigin(),
      harnessServerUrl: getActiveHarnessServerUrl(),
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
          fyraxbaseOrigin: getActiveFyraxbaseOrigin(),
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
          fyraxbaseOrigin: getActiveFyraxbaseOrigin(),
          fetchImpl,
          accessToken: existing.accessToken,
          cookieHeader: existing.cookieHeader,
          currentSessionId: existing.sessionId,
        });
        if (result.revokedCurrentSession && sessionStore) {
          await broadcastMfeSessionLogout("session_revoked");
          await clearAllAppSessionsAndCookies();
          sessionStore.clearSession();
          forceReauthPrompt = true;
          broadcastSessionSnapshot(sessionStore.toPublicSessionSnapshot(null));
        }
        return result;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_ISSUE_EMBED_TICKET,
      async (_event, rawInput): Promise<DesktopLiteEmbedTicketResult> => {
        const existing = sessionStore?.loadSession();
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("An authenticated session is required to issue an embed ticket.");
        }
        const input = (rawInput ?? {}) as Partial<DesktopLiteIssueEmbedTicketInput>;
        const { clientId, appKey } = await resolveClientIdForApp(input.clientId, input.appKey);
        const workspaceId = sanitizeHeaderValue(input.workspaceId ?? existing.workspaceId);
        const moduleKey = sanitizeHeaderValue(input.moduleKey);

        const res = await requestFyraxbaseJson(
          "POST",
          "/api/v1/oauth2/embed-tickets",
          {
            clientId,
            ...(appKey ? { appKey } : {}),
            ...(workspaceId ? { workspaceId } : {}),
            ...(moduleKey ? { moduleKey } : {}),
          },
          {
            accessToken: existing.accessToken,
            cookieHeader: existing.cookieHeader,
          }
        );

        const ticket = readFirstNonEmptyString(res.data, ["ticket"]);
        if (!ticket) {
          throw new Error("FyraBase embed-ticket response did not include a ticket.");
        }

        const allowedOrigins = Array.isArray(res.data.allowedOrigins)
          ? res.data.allowedOrigins
              .map((o) => extractSafeOrigin(o))
              .filter((o): o is string => Boolean(o))
          : [];
        const rawLaunchUrl = readFirstNonEmptyString(res.data, ["launchUrl", "launch_url"]);
        const launchUrl = rawLaunchUrl && isSafeExternalUrl(rawLaunchUrl) ? rawLaunchUrl : undefined;
        const discovered = [...allowedOrigins];
        if (launchUrl) {
          const launchOrigin = extractSafeOrigin(launchUrl);
          if (launchOrigin) discovered.push(launchOrigin);
        }
        if (discovered.length > 0) {
          registerDynamicOrigins(discovered);
        }

        const rawEmbedMode = readFirstNonEmptyString(res.data, ["embedMode", "embed_mode"]);
        const embedMode: "iframe" | "redirect" =
          rawEmbedMode === "redirect" ? "redirect" : "iframe";
        const expiresIn =
          typeof res.data.expiresIn === "number" && Number.isFinite(res.data.expiresIn)
            ? Math.trunc(res.data.expiresIn)
            : typeof res.data.expires_in === "number" && Number.isFinite(res.data.expires_in)
              ? Math.trunc(res.data.expires_in)
              : 30;
        const expiresAt =
          readFirstNonEmptyString(res.data, ["expiresAt", "expires_at"]) ??
          new Date(Date.now() + expiresIn * 1000).toISOString();

        return {
          ticket,
          clientId: readFirstNonEmptyString(res.data, ["clientId", "client_id"]) ?? clientId,
          ...(appKey ? { appKey } : {}),
          ...(moduleKey ? { moduleKey } : {}),
          ...(launchUrl ? { launchUrl } : {}),
          embedMode,
          ...(allowedOrigins.length > 0 ? { allowedOrigins } : {}),
          expiresIn,
          expiresAt,
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_EXCHANGE_APP_TOKEN,
      async (_event, rawInput): Promise<DesktopLiteAppTokenResult> => {
        const existing = sessionStore?.loadSession();
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("An authenticated session is required to exchange an app token.");
        }
        const input = (rawInput ?? {}) as Partial<DesktopLiteExchangeAppTokenInput>;
        const { clientId: targetClientId } = await resolveClientIdForApp(
          input.targetClientId ?? input.clientId,
          input.appKey
        );
        const tenantId = sanitizeHeaderValue(input.tenantId ?? existing.tenantId);
        const workspaceId = sanitizeHeaderValue(input.workspaceId ?? existing.workspaceId);
        const scope = sanitizeHeaderValue(input.scope, 256);

        const res = await requestFyraxbaseJson(
          "POST",
          "/api/v1/auth/desktop/app-token",
          {
            targetClientId,
            ...(tenantId ? { tenantId } : {}),
            ...(workspaceId ? { workspaceId } : {}),
            ...(scope ? { scope } : {}),
          },
          {
            accessToken: existing.accessToken,
            cookieHeader: existing.cookieHeader,
          }
        );

        const accessToken = readFirstNonEmptyString(res.data, ["accessToken", "access_token"]);
        if (!accessToken || accessToken.startsWith("dsk_")) {
          throw new Error("FyraBase returned an invalid or non-scoped OIDC app access token.");
        }
        const expiresIn =
          typeof res.data.expiresIn === "number" && Number.isFinite(res.data.expiresIn)
            ? Math.trunc(res.data.expiresIn)
            : typeof res.data.expires_in === "number" && Number.isFinite(res.data.expires_in)
              ? Math.trunc(res.data.expires_in)
              : 900;
        const expiresAt =
          readFirstNonEmptyString(res.data, ["expiresAt", "expires_at"]) ??
          new Date(Date.now() + expiresIn * 1000).toISOString();
        const audience =
          readFirstNonEmptyString(res.data, ["audience", "aud"]) ?? targetClientId;
        const resolvedTenantId =
          readFirstNonEmptyString(res.data, ["tenantId", "tenant_id"]) ?? tenantId;
        const resolvedWorkspaceId =
          readFirstNonEmptyString(res.data, ["workspaceId", "workspace_id"]) ?? workspaceId;

        return {
          accessToken,
          tokenType: "Bearer",
          expiresIn,
          expiresAt,
          audience,
          ...(resolvedTenantId ? { tenantId: resolvedTenantId } : {}),
          ...(resolvedWorkspaceId ? { workspaceId: resolvedWorkspaceId } : {}),
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      async (): Promise<DesktopLiteSessionSnapshot> => performFullSignOut("sign_out")
    );

    // Server Profile Switcher (`window.fyraDesktop.server`)
    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_GET_STATE,
      (): DesktopLiteServerProfilesState => {
        if (!serverProfileStore) {
          throw new Error("Server profile store is not initialized.");
        }
        return serverProfileStore.getPublicState();
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_SELECT,
      async (_event, rawId): Promise<DesktopLiteServerProfilesState> => {
        if (!serverProfileStore) {
          throw new Error("Server profile store is not initialized.");
        }
        const targetId = typeof rawId === "string" ? rawId : "";
        const previousProfile = serverProfileStore.getActiveProfile();
        // Perform session & cookie teardown against old server before switching active origin!
        if (previousProfile.id !== targetId.trim()) {
          // Validate target exists before tearing down current session.
          const allKnown = serverProfileStore.getPublicState().profiles;
          if (!allKnown.some((p) => p.id === targetId.trim())) {
            throw new Error(`Unknown server profile "${targetId}".`);
          }
          await performFullSignOut("server_switch");
          const result = serverProfileStore.selectServer(targetId);
          dynamicAllowedOrigins.clear();
          portalCatalogManager?.clearCache();
          oidcEndSessionCache.clear();
          qrAuthEngine?.setFyraxbaseOrigin(result.profile.fyraxbaseOrigin);
          totpMfaManager?.setFyraxbaseOrigin(result.profile.fyraxbaseOrigin);
          broadcastServerState(result.state);
          for (const child of Array.from(childWindows)) {
            if (!child.isDestroyed()) {
              child.close();
            }
          }
          childWindows.clear();
          if (mainWindow && !mainWindow.isDestroyed()) {
            void Promise.resolve(mainWindow.loadURL(result.profile.startUrl)).catch((err) => {
              logger.warn("[fyrax-desktop-lite] Failed to load startUrl after server switch.", err);
            });
          }
          return result.state;
        }
        return serverProfileStore.getPublicState();
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_ADD_CUSTOM,
      (_event, rawInput): DesktopLiteServerProfilesState => {
        if (!serverProfileStore) {
          throw new Error("Server profile store is not initialized.");
        }
        const input = (rawInput ?? {}) as DesktopLiteAddCustomServerInput;
        const { state } = serverProfileStore.addCustomServer(input);
        broadcastServerState(state);
        return state;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.SERVER_REMOVE_CUSTOM,
      async (_event, rawId): Promise<DesktopLiteServerProfilesState> => {
        if (!serverProfileStore) {
          throw new Error("Server profile store is not initialized.");
        }
        const targetId = typeof rawId === "string" ? rawId : "";
        const removingActive = serverProfileStore.getActiveProfile().id === targetId.trim();
        if (removingActive) {
          await performFullSignOut("server_switch");
        }
        const { removedActive, profile, state } = serverProfileStore.removeCustomServer(targetId);
        if (removedActive) {
          dynamicAllowedOrigins.clear();
          portalCatalogManager?.clearCache();
          oidcEndSessionCache.clear();
          qrAuthEngine?.setFyraxbaseOrigin(profile.fyraxbaseOrigin);
          totpMfaManager?.setFyraxbaseOrigin(profile.fyraxbaseOrigin);
          for (const child of Array.from(childWindows)) {
            if (!child.isDestroyed()) {
              child.close();
            }
          }
          childWindows.clear();
          if (mainWindow && !mainWindow.isDestroyed()) {
            void Promise.resolve(mainWindow.loadURL(profile.startUrl)).catch((err) => {
              logger.warn("[fyrax-desktop-lite] Failed to load default server after custom removal.", err);
            });
          }
        }
        broadcastServerState(state);
        return state;
      }
    );

    // Dynamic Portal Catalog (`window.fyraDesktop.portal`)
    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.PORTAL_GET_CATALOG,
      async (_event, rawOptions): Promise<DesktopLitePortalCatalogResult> => {
        if (!portalCatalogManager) {
          throw new Error("Portal catalog manager is not initialized.");
        }
        const opts =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as { forceRefresh?: boolean })
            : {};
        return portalCatalogManager.getCatalog({ forceRefresh: Boolean(opts.forceRefresh) });
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.PORTAL_REFRESH_CATALOG,
      async (): Promise<DesktopLitePortalCatalogResult> => {
        if (!portalCatalogManager) {
          throw new Error("Portal catalog manager is not initialized.");
        }
        return portalCatalogManager.getCatalog({ forceRefresh: true });
      }
    );

    // Harness Server Mode Workspace Context Bridge (`window.fyraDesktop.harness`)
    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.HARNESS_GET_CONFIG,
      (): DesktopLiteHarnessConfig => {
        const snap = sessionStore?.toPublicSessionSnapshot();
        return {
          enabled: Boolean(config.features.aiSidecar),
          harnessServerUrl: getActiveHarnessServerUrl(),
          fyraxbaseOrigin: getActiveFyraxbaseOrigin(),
          appId: config.appId,
          ...(snap?.tenantId ? { tenantId: snap.tenantId } : {}),
          ...(snap?.tenantCode ? { tenantCode: snap.tenantCode } : {}),
          ...(snap?.tenantName ? { tenantName: snap.tenantName } : {}),
          ...(snap?.workspaceId ? { workspaceId: snap.workspaceId } : {}),
          ...(snap?.workspaceCode ? { workspaceCode: snap.workspaceCode } : {}),
          ...(snap?.workspaceName ? { workspaceName: snap.workspaceName } : {}),
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.HARNESS_BUILD_CONTEXT_HEADERS,
      (_event, rawInput): DesktopLiteHarnessContextResult => {
        const input =
          typeof rawInput === "object" && rawInput !== null
            ? (rawInput as DesktopLiteHarnessContextInput)
            : {};
        const snap = sessionStore?.toPublicSessionSnapshot();
        const workspaceId = sanitizeHeaderValue(input.workspaceId ?? snap?.workspaceId);
        const workspaceCode = sanitizeHeaderValue(input.workspaceCode ?? snap?.workspaceCode);
        const workspaceName = sanitizeHeaderValue(input.workspaceName ?? snap?.workspaceName);
        const tenantId = sanitizeHeaderValue(input.tenantId ?? snap?.tenantId);
        const tenantName = sanitizeHeaderValue(input.tenantName ?? snap?.tenantName);
        const appId = sanitizeHeaderValue(input.appId ?? config.appId);

        const headers: Record<string, string> = {};
        if (workspaceId) {
          headers["X-Fyra-Workspace-Id"] = workspaceId;
          headers["X-Workspace-Id"] = workspaceId;
        }
        if (tenantId) {
          headers["X-Fyra-Tenant-Id"] = tenantId;
        }
        if (appId) {
          headers["X-Fyra-App-Id"] = appId;
        }

        const scopeContext: DesktopLiteHarnessScopeContext = {
          ...(workspaceId ? { workspace_id: workspaceId } : {}),
          ...(workspaceCode ? { workspace_code: workspaceCode } : {}),
          ...(workspaceName ? { workspace_name: workspaceName } : {}),
          ...(tenantId ? { tenant_id: tenantId } : {}),
          ...(tenantName ? { tenant_name: tenantName } : {}),
          ...(appId ? { app_id: appId } : {}),
        };

        return {
          headers,
          scope_context: scopeContext,
        };
      }
    );

    // FyraRelease Auto-Updater (`window.fyraDesktop.updater`)
    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.UPDATER_GET_STATE,
      (): DesktopLiteUpdaterState => {
        if (!updaterManager) {
          throw new Error("Updater manager is not initialized.");
        }
        return updaterManager.getState();
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.UPDATER_CHECK_FOR_UPDATES,
      async (): Promise<DesktopLiteUpdaterState> => {
        if (!updaterManager) {
          throw new Error("Updater manager is not initialized.");
        }
        return updaterManager.checkForUpdates();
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

    attachWindowGuards(electron, win);

    win.webContents.on(
      "did-fail-load",
      (_event, errorCode, _errorDescription, _validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) {
          return;
        }
        const html = buildOfflineRecoveryHtml(config, {
          errorCode,
          startUrlOverride: getActiveStartUrl(),
        });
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
    void Promise.resolve(win.loadURL(getActiveStartUrl())).catch((err) => {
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
                void Promise.resolve(mainWindow.loadURL(getActiveStartUrl()));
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

    const userDataDir = electron.app.getPath("userData");
    const sessionFilePath =
      options.sessionFilePath ?? join(userDataDir, "fyrax-desktop-lite-session.enc.json");
    const serverProfilesFilePath =
      options.serverProfilesFilePath ?? join(userDataDir, "server-profiles.json");

    sessionStore = new SecureSessionStore({
      filePath: sessionFilePath,
      safeStorage: electron.safeStorage ?? null,
    });

    serverProfileStore = new ServerProfileStore({
      filePath: serverProfilesFilePath,
      config,
    });

    const activeOrigin = getActiveFyraxbaseOrigin();

    portalCatalogManager = new PortalCatalogManager({
      getFyraxbaseOrigin: getActiveFyraxbaseOrigin,
      getAuthHeaders: () => {
        const sess = sessionStore?.loadSession();
        return sess ? { accessToken: sess.accessToken, cookieHeader: sess.cookieHeader } : undefined;
      },
      fetchImpl,
      onOriginsDiscovered: (origins) => {
        registerDynamicOrigins(origins);
      },
    });

    updaterManager = new DesktopUpdaterManager({
      config,
      getFyraxbaseOrigin: getActiveFyraxbaseOrigin,
      fetchImpl,
      platform,
      arch,
      onAutoUpdateCheck: options.onAutoUpdateCheck,
    });

    qrAuthEngine = new DesktopQrAuthEngine({
      fyraxbaseOrigin: activeOrigin,
      sessionStore,
      fetchImpl,
      onSessionChange: (snap) => {
        if (snap.authenticated) {
          forceReauthPrompt = false;
        }
        broadcastSessionSnapshot(snap);
      },
      onQrStatusChange: broadcastQrStatusEvent,
    });

    totpMfaManager = new DesktopTotpMfaManager({
      fyraxbaseOrigin: activeOrigin,
      sessionStore,
      fetchImpl,
      onSessionChange: (snap) => {
        if (snap.authenticated) {
          forceReauthPrompt = false;
        }
        broadcastSessionSnapshot(snap);
      },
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

    if (config.autoUpdate.enabled) {
      void updaterManager.checkForUpdates().catch((err) => {
        logger.warn("[fyrax-desktop-lite] Auto-update check failed.", err);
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
    for (const child of Array.from(childWindows)) {
      if (!child.isDestroyed()) {
        child.close();
      }
    }
    childWindows.clear();
    if (qrAuthEngine) {
      qrAuthEngine.dispose();
      qrAuthEngine = null;
    }
    if (totpMfaManager) {
      totpMfaManager.dispose();
      totpMfaManager = null;
    }
    portalCatalogManager?.clearCache();
    portalCatalogManager = null;
    updaterManager = null;
    serverProfileStore = null;
    dynamicAllowedOrigins.clear();
    oidcEndSessionCache.clear();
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
    getChildWindows: () => Array.from(childWindows).filter((w) => !w.isDestroyed()),
    getSessionStore: () => sessionStore,
    getServerProfileStore: () => serverProfileStore,
    getPortalCatalogManager: () => portalCatalogManager,
    getUpdaterManager: () => updaterManager,
    getQrAuthEngine: () => qrAuthEngine,
    getActiveAllowedOrigins,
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
