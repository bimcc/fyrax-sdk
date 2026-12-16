import { hostname as osHostname } from "node:os";
import type {
  DesktopLiteQrChallengeCreateOptions,
  DesktopLiteQrChallengeInfo,
  DesktopLiteQrChallengeSnapshot,
  DesktopLiteQrChallengeStatus,
  DesktopLiteQrPollResult,
  DesktopLiteQrSignInOptions,
  DesktopLiteQrStatusEvent,
  DesktopLiteQrStatusSnapshot,
  DesktopLiteSessionSnapshot,
} from "./bridge-types.js";
import { isLoopbackHostname } from "./config.js";
import {
  FyraxbaseHttpError,
  buildStoredDesktopSession,
  createPkceChallengePair,
  readFirstNonEmptyString,
  requestFyraxbaseJson,
} from "./http-client.js";
import { renderQrCodeSvg, renderQrCodeSvgDataUrl } from "./qr-svg.js";
import type { SecureSessionStore } from "./secure-session-store.js";

export const DEFAULT_QR_CLIENT_ID = "fyrax-desktop" as const;
export const DEFAULT_QR_CLIENT_TYPE = "desktop" as const;
export const DEFAULT_QR_POLL_INTERVAL_MS = 2000;
export const DEFAULT_QR_CHALLENGE_TTL_MS = 120_000;

const MIN_SERVER_POLL_INTERVAL_MS = 500;
const MIN_OVERRIDE_POLL_INTERVAL_MS = 10;
const MAX_POLL_INTERVAL_MS = 10_000;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const WHITESPACE_RE = /\s/;
const SAFE_CHALLENGE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{3,127}$/;
const SENSITIVE_QUERY_KEYS = new Set([
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "id_token",
  "idtoken",
  "code_verifier",
  "codeverifier",
  "token",
  "jwt",
  "password",
  "cookie",
  "secret",
  "session_token",
]);

const SERVER_QR_STATUSES = new Set<DesktopLiteQrChallengeStatus>([
  "pending",
  "scanned",
  "approved",
  "rejected",
  "expired",
  "consumed",
]);

interface PendingQrChallengeRecord {
  challengeId: string;
  /** Strictly in-memory RFC 7636 PKCE verifier. NEVER exposed or persisted. */
  codeVerifier: string;
  clientId: string;
  clientType: "desktop";
  deviceName: string;
  userCode: string;
  qrUri: string;
  expiresAt: string;
  pollIntervalMs: number;
  status: DesktopLiteQrChallengeStatus;
  confirmCode?: string;
  requiresConfirmCode?: boolean;
  exchanging: boolean;
  cancelled: boolean;
  pollTimer: ReturnType<typeof setTimeout> | null;
  abortController: AbortController;
}

export interface DesktopQrAuthEngineOptions {
  fyraxbaseOrigin: string;
  sessionStore: SecureSessionStore;
  fetchImpl?: typeof fetch;
  defaultClientId?: string;
  defaultDeviceName?: string;
  now?: () => Date;
  onSessionChange?: (snapshot: DesktopLiteSessionSnapshot) => void;
  onQrStatusChange?: (event: DesktopLiteQrStatusEvent) => void;
}

export interface WaitQrChallengeOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type DesktopQrWaitResult =
  | {
      status: "exchanged";
      challengeId: string;
      session: DesktopLiteSessionSnapshot;
    }
  | {
      status: "rejected" | "expired" | "cancelled";
      challengeId: string;
    };

export function isValidChallengeId(raw: string): boolean {
  return typeof raw === "string" && SAFE_CHALLENGE_ID_RE.test(raw.trim());
}

/**
 * Formats an 8-character pairing code as `ABCD-EFGH` while preserving other non-empty strings.
 */
export function formatQrUserCode(raw: string): string {
  const compact = raw.trim().toUpperCase().replace(/\s+/g, "");
  const bare = compact.replace(/-/g, "");
  if (/^[A-Z0-9]{8}$/.test(bare)) {
    return `${bare.slice(0, 4)}-${bare.slice(4)}`;
  }
  return compact;
}

/**
 * Validates that a server-returned QR URI is safe to display/encode and never leaks credentials.
 */
export function isValidQrLoginUri(raw: string): boolean {
  if (typeof raw !== "string") {
    return false;
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 2048 ||
    CONTROL_CHAR_RE.test(trimmed) ||
    WHITESPACE_RE.test(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("..")
  ) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }

  for (const key of parsed.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      return false;
    }
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto === "fyrax:" || proto === "fyrabox:") {
    const host = parsed.hostname.toLowerCase();
    return host === "qr-login" || host === "qr_login";
  }
  if (proto === "https:") {
    return Boolean(parsed.hostname);
  }
  if (proto === "http:") {
    return isLoopbackHostname(parsed.hostname);
  }
  return false;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function normalizeServerQrStatus(raw: unknown): DesktopLiteQrChallengeStatus | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().toLowerCase() as DesktopLiteQrChallengeStatus;
  return SERVER_QR_STATUSES.has(normalized) ? normalized : null;
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Desktop PKCE (`S256`) QR & 8-char pairing-code authentication engine.
 *
 * Security invariants:
 * - PKCE `code_verifier` is generated and held strictly in process memory only.
 * - `code_verifier` is atomically consumed on exchange and wiped on reject/expire/cancel/dispose.
 * - Returned `dsk_` desktop sessions are persisted strictly through `SecureSessionStore`
 *   (Electron `safeStorage` DPAPI / Keychain, fail-closed memory-only when unavailable).
 */
export class DesktopQrAuthEngine {
  private fyraxbaseOrigin: string;
  private readonly sessionStore: SecureSessionStore;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultClientId: string;
  private readonly defaultDeviceName: string;
  private readonly now: () => Date;
  private readonly onSessionChange?: (snapshot: DesktopLiteSessionSnapshot) => void;
  private readonly onQrStatusChange?: (event: DesktopLiteQrStatusEvent) => void;
  private readonly pending = new Map<string, PendingQrChallengeRecord>();

  constructor(options: DesktopQrAuthEngineOptions) {
    this.fyraxbaseOrigin = options.fyraxbaseOrigin.replace(/\/+$/, "");
    this.sessionStore = options.sessionStore;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.defaultClientId = options.defaultClientId?.trim() || DEFAULT_QR_CLIENT_ID;
    this.defaultDeviceName = options.defaultDeviceName?.trim() || osHostname() || "Fyra Desktop";
    this.now = options.now ?? (() => new Date());
    this.onSessionChange = options.onSessionChange;
    this.onQrStatusChange = options.onQrStatusChange;
  }

  setFyraxbaseOrigin(nextOrigin: string): void {
    const cleaned = nextOrigin.trim().replace(/\/+$/, "");
    if (cleaned && cleaned !== this.fyraxbaseOrigin) {
      this.cancelChallenge();
      this.fyraxbaseOrigin = cleaned;
    }
  }

  hasPendingChallenge(challengeId: string): boolean {
    return this.pending.has(challengeId);
  }

  private isLocallyExpired(expiresAt: string): boolean {
    const ts = Date.parse(expiresAt);
    if (Number.isNaN(ts)) {
      return false;
    }
    return ts <= this.now().getTime();
  }

  private clearPollTimer(record: PendingQrChallengeRecord): void {
    if (record.pollTimer) {
      clearTimeout(record.pollTimer);
      record.pollTimer = null;
    }
  }

  private wipeRecord(challengeId: string): PendingQrChallengeRecord | undefined {
    const record = this.pending.get(challengeId);
    if (!record) {
      return undefined;
    }
    this.clearPollTimer(record);
    this.pending.delete(challengeId);
    return record;
  }

  private emitStatus(event: DesktopLiteQrStatusEvent): void {
    this.onQrStatusChange?.(event);
  }

  private scheduleAutoPoll(record: PendingQrChallengeRecord): void {
    this.clearPollTimer(record);
    if (record.cancelled || record.exchanging || !this.pending.has(record.challengeId)) {
      return;
    }
    record.pollTimer = setTimeout(() => {
      record.pollTimer = null;
      void this.runAutoPollTick(record.challengeId);
    }, record.pollIntervalMs);
  }

  private async runAutoPollTick(challengeId: string): Promise<void> {
    const current = this.pending.get(challengeId);
    if (!current || current.cancelled || current.exchanging) {
      return;
    }

    try {
      const statusSnap = await this.pollStatus(challengeId);
      const stillPending = this.pending.get(challengeId);
      if (!stillPending || stillPending.cancelled) {
        return;
      }

      if (statusSnap.status === "approved") {
        try {
          await this.exchangeChallenge(challengeId);
        } catch (exchangeErr) {
          const message =
            exchangeErr instanceof Error ? exchangeErr.message : String(exchangeErr);
          this.emitStatus({
            challengeId,
            status: "expired",
            userCode: stillPending.userCode,
            qrUri: stillPending.qrUri,
            expiresAt: stillPending.expiresAt,
            error: message,
          });
        }
        return;
      }

      if (statusSnap.status === "pending" || statusSnap.status === "scanned") {
        this.scheduleAutoPoll(stillPending);
      }
    } catch (err) {
      const stillPending = this.pending.get(challengeId);
      if (!stillPending || stillPending.cancelled || stillPending.abortController.signal.aborted) {
        return;
      }
      if (this.isLocallyExpired(stillPending.expiresAt)) {
        this.wipeRecord(challengeId);
        this.emitStatus({
          challengeId,
          status: "expired",
          userCode: stillPending.userCode,
          qrUri: stillPending.qrUri,
          expiresAt: stillPending.expiresAt,
        });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.emitStatus({
        challengeId,
        status: stillPending.status,
        userCode: stillPending.userCode,
        qrUri: stillPending.qrUri,
        confirmCode: stillPending.confirmCode,
        requiresConfirmCode: stillPending.requiresConfirmCode,
        expiresAt: stillPending.expiresAt,
        error: message,
      });
      this.scheduleAutoPoll(stillPending);
    }
  }

  /**
   * Creates a new PKCE (`S256`) QR login challenge via `POST /api/v1/auth/qr/challenges`.
   * Holds `code_verifier` strictly in process memory and returns a sanitized snapshot.
   */
  async createChallenge(
    options: DesktopLiteQrSignInOptions = {}
  ): Promise<DesktopLiteQrChallengeSnapshot> {
    const pkce = createPkceChallengePair();
    const clientId =
      typeof options.clientId === "string" && options.clientId.trim()
        ? options.clientId.trim().slice(0, 128)
        : this.defaultClientId;
    const deviceName =
      typeof options.deviceName === "string" && options.deviceName.trim()
        ? options.deviceName.trim().slice(0, 128)
        : this.defaultDeviceName;

    const res = await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "POST",
      "/api/v1/auth/qr/challenges",
      {
        client_id: clientId,
        client_type: DEFAULT_QR_CLIENT_TYPE,
        device_name: deviceName,
        code_challenge: pkce.codeChallenge,
        code_challenge_method: "S256",
      }
    );

    const challengeId = readFirstNonEmptyString(res.data, ["challenge_id", "challengeId", "id"]);
    if (!challengeId || !isValidChallengeId(challengeId)) {
      throw new Error("FyraBase QR challenge response did not return a valid challenge_id.");
    }

    const rawQrUri = readFirstNonEmptyString(res.data, ["qr_uri", "qrUri"]);
    if (!rawQrUri || !isValidQrLoginUri(rawQrUri)) {
      throw new Error("FyraBase QR challenge response returned an invalid or unsafe qr_uri.");
    }

    const rawUserCode = readFirstNonEmptyString(res.data, ["user_code", "userCode"]) ?? "";
    const userCode = rawUserCode ? formatQrUserCode(rawUserCode) : "";

    const rawExpiresAt = readFirstNonEmptyString(res.data, ["expires_at", "expiresAt"]);
    const expiresAt =
      rawExpiresAt && !Number.isNaN(Date.parse(rawExpiresAt))
        ? rawExpiresAt
        : new Date(this.now().getTime() + DEFAULT_QR_CHALLENGE_TTL_MS).toISOString();

    const serverIntervalRaw = res.data.poll_interval_ms ?? res.data.pollIntervalMs;
    const serverPollInterval =
      typeof serverIntervalRaw === "number" && Number.isFinite(serverIntervalRaw)
        ? clampNumber(serverIntervalRaw, MIN_SERVER_POLL_INTERVAL_MS, MAX_POLL_INTERVAL_MS)
        : DEFAULT_QR_POLL_INTERVAL_MS;

    const pollIntervalMs =
      typeof options.pollIntervalMs === "number" && Number.isFinite(options.pollIntervalMs)
        ? clampNumber(options.pollIntervalMs, MIN_OVERRIDE_POLL_INTERVAL_MS, MAX_POLL_INTERVAL_MS)
        : serverPollInterval;

    const record: PendingQrChallengeRecord = {
      challengeId,
      codeVerifier: pkce.codeVerifier,
      clientId,
      clientType: DEFAULT_QR_CLIENT_TYPE,
      deviceName,
      userCode,
      qrUri: rawQrUri,
      expiresAt,
      pollIntervalMs,
      status: "pending",
      exchanging: false,
      cancelled: false,
      pollTimer: null,
      abortController: new AbortController(),
    };

    this.pending.set(challengeId, record);

    const qrSvg = renderQrCodeSvg(rawQrUri, { ariaLabel: "手机扫码登录二维码" });
    const qrSvgDataUrl = renderQrCodeSvgDataUrl(rawQrUri, { ariaLabel: "手机扫码登录二维码" });

    const snapshot: DesktopLiteQrChallengeSnapshot = {
      challengeId,
      userCode,
      qrUri: rawQrUri,
      qrSvg,
      qrSvgDataUrl,
      status: "pending",
      clientId,
      clientType: DEFAULT_QR_CLIENT_TYPE,
      deviceName,
      expiresAt,
      pollIntervalMs,
    };

    if (options.autoPoll !== false) {
      this.scheduleAutoPoll(record);
    }

    return snapshot;
  }

  /**
   * Polls `GET /api/v1/auth/qr/challenges/:id/status` once and updates the local state machine.
   */
  async pollStatus(challengeId: string): Promise<DesktopLiteQrStatusSnapshot> {
    const trimmedId = typeof challengeId === "string" ? challengeId.trim() : "";
    if (!isValidChallengeId(trimmedId)) {
      throw new Error("A valid QR challengeId is required.");
    }

    const record = this.pending.get(trimmedId);
    if (record && this.isLocallyExpired(record.expiresAt)) {
      this.wipeRecord(trimmedId);
      const expiredSnap: DesktopLiteQrStatusSnapshot = {
        challengeId: trimmedId,
        status: "expired",
        expiresAt: record.expiresAt,
      };
      this.emitStatus({
        ...expiredSnap,
        userCode: record.userCode,
        qrUri: record.qrUri,
      });
      return expiredSnap;
    }

    let res;
    try {
      res = await requestFyraxbaseJson(
        this.fyraxbaseOrigin,
        this.fetchImpl,
        "GET",
        `/api/v1/auth/qr/challenges/${encodeURIComponent(trimmedId)}/status`,
        undefined,
        undefined,
        { signal: record?.abortController.signal }
      );
    } catch (err) {
      if (err instanceof FyraxbaseHttpError && (err.status === 404 || err.status === 410)) {
        const removed = this.wipeRecord(trimmedId);
        const expiredSnap: DesktopLiteQrStatusSnapshot = {
          challengeId: trimmedId,
          status: "expired",
          ...(removed?.expiresAt ? { expiresAt: removed.expiresAt } : {}),
        };
        this.emitStatus({
          ...expiredSnap,
          ...(removed ? { userCode: removed.userCode, qrUri: removed.qrUri } : {}),
        });
        return expiredSnap;
      }
      throw err;
    }

    const nextStatus = normalizeServerQrStatus(res.data.status);
    if (!nextStatus) {
      throw new Error("FyraBase QR status endpoint returned an unrecognized status.");
    }

    const confirmCode = readFirstNonEmptyString(res.data, ["confirm_code", "confirmCode"]);
    const requiresConfirmCode =
      res.data.requires_confirm_code === true || res.data.requiresConfirmCode === true
        ? true
        : res.data.requires_confirm_code === false || res.data.requiresConfirmCode === false
          ? false
          : undefined;
    const expiresAt =
      readFirstNonEmptyString(res.data, ["expires_at", "expiresAt"]) ?? record?.expiresAt;

    const statusSnapshot: DesktopLiteQrStatusSnapshot = {
      challengeId: trimmedId,
      status: nextStatus,
      ...(confirmCode ? { confirmCode } : {}),
      ...(requiresConfirmCode !== undefined ? { requiresConfirmCode } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    };

    if (record) {
      const changed =
        record.status !== nextStatus ||
        record.confirmCode !== confirmCode ||
        nextStatus === "rejected" ||
        nextStatus === "expired" ||
        nextStatus === "consumed";
      record.status = nextStatus;
      if (confirmCode !== undefined) {
        record.confirmCode = confirmCode;
      }
      if (requiresConfirmCode !== undefined) {
        record.requiresConfirmCode = requiresConfirmCode;
      }
      if (expiresAt) {
        record.expiresAt = expiresAt;
      }

      if (nextStatus === "rejected" || nextStatus === "expired" || nextStatus === "consumed") {
        this.wipeRecord(trimmedId);
      }

      if (changed) {
        this.emitStatus({
          ...statusSnapshot,
          userCode: record.userCode,
          qrUri: record.qrUri,
        });
      }
    }

    return statusSnapshot;
  }

  /**
   * Exchanges an approved QR challenge using the in-memory PKCE `code_verifier`
   * via `POST /api/v1/auth/qr/challenges/:id/exchange` and saves the returned `dsk_`
   * session through `SecureSessionStore` (Electron `safeStorage`).
   */
  async exchangeChallenge(
    challengeId: string,
    deviceNameOverride?: string
  ): Promise<DesktopLiteSessionSnapshot> {
    const trimmedId = typeof challengeId === "string" ? challengeId.trim() : "";
    if (!isValidChallengeId(trimmedId)) {
      throw new Error("A valid QR challengeId is required.");
    }

    const record = this.pending.get(trimmedId);
    if (!record || record.cancelled) {
      throw new Error("QR challenge is missing, expired, or already consumed.");
    }
    if (record.exchanging) {
      throw new Error("QR challenge exchange is already in progress.");
    }
    if (this.isLocallyExpired(record.expiresAt)) {
      this.wipeRecord(trimmedId);
      throw new Error("QR challenge has expired.");
    }

    // Atomically consume the in-memory PKCE verifier to guarantee single-use semantics.
    record.exchanging = true;
    this.clearPollTimer(record);
    const codeVerifier = record.codeVerifier;
    const deviceName =
      typeof deviceNameOverride === "string" && deviceNameOverride.trim()
        ? deviceNameOverride.trim().slice(0, 160)
        : record.deviceName;
    const userCode = record.userCode;
    const qrUri = record.qrUri;
    const expiresAt = record.expiresAt;
    this.pending.delete(trimmedId);
    record.codeVerifier = "";

    const res = await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "POST",
      `/api/v1/auth/qr/challenges/${encodeURIComponent(trimmedId)}/exchange`,
      {
        code_verifier: codeVerifier,
        device_name: deviceName,
      }
    );

    const stored = await buildStoredDesktopSession({
      fyraxbaseOrigin: this.fyraxbaseOrigin,
      fetchImpl: this.fetchImpl,
      authMethod: "qr",
      payload: res.data,
      cookieHeader: res.cookieHeader,
      requireCredential: true,
      now: this.now(),
    });

    this.sessionStore.saveSession(stored);
    const snapshot = this.sessionStore.toPublicSessionSnapshot(stored);
    this.onSessionChange?.(snapshot);
    this.emitStatus({
      challengeId: trimmedId,
      status: "exchanged",
      userCode,
      qrUri,
      expiresAt,
      session: snapshot,
    });
    return snapshot;
  }

  /**
   * Drives the full polling state machine (`pending -> scanned -> approved -> exchanged`,
   * `rejected`, `expired`, or `cancelled`) for an existing pending challenge.
   */
  async waitForCompletion(
    challengeId: string,
    options: WaitQrChallengeOptions = {}
  ): Promise<DesktopQrWaitResult> {
    const trimmedId = typeof challengeId === "string" ? challengeId.trim() : "";
    const record = this.pending.get(trimmedId);
    if (!record) {
      throw new Error("QR challenge is not active or has already completed.");
    }

    // Stop any background auto-poll timer so this loop owns polling exclusively.
    this.clearPollTimer(record);

    const intervalMs =
      typeof options.pollIntervalMs === "number" && Number.isFinite(options.pollIntervalMs)
        ? clampNumber(options.pollIntervalMs, MIN_OVERRIDE_POLL_INTERVAL_MS, MAX_POLL_INTERVAL_MS)
        : record.pollIntervalMs;

    const deadlineMs =
      typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? this.now().getTime() + options.timeoutMs
        : undefined;

    const combinedSignal = options.signal
      ? AbortSignal.any([record.abortController.signal, options.signal])
      : record.abortController.signal;

    while (true) {
      if (combinedSignal.aborted || record.cancelled) {
        this.cancelChallenge(trimmedId);
        return { status: "cancelled", challengeId: trimmedId };
      }
      if (deadlineMs !== undefined && this.now().getTime() >= deadlineMs) {
        this.wipeRecord(trimmedId);
        this.emitStatus({
          challengeId: trimmedId,
          status: "expired",
          userCode: record.userCode,
          qrUri: record.qrUri,
          expiresAt: record.expiresAt,
        });
        return { status: "expired", challengeId: trimmedId };
      }

      const statusSnap = await this.pollStatus(trimmedId);
      if (statusSnap.status === "approved") {
        const session = await this.exchangeChallenge(trimmedId);
        return { status: "exchanged", challengeId: trimmedId, session };
      }
      if (statusSnap.status === "rejected") {
        return { status: "rejected", challengeId: trimmedId };
      }
      if (statusSnap.status === "expired" || statusSnap.status === "consumed") {
        return { status: "expired", challengeId: trimmedId };
      }

      const stillGoing = await abortableDelay(intervalMs, combinedSignal);
      if (!stillGoing || record.cancelled) {
        this.cancelChallenge(trimmedId);
        return { status: "cancelled", challengeId: trimmedId };
      }
    }
  }

  /**
   * Cancels one or all pending QR challenges, stopping timers and wiping PKCE verifiers from memory.
   */
  cancelChallenge(challengeId?: string): boolean {
    if (typeof challengeId === "string" && challengeId.trim()) {
      const trimmedId = challengeId.trim();
      const record = this.wipeRecord(trimmedId);
      if (!record) {
        return false;
      }
      record.cancelled = true;
      record.codeVerifier = "";
      record.abortController.abort();
      this.emitStatus({
        challengeId: trimmedId,
        status: "cancelled",
        userCode: record.userCode,
        qrUri: record.qrUri,
        expiresAt: record.expiresAt,
      });
      return true;
    }

    if (this.pending.size === 0) {
      return false;
    }
    const ids = Array.from(this.pending.keys());
    for (const id of ids) {
      this.cancelChallenge(id);
    }
    return true;
  }

  dispose(): void {
    for (const record of this.pending.values()) {
      record.cancelled = true;
      record.codeVerifier = "";
      this.clearPollTimer(record);
      record.abortController.abort();
    }
    this.pending.clear();
  }
}

export interface DesktopQrHelperOptions {
  fyraxbaseOrigin: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Standalone helper creating a desktop PKCE QR / 8-char pairing code challenge (`client_type: "desktop"`).
 * Caller must keep `codeVerifier` strictly in process memory.
 */
export async function createDesktopQrLoginChallenge(
  opts: DesktopQrHelperOptions,
  input: DesktopLiteQrChallengeCreateOptions = {}
): Promise<{ challenge: DesktopLiteQrChallengeInfo; codeVerifier: string }> {
  const origin = String(opts.fyraxbaseOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) {
    throw new Error("fyraxbaseOrigin is required.");
  }
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const pkce = createPkceChallengePair();
  const clientId =
    typeof input.clientId === "string" && input.clientId.trim()
      ? input.clientId.trim().slice(0, 128)
      : DEFAULT_QR_CLIENT_ID;
  const deviceName =
    typeof input.deviceName === "string" && input.deviceName.trim()
      ? input.deviceName.trim().slice(0, 160)
      : osHostname() || "Fyra Desktop";

  const res = await requestFyraxbaseJson(
    origin,
    fetchImpl,
    "POST",
    "/api/v1/auth/qr/challenges",
    {
      client_id: clientId,
      client_type: DEFAULT_QR_CLIENT_TYPE,
      device_name: deviceName,
      code_challenge: pkce.codeChallenge,
      code_challenge_method: "S256",
    },
    undefined,
    { timeoutMs: opts.timeoutMs }
  );

  const challengeId = readFirstNonEmptyString(res.data, ["challenge_id", "challengeId", "id"]);
  const rawUserCode = readFirstNonEmptyString(res.data, ["user_code", "userCode"]) ?? "";
  const qrUri = readFirstNonEmptyString(res.data, ["qr_uri", "qrUri"]);
  if (!challengeId || !isValidChallengeId(challengeId) || !qrUri || !isValidQrLoginUri(qrUri)) {
    throw new Error("Invalid QR challenge response from FyraBase.");
  }
  const userCode = rawUserCode ? formatQrUserCode(rawUserCode) : "";
  const expiresAt =
    readFirstNonEmptyString(res.data, ["expires_at", "expiresAt"]) ??
    new Date(Date.now() + DEFAULT_QR_CHALLENGE_TTL_MS).toISOString();
  const rawPoll = res.data.poll_interval_ms ?? res.data.pollIntervalMs;
  const pollIntervalMs =
    typeof rawPoll === "number" && Number.isFinite(rawPoll)
      ? clampNumber(rawPoll, MIN_SERVER_POLL_INTERVAL_MS, MAX_POLL_INTERVAL_MS)
      : DEFAULT_QR_POLL_INTERVAL_MS;

  return {
    challenge: {
      challengeId,
      userCode,
      qrUri,
      qrSvg: renderQrCodeSvg(qrUri, { ariaLabel: "手机扫码登录二维码" }),
      qrSvgDataUrl: renderQrCodeSvgDataUrl(qrUri, { ariaLabel: "手机扫码登录二维码" }),
      expiresAt,
      pollIntervalMs,
    },
    codeVerifier: pkce.codeVerifier,
  };
}

/**
 * Standalone helper polling `GET /api/v1/auth/qr/challenges/:id/status`.
 */
export async function pollDesktopQrLoginStatus(
  opts: DesktopQrHelperOptions,
  challengeId: string
): Promise<DesktopLiteQrPollResult> {
  const origin = String(opts.fyraxbaseOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) {
    throw new Error("fyraxbaseOrigin is required.");
  }
  const id = String(challengeId ?? "").trim();
  if (!isValidChallengeId(id)) {
    throw new Error("A valid challengeId is required.");
  }
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const res = await requestFyraxbaseJson(
    origin,
    fetchImpl,
    "GET",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/status`,
    undefined,
    undefined,
    { timeoutMs: opts.timeoutMs }
  );
  const status = normalizeServerQrStatus(res.data.status) ?? "pending";
  const confirmCode = readFirstNonEmptyString(res.data, ["confirm_code", "confirmCode"]);
  const requiresConfirmCode =
    res.data.requires_confirm_code === true || res.data.requiresConfirmCode === true
      ? true
      : res.data.requires_confirm_code === false || res.data.requiresConfirmCode === false
        ? false
        : undefined;
  const expiresAt = readFirstNonEmptyString(res.data, ["expires_at", "expiresAt"]);
  return {
    challengeId: readFirstNonEmptyString(res.data, ["challenge_id", "challengeId"]) ?? id,
    status,
    ...(confirmCode ? { confirmCode } : {}),
    ...(requiresConfirmCode !== undefined ? { requiresConfirmCode } : {}),
    ...(expiresAt ? { expiresAt } : {}),
  };
}

/**
 * Standalone helper exchanging an approved QR challenge using the in-memory PKCE `codeVerifier`.
 */
export async function exchangeDesktopQrLogin(
  opts: DesktopQrHelperOptions,
  input: { challengeId: string; codeVerifier: string; deviceName?: string }
): Promise<{ data: Record<string, unknown>; cookieHeader?: string }> {
  const origin = String(opts.fyraxbaseOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) {
    throw new Error("fyraxbaseOrigin is required.");
  }
  const id = String(input.challengeId ?? "").trim();
  const verifier = String(input.codeVerifier ?? "").trim();
  if (!isValidChallengeId(id) || !verifier) {
    throw new Error("challengeId and codeVerifier are required.");
  }
  const deviceName =
    typeof input.deviceName === "string" && input.deviceName.trim()
      ? input.deviceName.trim().slice(0, 160)
      : undefined;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const res = await requestFyraxbaseJson(
    origin,
    fetchImpl,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/exchange`,
    {
      code_verifier: verifier,
      ...(deviceName ? { device_name: deviceName } : {}),
    },
    undefined,
    { timeoutMs: opts.timeoutMs }
  );
  return { data: res.data, cookieHeader: res.cookieHeader };
}
