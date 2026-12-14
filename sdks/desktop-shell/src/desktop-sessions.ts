import type {
  DesktopLiteDeviceSession,
  DesktopLiteDeviceSessionsResult,
  DesktopLiteRevokeSessionResult,
} from "./bridge-types.js";
import {
  FyraxbaseHttpError,
  readFirstNonEmptyString,
  requestFyraxbaseJson,
} from "./http-client.js";

const SAFE_SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,127}$/;

export interface DesktopSessionsClientOptions {
  fyraxbaseOrigin: string;
  fetchImpl?: typeof fetch;
  accessToken?: string;
  cookieHeader?: string;
  currentSessionId?: string;
  /**
   * Revoke HTTP convention:
   * - `"auto"` (default): uses FyraBase canonical `POST /api/v1/auth/desktop/sessions/:id:revoke`,
   *   falling back to `DELETE /api/v1/auth/desktop/sessions/:id` on HTTP 405 or route-level 404.
   * - `"post-revoke"`: strictly `POST /api/v1/auth/desktop/sessions/:id:revoke`.
   * - `"delete"`: strictly `DELETE /api/v1/auth/desktop/sessions/:id`.
   */
  revokeMethod?: "auto" | "post-revoke" | "delete";
}

export function isValidDesktopSessionId(raw: unknown): raw is string {
  return typeof raw === "string" && SAFE_SESSION_ID_RE.test(raw.trim());
}

/**
 * Normalizes a single FyraBase device session record into a sanitized `DesktopLiteDeviceSession`.
 * Explicitly omits any accidental token or secret fields.
 */
export function normalizeDesktopSessionItem(
  raw: unknown,
  currentSessionId?: string
): DesktopLiteDeviceSession | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const sessionId = readFirstNonEmptyString(obj, ["sessionId", "session_id", "id"]);
  if (!sessionId) {
    return null;
  }

  const clientId = readFirstNonEmptyString(obj, ["clientId", "client_id"]) ?? "fyrax-desktop";
  const clientType = readFirstNonEmptyString(obj, ["clientType", "client_type"]);
  const deviceName =
    readFirstNonEmptyString(obj, ["deviceName", "device_name", "userAgent", "user_agent"]) ??
    "Unknown Device";
  const subjectId = readFirstNonEmptyString(obj, ["subjectId", "subject_id"]);
  const ipAddress = readFirstNonEmptyString(obj, ["ipAddress", "ip_address", "ip"]);
  const location = readFirstNonEmptyString(obj, ["location"]);
  const tenantId = readFirstNonEmptyString(obj, ["tenantId", "tenant_id"]);
  const tenantCode = readFirstNonEmptyString(obj, ["tenantCode", "tenant_code"]);
  const username = readFirstNonEmptyString(obj, ["username", "user_name"]);
  const createdAt = readFirstNonEmptyString(obj, ["createdAt", "created_at"]);
  const lastSeenAt = readFirstNonEmptyString(obj, ["lastSeenAt", "last_seen_at", "lastActiveAt", "last_active_at"]);
  const expiresAt = readFirstNonEmptyString(obj, ["expiresAt", "expires_at"]);
  const revokedAt = readFirstNonEmptyString(obj, ["revokedAt", "revoked_at"]);
  const isCurrent =
    obj.isCurrent === true ||
    obj.is_current === true ||
    obj.current === true ||
    Boolean(currentSessionId && sessionId === currentSessionId);

  return {
    sessionId,
    clientId,
    ...(clientType ? { clientType } : {}),
    deviceName,
    ...(subjectId ? { subjectId } : {}),
    ...(ipAddress ? { ipAddress } : {}),
    ...(location ? { location } : {}),
    ...(tenantId ? { tenantId } : {}),
    ...(tenantCode ? { tenantCode } : {}),
    ...(username ? { username } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(lastSeenAt ? { lastSeenAt } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(revokedAt ? { revokedAt } : {}),
    isCurrent,
    current: isCurrent,
  };
}

/**
 * Lists all active shared Web/PC/Mobile sessions via `GET /api/v1/auth/desktop/sessions`.
 */
export async function listDesktopSessions(
  options: DesktopSessionsClientOptions
): Promise<DesktopLiteDeviceSessionsResult> {
  if (!options.accessToken && !options.cookieHeader) {
    throw new Error("An authenticated session is required to list online devices.");
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const res = await requestFyraxbaseJson(
    options.fyraxbaseOrigin,
    fetchImpl,
    "GET",
    "/api/v1/auth/desktop/sessions",
    undefined,
    {
      accessToken: options.accessToken,
      cookieHeader: options.cookieHeader,
    }
  );

  let rawList: unknown[] = [];
  if (Array.isArray(res.raw)) {
    rawList = res.raw;
  } else if (Array.isArray(res.data.items)) {
    rawList = res.data.items;
  } else if (Array.isArray(res.data.sessions)) {
    rawList = res.data.sessions;
  } else if (Array.isArray(res.data.data)) {
    rawList = res.data.data;
  }

  const items: DesktopLiteDeviceSession[] = [];
  for (const entry of rawList) {
    const normalized = normalizeDesktopSessionItem(entry, options.currentSessionId);
    if (normalized) {
      items.push(normalized);
    }
  }

  const total =
    typeof res.data.total === "number" && Number.isFinite(res.data.total)
      ? Math.max(items.length, Math.trunc(res.data.total))
      : items.length;

  return {
    items,
    total,
    ...(options.currentSessionId ? { currentSessionId: options.currentSessionId } : {}),
  };
}

/**
 * Revokes an online device session via `POST /api/v1/auth/desktop/sessions/:id:revoke`
 * (or `DELETE /api/v1/auth/desktop/sessions/:id` when configured or via route fallback).
 */
export async function revokeDesktopSession(
  sessionId: string,
  options: DesktopSessionsClientOptions
): Promise<DesktopLiteRevokeSessionResult> {
  if (!isValidDesktopSessionId(sessionId)) {
    throw new Error("A valid desktop sessionId is required.");
  }
  if (!options.accessToken && !options.cookieHeader) {
    throw new Error("An authenticated session is required to revoke an online device.");
  }

  const trimmedId = sessionId.trim();
  const encodedId = encodeURIComponent(trimmedId);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const authHeaders = {
    accessToken: options.accessToken,
    cookieHeader: options.cookieHeader,
  };
  const mode = options.revokeMethod ?? "auto";

  if (mode === "delete") {
    await requestFyraxbaseJson(
      options.fyraxbaseOrigin,
      fetchImpl,
      "DELETE",
      `/api/v1/auth/desktop/sessions/${encodedId}`,
      undefined,
      authHeaders
    );
  } else {
    try {
      await requestFyraxbaseJson(
        options.fyraxbaseOrigin,
        fetchImpl,
        "POST",
        `/api/v1/auth/desktop/sessions/${encodedId}:revoke`,
        undefined,
        authHeaders
      );
    } catch (err) {
      const shouldFallbackToDelete =
        mode === "auto" &&
        err instanceof FyraxbaseHttpError &&
        (err.status === 405 ||
          (err.status === 404 &&
            err.code !== "desktop_session_not_found" &&
            err.code !== "session_not_found"));
      if (!shouldFallbackToDelete) {
        throw err;
      }
      await requestFyraxbaseJson(
        options.fyraxbaseOrigin,
        fetchImpl,
        "DELETE",
        `/api/v1/auth/desktop/sessions/${encodedId}`,
        undefined,
        authHeaders
      );
    }
  }

  const revokedCurrentSession = Boolean(
    options.currentSessionId && trimmedId === options.currentSessionId
  );
  return {
    revoked: true,
    sessionId: trimmedId,
    revokedCurrentSession,
    signedOutCurrent: revokedCurrentSession,
  };
}
