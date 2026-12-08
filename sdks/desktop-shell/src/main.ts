import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { hostname as osHostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DESKTOP_LITE_BRIDGE_SCHEMA_VERSION,
  DESKTOP_LITE_IPC_CHANNELS,
  type DesktopLiteAppInfo,
  type DesktopLiteDeviceSessionItem,
  type DesktopLiteDeviceSessionsResult,
  type DesktopLiteNotifyInput,
  type DesktopLitePasswordSignInInput,
  type DesktopLitePickFilesOptions,
  type DesktopLitePickFilesResult,
  type DesktopLitePkceSignInOptions,
  type DesktopLiteQrChallengeCreateOptions,
  type DesktopLiteQrChallengeInfo,
  type DesktopLiteQrChallengeStatus,
  type DesktopLiteQrExchangeInput,
  type DesktopLiteQrPollResult,
  type DesktopLiteRevokeDeviceSessionResult,
  type DesktopLiteSendSmsCodeInput,
  type DesktopLiteSendSmsCodeResult,
  type DesktopLiteSessionSnapshot,
  type DesktopLiteSmsSignInInput,
  type DesktopLiteTotpVerifyInput,
  type DesktopLiteTotpVerifyResult,
  type DesktopLiteUserSnapshot,
} from "./bridge-types.js";
import {
  isOriginAllowed,
  isSafeExternalUrl,
  validateDesktopLiteConfig,
  type DesktopLiteConfig,
  type DesktopLiteConfigInput,
} from "./config.js";
import type {
  ElectronBrowserWindowLike,
  ElectronIpcMainInvokeEventLike,
  ElectronModuleLike,
  ElectronTrayInstanceLike,
} from "./electron-types.js";
import {
  STORED_DESKTOP_SESSION_SCHEMA_VERSION,
  SecureSessionStore,
  type StoredDesktopSession,
} from "./secure-session-store.js";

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
  getSessionSnapshot(): DesktopLiteSessionSnapshot;
  handleDeepLink(rawUrl: string): Promise<boolean>;
  dispose(): Promise<void>;
}

export interface PkceChallengePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  state: string;
}

interface PendingPkceAuth {
  state: string;
  resolve: (result: { code: string; state: string }) => void;
  reject: (err: Error) => void;
  cleanup: () => void;
}

interface PendingQrChallengeState {
  codeVerifier: string;
  deviceName: string;
  expiresAtMs: number;
}

interface PendingMfaChallengeState {
  token: string;
  username?: string;
  authMethod: "password" | "sms";
  createdAtMs: number;
}

export interface DesktopLiteAuthHelperOptions {
  fyraxbaseOrigin: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_HTTP_TIMEOUT_MS = 15_000;
const DEFAULT_PKCE_TIMEOUT_MS = 180_000;
const MAX_PKCE_TIMEOUT_MS = 600_000;
const MAX_PENDING_QR_CHALLENGES = 16;
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function normalizeDesktopDeviceSessionItem(
  raw: unknown,
  currentSessionId?: string
): DesktopLiteDeviceSessionItem | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const sessionId = String(rec.sessionId ?? rec.session_id ?? rec.id ?? "").trim();
  if (!sessionId) {
    return null;
  }
  const clientId = String(rec.clientId ?? rec.client_id ?? "fyrax-desktop").trim();
  const deviceName = String(rec.deviceName ?? rec.device_name ?? "Desktop Device").trim();
  const createdAt = String(rec.createdAt ?? rec.created_at ?? "");
  const expiresAt = String(rec.expiresAt ?? rec.expires_at ?? "");
  const revokedRaw = rec.revokedAt ?? rec.revoked_at;
  const revokedAt = typeof revokedRaw === "string" && revokedRaw.trim() ? revokedRaw.trim() : undefined;
  const subjectId =
    typeof (rec.subjectId ?? rec.subject_id) === "string"
      ? String(rec.subjectId ?? rec.subject_id)
      : undefined;
  const tenantId =
    typeof (rec.tenantId ?? rec.tenant_id) === "string"
      ? String(rec.tenantId ?? rec.tenant_id)
      : undefined;
  const username = typeof rec.username === "string" ? rec.username : undefined;

  return {
    sessionId,
    clientId,
    deviceName,
    ...(subjectId ? { subjectId } : {}),
    ...(tenantId ? { tenantId } : {}),
    ...(username ? { username } : {}),
    createdAt,
    expiresAt,
    ...(revokedAt ? { revokedAt } : {}),
    ...(currentSessionId ? { current: sessionId === currentSessionId } : {}),
  };
}

function normalizeQrStatusValue(raw: unknown): DesktopLiteQrChallengeStatus {
  switch (String(raw ?? "").trim().toLowerCase()) {
    case "scanned":
      return "scanned";
    case "approved":
      return "approved";
    case "rejected":
      return "rejected";
    case "expired":
      return "expired";
    case "consumed":
      return "consumed";
    default:
      return "pending";
  }
}

async function requestDesktopAuthEndpoint(
  opts: DesktopLiteAuthHelperOptions,
  method: "GET" | "POST",
  apiPath: string,
  body?: Record<string, unknown>,
  authHeaders?: { accessToken?: string; cookieHeader?: string }
): Promise<{ status: number; data: Record<string, unknown>; cookieHeader?: string }> {
  const origin = String(opts.fyraxbaseOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) {
    throw new Error("fyraxbaseOrigin is required.");
  }
  const fetchFn = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (authHeaders?.accessToken) {
    headers.Authorization = `Bearer ${authHeaders.accessToken}`;
  }
  if (authHeaders?.cookieHeader) {
    headers.Cookie = authHeaders.cookieHeader;
  }
  const response = await fetchFn(`${origin}${apiPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS),
  });
  const cookieHeader = extractCookieHeader(response.headers);
  let parsed: unknown = {};
  const text = await response.text();
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {};
    }
  }
  if (!response.ok) {
    throw new Error(extractErrorMessage(parsed, response.status));
  }
  const data =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  return { status: response.status, data, cookieHeader };
}

/**
 * Creates a desktop PKCE QR / 8-char pairing code challenge (`client_type: "desktop"`).
 * Caller must keep `codeVerifier` strictly in main-process memory.
 */
export async function createDesktopQrLoginChallenge(
  opts: DesktopLiteAuthHelperOptions,
  input: DesktopLiteQrChallengeCreateOptions = {}
): Promise<{ challenge: DesktopLiteQrChallengeInfo; codeVerifier: string }> {
  const pkce = createPkceChallengePair();
  const clientId =
    typeof input.clientId === "string" && input.clientId.trim()
      ? input.clientId.trim().slice(0, 128)
      : "fyrax-desktop";
  const deviceName =
    typeof input.deviceName === "string" && input.deviceName.trim()
      ? input.deviceName.trim().slice(0, 160)
      : osHostname();
  const res = await requestDesktopAuthEndpoint(opts, "POST", "/api/v1/auth/qr/challenges", {
    client_id: clientId,
    client_type: "desktop",
    device_name: deviceName,
    code_challenge: pkce.codeChallenge,
    code_challenge_method: "S256",
  });
  const challengeId = String(res.data.challenge_id ?? res.data.challengeId ?? "").trim();
  const userCode = String(res.data.user_code ?? res.data.userCode ?? "").trim();
  const qrUri = String(res.data.qr_uri ?? res.data.qrUri ?? "").trim();
  const expiresAt = String(res.data.expires_at ?? res.data.expiresAt ?? "").trim();
  const pollIntervalMs =
    typeof (res.data.poll_interval_ms ?? res.data.pollIntervalMs) === "number"
      ? Number(res.data.poll_interval_ms ?? res.data.pollIntervalMs)
      : 2000;
  if (!challengeId || !userCode || !qrUri) {
    throw new Error("Invalid QR challenge response from FyraBase.");
  }
  return {
    challenge: {
      challengeId,
      userCode,
      qrUri,
      expiresAt,
      pollIntervalMs,
    },
    codeVerifier: pkce.codeVerifier,
  };
}

/** Polls desktop QR challenge status (`GET /api/v1/auth/qr/challenges/:id/status`). */
export async function pollDesktopQrLoginStatus(
  opts: DesktopLiteAuthHelperOptions,
  challengeId: string
): Promise<DesktopLiteQrPollResult> {
  const id = String(challengeId ?? "").trim();
  if (!id || !SAFE_SESSION_ID_RE.test(id)) {
    throw new Error("A valid challengeId is required.");
  }
  const res = await requestDesktopAuthEndpoint(
    opts,
    "GET",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/status`
  );
  const confirmRaw = res.data.confirm_code ?? res.data.confirmCode;
  return {
    challengeId: String(res.data.challenge_id ?? res.data.challengeId ?? id),
    status: normalizeQrStatusValue(res.data.status),
    ...(typeof confirmRaw === "string" && confirmRaw.trim() ? { confirmCode: confirmRaw.trim() } : {}),
    expiresAt: String(res.data.expires_at ?? res.data.expiresAt ?? ""),
  };
}

/** Exchanges an approved desktop QR challenge using the in-memory PKCE `codeVerifier`. */
export async function exchangeDesktopQrLogin(
  opts: DesktopLiteAuthHelperOptions,
  input: { challengeId: string; codeVerifier: string; deviceName?: string }
): Promise<{ data: Record<string, unknown>; cookieHeader?: string }> {
  const id = String(input.challengeId ?? "").trim();
  const verifier = String(input.codeVerifier ?? "").trim();
  if (!id || !SAFE_SESSION_ID_RE.test(id) || !verifier) {
    throw new Error("challengeId and codeVerifier are required.");
  }
  const deviceName =
    typeof input.deviceName === "string" && input.deviceName.trim()
      ? input.deviceName.trim().slice(0, 160)
      : undefined;
  const res = await requestDesktopAuthEndpoint(
    opts,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/exchange`,
    {
      code_verifier: verifier,
      ...(deviceName ? { device_name: deviceName } : {}),
    }
  );
  return { data: res.data, cookieHeader: res.cookieHeader };
}

/** Verifies RFC 6238 TOTP 2FA / Step-Up MFA (`POST /api/v1/auth/mfa/totp/verify`). */
export async function verifyDesktopTotp(
  opts: DesktopLiteAuthHelperOptions,
  input: DesktopLiteTotpVerifyInput,
  authHeaders?: { accessToken?: string; cookieHeader?: string }
): Promise<{ data: Record<string, unknown>; cookieHeader?: string }> {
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
  const res = await requestDesktopAuthEndpoint(
    opts,
    "POST",
    "/api/v1/auth/mfa/totp/verify",
    {
      code,
      ...(challengeId ? { challenge_id: challengeId } : {}),
      ...(mfaToken ? { mfa_challenge_token: mfaToken } : {}),
    },
    mfaToken ? { accessToken: mfaToken } : authHeaders
  );
  return { data: res.data, cookieHeader: res.cookieHeader };
}

/** Lists unified online desktop sessions (`GET /api/v1/auth/desktop/sessions`). */
export async function listOnlineDesktopSessions(
  opts: DesktopLiteAuthHelperOptions,
  authHeaders: { accessToken?: string; cookieHeader?: string },
  currentSessionId?: string
): Promise<DesktopLiteDeviceSessionsResult> {
  if (!authHeaders.accessToken && !authHeaders.cookieHeader) {
    throw new Error("An authenticated desktop session is required to list online devices.");
  }
  const res = await requestDesktopAuthEndpoint(
    opts,
    "GET",
    "/api/v1/auth/desktop/sessions",
    undefined,
    authHeaders
  );
  const rawItems = Array.isArray(res.data.items)
    ? res.data.items
    : Array.isArray(res.data.sessions)
      ? res.data.sessions
      : [];
  const items: DesktopLiteDeviceSessionItem[] = [];
  for (const raw of rawItems) {
    const normalized = normalizeDesktopDeviceSessionItem(raw, currentSessionId);
    if (normalized) {
      items.push(normalized);
    }
  }
  const total = typeof res.data.total === "number" ? res.data.total : items.length;
  return { items, total };
}

/** Revokes a desktop session (`POST /api/v1/auth/desktop/sessions/:id:revoke`). */
export async function revokeOnlineDesktopSession(
  opts: DesktopLiteAuthHelperOptions,
  authHeaders: { accessToken?: string; cookieHeader?: string },
  sessionId: string
): Promise<{ revoked: boolean; sessionId: string }> {
  if (!authHeaders.accessToken && !authHeaders.cookieHeader) {
    throw new Error("An authenticated desktop session is required to revoke a device session.");
  }
  const id = String(sessionId ?? "").trim();
  if (!id || !SAFE_SESSION_ID_RE.test(id)) {
    throw new Error("A valid sessionId is required.");
  }
  await requestDesktopAuthEndpoint(
    opts,
    "POST",
    `/api/v1/auth/desktop/sessions/${encodeURIComponent(id)}:revoke`,
    undefined,
    authHeaders
  );
  return { revoked: true, sessionId: id };
}

export function createPkceChallengePair(): PkceChallengePair {
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  const state = randomBytes(24).toString("base64url");
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256",
    state,
  };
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
  const safeSubtitle = escapeHtml(config.productSubtitle || "FyraX-Desktop-Lite");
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
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; font-family:system-ui,sans-serif; background:#0f172a; color:#f8fafc; }
  .box { max-width:420px; padding:28px; border-radius:14px; background:#1e293b; border:1px solid #334155; text-align:center; }
  h1 { margin:0 0 12px; font-size:20px; }
  p { margin:0; font-size:14px; color:#cbd5e1; line-height:1.6; }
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
      "Electron runtime APIs are unavailable. Launch @fyraopen/desktop-shell inside an Electron main process."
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

function extractCookieHeader(headers: Headers): string | undefined {
  const rawCookies: string[] = [];
  const headersWithGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headersWithGetSetCookie.getSetCookie === "function") {
    rawCookies.push(...headersWithGetSetCookie.getSetCookie());
  } else {
    const single = headers.get("set-cookie");
    if (single) {
      rawCookies.push(single);
    }
  }
  const pairs = rawCookies
    .map((entry) => entry.split(";")[0]?.trim() ?? "")
    .filter((pair) => pair.includes("="));
  return pairs.length > 0 ? pairs.join("; ") : undefined;
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>;
    if (typeof record.message === "string" && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.error === "string" && record.error.trim()) {
      return record.error.trim();
    }
    if (typeof record.error === "object" && record.error !== null) {
      const nested = record.error as Record<string, unknown>;
      if (typeof nested.message === "string" && nested.message.trim()) {
        return nested.message.trim();
      }
    }
  }
  return `FyraBase request failed with HTTP ${status}.`;
}

function extractUserSnapshot(
  payload: Record<string, unknown>,
  fallbackUsername = ""
): DesktopLiteUserSnapshot {
  const userObj =
    (typeof payload.user === "object" && payload.user !== null
      ? (payload.user as Record<string, unknown>)
      : null) ??
    (typeof payload.actor === "object" && payload.actor !== null
      ? (payload.actor as Record<string, unknown>)
      : null) ??
    {};

  const username = String(userObj.username ?? payload.username ?? fallbackUsername ?? "");
  const displayName = String(userObj.displayName ?? userObj.display_name ?? username);
  const id = String(userObj.id ?? userObj.subjectId ?? userObj.subject_id ?? payload.subjectId ?? "");
  const tenantId =
    typeof userObj.tenantId === "string"
      ? userObj.tenantId
      : typeof payload.tenantId === "string"
        ? payload.tenantId
        : undefined;
  const tenantCode =
    typeof userObj.tenantCode === "string"
      ? userObj.tenantCode
      : typeof payload.tenantCode === "string"
        ? payload.tenantCode
        : undefined;
  const tenantKind = typeof userObj.tenantKind === "string" ? userObj.tenantKind : undefined;
  const workspaceId =
    typeof userObj.workspaceId === "string"
      ? userObj.workspaceId
      : typeof payload.workspaceId === "string"
        ? payload.workspaceId
        : undefined;
  const scope = typeof userObj.scope === "string" ? userObj.scope : undefined;
  const email = typeof userObj.email === "string" ? userObj.email : undefined;
  const phone = typeof userObj.phone === "string" ? userObj.phone : undefined;
  const avatarUrl = typeof userObj.avatarUrl === "string" ? userObj.avatarUrl : undefined;
  const rawRoles = Array.isArray(userObj.roles)
    ? userObj.roles
    : Array.isArray(payload.roles)
      ? payload.roles
      : [];
  const rawPermissions = Array.isArray(userObj.permissions)
    ? userObj.permissions
    : Array.isArray(payload.permissions)
      ? payload.permissions
      : [];

  return {
    id,
    username,
    displayName,
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(tenantId ? { tenantId } : {}),
    ...(tenantCode ? { tenantCode } : {}),
    ...(tenantKind ? { tenantKind } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    ...(scope ? { scope } : {}),
    roles: rawRoles.map((r) => String(r)),
    permissions: rawPermissions.map((p) => String(p)),
  };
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
  let sessionStore: SecureSessionStore | null = null;
  let trayRef: ElectronTrayInstanceLike | null = null;
  let pendingPkce: PendingPkceAuth | null = null;
  const pendingQrChallenges = new Map<string, PendingQrChallengeState>();
  let pendingMfaChallenge: PendingMfaChallengeState | null = null;
  let registeredChannels: string[] = [];
  let started = false;

  const authHelperOpts: DesktopLiteAuthHelperOptions = {
    fyraxbaseOrigin: config.fyraxbaseOrigin,
    fetchImpl,
  };

  function pruneExpiredQrChallenges(): void {
    const nowMs = Date.now();
    for (const [id, entry] of pendingQrChallenges.entries()) {
      if (entry.expiresAtMs > 0 && entry.expiresAtMs <= nowMs) {
        pendingQrChallenges.delete(id);
      }
    }
    while (pendingQrChallenges.size >= MAX_PENDING_QR_CHALLENGES) {
      const oldestKey = pendingQrChallenges.keys().next().value;
      if (!oldestKey) break;
      pendingQrChallenges.delete(oldestKey);
    }
  }

  async function requestFyraxbaseJson(
    method: "GET" | "POST",
    apiPath: string,
    body?: Record<string, unknown>,
    authHeaders?: { accessToken?: string; cookieHeader?: string }
  ): Promise<{ status: number; data: Record<string, unknown>; cookieHeader?: string }> {
    const url = `${config.fyraxbaseOrigin}${apiPath}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (authHeaders?.accessToken) {
      headers.Authorization = `Bearer ${authHeaders.accessToken}`;
    }
    if (authHeaders?.cookieHeader) {
      headers.Cookie = authHeaders.cookieHeader;
    }

    const response = await fetchImpl(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS),
    });

    const cookieHeader = extractCookieHeader(response.headers);
    let parsed: unknown = {};
    const text = await response.text();
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = {};
      }
    }

    if (!response.ok) {
      throw new Error(extractErrorMessage(parsed, response.status));
    }

    const data =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};

    return { status: response.status, data, cookieHeader };
  }

  function broadcastSessionSnapshot(snapshot: DesktopLiteSessionSnapshot): void {
    if (!electronRef) {
      return;
    }
    for (const win of electronRef.BrowserWindow.getAllWindows()) {
      if (win.isDestroyed()) {
        continue;
      }
      const currentUrl = win.webContents.getURL();
      if (currentUrl && isOriginAllowed(currentUrl, config)) {
        win.webContents.send(DESKTOP_LITE_IPC_CHANNELS.AUTH_SESSION_CHANGED, snapshot);
      }
    }
  }

  async function finalizeAuthSession(
    authMethod: "password" | "sms" | "qr",
    payload: Record<string, unknown>,
    cookieHeader: string | undefined,
    fallbackUsername: string
  ): Promise<DesktopLiteSessionSnapshot> {
    if (!sessionStore) {
      throw new Error("Session store is not initialized.");
    }

    const accessToken =
      typeof payload.token === "string" && payload.token.trim()
        ? payload.token.trim()
        : typeof payload.accessToken === "string" && payload.accessToken.trim()
          ? payload.accessToken.trim()
          : typeof payload.access_token === "string" && payload.access_token.trim()
            ? payload.access_token.trim()
            : undefined;
    const refreshToken =
      typeof payload.refreshToken === "string" && payload.refreshToken.trim()
        ? payload.refreshToken.trim()
        : typeof payload.refresh_token === "string" && payload.refresh_token.trim()
          ? payload.refresh_token.trim()
          : undefined;

    let enrichedPayload = payload;
    if (!payload.user && (accessToken || cookieHeader)) {
      try {
        const me = await requestFyraxbaseJson("GET", "/api/v1/auth/me", undefined, {
          accessToken,
          cookieHeader,
        });
        enrichedPayload = { ...payload, ...me.data };
      } catch {
        // Fallback to fields returned directly from login response.
      }
    }

    const sessionMeta =
      typeof enrichedPayload.session === "object" && enrichedPayload.session !== null
        ? (enrichedPayload.session as Record<string, unknown>)
        : undefined;
    const sessionId =
      typeof sessionMeta?.sessionId === "string" && sessionMeta.sessionId.trim()
        ? sessionMeta.sessionId.trim()
        : typeof sessionMeta?.session_id === "string" && sessionMeta.session_id.trim()
          ? sessionMeta.session_id.trim()
          : typeof enrichedPayload.sessionId === "string" && enrichedPayload.sessionId.trim()
            ? enrichedPayload.sessionId.trim()
            : typeof enrichedPayload.session_id === "string" && enrichedPayload.session_id.trim()
              ? enrichedPayload.session_id.trim()
              : undefined;
    const expiresAt =
      typeof enrichedPayload.expiresAt === "string"
        ? enrichedPayload.expiresAt
        : typeof enrichedPayload.expires_at === "string"
          ? enrichedPayload.expires_at
          : typeof sessionMeta?.expiresAt === "string"
            ? sessionMeta.expiresAt
            : typeof sessionMeta?.expires_at === "string"
              ? sessionMeta.expires_at
              : undefined;

    const user = extractUserSnapshot(enrichedPayload, fallbackUsername);
    const tenantId =
      user.tenantId ||
      (typeof enrichedPayload.active_tenant_id === "string" && enrichedPayload.active_tenant_id
        ? enrichedPayload.active_tenant_id
        : typeof sessionMeta?.tenantId === "string" && sessionMeta.tenantId
          ? sessionMeta.tenantId
          : undefined);
    const stored: StoredDesktopSession = {
      schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
      authenticated: true,
      authMethod,
      ...(accessToken ? { accessToken } : {}),
      ...(refreshToken ? { refreshToken } : {}),
      ...(cookieHeader ? { cookieHeader } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(expiresAt ? { expiresAt } : {}),
      ...(tenantId ? { tenantId } : {}),
      ...(user.tenantCode ? { tenantCode: user.tenantCode } : {}),
      ...(user.workspaceId ? { workspaceId: user.workspaceId } : {}),
      user,
      updatedAt: new Date().toISOString(),
    };

    sessionStore.saveSession(stored);
    const snapshot = sessionStore.toPublicSessionSnapshot(stored);
    broadcastSessionSnapshot(snapshot);
    return snapshot;
  }

  function handlePotentialMfaChallenge(
    authMethod: "password" | "sms",
    data: Record<string, unknown>,
    username: string
  ): DesktopLiteSessionSnapshot | null {
    const mfaRequired = data.mfa_required === true || data.mfaRequired === true;
    if (!mfaRequired) {
      return null;
    }
    const token = String(data.mfa_challenge_token ?? data.mfaChallengeToken ?? "").trim();
    if (token) {
      pendingMfaChallenge = {
        token,
        username,
        authMethod,
        createdAtMs: Date.now(),
      };
    }
    const methods = Array.isArray(data.methods)
      ? data.methods.map((m) => String(m))
      : ["totp"];
    return {
      authenticated: false,
      mfaRequired: true,
      mfaMethods: methods,
      user: null,
      storageMode: sessionStore ? sessionStore.getStorageMode() : "memory-only",
      updatedAt: new Date().toISOString(),
    };
  }

  async function runPkceSignIn(
    pkceOptions: DesktopLitePkceSignInOptions = {}
  ): Promise<DesktopLiteSessionSnapshot> {
    if (!electronRef || !sessionStore) {
      throw new Error("Desktop shell is not started.");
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

    const defaultAuthorizeOrigin = new URL(config.startUrl).origin;
    const authorizeOrigin =
      typeof pkceOptions.authorizeBaseUrl === "string" && pkceOptions.authorizeBaseUrl.trim()
        ? pkceOptions.authorizeBaseUrl.trim().replace(/\/+$/, "")
        : defaultAuthorizeOrigin;

    if (!isOriginAllowed(authorizeOrigin, config)) {
      throw new Error("PKCE authorizeBaseUrl is not in allowedOrigins.");
    }

    let redirectUri: string;
    let loopbackServer: Server | null = null;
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
      redirectUri = `http://127.0.0.1:${address.port}/callback`;
    }

    const authorizeUrl = new URL("/desktop-auth", authorizeOrigin);
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("code_challenge", pkce.codeChallenge);
    authorizeUrl.searchParams.set("code_challenge_method", pkce.codeChallengeMethod);
    authorizeUrl.searchParams.set("state", pkce.state);
    authorizeUrl.searchParams.set("device_name", deviceName);

    const authorizeUrlStr = authorizeUrl.toString();
    if (!isSafeExternalUrl(authorizeUrlStr)) {
      cleanupPkce();
      throw new Error("Constructed PKCE authorization URL failed safety validation.");
    }

    try {
      await electronRef.shell.openExternal(authorizeUrlStr);
    } catch (err) {
      cleanupPkce();
      throw err;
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

        const res = await requestFyraxbaseJson("POST", "/api/v1/auth/login", {
          username,
          password,
          ...(scope ? { scope } : {}),
        });
        const mfaSnap = handlePotentialMfaChallenge("password", res.data, username);
        if (mfaSnap) {
          return mfaSnap;
        }
        pendingMfaChallenge = null;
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
        const res = await requestFyraxbaseJson("POST", "/api/v1/auth/sms/send", { phone });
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
        const res = await requestFyraxbaseJson("POST", "/api/v1/auth/sms/login", { phone, code });
        const mfaSnap = handlePotentialMfaChallenge("sms", res.data, phone);
        if (mfaSnap) {
          return mfaSnap;
        }
        pendingMfaChallenge = null;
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
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CREATE,
      async (_event, rawOptions): Promise<DesktopLiteQrChallengeInfo> => {
        const opts =
          typeof rawOptions === "object" && rawOptions !== null
            ? (rawOptions as DesktopLiteQrChallengeCreateOptions)
            : {};
        pruneExpiredQrChallenges();
        const deviceName =
          typeof opts.deviceName === "string" && opts.deviceName.trim()
            ? opts.deviceName.trim().slice(0, 160)
            : osHostname();
        const clientId =
          typeof opts.clientId === "string" && opts.clientId.trim()
            ? opts.clientId.trim().slice(0, 128)
            : "fyrax-desktop";
        const created = await createDesktopQrLoginChallenge(authHelperOpts, {
          clientId,
          deviceName,
        });
        const parsedExpiry = Date.parse(created.challenge.expiresAt);
        const expiresAtMs = Number.isNaN(parsedExpiry) ? Date.now() + 120_000 : parsedExpiry;
        pendingQrChallenges.set(created.challenge.challengeId, {
          codeVerifier: created.codeVerifier,
          deviceName,
          expiresAtMs,
        });
        return created.challenge;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_POLL,
      async (_event, rawChallengeId): Promise<DesktopLiteQrPollResult> => {
        const challengeId = typeof rawChallengeId === "string" ? rawChallengeId.trim() : "";
        const result = await pollDesktopQrLoginStatus(authHelperOpts, challengeId);
        if (
          result.status === "rejected" ||
          result.status === "expired" ||
          result.status === "consumed"
        ) {
          pendingQrChallenges.delete(challengeId);
        }
        return result;
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_EXCHANGE,
      async (_event, rawInput): Promise<DesktopLiteSessionSnapshot> => {
        const input = (rawInput ?? {}) as Partial<DesktopLiteQrExchangeInput>;
        const challengeId = typeof input.challengeId === "string" ? input.challengeId.trim() : "";
        const pending = pendingQrChallenges.get(challengeId);
        if (!pending) {
          throw new Error("QR login challenge is missing, expired, or already consumed.");
        }
        // Single-use atomic removal before network exchange prevents replay.
        pendingQrChallenges.delete(challengeId);
        if (pending.expiresAtMs > 0 && pending.expiresAtMs <= Date.now()) {
          throw new Error("QR login challenge has expired.");
        }
        const deviceName =
          typeof input.deviceName === "string" && input.deviceName.trim()
            ? input.deviceName.trim().slice(0, 160)
            : pending.deviceName;
        const exchanged = await exchangeDesktopQrLogin(authHelperOpts, {
          challengeId,
          codeVerifier: pending.codeVerifier,
          deviceName,
        });
        pendingMfaChallenge = null;
        return finalizeAuthSession("qr", exchanged.data, exchanged.cookieHeader, "desktop-user");
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_QR_CANCEL,
      (_event, rawChallengeId): { canceled: boolean } => {
        if (typeof rawChallengeId === "string" && rawChallengeId.trim()) {
          return { canceled: pendingQrChallenges.delete(rawChallengeId.trim()) };
        }
        const hadAny = pendingQrChallenges.size > 0;
        pendingQrChallenges.clear();
        return { canceled: hadAny };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_TOTP_VERIFY,
      async (_event, rawInput): Promise<DesktopLiteTotpVerifyResult> => {
        const input = (rawInput ?? {}) as Partial<DesktopLiteTotpVerifyInput>;
        const code = typeof input.code === "string" ? input.code.trim() : "";
        const explicitMfaToken =
          typeof input.mfaChallengeToken === "string" && input.mfaChallengeToken.trim()
            ? input.mfaChallengeToken.trim()
            : undefined;
        const mfaToken = explicitMfaToken ?? pendingMfaChallenge?.token;
        const existing = sessionStore?.loadSession() ?? null;

        const res = await verifyDesktopTotp(
          authHelperOpts,
          {
            code,
            ...(typeof input.challengeId === "string" && input.challengeId.trim()
              ? { challengeId: input.challengeId.trim() }
              : {}),
            ...(mfaToken ? { mfaChallengeToken: mfaToken } : {}),
          },
          !mfaToken && existing
            ? { accessToken: existing.accessToken, cookieHeader: existing.cookieHeader }
            : undefined
        );

        const verified = res.data.verified === true;
        const hasSessionMaterial = Boolean(
          res.data.authenticated === true ||
            res.data.access_token ||
            res.data.accessToken ||
            res.data.token ||
            res.cookieHeader ||
            res.data.user
        );

        if (verified && hasSessionMaterial && sessionStore) {
          const authMethod = pendingMfaChallenge?.authMethod ?? existing?.authMethod ?? "password";
          const fallbackUser = pendingMfaChallenge?.username ?? existing?.user.username ?? "user";
          pendingMfaChallenge = null;
          const snapshot = await finalizeAuthSession(
            authMethod === "pkce" ? "password" : authMethod,
            res.data,
            res.cookieHeader,
            fallbackUser
          );
          return {
            verified: true,
            authenticated: true,
            session: snapshot,
          };
        }

        return {
          verified,
          authenticated: Boolean(existing),
          ...(existing && sessionStore
            ? { session: sessionStore.toPublicSessionSnapshot(existing) }
            : {}),
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_LIST_DESKTOP_SESSIONS,
      async (): Promise<DesktopLiteDeviceSessionsResult> => {
        const existing = sessionStore?.loadSession() ?? null;
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("Authentication required to list online desktop sessions.");
        }
        return listOnlineDesktopSessions(
          authHelperOpts,
          { accessToken: existing.accessToken, cookieHeader: existing.cookieHeader },
          existing.sessionId
        );
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_REVOKE_DESKTOP_SESSION,
      async (_event, rawSessionId): Promise<DesktopLiteRevokeDeviceSessionResult> => {
        const existing = sessionStore?.loadSession() ?? null;
        if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
          throw new Error("Authentication required to revoke a desktop session.");
        }
        const targetId = typeof rawSessionId === "string" ? rawSessionId.trim() : "";
        const result = await revokeOnlineDesktopSession(
          authHelperOpts,
          { accessToken: existing.accessToken, cookieHeader: existing.cookieHeader },
          targetId
        );
        const signedOutCurrent = Boolean(existing.sessionId && existing.sessionId === targetId);
        if (signedOutCurrent && sessionStore) {
          sessionStore.clearSession();
          broadcastSessionSnapshot(sessionStore.toPublicSessionSnapshot(null));
        }
        return {
          revoked: result.revoked,
          sessionId: result.sessionId,
          signedOutCurrent,
        };
      }
    );

    handleAuthorized(
      DESKTOP_LITE_IPC_CHANNELS.AUTH_SIGN_OUT,
      async (): Promise<DesktopLiteSessionSnapshot> => {
        pendingMfaChallenge = null;
        pendingQrChallenges.clear();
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
            existing.accessToken
          ) {
            await requestFyraxbaseJson(
              "POST",
              `/api/v1/auth/desktop/sessions/${encodeURIComponent(existing.sessionId)}:revoke`,
              undefined,
              { accessToken: existing.accessToken }
            );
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
    pendingQrChallenges.clear();
    pendingMfaChallenge = null;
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
