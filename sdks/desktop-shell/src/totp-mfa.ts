import { randomBytes } from "node:crypto";
import type {
  DesktopLiteDisableTotpInput,
  DesktopLiteDisableTotpResult,
  DesktopLiteMfaChallenge,
  DesktopLiteSessionSnapshot,
  DesktopLiteTotpEnrollResult,
  DesktopLiteTotpVerifyEnrollmentInput,
  DesktopLiteTotpVerifyEnrollmentResult,
  DesktopLiteVerifyTotpInput,
  DesktopLiteVerifyTotpResult,
} from "./bridge-types.js";
import {
  FyraxbaseHttpError,
  buildStoredDesktopSession,
  readFirstNonEmptyString,
  requestFyraxbaseJson,
} from "./http-client.js";
import { renderQrCodeSvg, renderQrCodeSvgDataUrl } from "./qr-svg.js";
import type { SecureSessionStore } from "./secure-session-store.js";

export const DEFAULT_TOTP_PROMPT =
  "打开手机 FyraX-Mobile -> 我的 -> 动态安全令牌，输入 6 位验证码" as const;

const DEFAULT_MFA_CHALLENGE_TTL_MS = 300_000;
const TOTP_SIX_DIGIT_RE = /^\d{6}$/;

export interface ParsedMfaRequiredResponse {
  mfaRequired: true;
  mfaChallengeToken: string;
  serverChallengeId?: string;
  methods: string[];
  prompt: string;
  expiresAt?: string;
}

interface PendingMfaLoginChallenge {
  localChallengeId: string;
  serverChallengeId?: string;
  /** Strictly in-memory server MFA challenge token; NEVER persisted or sent to renderer. */
  mfaChallengeToken: string;
  authMethod: "password" | "sms";
  fallbackUsername: string;
  methods: string[];
  prompt: string;
  expiresAt: string;
}

export interface DesktopTotpMfaManagerOptions {
  fyraxbaseOrigin: string;
  sessionStore: SecureSessionStore;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  onSessionChange?: (snapshot: DesktopLiteSessionSnapshot) => void;
}

/**
 * Validates and normalizes a 6-digit RFC 6238 TOTP code.
 */
export function validateTotpCode(rawCode: unknown): string {
  if (typeof rawCode !== "string") {
    throw new Error("A 6-digit TOTP verification code is required.");
  }
  const normalized = rawCode.replace(/\s+/g, "");
  if (!TOTP_SIX_DIGIT_RE.test(normalized)) {
    throw new Error("TOTP verification code must be exactly 6 numeric digits.");
  }
  return normalized;
}

/**
 * Detects `{ mfa_required: true, mfa_challenge_token, methods: ["totp"] }` responses
 * from `/api/v1/auth/login` or `/api/v1/auth/sms/login`.
 */
export function parseMfaRequiredResponse(
  payload: Record<string, unknown>
): ParsedMfaRequiredResponse | null {
  const required = payload.mfa_required === true || payload.mfaRequired === true;
  if (!required) {
    return null;
  }

  const mfaChallengeToken = readFirstNonEmptyString(payload, [
    "mfa_challenge_token",
    "mfaChallengeToken",
  ]);
  if (!mfaChallengeToken) {
    throw new Error("FyraBase requested TOTP 2FA without providing mfa_challenge_token.");
  }

  const serverChallengeId = readFirstNonEmptyString(payload, ["challenge_id", "challengeId"]);
  const rawMethods = Array.isArray(payload.methods)
    ? payload.methods
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim().toLowerCase())
    : [];
  const methods = rawMethods.length > 0 ? rawMethods : ["totp"];
  const prompt = readFirstNonEmptyString(payload, ["prompt", "message"]) ?? DEFAULT_TOTP_PROMPT;
  const expiresAt = readFirstNonEmptyString(payload, ["expires_at", "expiresAt"]);

  return {
    mfaRequired: true,
    mfaChallengeToken,
    ...(serverChallengeId ? { serverChallengeId } : {}),
    methods,
    prompt,
    ...(expiresAt ? { expiresAt } : {}),
  };
}

/**
 * Main-process TOTP 2FA manager handling login second-factor verification,
 * step-up verification, TOTP enrollment, and unbinding.
 */
export class DesktopTotpMfaManager {
  private fyraxbaseOrigin: string;
  private readonly sessionStore: SecureSessionStore;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private readonly onSessionChange?: (snapshot: DesktopLiteSessionSnapshot) => void;
  private readonly pendingChallenges = new Map<string, PendingMfaLoginChallenge>();
  private latestChallengeId: string | null = null;

  constructor(options: DesktopTotpMfaManagerOptions) {
    this.fyraxbaseOrigin = options.fyraxbaseOrigin.replace(/\/+$/, "");
    this.sessionStore = options.sessionStore;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.now = options.now ?? (() => new Date());
    this.onSessionChange = options.onSessionChange;
  }

  setFyraxbaseOrigin(nextOrigin: string): void {
    const cleaned = nextOrigin.trim().replace(/\/+$/, "");
    if (cleaned && cleaned !== this.fyraxbaseOrigin) {
      this.dispose();
      this.fyraxbaseOrigin = cleaned;
    }
  }

  private isExpired(expiresAt: string): boolean {
    const ts = Date.parse(expiresAt);
    if (Number.isNaN(ts)) {
      return false;
    }
    return ts <= this.now().getTime();
  }

  private deletePendingChallenge(localChallengeId: string): void {
    const existing = this.pendingChallenges.get(localChallengeId);
    if (existing) {
      existing.mfaChallengeToken = "";
      this.pendingChallenges.delete(localChallengeId);
    }
    if (this.latestChallengeId === localChallengeId) {
      this.latestChallengeId = null;
    }
  }

  /**
   * Registers an in-memory login MFA challenge and returns a sanitized snapshot
   * safe for renderer prompt UI (never leaks `mfa_challenge_token`).
   */
  registerLoginChallenge(
    parsed: ParsedMfaRequiredResponse,
    authMethod: "password" | "sms",
    fallbackUsername: string
  ): DesktopLiteSessionSnapshot {
    const localChallengeId = `mfa_${randomBytes(16).toString("base64url")}`;
    const expiresAt =
      parsed.expiresAt && !Number.isNaN(Date.parse(parsed.expiresAt))
        ? parsed.expiresAt
        : new Date(this.now().getTime() + DEFAULT_MFA_CHALLENGE_TTL_MS).toISOString();

    this.pendingChallenges.set(localChallengeId, {
      localChallengeId,
      ...(parsed.serverChallengeId ? { serverChallengeId: parsed.serverChallengeId } : {}),
      mfaChallengeToken: parsed.mfaChallengeToken,
      authMethod,
      fallbackUsername,
      methods: parsed.methods,
      prompt: parsed.prompt,
      expiresAt,
    });
    this.latestChallengeId = localChallengeId;

    const challenge: DesktopLiteMfaChallenge = {
      required: true,
      challengeId: localChallengeId,
      methods: [...parsed.methods],
      prompt: parsed.prompt,
      expiresAt,
    };

    return {
      authenticated: false,
      mfaRequired: true,
      mfaMethods: [...parsed.methods],
      mfaChallenge: challenge,
      user: null,
      storageMode: this.sessionStore.getStorageMode(),
      updatedAt: this.now().toISOString(),
    };
  }

  hasPendingChallenge(challengeId?: string): boolean {
    if (challengeId) {
      return this.pendingChallenges.has(challengeId);
    }
    return this.pendingChallenges.size > 0;
  }

  /**
   * Submits a 6-digit TOTP code to `POST /api/v1/auth/mfa/totp/verify`.
   * Supports both login 2FA completion (`mfa_challenge_token`) and authenticated step-up verification.
   */
  async verifyTotp(input: DesktopLiteVerifyTotpInput): Promise<DesktopLiteVerifyTotpResult> {
    const code = validateTotpCode(input.code);
    const requestedChallengeId =
      typeof input.challengeId === "string" && input.challengeId.trim()
        ? input.challengeId.trim()
        : undefined;
    const directToken =
      typeof input.mfaChallengeToken === "string" && input.mfaChallengeToken.trim()
        ? input.mfaChallengeToken.trim()
        : undefined;

    const pendingRecord =
      (requestedChallengeId ? this.pendingChallenges.get(requestedChallengeId) : undefined) ??
      (!requestedChallengeId && input.purpose !== "step_up" && this.latestChallengeId
        ? this.pendingChallenges.get(this.latestChallengeId)
        : undefined);

    if (pendingRecord || directToken) {
      if (pendingRecord && this.isExpired(pendingRecord.expiresAt)) {
        this.deletePendingChallenge(pendingRecord.localChallengeId);
        throw new Error("MFA verification challenge has expired. Please sign in again.");
      }

      const tokenToSubmit = pendingRecord?.mfaChallengeToken ?? directToken!;
      const serverChallengeId =
        pendingRecord?.serverChallengeId ??
        (!pendingRecord && requestedChallengeId ? requestedChallengeId : undefined);

      let res;
      try {
        res = await requestFyraxbaseJson(
          this.fyraxbaseOrigin,
          this.fetchImpl,
          "POST",
          "/api/v1/auth/mfa/totp/verify",
          {
            code,
            mfa_challenge_token: tokenToSubmit,
            ...(serverChallengeId ? { challenge_id: serverChallengeId } : {}),
            purpose: input.purpose ?? "login_2fa",
          }
        );
      } catch (err) {
        if (
          pendingRecord &&
          err instanceof FyraxbaseHttpError &&
          (err.status === 410 ||
            err.code === "mfa_challenge_expired" ||
            err.code === "invalid_mfa_challenge")
        ) {
          this.deletePendingChallenge(pendingRecord.localChallengeId);
        }
        throw err;
      }

      if (res.data.verified === false || res.data.valid === false) {
        throw new Error("TOTP verification was rejected by FyraBase.");
      }

      const stored = await buildStoredDesktopSession({
        fyraxbaseOrigin: this.fyraxbaseOrigin,
        fetchImpl: this.fetchImpl,
        authMethod: pendingRecord?.authMethod ?? "password",
        payload: res.data,
        cookieHeader: res.cookieHeader,
        fallbackUsername: pendingRecord?.fallbackUsername ?? "",
        requireCredential: true,
        now: this.now(),
      });

      if (pendingRecord) {
        this.deletePendingChallenge(pendingRecord.localChallengeId);
      }

      this.sessionStore.saveSession(stored);
      const snapshot = this.sessionStore.toPublicSessionSnapshot(stored);
      this.onSessionChange?.(snapshot);

      return {
        verified: true,
        authenticated: true,
        session: snapshot,
      };
    }

    // Authenticated step-up verification flow
    const existing = this.sessionStore.loadSession();
    if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
      throw new Error("No active MFA login challenge or authenticated desktop session.");
    }

    const res = await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "POST",
      "/api/v1/auth/mfa/totp/verify",
      {
        code,
        ...(requestedChallengeId ? { challenge_id: requestedChallengeId } : {}),
        purpose: input.purpose ?? "step_up",
      },
      {
        accessToken: existing.accessToken,
        cookieHeader: existing.cookieHeader,
      }
    );

    const verified = res.data.verified === true || res.data.valid === true;
    if (!verified) {
      throw new Error("TOTP step-up verification failed.");
    }

    return {
      verified: true,
      authenticated: true,
      session: this.sessionStore.toPublicSessionSnapshot(existing),
    };
  }

  /**
   * Starts TOTP 2FA enrollment via `POST /api/v1/auth/mfa/totp/enroll`.
   */
  async enrollTotp(): Promise<DesktopLiteTotpEnrollResult> {
    const existing = this.sessionStore.loadSession();
    if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
      throw new Error("Sign in before enrolling TOTP 2FA.");
    }

    const res = await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "POST",
      "/api/v1/auth/mfa/totp/enroll",
      undefined,
      {
        accessToken: existing.accessToken,
        cookieHeader: existing.cookieHeader,
      }
    );

    const secretBase32 = readFirstNonEmptyString(res.data, ["secret_base32", "secretBase32", "secret"]);
    const otpauthUri = readFirstNonEmptyString(res.data, ["otpauth_uri", "otpauthUri"]);
    if (!secretBase32 || !otpauthUri || !otpauthUri.toLowerCase().startsWith("otpauth://totp/")) {
      throw new Error("FyraBase TOTP enrollment response is missing valid secret_base32 or otpauth_uri.");
    }

    const issuer = readFirstNonEmptyString(res.data, ["issuer"]) ?? "FyraX";
    const accountName =
      readFirstNonEmptyString(res.data, ["account_name", "accountName"]) ?? existing.user.username;
    const rawRecovery = res.data.recovery_codes ?? res.data.recoveryCodes;
    const recoveryCodes = Array.isArray(rawRecovery)
      ? rawRecovery
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .map((item) => item.trim())
      : [];

    return {
      secretBase32,
      otpauthUri,
      qrSvg: renderQrCodeSvg(otpauthUri, { ariaLabel: "动态安全令牌绑定二维码" }),
      qrSvgDataUrl: renderQrCodeSvgDataUrl(otpauthUri, { ariaLabel: "动态安全令牌绑定二维码" }),
      issuer,
      accountName,
      recoveryCodes,
    };
  }

  /**
   * Confirms initial TOTP enrollment via `POST /api/v1/auth/mfa/totp/verify-enrollment`.
   */
  async verifyTotpEnrollment(
    input: DesktopLiteTotpVerifyEnrollmentInput
  ): Promise<DesktopLiteTotpVerifyEnrollmentResult> {
    const code = validateTotpCode(input.code);
    const existing = this.sessionStore.loadSession();
    if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
      throw new Error("Sign in before confirming TOTP enrollment.");
    }

    const res = await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "POST",
      "/api/v1/auth/mfa/totp/verify-enrollment",
      { code },
      {
        accessToken: existing.accessToken,
        cookieHeader: existing.cookieHeader,
      }
    );

    const enrolled =
      res.data.enrolled === true || res.data.enabled === true || res.data.verified === true;
    const verified = res.data.verified === true || enrolled;
    if (!enrolled || !verified) {
      throw new Error("FyraBase rejected TOTP enrollment verification.");
    }
    return { enrolled, verified };
  }

  /**
   * Disables TOTP 2FA on the current account via `DELETE /api/v1/auth/mfa/totp`.
   */
  async disableTotp(input: DesktopLiteDisableTotpInput): Promise<DesktopLiteDisableTotpResult> {
    const existing = this.sessionStore.loadSession();
    if (!existing || (!existing.accessToken && !existing.cookieHeader)) {
      throw new Error("Sign in before disabling TOTP 2FA.");
    }

    const currentPassword =
      typeof input.currentPassword === "string" && input.currentPassword.length > 0
        ? input.currentPassword
        : undefined;
    const code =
      typeof input.code === "string" && input.code.trim().length > 0
        ? validateTotpCode(input.code)
        : undefined;

    if (!currentPassword && !code) {
      throw new Error("Current password or a 6-digit TOTP code is required to disable TOTP 2FA.");
    }

    await requestFyraxbaseJson(
      this.fyraxbaseOrigin,
      this.fetchImpl,
      "DELETE",
      "/api/v1/auth/mfa/totp",
      {
        ...(currentPassword
          ? { currentPassword, current_password: currentPassword }
          : {}),
        ...(code ? { code } : {}),
      },
      {
        accessToken: existing.accessToken,
        cookieHeader: existing.cookieHeader,
      }
    );

    return { disabled: true };
  }

  dispose(): void {
    for (const record of this.pendingChallenges.values()) {
      record.mfaChallengeToken = "";
    }
    this.pendingChallenges.clear();
    this.latestChallengeId = null;
  }
}
