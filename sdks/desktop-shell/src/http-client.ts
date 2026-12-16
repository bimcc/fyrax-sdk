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

function readStringArray(
  sources: ReadonlyArray<Record<string, unknown> | undefined>,
  keys: readonly string[]
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const src of sources) {
    if (!src) continue;
    for (const key of keys) {
      const val = src[key];
      if (!Array.isArray(val)) continue;
      for (const item of val) {
        const cleaned = String(item ?? "").trim();
        if (cleaned && !seen.has(cleaned)) {
          seen.add(cleaned);
          out.push(cleaned);
        }
      }
    }
  }
  return out;
}

export function extractUserSnapshot(
  payload: Record<string, unknown>,
  fallbackUsername = ""
): DesktopLiteUserSnapshot {
  const sessionObj = readFirstObject(payload, ["session", "desktop_session", "desktopSession"]);
  const userObj =
    readFirstObject(payload, ["user"]) ??
    readFirstObject(sessionObj, ["user"]) ??
    readFirstObject(payload, ["actor"]) ??
    readFirstObject(sessionObj, ["actor"]) ??
    sessionObj ??
    {};
  const actorObj =
    readFirstObject(payload, ["actor"]) ?? readFirstObject(sessionObj, ["actor"]);
  const tenantObj =
    readFirstObject(payload, ["tenant", "activeTenant", "active_tenant"]) ??
    readFirstObject(userObj, ["tenant", "activeTenant", "active_tenant"]) ??
    readFirstObject(sessionObj, ["tenant"]);
  const workspaceObj =
    readFirstObject(payload, ["workspace", "activeWorkspace", "active_workspace", "currentWorkspace", "current_workspace"]) ??
    readFirstObject(userObj, ["workspace", "activeWorkspace", "active_workspace", "currentWorkspace", "current_workspace"]) ??
    readFirstObject(sessionObj, ["workspace", "activeWorkspace", "active_workspace"]);

  const username =
    readFirstNonEmptyString(userObj, ["username", "user_name", "account_name", "accountName"]) ??
    readFirstNonEmptyString(actorObj, ["username", "user_name"]) ??
    readFirstNonEmptyString(payload, ["username", "user_name"]) ??
    readFirstNonEmptyString(sessionObj, ["username", "user_name"]) ??
    fallbackUsername;
  const displayName =
    readFirstNonEmptyString(userObj, ["displayName", "display_name", "name"]) ??
    readFirstNonEmptyString(actorObj, ["displayName", "display_name", "name"]) ??
    username;
  const id =
    readFirstNonEmptyString(userObj, ["id", "subjectId", "subject_id", "userId", "user_id"]) ??
    readFirstNonEmptyString(actorObj, ["id", "subjectId", "subject_id", "userId", "user_id"]) ??
    readFirstNonEmptyString(payload, ["subjectId", "subject_id", "userId", "user_id"]) ??
    readFirstNonEmptyString(sessionObj, ["subjectId", "subject_id", "userId", "user_id"]) ??
    "";
  const tenantId =
    readFirstNonEmptyString(tenantObj, ["id", "tenantId", "tenant_id"]) ??
    readFirstNonEmptyString(userObj, ["tenantId", "tenant_id", "active_tenant_id", "activeTenantId"]) ??
    readFirstNonEmptyString(payload, ["tenantId", "tenant_id", "active_tenant_id", "activeTenantId"]) ??
    readFirstNonEmptyString(sessionObj, ["tenantId", "tenant_id"]);
  const tenantCode =
    readFirstNonEmptyString(tenantObj, ["code", "tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(userObj, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(payload, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(sessionObj, ["tenantCode", "tenant_code"]);
  const tenantName =
    readFirstNonEmptyString(tenantObj, ["name", "tenantName", "tenant_name", "displayName"]) ??
    readFirstNonEmptyString(userObj, ["tenantName", "tenant_name"]) ??
    readFirstNonEmptyString(payload, ["tenantName", "tenant_name"]) ??
    readFirstNonEmptyString(sessionObj, ["tenantName", "tenant_name"]);
  const tenantKind =
    readFirstNonEmptyString(tenantObj, ["tenantKind", "tenant_kind", "kind"]) ??
    readFirstNonEmptyString(userObj, ["tenantKind", "tenant_kind"]) ??
    readFirstNonEmptyString(payload, ["tenantKind", "tenant_kind"]);
  const workspaceId =
    readFirstNonEmptyString(workspaceObj, ["id", "workspaceId", "workspace_id"]) ??
    readFirstNonEmptyString(userObj, ["workspaceId", "workspace_id", "active_workspace_id", "activeWorkspaceId"]) ??
    readFirstNonEmptyString(payload, ["workspaceId", "workspace_id", "active_workspace_id", "activeWorkspaceId"]) ??
    readFirstNonEmptyString(sessionObj, ["workspaceId", "workspace_id"]);
  const workspaceCode =
    readFirstNonEmptyString(workspaceObj, ["code", "workspaceCode", "workspace_code", "key", "projectKey"]) ??
    readFirstNonEmptyString(userObj, ["workspaceCode", "workspace_code"]) ??
    readFirstNonEmptyString(payload, ["workspaceCode", "workspace_code"]) ??
    readFirstNonEmptyString(sessionObj, ["workspaceCode", "workspace_code"]);
  const workspaceName =
    readFirstNonEmptyString(workspaceObj, ["name", "workspaceName", "workspace_name", "displayName"]) ??
    readFirstNonEmptyString(userObj, ["workspaceName", "workspace_name"]) ??
    readFirstNonEmptyString(payload, ["workspaceName", "workspace_name"]) ??
    readFirstNonEmptyString(sessionObj, ["workspaceName", "workspace_name"]);
  const scope =
    readFirstNonEmptyString(userObj, ["scope"]) ??
    readFirstNonEmptyString(payload, ["scope"]) ??
    readFirstNonEmptyString(sessionObj, ["scope"]);
  const email = readFirstNonEmptyString(userObj, ["email"]) ?? readFirstNonEmptyString(actorObj, ["email"]);
  const phone = readFirstNonEmptyString(userObj, ["phone"]) ?? readFirstNonEmptyString(actorObj, ["phone"]);
  const avatarUrl =
    readFirstNonEmptyString(userObj, ["avatarUrl", "avatar_url"]) ??
    readFirstNonEmptyString(actorObj, ["avatarUrl", "avatar_url"]);

  const roles = readStringArray([userObj, actorObj, payload, sessionObj], ["roles"]);
  const permissions = readStringArray([userObj, actorObj, payload, sessionObj], ["permissions"]);
  const actions = readStringArray(
    [userObj, actorObj, payload, sessionObj, tenantObj, workspaceObj],
    ["actions", "allowedActions", "allowed_actions"]
  );

  return {
    id,
    username,
    displayName,
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(tenantId ? { tenantId } : {}),
    ...(tenantCode ? { tenantCode } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(tenantKind ? { tenantKind } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    ...(workspaceCode ? { workspaceCode } : {}),
    ...(workspaceName ? { workspaceName } : {}),
    ...(scope ? { scope } : {}),
    roles,
    permissions,
    ...(actions.length > 0 ? { actions } : {}),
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

  let enrichedPayload: Record<string, unknown> = { ...payload };
  const authHeaders: FyraxbaseAuthHeaders = {
    accessToken,
    cookieHeader: options.cookieHeader,
  };

  const mergeEnrichment = (
    base: Record<string, unknown>,
    extra: Record<string, unknown>
  ): Record<string, unknown> => {
    const baseUser = readFirstObject(base, ["user"]);
    const extraUser = readFirstObject(extra, ["user"]);
    const baseSession = readFirstObject(base, ["session", "desktop_session", "desktopSession"]);
    const extraSession = readFirstObject(extra, ["session", "desktop_session", "desktopSession"]);
    const baseTenant = readFirstObject(base, ["tenant"]);
    const extraTenant = readFirstObject(extra, ["tenant"]);
    const baseWorkspace = readFirstObject(base, [
      "workspace",
      "activeWorkspace",
      "active_workspace",
      "currentWorkspace",
      "current_workspace",
    ]);
    const extraWorkspace = readFirstObject(extra, [
      "workspace",
      "activeWorkspace",
      "active_workspace",
      "currentWorkspace",
      "current_workspace",
    ]);
    const baseActor = readFirstObject(base, ["actor"]);
    const extraActor = readFirstObject(extra, ["actor"]);

    const merged: Record<string, unknown> = {
      ...base,
      ...extra,
    };
    if (baseUser || extraUser) {
      merged.user = { ...(baseUser ?? {}), ...(extraUser ?? {}) };
    }
    if (baseSession || extraSession) {
      // Preserve primary auth response sessionId/expiresAt over generic /auth/me session summary.
      merged.session = { ...(extraSession ?? {}), ...(baseSession ?? {}) };
    }
    if (baseTenant || extraTenant) {
      merged.tenant = { ...(baseTenant ?? {}), ...(extraTenant ?? {}) };
    }
    if (baseWorkspace || extraWorkspace) {
      merged.workspace = { ...(baseWorkspace ?? {}), ...(extraWorkspace ?? {}) };
    }
    if (baseActor || extraActor) {
      merged.actor = { ...(baseActor ?? {}), ...(extraActor ?? {}) };
    }
    const mergedActions = readStringArray([base, extra], ["actions", "allowedActions", "allowed_actions"]);
    if (mergedActions.length > 0) {
      merged.actions = mergedActions;
    }
    return merged;
  };

  if (accessToken || options.cookieHeader) {
    try {
      const me = await requestFyraxbaseJson(
        options.fyraxbaseOrigin,
        options.fetchImpl,
        "GET",
        "/api/v1/auth/me",
        undefined,
        authHeaders
      );
      enrichedPayload = mergeEnrichment(enrichedPayload, me.data);
    } catch {
      // Best-effort enrichment: fallback to primary auth payload when /auth/me is unavailable.
    }

    try {
      const tenantCurrent = await requestFyraxbaseJson(
        options.fyraxbaseOrigin,
        options.fetchImpl,
        "GET",
        "/api/v1/tenant/current",
        undefined,
        authHeaders
      );
      enrichedPayload = mergeEnrichment(enrichedPayload, tenantCurrent.data);
    } catch {
      // Best-effort enrichment: fallback cleanly when /tenant/current is unavailable.
    }
  }

  const enrichedSessionObj = readFirstObject(enrichedPayload, [
    "session",
    "desktop_session",
    "desktopSession",
  ]);
  const enrichedTenantObj = readFirstObject(enrichedPayload, ["tenant"]);
  const enrichedWorkspaceObj = readFirstObject(enrichedPayload, [
    "workspace",
    "activeWorkspace",
    "active_workspace",
    "currentWorkspace",
    "current_workspace",
  ]);

  const sessionId =
    readFirstNonEmptyString(sessionObj, ["sessionId", "session_id", "id"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["sessionId", "session_id", "id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["sessionId", "session_id"]);

  let expiresAt =
    readFirstNonEmptyString(payload, ["expiresAt", "expires_at"]) ??
    readFirstNonEmptyString(sessionObj, ["expiresAt", "expires_at"]) ??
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
    readFirstNonEmptyString(enrichedTenantObj, ["id", "tenantId", "tenant_id"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["tenantId", "tenant_id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["active_tenant_id", "activeTenantId", "tenantId", "tenant_id"]) ??
    user.tenantId;
  const tenantCode =
    readFirstNonEmptyString(enrichedTenantObj, ["code", "tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["tenantCode", "tenant_code"]) ??
    readFirstNonEmptyString(enrichedPayload, ["tenantCode", "tenant_code"]) ??
    user.tenantCode;
  const tenantName =
    readFirstNonEmptyString(enrichedTenantObj, ["name", "tenantName", "tenant_name"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["tenantName", "tenant_name"]) ??
    readFirstNonEmptyString(enrichedPayload, ["tenantName", "tenant_name"]) ??
    user.tenantName;
  const workspaceId =
    readFirstNonEmptyString(enrichedWorkspaceObj, ["id", "workspaceId", "workspace_id"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["workspaceId", "workspace_id"]) ??
    readFirstNonEmptyString(enrichedPayload, ["workspaceId", "workspace_id", "active_workspace_id", "activeWorkspaceId"]) ??
    user.workspaceId;
  const workspaceCode =
    readFirstNonEmptyString(enrichedWorkspaceObj, ["code", "workspaceCode", "workspace_code", "key"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["workspaceCode", "workspace_code"]) ??
    readFirstNonEmptyString(enrichedPayload, ["workspaceCode", "workspace_code"]) ??
    user.workspaceCode;
  const workspaceName =
    readFirstNonEmptyString(enrichedWorkspaceObj, ["name", "workspaceName", "workspace_name"]) ??
    readFirstNonEmptyString(enrichedSessionObj, ["workspaceName", "workspace_name"]) ??
    readFirstNonEmptyString(enrichedPayload, ["workspaceName", "workspace_name"]) ??
    user.workspaceName;
  const actions = user.actions;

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
    ...(tenantName ? { tenantName } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    ...(workspaceCode ? { workspaceCode } : {}),
    ...(workspaceName ? { workspaceName } : {}),
    ...(actions && actions.length > 0 ? { actions } : {}),
    user,
    updatedAt: now.toISOString(),
  };
}
