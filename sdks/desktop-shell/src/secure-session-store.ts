import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  DesktopLiteAuthMethod,
  DesktopLiteSessionSnapshot,
  DesktopLiteSessionStorageMode,
  DesktopLiteUserSnapshot,
} from "./bridge-types.js";

export const STORED_DESKTOP_SESSION_SCHEMA_VERSION = "fyra.desktop-lite.session.v1" as const;

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface StoredDesktopSession {
  schemaVersion: typeof STORED_DESKTOP_SESSION_SCHEMA_VERSION;
  authenticated: true;
  authMethod: DesktopLiteAuthMethod;
  accessToken?: string;
  refreshToken?: string;
  cookieHeader?: string;
  sessionId?: string;
  expiresAt?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
  actions?: string[];
  user: DesktopLiteUserSnapshot;
  updatedAt: string;
}

export interface SecureSessionStoreOptions {
  filePath: string;
  safeStorage?: SafeStorageLike | null;
  now?: () => Date;
}

interface EncryptedEnvelopeV1 {
  version: 1;
  alg: "electron-safeStorage";
  payload: string;
}

function sanitizeUserSnapshot(user: DesktopLiteUserSnapshot): DesktopLiteUserSnapshot {
  const actions = Array.isArray(user.actions)
    ? Array.from(new Set(user.actions.map((a) => String(a).trim()).filter(Boolean)))
    : undefined;
  return {
    id: String(user.id ?? ""),
    username: String(user.username ?? ""),
    displayName: String(user.displayName ?? user.username ?? ""),
    ...(typeof user.email === "string" && user.email ? { email: user.email } : {}),
    ...(typeof user.phone === "string" && user.phone ? { phone: user.phone } : {}),
    ...(typeof user.avatarUrl === "string" && user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    ...(typeof user.tenantId === "string" && user.tenantId ? { tenantId: user.tenantId } : {}),
    ...(typeof user.tenantCode === "string" && user.tenantCode ? { tenantCode: user.tenantCode } : {}),
    ...(typeof user.tenantName === "string" && user.tenantName ? { tenantName: user.tenantName } : {}),
    ...(typeof user.tenantKind === "string" && user.tenantKind ? { tenantKind: user.tenantKind } : {}),
    ...(typeof user.workspaceId === "string" && user.workspaceId ? { workspaceId: user.workspaceId } : {}),
    ...(typeof user.workspaceCode === "string" && user.workspaceCode
      ? { workspaceCode: user.workspaceCode }
      : {}),
    ...(typeof user.workspaceName === "string" && user.workspaceName
      ? { workspaceName: user.workspaceName }
      : {}),
    ...(typeof user.scope === "string" && user.scope ? { scope: user.scope } : {}),
    roles: Array.isArray(user.roles) ? user.roles.map((r) => String(r)) : [],
    permissions: Array.isArray(user.permissions) ? user.permissions.map((p) => String(p)) : [],
    ...(actions && actions.length > 0 ? { actions } : {}),
  };
}

function cloneStoredSession(session: StoredDesktopSession): StoredDesktopSession {
  const actions = Array.isArray(session.actions)
    ? Array.from(new Set(session.actions.map((a) => String(a).trim()).filter(Boolean)))
    : undefined;
  return {
    schemaVersion: STORED_DESKTOP_SESSION_SCHEMA_VERSION,
    authenticated: true,
    authMethod: session.authMethod,
    ...(typeof session.accessToken === "string" && session.accessToken
      ? { accessToken: session.accessToken }
      : {}),
    ...(typeof session.refreshToken === "string" && session.refreshToken
      ? { refreshToken: session.refreshToken }
      : {}),
    ...(typeof session.cookieHeader === "string" && session.cookieHeader
      ? { cookieHeader: session.cookieHeader }
      : {}),
    ...(typeof session.sessionId === "string" && session.sessionId
      ? { sessionId: session.sessionId }
      : {}),
    ...(typeof session.expiresAt === "string" && session.expiresAt
      ? { expiresAt: session.expiresAt }
      : {}),
    ...(typeof session.tenantId === "string" && session.tenantId
      ? { tenantId: session.tenantId }
      : {}),
    ...(typeof session.tenantCode === "string" && session.tenantCode
      ? { tenantCode: session.tenantCode }
      : {}),
    ...(typeof session.tenantName === "string" && session.tenantName
      ? { tenantName: session.tenantName }
      : {}),
    ...(typeof session.workspaceId === "string" && session.workspaceId
      ? { workspaceId: session.workspaceId }
      : {}),
    ...(typeof session.workspaceCode === "string" && session.workspaceCode
      ? { workspaceCode: session.workspaceCode }
      : {}),
    ...(typeof session.workspaceName === "string" && session.workspaceName
      ? { workspaceName: session.workspaceName }
      : {}),
    ...(actions && actions.length > 0 ? { actions } : {}),
    user: sanitizeUserSnapshot(session.user),
    updatedAt: session.updatedAt,
  };
}

function isValidStoredSession(value: unknown): value is StoredDesktopSession {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (obj.schemaVersion !== STORED_DESKTOP_SESSION_SCHEMA_VERSION || obj.authenticated !== true) {
    return false;
  }
  if (
    obj.authMethod !== "password" &&
    obj.authMethod !== "sms" &&
    obj.authMethod !== "pkce" &&
    obj.authMethod !== "qr"
  ) {
    return false;
  }
  if (typeof obj.user !== "object" || obj.user === null || Array.isArray(obj.user)) {
    return false;
  }
  const user = obj.user as Record<string, unknown>;
  return typeof user.username === "string" && typeof obj.updatedAt === "string";
}

function isExpired(expiresAt: string | undefined, now: Date): boolean {
  if (!expiresAt) {
    return false;
  }
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) {
    return false;
  }
  return ts <= now.getTime();
}

/**
 * Produces a strictly sanitized session snapshot safe for renderer exposure.
 * Explicitly cherry-picks only non-secret identity fields — ZERO raw tokens or cookies.
 */
export function toPublicSessionSnapshot(
  session: StoredDesktopSession | null,
  storageMode: DesktopLiteSessionStorageMode = "memory-only",
  now: Date = new Date()
): DesktopLiteSessionSnapshot {
  if (!session || isExpired(session.expiresAt, now)) {
    return {
      authenticated: false,
      user: null,
      storageMode,
      updatedAt: now.toISOString(),
    };
  }

  const sanitizedUser = sanitizeUserSnapshot(session.user);
  const actions =
    Array.isArray(session.actions) && session.actions.length > 0
      ? Array.from(new Set(session.actions.map((a) => String(a).trim()).filter(Boolean)))
      : sanitizedUser.actions;
  const tenantName = session.tenantName || sanitizedUser.tenantName;
  const workspaceCode = session.workspaceCode || sanitizedUser.workspaceCode;
  const workspaceName = session.workspaceName || sanitizedUser.workspaceName;

  return {
    authenticated: true,
    authMethod: session.authMethod,
    ...(session.sessionId ? { sessionId: session.sessionId } : {}),
    ...(session.expiresAt ? { expiresAt: session.expiresAt } : {}),
    ...(session.tenantId ? { tenantId: session.tenantId } : {}),
    ...(session.tenantCode ? { tenantCode: session.tenantCode } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(session.workspaceId ? { workspaceId: session.workspaceId } : {}),
    ...(workspaceCode ? { workspaceCode } : {}),
    ...(workspaceName ? { workspaceName } : {}),
    ...(actions && actions.length > 0 ? { actions } : {}),
    user: sanitizedUser,
    storageMode,
    updatedAt: session.updatedAt,
  };
}

/**
 * OS-encrypted desktop session store backed by Electron `safeStorage` (DPAPI / Keychain / Secret Service).
 *
 * Fail-Closed Security Invariant:
 * When OS encryption is unavailable, sessions are kept strictly in process memory only
 * and are NEVER written to disk in plaintext.
 */
export class SecureSessionStore {
  private readonly filePath: string;
  private readonly safeStorage: SafeStorageLike | null;
  private readonly now: () => Date;
  private memorySession: StoredDesktopSession | null = null;

  constructor(options: SecureSessionStoreOptions) {
    this.filePath = options.filePath;
    this.safeStorage = options.safeStorage ?? null;
    this.now = options.now ?? (() => new Date());
  }

  isEncryptedPersistenceAvailable(): boolean {
    if (!this.safeStorage) {
      return false;
    }
    try {
      return this.safeStorage.isEncryptionAvailable() === true;
    } catch {
      return false;
    }
  }

  getStorageMode(): DesktopLiteSessionStorageMode {
    return this.isEncryptedPersistenceAvailable() ? "os-encrypted" : "memory-only";
  }

  loadSession(): StoredDesktopSession | null {
    const currentNow = this.now();

    if (this.memorySession) {
      if (isExpired(this.memorySession.expiresAt, currentNow)) {
        this.clearSession();
        return null;
      }
      return cloneStoredSession(this.memorySession);
    }

    // Fail-closed: never read plaintext or unverified disk files when OS encryption is unavailable.
    if (!this.isEncryptedPersistenceAvailable() || !this.safeStorage) {
      return null;
    }

    if (!existsSync(this.filePath)) {
      return null;
    }

    try {
      const rawEnvelope = readFileSync(this.filePath, "utf8");
      const envelope = JSON.parse(rawEnvelope) as Partial<EncryptedEnvelopeV1>;
      if (
        envelope.version !== 1 ||
        envelope.alg !== "electron-safeStorage" ||
        typeof envelope.payload !== "string" ||
        !envelope.payload
      ) {
        return null;
      }

      const encryptedBuf = Buffer.from(envelope.payload, "base64");
      const decryptedText = this.safeStorage.decryptString(encryptedBuf);
      const parsed: unknown = JSON.parse(decryptedText);
      if (!isValidStoredSession(parsed)) {
        return null;
      }
      if (isExpired(parsed.expiresAt, currentNow)) {
        this.clearSession();
        return null;
      }
      this.memorySession = cloneStoredSession(parsed);
      return cloneStoredSession(this.memorySession);
    } catch {
      // Fail-closed on corrupt ciphertext or OS keystore change.
      return null;
    }
  }

  saveSession(session: StoredDesktopSession): void {
    const sanitized = cloneStoredSession(session);
    this.memorySession = sanitized;

    // Fail-closed: never persist plaintext tokens to disk when OS encryption is unavailable.
    if (!this.isEncryptedPersistenceAvailable() || !this.safeStorage) {
      return;
    }

    const encrypted = this.safeStorage.encryptString(JSON.stringify(sanitized));
    const envelope: EncryptedEnvelopeV1 = {
      version: 1,
      alg: "electron-safeStorage",
      payload: Buffer.from(encrypted).toString("base64"),
    };

    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tempPath, JSON.stringify(envelope), { encoding: "utf8", mode: 0o600 });
    renameSync(tempPath, this.filePath);
  }

  clearSession(): void {
    this.memorySession = null;
    try {
      if (existsSync(this.filePath)) {
        rmSync(this.filePath, { force: true });
      }
    } catch {
      // Ignore cleanup errors on already-removed files.
    }
  }

  toPublicSessionSnapshot(session?: StoredDesktopSession | null): DesktopLiteSessionSnapshot {
    const resolved = session === undefined ? this.loadSession() : session;
    return toPublicSessionSnapshot(resolved, this.getStorageMode(), this.now());
  }
}
