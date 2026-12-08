import {
  FyraxbaseApiError,
  type AuthUser,
  type DesktopSessionItem,
  type FetchLike,
} from "./types.js";

export type QrChallengeClientType = "desktop" | "web";

export type QrChallengeStatus =
  | "pending"
  | "scanned"
  | "approved"
  | "rejected"
  | "expired"
  | "consumed";

export interface PkceS256Pair {
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: "S256";
}

export interface QrTotpRequestOptions {
  baseUrl: string;
  token?: string;
  getToken?: () => string | undefined | Promise<string | undefined>;
  tenantCode?: string;
  tenantId?: string;
  workspaceId?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  fetch?: FetchLike;
}

export interface QrTotpIamDelegate {
  createQrChallenge(input: CreateQrChallengeInput): Promise<QrChallengeCreateResponse>;
  pollQrChallengeStatus(challengeId: string): Promise<QrChallengeStatusResponse>;
  exchangeQrChallenge(
    challengeId: string,
    input: ExchangeQrChallengeInput
  ): Promise<QrChallengeExchangeResponse>;
  scanQrChallenge(challengeId: string): Promise<QrChallengeScanResponse>;
  getQrChallengeByCode(userCode: string): Promise<QrChallengeScanResponse>;
  approveQrChallenge(
    challengeId: string,
    input?: ApproveQrChallengeInput
  ): Promise<QrChallengeApproveResponse>;
  rejectQrChallenge(
    challengeId: string,
    input?: RejectQrChallengeInput
  ): Promise<QrChallengeRejectResponse>;
  getTotpStatus(): Promise<TotpStatusResponse>;
  enrollTotp(): Promise<TotpEnrollResponse>;
  verifyTotpEnrollment(input: VerifyTotpEnrollmentInput | string): Promise<TotpVerifyEnrollmentResponse>;
  verifyTotp(input: VerifyTotpInput): Promise<TotpVerifyResponse>;
  disableTotp(input: DisableTotpInput): Promise<TotpDisableResponse>;
}

export type QrTotpClientTarget =
  | string
  | QrTotpRequestOptions
  | { readonly iam: QrTotpIamDelegate };

export interface CreateQrChallengeInput {
  client_id?: string;
  clientId?: string;
  client_type?: QrChallengeClientType;
  clientType?: QrChallengeClientType;
  device_name?: string;
  deviceName?: string;
  code_challenge?: string;
  codeChallenge?: string;
  code_challenge_method?: "S256";
  codeChallengeMethod?: "S256";
  requires_confirm_code?: boolean;
  requiresConfirmCode?: boolean;
}

export interface QrChallengeCreateResponse {
  challenge_id: string;
  user_code: string;
  qr_uri: string;
  expires_at: string;
  poll_interval_ms: number;
}

export interface QrChallengeStatusResponse {
  challenge_id: string;
  status: QrChallengeStatus;
  confirm_code?: string;
  expires_at: string;
}

export interface QrChallengeScanResponse {
  challenge_id: string;
  user_code: string;
  client_id: string;
  client_type: QrChallengeClientType;
  device_name: string;
  ip_address?: string;
  location?: string;
  confirm_code: string;
  requires_confirm_code: boolean;
  status: "scanned" | QrChallengeStatus;
  expires_at: string;
}

export interface ApproveQrChallengeInput {
  confirm_code?: string;
  confirmCode?: string;
  tenant_id?: string;
  tenantId?: string;
  workspace_id?: string;
  workspaceId?: string;
}

export interface QrChallengeApproveResponse {
  challenge_id: string;
  status: "approved";
  approved: true;
}

export interface RejectQrChallengeInput {
  reason?: string;
}

export interface QrChallengeRejectResponse {
  challenge_id: string;
  status: "rejected";
  approved: false;
}

export interface ExchangeQrChallengeInput {
  code_verifier?: string;
  codeVerifier?: string;
  device_name?: string;
  deviceName?: string;
}

export interface QrChallengeExchangeResponse {
  authenticated?: boolean;
  user?: AuthUser;
  active_tenant_id?: string;
  activeTenantId?: string;
  access_token?: string;
  accessToken?: string;
  refresh_token?: string;
  refreshToken?: string;
  token_type?: string;
  tokenType?: string;
  session_id?: string;
  sessionId?: string;
  expires_at?: string;
  expiresAt?: string;
  session?: DesktopSessionItem;
}

export interface TotpStatusResponse {
  enabled: boolean;
  enrolled?: boolean;
  pending_enrollment?: boolean;
  issuer?: string;
  account_name?: string;
  recovery_codes_remaining?: number;
  enrolled_at?: string;
  last_verified_at?: string;
}

export interface TotpEnrollResponse {
  secret_base32: string;
  otpauth_uri: string;
  issuer: string;
  account_name: string;
  recovery_codes: string[];
}

export interface VerifyTotpEnrollmentInput {
  code: string;
}

export interface TotpVerifyEnrollmentResponse {
  enrolled: boolean;
  verified: boolean;
}

export interface VerifyTotpInput {
  code: string;
  challenge_id?: string;
  challengeId?: string;
  mfa_challenge_token?: string;
  mfaChallengeToken?: string;
}

export interface TotpVerifyResponse {
  verified: boolean;
  authenticated?: boolean;
  user?: AuthUser;
  active_tenant_id?: string;
  activeTenantId?: string;
  access_token?: string;
  accessToken?: string;
  token_type?: string;
  tokenType?: string;
  step_up_token?: string;
  expires_at?: string;
  expiresAt?: string;
}

export interface DisableTotpInput {
  current_password?: string;
  currentPassword?: string;
  code?: string;
}

export interface TotpDisableResponse {
  disabled: boolean;
  enabled?: boolean;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Generates an RFC 7636 S256 PKCE verifier + challenge pair using WebCrypto (`globalThis.crypto`).
 * Keep `codeVerifier` strictly in memory — never persist it to `localStorage` or `sessionStorage`.
 */
export async function generatePkceS256Pair(byteLength = 32): Promise<PkceS256Pair> {
  if (
    typeof globalThis.crypto?.getRandomValues !== "function" ||
    typeof globalThis.crypto?.subtle?.digest !== "function"
  ) {
    throw new Error("WebCrypto (crypto.getRandomValues & crypto.subtle.digest) is required for PKCE S256.");
  }
  const safeBytes = Math.min(96, Math.max(32, Math.floor(byteLength)));
  const random = new Uint8Array(safeBytes);
  globalThis.crypto.getRandomValues(random);
  const codeVerifier = base64UrlEncode(random);
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(codeVerifier)
  );
  const codeChallenge = base64UrlEncode(new Uint8Array(digest));
  return Object.freeze({
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256" as const,
  });
}

/**
 * Normalizes an 8-character Crockford Base32 pairing code by stripping hyphens/spaces and uppercasing.
 */
export function normalizeQrUserCode(userCode: string): string {
  const normalized = String(userCode ?? "")
    .replace(/[\s-]+/g, "")
    .toUpperCase();
  if (!/^[0-9A-Z]{6,16}$/.test(normalized)) {
    throw new Error("userCode must be a valid alphanumeric pairing code (e.g. ABCD-EFGH).");
  }
  return normalized;
}

function assertNonEmptyId(value: string, fieldName: string): string {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) {
    throw new Error(`${fieldName} is required.`);
  }
  return trimmed;
}

export function buildCreateQrChallengePayload(input: CreateQrChallengeInput): {
  client_id: string;
  client_type: QrChallengeClientType;
  device_name: string;
  code_challenge: string;
  code_challenge_method: "S256";
  requires_confirm_code?: boolean;
} {
  const client_id = assertNonEmptyId(input.client_id ?? input.clientId ?? "", "client_id");
  const client_type = input.client_type ?? input.clientType;
  if (client_type !== "desktop" && client_type !== "web") {
    throw new Error('client_type must be "desktop" or "web".');
  }
  const device_name = assertNonEmptyId(input.device_name ?? input.deviceName ?? "", "device_name");
  const code_challenge = assertNonEmptyId(
    input.code_challenge ?? input.codeChallenge ?? "",
    "code_challenge"
  );
  const method = input.code_challenge_method ?? input.codeChallengeMethod ?? "S256";
  if (method !== "S256") {
    throw new Error('code_challenge_method must be "S256".');
  }
  const requiresConfirmCode = input.requires_confirm_code ?? input.requiresConfirmCode;
  return {
    client_id,
    client_type,
    device_name,
    code_challenge,
    code_challenge_method: "S256",
    ...(requiresConfirmCode !== undefined ? { requires_confirm_code: requiresConfirmCode } : {}),
  };
}

export function buildApproveQrChallengePayload(
  input?: ApproveQrChallengeInput
): Record<string, string> {
  const payload: Record<string, string> = {};
  const confirmCode = (input?.confirm_code ?? input?.confirmCode)?.trim();
  const tenantId = (input?.tenant_id ?? input?.tenantId)?.trim();
  const workspaceId = (input?.workspace_id ?? input?.workspaceId)?.trim();
  if (confirmCode) payload.confirm_code = confirmCode;
  if (tenantId) payload.tenant_id = tenantId;
  if (workspaceId) payload.workspace_id = workspaceId;
  return payload;
}

export function buildExchangeQrChallengePayload(input: ExchangeQrChallengeInput): {
  code_verifier: string;
  device_name?: string;
} {
  const code_verifier = assertNonEmptyId(
    input.code_verifier ?? input.codeVerifier ?? "",
    "code_verifier"
  );
  const device_name = (input.device_name ?? input.deviceName)?.trim();
  return {
    code_verifier,
    ...(device_name ? { device_name } : {}),
  };
}

export function buildVerifyTotpEnrollmentPayload(input: VerifyTotpEnrollmentInput | string): {
  code: string;
} {
  const rawCode = typeof input === "string" ? input : input?.code;
  const code = assertNonEmptyId(rawCode ?? "", "code").replace(/\s+/g, "");
  return { code };
}

export function buildVerifyTotpRequest(input: VerifyTotpInput): {
  body: { code: string; challenge_id?: string; mfa_challenge_token?: string };
  mfaChallengeToken?: string;
} {
  const code = assertNonEmptyId(input.code ?? "", "code").replace(/\s+/g, "");
  const challengeId = (input.challenge_id ?? input.challengeId)?.trim();
  const mfaChallengeToken = (input.mfa_challenge_token ?? input.mfaChallengeToken)?.trim();
  return {
    body: {
      code,
      ...(challengeId ? { challenge_id: challengeId } : {}),
      ...(mfaChallengeToken ? { mfa_challenge_token: mfaChallengeToken } : {}),
    },
    ...(mfaChallengeToken ? { mfaChallengeToken } : {}),
  };
}

export function buildDisableTotpPayload(input: DisableTotpInput): {
  current_password?: string;
  code?: string;
} {
  const currentPassword = input.current_password ?? input.currentPassword;
  const code = input.code?.trim().replace(/\s+/g, "");
  if (!currentPassword && !code) {
    throw new Error("current_password or code is required to disable TOTP 2FA.");
  }
  return {
    ...(currentPassword ? { current_password: currentPassword } : {}),
    ...(code ? { code } : {}),
  };
}

function isIamTarget(target: QrTotpClientTarget): target is { readonly iam: QrTotpIamDelegate } {
  return (
    typeof target === "object" &&
    target !== null &&
    "iam" in target &&
    typeof (target as { iam?: unknown }).iam === "object" &&
    (target as { iam?: unknown }).iam !== null &&
    typeof (target as { iam: { createQrChallenge?: unknown } }).iam.createQrChallenge === "function"
  );
}

async function requestStandaloneJson<T>(
  target: string | QrTotpRequestOptions,
  method: string,
  path: string,
  options?: {
    body?: unknown;
    extraHeaders?: Record<string, string>;
    includeAuth?: boolean;
  }
): Promise<T> {
  const cfg: QrTotpRequestOptions =
    typeof target === "string" ? { baseUrl: target } : target;
  const baseUrl = String(cfg.baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("baseUrl is required.");
  }
  const fetchImpl = cfg.fetch ?? globalThis.fetch.bind(globalThis);
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(cfg.headers ?? {}),
  };

  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === "authorization");
  if (options?.includeAuth !== false && !hasAuth) {
    const resolvedToken = cfg.getToken ? await cfg.getToken() : cfg.token;
    if (resolvedToken) {
      headers.Authorization = `Bearer ${resolvedToken}`;
    }
  }
  if (cfg.tenantCode && !headers["X-Tenant-Code"]) {
    headers["X-Tenant-Code"] = cfg.tenantCode;
  }
  if (cfg.tenantId && !headers["X-Tenant-Id"]) {
    headers["X-Tenant-Id"] = cfg.tenantId;
  }
  if (cfg.workspaceId && !headers["X-Workspace-Id"]) {
    headers["X-Workspace-Id"] = cfg.workspaceId;
  }
  if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options?.extraHeaders) {
    for (const [k, v] of Object.entries(options.extraHeaders)) {
      if (k.toLowerCase() === "authorization" && hasAuth) continue;
      headers[k] = v;
    }
  }

  const res = await fetchImpl(`${baseUrl}${path}`, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    ...(cfg.credentials ? { credentials: cfg.credentials } : {}),
  });

  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = res.statusText || `Request failed with status ${res.status}`;
    let details: unknown;
    try {
      const payload = (await res.json()) as Record<string, unknown>;
      if (typeof payload.code === "string") code = payload.code;
      else if (typeof payload.error === "string") code = payload.error;
      if (typeof payload.message === "string") message = payload.message;
      else if (typeof payload.error_description === "string") message = payload.error_description;
      details = payload.details ?? payload;
    } catch {
      // Non-JSON error body
    }
    throw new FyraxbaseApiError(res.status, code, message, details);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** POST /api/v1/auth/qr/challenges */
export function createQrChallenge(
  target: QrTotpClientTarget,
  input: CreateQrChallengeInput
): Promise<QrChallengeCreateResponse> {
  if (isIamTarget(target)) {
    return target.iam.createQrChallenge(input);
  }
  const body = buildCreateQrChallengePayload(input);
  return requestStandaloneJson<QrChallengeCreateResponse>(
    target,
    "POST",
    "/api/v1/auth/qr/challenges",
    { body, includeAuth: false }
  );
}

/** GET /api/v1/auth/qr/challenges/:id/status */
export function pollQrChallengeStatus(
  target: QrTotpClientTarget,
  challengeId: string
): Promise<QrChallengeStatusResponse> {
  if (isIamTarget(target)) {
    return target.iam.pollQrChallengeStatus(challengeId);
  }
  const id = assertNonEmptyId(challengeId, "challengeId");
  return requestStandaloneJson<QrChallengeStatusResponse>(
    target,
    "GET",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/status`,
    { includeAuth: false }
  );
}

/** POST /api/v1/auth/qr/challenges/:id/exchange */
export function exchangeQrChallenge(
  target: QrTotpClientTarget,
  challengeId: string,
  input: ExchangeQrChallengeInput
): Promise<QrChallengeExchangeResponse> {
  if (isIamTarget(target)) {
    return target.iam.exchangeQrChallenge(challengeId, input);
  }
  const id = assertNonEmptyId(challengeId, "challengeId");
  const body = buildExchangeQrChallengePayload(input);
  return requestStandaloneJson<QrChallengeExchangeResponse>(
    target,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/exchange`,
    { body, includeAuth: false }
  );
}

/** POST /api/v1/auth/qr/challenges/:id/scan */
export function scanQrChallenge(
  target: QrTotpClientTarget,
  challengeId: string
): Promise<QrChallengeScanResponse> {
  if (isIamTarget(target)) {
    return target.iam.scanQrChallenge(challengeId);
  }
  const id = assertNonEmptyId(challengeId, "challengeId");
  return requestStandaloneJson<QrChallengeScanResponse>(
    target,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/scan`,
    { body: {} }
  );
}

/** GET /api/v1/auth/qr/challenges/by-code/:userCode */
export function getQrChallengeByCode(
  target: QrTotpClientTarget,
  userCode: string
): Promise<QrChallengeScanResponse> {
  if (isIamTarget(target)) {
    return target.iam.getQrChallengeByCode(userCode);
  }
  const normalized = normalizeQrUserCode(userCode);
  return requestStandaloneJson<QrChallengeScanResponse>(
    target,
    "GET",
    `/api/v1/auth/qr/challenges/by-code/${encodeURIComponent(normalized)}`
  );
}

/** POST /api/v1/auth/qr/challenges/:id/approve */
export function approveQrChallenge(
  target: QrTotpClientTarget,
  challengeId: string,
  input?: ApproveQrChallengeInput
): Promise<QrChallengeApproveResponse> {
  if (isIamTarget(target)) {
    return target.iam.approveQrChallenge(challengeId, input);
  }
  const id = assertNonEmptyId(challengeId, "challengeId");
  const body = buildApproveQrChallengePayload(input);
  return requestStandaloneJson<QrChallengeApproveResponse>(
    target,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/approve`,
    { body }
  );
}

/** POST /api/v1/auth/qr/challenges/:id/reject */
export function rejectQrChallenge(
  target: QrTotpClientTarget,
  challengeId: string,
  input?: RejectQrChallengeInput
): Promise<QrChallengeRejectResponse> {
  if (isIamTarget(target)) {
    return target.iam.rejectQrChallenge(challengeId, input);
  }
  const id = assertNonEmptyId(challengeId, "challengeId");
  const body = input?.reason?.trim() ? { reason: input.reason.trim() } : {};
  return requestStandaloneJson<QrChallengeRejectResponse>(
    target,
    "POST",
    `/api/v1/auth/qr/challenges/${encodeURIComponent(id)}/reject`,
    { body }
  );
}

/** GET /api/v1/auth/mfa/totp/status */
export function getTotpStatus(target: QrTotpClientTarget): Promise<TotpStatusResponse> {
  if (isIamTarget(target)) {
    return target.iam.getTotpStatus();
  }
  return requestStandaloneJson<TotpStatusResponse>(target, "GET", "/api/v1/auth/mfa/totp/status");
}

/** POST /api/v1/auth/mfa/totp/enroll */
export function enrollTotp(target: QrTotpClientTarget): Promise<TotpEnrollResponse> {
  if (isIamTarget(target)) {
    return target.iam.enrollTotp();
  }
  return requestStandaloneJson<TotpEnrollResponse>(
    target,
    "POST",
    "/api/v1/auth/mfa/totp/enroll",
    { body: {} }
  );
}

/** POST /api/v1/auth/mfa/totp/verify-enrollment */
export function verifyTotpEnrollment(
  target: QrTotpClientTarget,
  input: VerifyTotpEnrollmentInput | string
): Promise<TotpVerifyEnrollmentResponse> {
  if (isIamTarget(target)) {
    return target.iam.verifyTotpEnrollment(input);
  }
  const body = buildVerifyTotpEnrollmentPayload(input);
  return requestStandaloneJson<TotpVerifyEnrollmentResponse>(
    target,
    "POST",
    "/api/v1/auth/mfa/totp/verify-enrollment",
    { body }
  );
}

/** POST /api/v1/auth/mfa/totp/verify */
export function verifyTotp(
  target: QrTotpClientTarget,
  input: VerifyTotpInput
): Promise<TotpVerifyResponse> {
  if (isIamTarget(target)) {
    return target.iam.verifyTotp(input);
  }
  const { body, mfaChallengeToken } = buildVerifyTotpRequest(input);
  return requestStandaloneJson<TotpVerifyResponse>(
    target,
    "POST",
    "/api/v1/auth/mfa/totp/verify",
    {
      body,
      ...(mfaChallengeToken
        ? { extraHeaders: { Authorization: `Bearer ${mfaChallengeToken}` } }
        : {}),
    }
  );
}

/** DELETE /api/v1/auth/mfa/totp */
export function disableTotp(
  target: QrTotpClientTarget,
  input: DisableTotpInput
): Promise<TotpDisableResponse> {
  if (isIamTarget(target)) {
    return target.iam.disableTotp(input);
  }
  const body = buildDisableTotpPayload(input);
  return requestStandaloneJson<TotpDisableResponse>(
    target,
    "DELETE",
    "/api/v1/auth/mfa/totp",
    { body }
  );
}
