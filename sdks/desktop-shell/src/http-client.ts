import { createHash, randomBytes } from "node:crypto";
import type { DesktopLiteAuthMethod, DesktopLiteUserSnapshot } from "./bridge-types.js";
import {
  STORED_DESKTOP_SESSION_SCHEMA_VERSION,
  type StoredDesktopSession,
} from "./secure-session-store.js";

export const DEFAULT_HTTP_TIMEOUT_MS = 15_000;

export interface PkceChallengePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  state: string;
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

export interface FyraxbaseAuthHeaders {
  accessToken?: string;
  cookieHeader?: string;
}

export interface FyraxbaseJsonResponse {
  status: number;
  data: Record<string, unknown>;
  raw: unknown;
  cookieHeader?: string;
}

export class FyraxbaseHttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly payload?: unknown;

  constructor(status: number, message: string, code?: string, payload?: unknown) {
    super(message);
    this.name = "FyraxbaseHttpError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

/**
 * Returns `true` when an error from FyraBase indicates interactive human verification
 * (`403 captcha_required`) is required before password or SMS authentication can proceed.
 */
export function isCaptchaRequiredError(err: unknown): err is FyraxbaseHttpError {
  if (!(err instanceof FyraxbaseHttpError)) {
    return false;
  }
  const normalizedCode = (err.code ?? "").trim().toLowerCase();
  if (normalizedCode === "captcha_required") {
    return true;
  }
  if (typeof err.payload === "object" && err.payload !== null && !Array.isArray(err.payload)) {
    const rec = err.payload as Record<string, unknown>;
    if (rec.captcha_required === true || rec.captchaRequired === true) {
      return true;
    }
    const errField = typeof rec.error === "string" ? rec.error.trim().toLowerCase() : "";
    if (errField === "captcha_required") {
      return true;
    }
  }
  return err.status === 403 && /captcha_required/i.test(err.message);
}

/**
 * Wraps a `captcha_required` FyraBase response in a structured, user-friendly error
 * directing desktop callers to browser-based sign-in (`signInPkce`) per RFC 8252.
 */
export function toCaptchaBrowserRequiredError(
  err: FyraxbaseHttpError,
  flow: "password" | "sms_send" | "sms_login"
): FyraxbaseHttpError {
  const basePayload =
    typeof err.payload === "object" && err.payload !== null && !Array.isArray(err.payload)
      ? (err.payload as Record<string, unknown>)
      : {};
  const fallbackTab = flow === "password" ? "password" : "sms";
  const friendlyMessage =
    flow === "password"
      ? "当前登录需要安全人机验证，请点击「打开浏览器安全登录」继续完成验证。"
      : "短信验证需要安全人机验证，请点击「打开浏览器安全登录」继续完成验证。";

  return new FyraxbaseHttpError(err.status || 403, friendlyMessage, "captcha_required", {
    ...basePayload,
    code: "captcha_required",
    captchaRequired: true,
    recommendedAction: "signInPkce",
    fallbackTab,
  });
}

export function extractCookieHeader(headers: Headers): string | undefined {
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

export function extractErrorCode(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.code === "string" && record.code.trim()) {
    return record.code.trim();
  }
  if (typeof record.error === "object" && record.error !== null) {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.code === "string" && nested.code.trim()) {
      return nested.code.trim();
    }
  }
  if (typeof record.error === "string" && /^[a-z0-9_.-]{1,64}$/i.test(record.error.trim())) {
    return record.error.trim();
  }
  return undefined;
}

export function extractErrorMessage(payload: unknown, status: number): string {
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

export function readFirstNonEmptyString(
  obj: Record<string, unknown> | undefined,
  keys: readonly string[]
): string | undefined {
  if (!obj) {
    return undefined;
  }
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return undefined;
}

export function readFirstObject(
  obj: Record<string, unknown> | undefined,
  keys: readonly string[]
): Record<string, unknown> | undefined {
  if (!obj) {
    return undefined;
  }
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "object" && val !== null && !Array.isArray(val)) {
      return val as Record<string, unknown>;
    }
  }
  return undefined;
}

export function extractUserSnapshot(
  payload: Record<string, unknown>,
  fallbackUsername = ""
): DesktopLiteUserSnapshot {
  const sessionObj = readFirstObject(payload, ["session", "desktop_session", "desktopSession"]);
  const userObj =
    readFirstObject(payload, ["user", "actor"]) ??
    readFirstObject(sessionObj, ["user", "actor"]) ??
    sessionObj ??
    {};

  const username =
    readFirstNonEmptyString(userObj, ["username", "user_name", "account_name", "accountName"]) ??
    readFirstNonEmptyString(payload, ["username", "user_name"]) ??
    fallbackUsername;
  const displayName =
    readFirstNonEmptyString(userObj, ["displayName", "display_name", "name"]) ?? username;
  const id =
    readFirstNonEmptyString(userObj, ["id", "subjectId", "subject_id", "userId", "user_id"]) ??
    readFirstNonEmptyString(payload, ["subjectId", "subject_id", "userId", "user_id"]) ??
    "";
  const tenantId =
    readFirstNonEmptyString(userObj, ["tenantId", "tenant_id", "active_tenant_id", "activeTenantId"]) ??
    readFirstNonEmptyString(payload, ["tenantId", "tenant_id", "active_tenant_id", "activeTenantId"]) ??
    readFirstNonEmptyString(sessionObj, ["tenantId", "tenant_id"]);
  const tenantCode =
    readFirstNonEmptyString(userObj, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(payload, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(sessionObj, ["tenantCode", "tenant_code"]);
  const tenantKind = readFirstNonEmptyString(userObj, ["tenantKind", "tenant_kind"]);
  const workspaceId =
    readFirstNonEmptyString(userObj, ["workspaceId", "workspace_id", "active_workspace_id"]) ??
    readFirstNonEmptyString(payload, ["workspaceId", "workspace_id", "active_workspace_id"]) ??
    readFirstNonEmptyString(sessionObj, ["workspaceId", "workspace_id"]);
  const scope =
    readFirstNonEmptyString(userObj, ["scope"]) ?? readFirstNonEmptyString(sessionObj, ["scope"]);
  const email = readFirstNonEmptyString(userObj, ["email"]);
  const phone = readFirstNonEmptyString(userObj, ["phone"]);
  const avatarUrl = readFirstNonEmptyString(userObj, ["avatarUrl", "avatar_url"]);

  const rawRoles = Array.isArray(userObj.roles)
    ? userObj.roles
    : Array.isArray(payload.roles)
      ? payload.roles
      : Array.isArray(sessionObj?.roles)
        ? sessionObj.roles
        : [];
  const rawPermissions = Array.isArray(userObj.permissions)
    ? userObj.permissions
    : Array.isArray(payload.permissions)
      ? payload.permissions
      : Array.isArray(sessionObj?.permissions)
        ? sessionObj.permissions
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

export async function requestFyraxbaseJson(
  fyraxbaseOrigin: string,
  fetchImpl: typeof fetch,
  method: "GET" | "POST" | "DELETE" | "PATCH",
  apiPath: string,
  body?: Record<string, unknown>,
  authHeaders?: FyraxbaseAuthHeaders,
  options: { timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<FyraxbaseJsonResponse> {
  const normalizedOrigin = fyraxbaseOrigin.replace(/\/+$/, "");
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const url = `${normalizedOrigin}${normalizedPath}`;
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

  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS);
  const combinedSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  const response = await fetchImpl(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: combinedSignal,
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
    throw new FyraxbaseHttpError(
      response.status,
      extractErrorMessage(parsed, response.status),
      extractErrorCode(parsed),
      parsed
    );
  }

  const data =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};

  return { status: response.status, data, raw: parsed, cookieHeader };
}

export interface BuildStoredSessionOptions {
  fyraxbaseOrigin: string;
  fetchImpl: typeof fetch;
  authMethod: DesktopLiteAuthMethod;
  payload: Record<string, unknown>;
  cookieHeader?: string;
  fallbackUsername?: string;
  requireCredential?: boolean;
  now?: Date;
}

/**
 * Extracts credentials and identity metadata from a FyraBase auth / exchange / 2FA response
 * (supporting both camelCase and snake_case contracts) and builds a `StoredDesktopSession`.
 */
export async function buildStoredDesktopSession(
  options: BuildStoredSessionOptions
): Promise<StoredDesktopSession> {
  const now = options.now ?? new Date();
  const payload = options.payload;
  const sessionObj = readFirstObject(payload, ["session", "desktop_session", "desktopSession"]);

  const accessToken =
    readFirstNonEmptyString(payload, [
      "accessToken",
      "access_token",
      "token",
      "session_token",
      "sessionToken",
      "desktop_token",
      "desktopToken",
    ]) ??
    readFirstNonEmptyString(sessionObj, ["accessToken", "access_token", "token"]);

  const refreshToken =
    readFirstNonEmptyString(payload, ["refreshToken", "refresh_token"]) ??
    readFirstNonEmptyString(sessionObj, ["refreshToken", "refresh_token"]);

  if (options.requireCredential && !accessToken && !options.cookieHeader) {
    throw new Error("FyraBase authentication response did not include a session token or cookie.");
  }

  let enrichedPayload = payload;
  const hasEmbeddedIdentity = Boolean(
    readFirstObject(payload, ["user", "actor"]) ||
      readFirstNonEmptyString(sessionObj, ["username", "user_name"])
  );
  if (!hasEmbeddedIdentity && (accessToken || options.cookieHeader)) {
    try {
      const me = await requestFyraxbaseJson(
        options.fyraxbaseOrigin,
        options.fetchImpl,
        "GET",
        "/api/v1/auth/me",
        undefined,
        {
          accessToken,
          cookieHeader: options.cookieHeader,
        }
      );
      enrichedPayload = { ...payload, ...me.data };
    } catch {
      // Fallback to fields returned directly from the auth response.
    }
  }

  const enrichedSessionObj = readFirstObject(enrichedPayload, [
    "session",
    "desktop_session",
    "desktopSession",
  ]);

  const sessionId =
    readFirstNonEmptyString(enrichedSessionObj, ["sessionId", "session_id", "id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["sessionId", "session_id"]);

  let expiresAt =
    readFirstNonEmptyString(enrichedPayload, ["expiresAt", "expires_at"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["expiresAt", "expires_at"]);

  if (!expiresAt) {
    const rawExpiresIn = enrichedPayload.expires_in ?? enrichedPayload.expiresIn;
    if (typeof rawExpiresIn === "number" && Number.isFinite(rawExpiresIn) && rawExpiresIn > 0) {
      expiresAt = new Date(now.getTime() + Math.trunc(rawExpiresIn) * 1000).toISOString();
    }
  }

  const user = extractUserSnapshot(enrichedPayload, options.fallbackUsername ?? "");
  const tenantId =
    readFirstNonEmptyString(enrichedSessionObj, ["tenantId", "tenant_id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["active_tenant_id", "activeTenantId", "tenantId", "tenant_id"]) ??
    user.tenantId;
  const tenantCode =
    readFirstNonEmptyString(enrichedSessionObj, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(enrichedPayload, ["tenantCode", "tenant_code"]) ??
    user.tenantCode;
  const workspaceId =
    readFirstNonEmptyString(enrichedSessionObj, ["workspaceId", "workspace_id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["workspaceId", "workspace_id"]) ??
    user.workspaceId;

  return {
    schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
    authenticated: true,
    authMethod: options.authMethod,
    ...(accessToken ? { accessToken } : {}),
    ...(refreshToken ? { refreshToken } : {}),
    ...(options.cookieHeader ? { cookieHeader: options.cookieHeader } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(tenantId ? { tenantId } : {}),
    ...(tenantCode ? { tenantCode } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    user,
    updatedAt: now.toISOString(),
  };
}
