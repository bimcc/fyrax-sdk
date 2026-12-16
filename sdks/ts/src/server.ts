/**
 * Fail-closed zero-dependency Node.js server authentication middleware & MCP OBO
 * assertion verifier for FyraBase-integrated business applications (`@fyraopen/fyrax-sdk/server`).
 *
 * Security invariants:
 * - Zero hardcoded default secrets: `sessionSecret` MUST be at least 32 bytes.
 * - Zero anonymous fallback: unauthenticated requests strictly fail closed with HTTP 401.
 * - Local RS256 / ES256 JWKS verification rejects `alg: none`, symmetric confusion, and `id_token`.
 * - Embed ticket exchange consumes 30s single-use tickets server-side via FyraBase and mints
 *   HMAC-SHA256 signed `HttpOnly` session cookies (`SameSite=None; Secure` over HTTPS).
 * - `verifyMcpAssertion` enforces constant-time HMAC-SHA256 verification for `X-Fyra-MCP-Assertion`.
 */

import crypto from "node:crypto";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import type { FetchLike, OAuth2EmbedTicketVerifyResult } from "./types.js";
import { normalizeOrigin } from "./embed.js";

const DEFAULT_COOKIE_NAME = "fyra_embed_session";
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MIN_SESSION_TTL_MS = 60 * 1000;
const MIN_SESSION_SECRET_BYTES = 32;
const DEFAULT_JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_JWKS_REFRESH_COOLDOWN_MS = 15 * 1000;
const DEFAULT_CLOCK_SKEW_SEC = 30;
const MAX_JSON_BODY_BYTES = 64 * 1024;
const MCP_ASSERTION_MIN_SECRET_LEN = 16;
const MCP_ASSERTION_MAX_TOKEN_LEN = 4096;
const MCP_ASSERTION_DEFAULT_CLOCK_SKEW_SEC = 5;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const HEX64_RE = /^[0-9a-fA-F]{64}$/;
const KNOWN_INSECURE_SECRET_RE =
  /^(?:dev[-_]?secret|change[-_]?me|replace[-_]?me|test[-_]?secret|placeholder|secret|password|default|123456)/i;

export type FyraServerAuthSource =
  | "embed_session"
  | "bearer_jwks"
  | "bearer_introspect"
  | "cookie_introspect";

export interface FyraServerSession {
  sub: string;
  username: string;
  displayName: string;
  email?: string;
  tenantId: string;
  tenantCode: string;
  tenantName?: string;
  workspaceId: string;
  workspaceCode?: string;
  workspaceName?: string;
  roles: string[];
  permissions: string[];
  actions: string[];
  exp: number;
  iat?: number;
  clientId?: string;
  authSource?: FyraServerAuthSource;
}

export interface FyraVerifiedJwtClaims {
  iss?: string;
  sub: string;
  aud?: string | string[];
  azp?: string;
  client_id?: string;
  exp: number;
  nbf?: number;
  iat?: number;
  jti?: string;
  token_use?: string;
  scope?: string;
  preferred_username?: string;
  username?: string;
  name?: string;
  email?: string;
  tenant_id?: string;
  tenant_code?: string;
  tenant_name?: string;
  workspace_id?: string;
  workspace_code?: string;
  workspace_name?: string;
  roles?: string[];
  permissions?: string[];
  actions?: string[];
  [key: string]: unknown;
}

export type FyraAuthResult =
  | {
      ok: true;
      session: FyraServerSession;
      source: FyraServerAuthSource;
    }
  | {
      ok: false;
      status: 401;
      code: string;
      message: string;
    };

export interface FyraServerAuthOptions {
  /** FyraBase control-plane base URL (e.g. "https://fyrax.bimcc.com"). */
  baseUrl: string;
  /** OAuth2/OIDC client_id registered in FyraBase. */
  clientId: string;
  /** Optional confidential client_secret for server-to-server embed-tickets:verify Basic Auth. */
  clientSecret?: string;
  /**
   * Required HMAC-SHA256 signing secret for `embed-session` tokens/cookies (minimum 32 UTF-8 bytes).
   * Fail-closed: missing or weak secrets throw immediately.
   */
  sessionSecret: string;
  /** Session cookie name (default: "fyra_embed_session"). */
  cookieName?: string;
  /** Signed embed-session TTL in milliseconds (default: 8 hours). */
  sessionTtlMs?: number;
  /** Strict allowlist of trusted browser origins for embed-exchange (wildcard "*" forbidden). */
  allowedOrigins?: readonly string[];
  /** Allow loopback origins (`http://localhost:*`, `http://127.0.0.1:*`, `http://[::1]:*`) in local dev. */
  allowLoopback?: boolean;
  /** Expected JWT `iss` claim (defaults to normalized `baseUrl`). */
  issuer?: string;
  /** Optional expected JWT `aud` claim. */
  audience?: string;
  /** Override JWKS URL (defaults to `${baseUrl}/.well-known/jwks.json`, falling back to `/api/v1/oauth2/jwks` on 404). */
  jwksUrl?: string;
  /** JWKS cache TTL in milliseconds (default: 5 minutes). */
  jwksCacheTtlMs?: number;
  /** Minimum interval between unknown-kid JWKS refreshes in milliseconds (default: 15 seconds). */
  jwksRefreshCooldownMs?: number;
  /** Allowed JWT `token_use` values when present (default: ["access_token"]). `id_token` is always rejected. */
  allowedTokenUses?: readonly string[];
  /** Clock skew tolerance in seconds for JWT exp/nbf/iat checks (default: 30s). */
  clockSkewSec?: number;
  /** Override `Secure` cookie attribute detection (defaults to auto-detecting HTTPS). */
  cookieSecure?: boolean;
  /**
   * Allow `handleEmbedExchange` to accept an existing live FyraBase Cookie/Bearer session
   * when no `ticket` is supplied (default: `false`, strictly requires a valid 30s ticket).
   */
  allowLiveSessionFallback?: boolean;
  /** Allow non-JWT opaque Bearer tokens to fall back to FyraBase live introspection (default: `true`). */
  introspectOpaqueBearer?: boolean;
  /** Optional custom `fetch` implementation (for tests or custom HTTP agents). */
  fetch?: FetchLike;
  /** Optional clock returning Unix epoch milliseconds (defaults to `Date.now`). */
  now?: () => number;
}

export interface NodeHttpRequestLike {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { encrypted?: boolean };
  on?: IncomingMessage["on"];
  fyraSession?: FyraServerSession;
  fyraAuth?: FyraAuthResult;
}

export interface NodeHttpResponseLike {
  statusCode: number;
  setHeader(name: string, value: number | string | readonly string[]): unknown;
  getHeader?(name: string): number | string | string[] | undefined;
  end(chunk?: unknown): unknown;
}

export type FyraAuthenticatedRequest = NodeHttpRequestLike & {
  fyraSession?: FyraServerSession;
  fyraAuth?: FyraAuthResult;
};

export type FyraRequestLike = NodeHttpRequestLike | Request;

export type FyraNextFunction = (err?: unknown) => void;

export type FyraExpressMiddleware = (
  req: FyraAuthenticatedRequest,
  res: NodeHttpResponseLike,
  next?: FyraNextFunction
) => void | Promise<void>;

export interface FyraNodeMiddlewareOptions {
  /** Optional paths to bypass authentication (default: none — fail-closed everywhere). */
  skipPaths?: ReadonlyArray<string | RegExp>;
  /** Custom unauthorized responder (defaults to HTTP 401 JSON). */
  onUnauthorized?: (
    req: FyraAuthenticatedRequest,
    res: NodeHttpResponseLike,
    result: Extract<FyraAuthResult, { ok: false }>
  ) => void;
}

export interface FyraMcpAssertionClaims {
  v: number;
  tenant_id: string;
  user_id: string;
  actor_id: string;
  workspace_id?: string;
  tool_name?: string;
  roles: string[];
  app_id?: string;
  session_id?: string;
  iat: number;
  exp: number;
}

export interface SignMcpAssertionInput {
  tenant_id: string;
  user_id?: string;
  actor_id?: string;
  workspace_id?: string;
  tool_name?: string;
  roles?: readonly string[];
  app_id?: string;
  session_id?: string;
  iat?: number;
  exp?: number;
  ttlSec?: number;
  nowSec?: number;
}

export interface VerifyMcpAssertionOptions {
  expectedTenantId?: string;
  expectedWorkspaceId?: string;
  expectedToolName?: string;
  requireWorkspaceId?: boolean;
  requireToolName?: boolean;
  nowSec?: number;
  clockSkewSec?: number;
}

export class FyraServerAuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 401) {
    super(message);
    this.name = "FyraServerAuthError";
    this.code = code;
    this.status = status;
  }
}

export class FyraMcpAssertionError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 401) {
    super(`${code}: ${message}`);
    this.name = "FyraMcpAssertionError";
    this.code = code;
    this.status = status;
  }
}

export interface FyraServerAuth {
  readonly cookieName: string;
  readonly sessionTtlMs: number;
  isAllowedOrigin: (origin: string) => boolean;
  verifyJwt: (token: string) => Promise<FyraVerifiedJwtClaims>;
  signSessionToken: (
    session: Omit<FyraServerSession, "exp" | "iat"> & { exp?: number; iat?: number }
  ) => string;
  verifySessionToken: (token: string) => FyraServerSession | null;
  introspectLiveSession: (req: FyraRequestLike) => Promise<FyraServerSession | null>;
  authenticateRequest: (req: FyraRequestLike) => Promise<FyraAuthResult>;
  authenticateWebRequest: (request: Request) => Promise<FyraAuthResult>;
  handleEmbedExchange: (req: NodeHttpRequestLike, res: NodeHttpResponseLike) => Promise<void>;
  handleEmbedExchangeWeb: (request: Request) => Promise<Response>;
  createNodeMiddleware: (middlewareOptions?: FyraNodeMiddlewareOptions) => FyraExpressMiddleware;
  requireAction: (action: string | readonly string[]) => FyraExpressMiddleware;
  requirePermission: (permission: string | readonly string[]) => FyraExpressMiddleware;
  requireWorkspace: (
    expected?: string | ((req: FyraAuthenticatedRequest) => string | undefined)
  ) => FyraExpressMiddleware;
}

function isWebRequest(req: unknown): req is Request {
  return (
    typeof Request !== "undefined" &&
    req instanceof Request
  ) || (
    Boolean(req) &&
    typeof req === "object" &&
    typeof (req as { headers?: { get?: unknown } }).headers?.get === "function" &&
    typeof (req as { url?: unknown }).url === "string"
  );
}

function getHeaderValue(req: FyraRequestLike, name: string): string {
  const lower = name.toLowerCase();
  if (isWebRequest(req)) {
    return (req.headers.get(lower) ?? "").trim();
  }
  const headers = req.headers;
  if (!headers) return "";
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) {
        return v.join(", ").trim();
      }
      return typeof v === "string" ? v.trim() : "";
    }
  }
  return "";
}

function parseCookies(cookieHeader: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    if (!(key in out)) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function base64UrlEncode(input: Buffer | Uint8Array | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(encoded: string): Buffer {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64");
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function writeJsonNode(
  res: NodeHttpResponseLike,
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string | string[]>
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(body));
}

function appendSetCookieNode(res: NodeHttpResponseLike, cookieValue: string): void {
  const existing = res.getHeader?.("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", cookieValue);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, cookieValue]);
  } else {
    res.setHeader("Set-Cookie", [String(existing), cookieValue]);
  }
}

async function readJsonBodyNode(req: NodeHttpRequestLike): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      if (!req.body.trim()) return {};
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      throw new FyraServerAuthError("INVALID_BODY", "Request body must be a JSON object.", 400);
    }
    if (typeof req.body === "object" && !Array.isArray(req.body)) {
      return req.body as Record<string, unknown>;
    }
    throw new FyraServerAuthError("INVALID_BODY", "Request body must be a JSON object.", 400);
  }
  if (typeof req.on !== "function") {
    return {};
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on!("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_JSON_BODY_BYTES) {
        settled = true;
        reject(new FyraServerAuthError("BODY_TOO_LARGE", "Request body exceeds 64 KiB limit.", 413));
        return;
      }
      chunks.push(buf);
    });
    req.on!("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
        } else {
          reject(new FyraServerAuthError("INVALID_BODY", "Request body must be a JSON object.", 400));
        }
      } catch {
        reject(new FyraServerAuthError("INVALID_JSON", "Malformed JSON request body.", 400));
      }
    });
    req.on!("error", (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function validateSessionSecret(raw: unknown): Buffer {
  if (typeof raw !== "string") {
    throw new FyraServerAuthError(
      "INVALID_CONFIG",
      "createFyraServerAuth requires a non-empty sessionSecret (>= 32 bytes); hardcoded defaults are forbidden.",
      500
    );
  }
  const secret = raw.trim();
  const byteLen = Buffer.byteLength(secret, "utf8");
  if (byteLen < MIN_SESSION_SECRET_BYTES) {
    throw new FyraServerAuthError(
      "INVALID_CONFIG",
      `createFyraServerAuth sessionSecret must be at least ${MIN_SESSION_SECRET_BYTES} bytes (received ${byteLen} bytes).`,
      500
    );
  }
  if (KNOWN_INSECURE_SECRET_RE.test(secret)) {
    throw new FyraServerAuthError(
      "INVALID_CONFIG",
      "createFyraServerAuth rejected an insecure placeholder sessionSecret; provide a high-entropy secret.",
      500
    );
  }
  return Buffer.from(secret, "utf8");
}

interface CachedJwkEntry {
  kid: string;
  kty: "RSA" | "EC";
  alg?: string;
  crv?: string;
  keyObject: crypto.KeyObject;
}

function parseJwkToKeyObject(raw: unknown): CachedJwkEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const jwk = raw as Record<string, unknown>;
  const kid = typeof jwk.kid === "string" ? jwk.kid.trim() : "";
  const kty = typeof jwk.kty === "string" ? jwk.kty.trim() : "";
  const use = typeof jwk.use === "string" ? jwk.use.trim() : "";
  const alg = typeof jwk.alg === "string" ? jwk.alg.trim() : undefined;
  if (!kid || (use && use !== "sig")) return null;

  if (kty === "RSA") {
    if (alg && alg !== "RS256") return null;
    if (typeof jwk.n !== "string" || typeof jwk.e !== "string") return null;
    try {
      const keyObject = crypto.createPublicKey({
        key: { kty: "RSA", n: jwk.n, e: jwk.e },
        format: "jwk",
      });
      return { kid, kty: "RSA", alg, keyObject };
    } catch {
      return null;
    }
  }

  if (kty === "EC") {
    const crv = typeof jwk.crv === "string" ? jwk.crv.trim() : "";
    if (crv !== "P-256") return null;
    if (alg && alg !== "ES256") return null;
    if (typeof jwk.x !== "string" || typeof jwk.y !== "string") return null;
    try {
      const keyObject = crypto.createPublicKey({
        key: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
        format: "jwk",
      });
      return { kid, kty: "EC", alg, crv, keyObject };
    } catch {
      return null;
    }
  }

  return null;
}

function looksLikeJwt(token: string): boolean {
  const parts = token.split(".");
  return parts.length === 3 && parts[0].length > 0 && parts[1].length > 0;
}

function normalizePathname(rawUrl: string | undefined): string {
  const raw = String(rawUrl || "/").trim();
  try {
    const parsed = new URL(raw, "http://localhost");
    return parsed.pathname || "/";
  } catch {
    return raw.split("?")[0] || "/";
  }
}

function buildCookieString(
  cookieName: string,
  token: string,
  ttlMs: number,
  secure: boolean
): string {
  const maxAge = Math.max(1, Math.floor(ttlMs / 1000));
  const attrs = [
    `${cookieName}=${token}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAge}`,
    secure ? "SameSite=None" : "SameSite=Lax",
  ];
  if (secure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function detectHttpsRequest(req: FyraRequestLike, explicitSecure: boolean | undefined): boolean {
  if (typeof explicitSecure === "boolean") return explicitSecure;
  const xfp = getHeaderValue(req, "x-forwarded-proto").split(",")[0]?.trim().toLowerCase();
  if (xfp === "https") return true;
  if (xfp === "http") return false;
  if (isWebRequest(req)) {
    try {
      return new URL(req.url).protocol === "https:";
    } catch {
      return false;
    }
  }
  if (req.socket?.encrypted) return true;
  const origin = getHeaderValue(req, "origin");
  if (origin.toLowerCase().startsWith("https://")) return true;
  return false;
}

function resolveSessionFromReq(req: FyraAuthenticatedRequest): FyraServerSession | null {
  return req.fyraSession ?? null;
}

/**
 * Creates a fail-closed FyraBase server authentication controller supporting:
 * 1. HMAC-SHA256 signed `embed-session` cookies & `X-Fyra-Embed-Session` headers,
 * 2. Local RS256/ES256 JWKS JWT verification (`${baseUrl}/.well-known/jwks.json`),
 * 3. Live FyraBase introspection (`/api/v1/tenant/current` + `/api/v1/auth/me`),
 * 4. Atomic `POST /api/v1/oauth2/embed-tickets:verify` exchange handler,
 * 5. Express/Node & Fetch API adapters + RBAC/workspace guards.
 */
export function createFyraServerAuth(options: FyraServerAuthOptions): FyraServerAuth {
  const rawBaseUrl = typeof options?.baseUrl === "string" ? options.baseUrl.trim() : "";
  if (!rawBaseUrl) {
    throw new FyraServerAuthError("INVALID_CONFIG", "createFyraServerAuth requires a non-empty baseUrl.", 500);
  }
  let parsedBase: URL;
  try {
    parsedBase = new URL(rawBaseUrl);
  } catch {
    throw new FyraServerAuthError("INVALID_CONFIG", "createFyraServerAuth baseUrl must be a valid http(s) URL.", 500);
  }
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    throw new FyraServerAuthError("INVALID_CONFIG", "createFyraServerAuth baseUrl must use http: or https:.", 500);
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");

  const clientId = typeof options?.clientId === "string" ? options.clientId.trim() : "";
  if (!clientId) {
    throw new FyraServerAuthError("INVALID_CONFIG", "createFyraServerAuth requires a non-empty clientId.", 500);
  }
  const clientSecret = typeof options?.clientSecret === "string" ? options.clientSecret.trim() : "";
  const sessionSecretBuf = validateSessionSecret(options?.sessionSecret);

  const cookieName =
    typeof options?.cookieName === "string" && /^[A-Za-z0-9._-]+$/.test(options.cookieName.trim())
      ? options.cookieName.trim()
      : DEFAULT_COOKIE_NAME;
  const sessionTtlMs =
    typeof options?.sessionTtlMs === "number" && Number.isFinite(options.sessionTtlMs) && options.sessionTtlMs >= MIN_SESSION_TTL_MS
      ? Math.floor(options.sessionTtlMs)
      : DEFAULT_SESSION_TTL_MS;

  const allowedOriginsSet = new Set<string>();
  const hasExplicitAllowedOrigins = Array.isArray(options?.allowedOrigins) && options.allowedOrigins.length > 0;
  if (Array.isArray(options?.allowedOrigins)) {
    for (const rawOrigin of options.allowedOrigins) {
      if (String(rawOrigin).trim() === "*") {
        throw new FyraServerAuthError(
          "INVALID_CONFIG",
          'createFyraServerAuth allowedOrigins forbids wildcard "*".',
          500
        );
      }
      const norm = normalizeOrigin(String(rawOrigin));
      if (!norm) {
        throw new FyraServerAuthError(
          "INVALID_CONFIG",
          `createFyraServerAuth received invalid origin in allowedOrigins: ${JSON.stringify(rawOrigin)}.`,
          500
        );
      }
      allowedOriginsSet.add(norm);
    }
  }
  const allowLoopback = Boolean(options?.allowLoopback);
  const expectedIssuer = (options?.issuer?.trim() || baseUrl).replace(/\/+$/, "");
  const expectedAudience = options?.audience?.trim() || "";
  const explicitJwksUrl = options?.jwksUrl?.trim() || "";
  const primaryJwksUrl = explicitJwksUrl || `${baseUrl}/.well-known/jwks.json`;
  const fallbackJwksUrl = explicitJwksUrl ? "" : `${baseUrl}/api/v1/oauth2/jwks`;
  const jwksCacheTtlMs =
    typeof options?.jwksCacheTtlMs === "number" && options.jwksCacheTtlMs > 0
      ? options.jwksCacheTtlMs
      : DEFAULT_JWKS_CACHE_TTL_MS;
  const jwksRefreshCooldownMs =
    typeof options?.jwksRefreshCooldownMs === "number" && options.jwksRefreshCooldownMs >= 0
      ? options.jwksRefreshCooldownMs
      : DEFAULT_JWKS_REFRESH_COOLDOWN_MS;
  const allowedTokenUses = new Set(
    Array.isArray(options?.allowedTokenUses) && options.allowedTokenUses.length > 0
      ? options.allowedTokenUses.map((u) => String(u).trim()).filter(Boolean)
      : ["access_token"]
  );
  const clockSkewSec =
    typeof options?.clockSkewSec === "number" && options.clockSkewSec >= 0
      ? Math.floor(options.clockSkewSec)
      : DEFAULT_CLOCK_SKEW_SEC;
  const allowLiveSessionFallback = Boolean(options?.allowLiveSessionFallback);
  const introspectOpaqueBearer = options?.introspectOpaqueBearer !== false;
  const fetchImpl: FetchLike = options?.fetch ?? globalThis.fetch.bind(globalThis);
  const nowMs = typeof options?.now === "function" ? options.now : () => Date.now();

  let jwksCache = new Map<string, CachedJwkEntry>();
  let jwksEtag = "";
  let jwksFetchedAt = 0;
  let jwksLastRefreshTry = 0;
  let jwksInFlight: Promise<void> | null = null;

  const isAllowedOrigin = (rawOrigin: string): boolean => {
    const trimmed = rawOrigin.trim();
    if (!trimmed || trimmed === "*") return false;
    const norm = normalizeOrigin(trimmed);
    if (!norm) return false;
    if (allowLoopback && isLoopbackOrigin(norm)) return true;
    if (hasExplicitAllowedOrigins) {
      return allowedOriginsSet.has(norm);
    }
    return false;
  };

  const fetchJwksDocument = async (url: string, etag: string): Promise<Response> => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (etag) {
      headers["If-None-Match"] = etag;
    }
    return fetchImpl(url, { method: "GET", headers });
  };

  const refreshJwks = async (force: boolean): Promise<void> => {
    const now = nowMs();
    const hasKeys = jwksCache.size > 0;
    const fresh = hasKeys && now - jwksFetchedAt < jwksCacheTtlMs;
    const cooldownActive = jwksLastRefreshTry > 0 && now - jwksLastRefreshTry < jwksRefreshCooldownMs;

    if (!force && fresh) return;
    if (hasKeys && cooldownActive) return;

    if (jwksInFlight) {
      return jwksInFlight;
    }

    jwksInFlight = (async () => {
      jwksLastRefreshTry = now;
      let res = await fetchJwksDocument(primaryJwksUrl, jwksEtag);
      if (res.status === 404 && fallbackJwksUrl) {
        res = await fetchJwksDocument(fallbackJwksUrl, jwksEtag);
      }
      if (res.status === 304) {
        jwksFetchedAt = nowMs();
        return;
      }
      if (!res.ok) {
        throw new FyraServerAuthError(
          "JWKS_FETCH_FAILED",
          `Failed to fetch JWKS from FyraBase (HTTP ${res.status}).`,
          401
        );
      }
      const data = (await res.json()) as { keys?: unknown[] };
      if (!data || !Array.isArray(data.keys)) {
        throw new FyraServerAuthError("JWKS_INVALID", "JWKS response missing keys array.", 401);
      }
      const nextMap = new Map<string, CachedJwkEntry>();
      for (const rawKey of data.keys) {
        const parsed = parseJwkToKeyObject(rawKey);
        if (parsed) {
          nextMap.set(parsed.kid, parsed);
        }
      }
      jwksCache = nextMap;
      jwksFetchedAt = nowMs();
      const respEtag = res.headers.get("etag")?.trim();
      if (respEtag) {
        jwksEtag = respEtag;
      }
    })();

    try {
      await jwksInFlight;
    } finally {
      jwksInFlight = null;
    }
  };

  const lookupJwk = async (kid: string): Promise<CachedJwkEntry> => {
    const cleanKid = kid.trim();
    if (!cleanKid) {
      throw new FyraServerAuthError("UNKNOWN_KID", "JWT header missing kid.", 401);
    }
    const now = nowMs();
    const cached = jwksCache.get(cleanKid);
    const expired = now - jwksFetchedAt >= jwksCacheTtlMs;
    if (cached && !expired) {
      return cached;
    }
    try {
      await refreshJwks(!cached || jwksCache.size === 0);
    } catch (err) {
      if (cached) return cached;
      throw err;
    }
    const resolved = jwksCache.get(cleanKid);
    if (!resolved) {
      throw new FyraServerAuthError("UNKNOWN_KID", `Key "${cleanKid}" not found in JWKS.`, 401);
    }
    return resolved;
  };

  const verifyJwt = async (rawToken: string): Promise<FyraVerifiedJwtClaims> => {
    const trimmed = String(rawToken || "").trim();
    const parts = trimmed.split(".");
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      throw new FyraServerAuthError("INVALID_TOKEN", "JWT must contain three non-empty segments.", 401);
    }
    const [headerB64, payloadB64, sigB64] = parts;
    if (!BASE64URL_RE.test(headerB64) || !BASE64URL_RE.test(payloadB64) || !BASE64URL_RE.test(sigB64)) {
      throw new FyraServerAuthError("INVALID_TOKEN", "JWT contains invalid base64url characters.", 401);
    }

    let header: Record<string, unknown>;
    try {
      const decoded = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
      if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
        throw new Error("not an object");
      }
      header = decoded as Record<string, unknown>;
    } catch {
      throw new FyraServerAuthError("INVALID_TOKEN", "Malformed JWT header.", 401);
    }

    const alg = typeof header.alg === "string" ? header.alg.trim() : "";
    if (alg !== "RS256" && alg !== "ES256") {
      throw new FyraServerAuthError(
        "INVALID_ALGORITHM",
        `Unsupported JWT alg "${alg || "<missing>"}"; only RS256 and ES256 are permitted.`,
        401
      );
    }
    const kid = typeof header.kid === "string" ? header.kid.trim() : "";
    const jwkEntry = await lookupJwk(kid);

    if (alg === "RS256" && jwkEntry.kty !== "RSA") {
      throw new FyraServerAuthError("INVALID_ALGORITHM", "RS256 JWT requires an RSA JWK.", 401);
    }
    if (alg === "ES256" && (jwkEntry.kty !== "EC" || jwkEntry.crv !== "P-256")) {
      throw new FyraServerAuthError("INVALID_ALGORITHM", "ES256 JWT requires an EC P-256 JWK.", 401);
    }

    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    const sigBuf = base64UrlDecode(sigB64);
    const verified =
      alg === "ES256"
        ? crypto.verify(
            "sha256",
            signingInput,
            { key: jwkEntry.keyObject, dsaEncoding: "ieee-p1363" },
            sigBuf
          )
        : crypto.verify("sha256", signingInput, jwkEntry.keyObject, sigBuf);

    if (!verified) {
      throw new FyraServerAuthError("INVALID_SIGNATURE", "JWT cryptographic signature verification failed.", 401);
    }

    let claims: Record<string, unknown>;
    try {
      const decoded = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
      if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
        throw new Error("not an object");
      }
      claims = decoded as Record<string, unknown>;
    } catch {
      throw new FyraServerAuthError("INVALID_TOKEN", "Malformed JWT payload.", 401);
    }

    const nowSec = Math.floor(nowMs() / 1000);
    const exp = claims.exp;
    if (typeof exp !== "number" || !Number.isFinite(exp) || exp <= 0 || nowSec - clockSkewSec >= exp) {
      throw new FyraServerAuthError("TOKEN_EXPIRED", "JWT exp claim is missing or expired.", 401);
    }
    if (claims.nbf !== undefined) {
      if (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || nowSec + clockSkewSec < claims.nbf) {
        throw new FyraServerAuthError("TOKEN_NOT_YET_VALID", "JWT nbf claim is in the future.", 401);
      }
    }
    if (claims.iat !== undefined) {
      if (typeof claims.iat !== "number" || !Number.isFinite(claims.iat) || claims.iat > nowSec + clockSkewSec) {
        throw new FyraServerAuthError("TOKEN_NOT_YET_VALID", "JWT iat claim is in the future.", 401);
      }
    }

    const tokenUse = typeof claims.token_use === "string" ? claims.token_use.trim() : "";
    if (tokenUse === "id_token") {
      throw new FyraServerAuthError("INVALID_TOKEN_USE", "OIDC id_token is forbidden on API routes.", 401);
    }
    if (tokenUse && !allowedTokenUses.has(tokenUse)) {
      throw new FyraServerAuthError("INVALID_TOKEN_USE", `JWT token_use "${tokenUse}" is not allowed.`, 401);
    }
    if (!tokenUse && typeof claims.nonce === "string" && claims.nonce.trim()) {
      throw new FyraServerAuthError("INVALID_TOKEN_USE", "Suspected OIDC id_token (nonce present without access_token token_use).", 401);
    }

    const iss = typeof claims.iss === "string" ? claims.iss.trim().replace(/\/+$/, "") : "";
    if (!iss || iss !== expectedIssuer) {
      throw new FyraServerAuthError("INVALID_ISSUER", "JWT iss claim does not match trusted FyraBase issuer.", 401);
    }

    if (expectedAudience) {
      const aud = claims.aud;
      const audMatch =
        typeof aud === "string"
          ? aud === expectedAudience
          : Array.isArray(aud) && aud.includes(expectedAudience);
      if (!audMatch) {
        throw new FyraServerAuthError("INVALID_AUDIENCE", "JWT aud claim does not match expected audience.", 401);
      }
    }

    const sub = typeof claims.sub === "string" ? claims.sub.trim() : "";
    if (!sub) {
      throw new FyraServerAuthError("INVALID_TOKEN", "JWT sub claim is required.", 401);
    }

    return claims as FyraVerifiedJwtClaims;
  };

  const signSessionToken = (
    input: Omit<FyraServerSession, "exp" | "iat"> & { exp?: number; iat?: number }
  ): string => {
    const iatSec =
      typeof input.iat === "number" && Number.isFinite(input.iat) && input.iat > 0
        ? Math.floor(input.iat)
        : Math.floor(nowMs() / 1000);
    const expSec =
      typeof input.exp === "number" && Number.isFinite(input.exp) && input.exp > 0
        ? Math.floor(input.exp)
        : iatSec + Math.floor(sessionTtlMs / 1000);

    const payload: FyraServerSession = {
      sub: String(input.sub || "").trim(),
      username: String(input.username || "").trim(),
      displayName: String(input.displayName || input.username || input.sub || "").trim(),
      ...(input.email ? { email: String(input.email).trim() } : {}),
      tenantId: String(input.tenantId || "").trim(),
      tenantCode: String(input.tenantCode || "").trim(),
      ...(input.tenantName ? { tenantName: String(input.tenantName).trim() } : {}),
      workspaceId: String(input.workspaceId || "").trim(),
      ...(input.workspaceCode ? { workspaceCode: String(input.workspaceCode).trim() } : {}),
      ...(input.workspaceName ? { workspaceName: String(input.workspaceName).trim() } : {}),
      roles: normalizeStringArray(input.roles),
      permissions: normalizeStringArray(input.permissions),
      actions: normalizeStringArray(input.actions),
      iat: iatSec,
      exp: expSec,
      clientId: input.clientId?.trim() || clientId,
    };
    if (!payload.sub) {
      throw new FyraServerAuthError("INVALID_SESSION", "Cannot sign embed session without sub.", 400);
    }
    const payloadB64 = base64UrlEncode(JSON.stringify(payload));
    const sigHex = crypto
      .createHmac("sha256", sessionSecretBuf)
      .update(payloadB64, "utf8")
      .digest("hex");
    return `${payloadB64}.${sigHex}`;
  };

  const verifySessionToken = (rawToken: string): FyraServerSession | null => {
    const trimmed = String(rawToken || "").trim();
    if (!trimmed || trimmed.length > 16384) return null;
    const parts = trimmed.split(".");
    if (parts.length !== 2) return null;
    const [payloadB64, sigHex] = parts;
    if (!BASE64URL_RE.test(payloadB64) || !HEX64_RE.test(sigHex)) return null;

    const expectedBuf = crypto
      .createHmac("sha256", sessionSecretBuf)
      .update(payloadB64, "utf8")
      .digest();
    const providedBuf = Buffer.from(sigHex, "hex");
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    let parsed: Record<string, unknown>;
    try {
      const obj = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
      parsed = obj as Record<string, unknown>;
    } catch {
      return null;
    }

    const sub = typeof parsed.sub === "string" ? parsed.sub.trim() : "";
    const exp = typeof parsed.exp === "number" && Number.isFinite(parsed.exp) ? parsed.exp : 0;
    const nowSec = Math.floor(nowMs() / 1000);
    if (!sub || exp <= 0 || nowSec >= exp) return null;

    const session: FyraServerSession = {
      sub,
      username: typeof parsed.username === "string" ? parsed.username.trim() : "",
      displayName: typeof parsed.displayName === "string" ? parsed.displayName.trim() : "",
      ...(typeof parsed.email === "string" && parsed.email.trim() ? { email: parsed.email.trim() } : {}),
      tenantId: typeof parsed.tenantId === "string" ? parsed.tenantId.trim() : "",
      tenantCode: typeof parsed.tenantCode === "string" ? parsed.tenantCode.trim() : "",
      ...(typeof parsed.tenantName === "string" && parsed.tenantName.trim()
        ? { tenantName: parsed.tenantName.trim() }
        : {}),
      workspaceId: typeof parsed.workspaceId === "string" ? parsed.workspaceId.trim() : "",
      ...(typeof parsed.workspaceCode === "string" && parsed.workspaceCode.trim()
        ? { workspaceCode: parsed.workspaceCode.trim() }
        : {}),
      ...(typeof parsed.workspaceName === "string" && parsed.workspaceName.trim()
        ? { workspaceName: parsed.workspaceName.trim() }
        : {}),
      roles: normalizeStringArray(parsed.roles),
      permissions: normalizeStringArray(parsed.permissions),
      actions: normalizeStringArray(parsed.actions),
      exp,
      ...(typeof parsed.iat === "number" && Number.isFinite(parsed.iat) ? { iat: parsed.iat } : {}),
      ...(typeof parsed.clientId === "string" && parsed.clientId.trim()
        ? { clientId: parsed.clientId.trim() }
        : {}),
      authSource: "embed_session",
    };
    return session;
  };

  const buildForwardHeaders = (req: FyraRequestLike): Record<string, string> => {
    const out: Record<string, string> = { Accept: "application/json" };
    for (const [key, headerName] of [
      ["authorization", "Authorization"],
      ["cookie", "Cookie"],
      ["x-fyraxbase-workspace", "X-Fyraxbase-Workspace"],
      ["x-workspace-id", "X-Workspace-Id"],
      ["x-tenant-id", "X-Tenant-Id"],
    ] as const) {
      const val = getHeaderValue(req, key);
      if (val) {
        out[headerName] = val;
      }
    }
    return out;
  };

  const introspectLiveSession = async (req: FyraRequestLike): Promise<FyraServerSession | null> => {
    const forwardHeaders = buildForwardHeaders(req);
    if (!forwardHeaders.Authorization && !forwardHeaders.Cookie) {
      return null;
    }

    const [meRes, tenantRes] = await Promise.all([
      fetchImpl(`${baseUrl}/api/v1/auth/me`, { method: "GET", headers: forwardHeaders }).catch(() => null),
      fetchImpl(`${baseUrl}/api/v1/tenant/current`, { method: "GET", headers: forwardHeaders }).catch(() => null),
    ]);

    let meBody: Record<string, unknown> | null = null;
    if (meRes && meRes.ok) {
      try {
        const parsed = await meRes.json();
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          meBody = parsed as Record<string, unknown>;
        }
      } catch {
        meBody = null;
      }
    }

    let tenantBody: Record<string, unknown> | null = null;
    if (tenantRes && tenantRes.ok) {
      try {
        const parsed = await tenantRes.json();
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          tenantBody = parsed as Record<string, unknown>;
        }
      } catch {
        tenantBody = null;
      }
    }

    if (meBody && meBody.authenticated === false) {
      return null;
    }
    const meUser =
      meBody?.user && typeof meBody.user === "object" && !Array.isArray(meBody.user)
        ? (meBody.user as Record<string, unknown>)
        : null;
    const tenantInfo =
      tenantBody?.tenant && typeof tenantBody.tenant === "object" && !Array.isArray(tenantBody.tenant)
        ? (tenantBody.tenant as Record<string, unknown>)
        : null;
    const tenantActor =
      tenantBody?.actor && typeof tenantBody.actor === "object" && !Array.isArray(tenantBody.actor)
        ? (tenantBody.actor as Record<string, unknown>)
        : null;
    const workspaceInfo =
      tenantBody?.workspace && typeof tenantBody.workspace === "object" && !Array.isArray(tenantBody.workspace)
        ? (tenantBody.workspace as Record<string, unknown>)
        : null;

    if (!meUser && !tenantActor) {
      return null;
    }

    const sub = String(meUser?.id ?? tenantActor?.id ?? "").trim();
    const username = String(meUser?.username ?? tenantActor?.username ?? "").trim();
    if (!sub && !username) {
      return null;
    }

    const headerWorkspaceId =
      forwardHeaders["X-Fyraxbase-Workspace"] || forwardHeaders["X-Workspace-Id"] || "";
    const workspaceId = String(
      workspaceInfo?.id ??
        (tenantBody?.workspaceId as string | undefined) ??
        (meUser?.workspaceId as string | undefined) ??
        headerWorkspaceId ??
        ""
    ).trim();
    const workspaceCode = String(workspaceInfo?.code ?? (tenantBody?.workspaceCode as string | undefined) ?? "").trim();
    const workspaceName = String(workspaceInfo?.name ?? (tenantBody?.workspaceName as string | undefined) ?? "").trim();

    const tenantId = String(tenantInfo?.id ?? meUser?.tenantId ?? forwardHeaders["X-Tenant-Id"] ?? "").trim();
    const tenantCode = String(tenantInfo?.code ?? meUser?.tenantCode ?? "").trim();
    const tenantName = String(tenantInfo?.name ?? "").trim();
    const displayName = String(meUser?.displayName ?? username ?? sub).trim();
    const email = typeof meUser?.email === "string" ? meUser.email.trim() : "";

    const roles = normalizeStringArray([...(normalizeStringArray(meUser?.roles)), ...(normalizeStringArray(tenantActor?.roles))]);
    const permissions = normalizeStringArray([
      ...normalizeStringArray(meUser?.permissions),
      ...normalizeStringArray(tenantActor?.permissions),
    ]);
    const actions = normalizeStringArray([
      ...normalizeStringArray(meUser?.actions),
      ...normalizeStringArray(tenantActor?.actions),
    ]);

    const nowSec = Math.floor(nowMs() / 1000);
    let exp = nowSec + Math.floor(sessionTtlMs / 1000);
    const meSession =
      meBody?.session && typeof meBody.session === "object" && !Array.isArray(meBody.session)
        ? (meBody.session as Record<string, unknown>)
        : null;
    if (typeof meSession?.expiresAt === "string") {
      const parsedExp = Date.parse(meSession.expiresAt);
      if (Number.isFinite(parsedExp) && parsedExp > nowMs()) {
        exp = Math.floor(parsedExp / 1000);
      }
    }

    const source: FyraServerAuthSource = forwardHeaders.Authorization
      ? "bearer_introspect"
      : "cookie_introspect";

    return {
      sub: sub || username,
      username: username || sub,
      displayName: displayName || username || sub,
      ...(email ? { email } : {}),
      tenantId,
      tenantCode,
      ...(tenantName ? { tenantName } : {}),
      workspaceId,
      ...(workspaceCode ? { workspaceCode } : {}),
      ...(workspaceName ? { workspaceName } : {}),
      roles,
      permissions,
      actions,
      iat: nowSec,
      exp,
      clientId,
      authSource: source,
    };
  };

  const authenticateRequest = async (req: FyraRequestLike): Promise<FyraAuthResult> => {
    // 1. Signed embed-session header or HttpOnly cookie
    const headerSessionToken = getHeaderValue(req, "x-fyra-embed-session");
    const cookieHeader = getHeaderValue(req, "cookie");
    const cookies = parseCookies(cookieHeader);
    const cookieSessionToken = cookies[cookieName] || "";

    for (const candidate of [headerSessionToken, cookieSessionToken]) {
      if (!candidate) continue;
      const verifiedSession = verifySessionToken(candidate);
      if (verifiedSession) {
        return { ok: true, session: verifiedSession, source: "embed_session" };
      }
    }

    // 2. Bearer token -> Local RS256/ES256 JWKS verification (with opaque token introspection fallback)
    const authHeader = getHeaderValue(req, "authorization");
    if (/^Bearer\s+/i.test(authHeader)) {
      const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!bearerToken) {
        return {
          ok: false,
          status: 401,
          code: "UNAUTHENTICATED",
          message: "Empty Bearer token.",
        };
      }

      if (looksLikeJwt(bearerToken)) {
        try {
          const claims = await verifyJwt(bearerToken);
          const reqWorkspace =
            getHeaderValue(req, "x-fyraxbase-workspace") || getHeaderValue(req, "x-workspace-id");
          const session: FyraServerSession = {
            sub: claims.sub,
            username: String(claims.preferred_username || claims.username || claims.sub).trim(),
            displayName: String(claims.name || claims.preferred_username || claims.username || claims.sub).trim(),
            ...(typeof claims.email === "string" && claims.email.trim() ? { email: claims.email.trim() } : {}),
            tenantId: String(claims.tenant_id || "").trim(),
            tenantCode: String(claims.tenant_code || "").trim(),
            ...(typeof claims.tenant_name === "string" && claims.tenant_name.trim()
              ? { tenantName: claims.tenant_name.trim() }
              : {}),
            workspaceId: String(claims.workspace_id || reqWorkspace || "").trim(),
            ...(typeof claims.workspace_code === "string" && claims.workspace_code.trim()
              ? { workspaceCode: claims.workspace_code.trim() }
              : {}),
            ...(typeof claims.workspace_name === "string" && claims.workspace_name.trim()
              ? { workspaceName: claims.workspace_name.trim() }
              : {}),
            roles: normalizeStringArray(claims.roles),
            permissions: normalizeStringArray(claims.permissions),
            actions: normalizeStringArray(claims.actions),
            exp: claims.exp,
            ...(typeof claims.iat === "number" ? { iat: claims.iat } : {}),
            clientId: String(claims.client_id || claims.azp || clientId).trim(),
            authSource: "bearer_jwks",
          };
          return { ok: true, session, source: "bearer_jwks" };
        } catch (err) {
          const code = err instanceof FyraServerAuthError ? err.code : "INVALID_TOKEN";
          const message = err instanceof Error ? err.message : "JWT verification failed.";
          return { ok: false, status: 401, code, message };
        }
      }

      if (introspectOpaqueBearer) {
        const liveSession = await introspectLiveSession(req);
        if (liveSession) {
          return { ok: true, session: liveSession, source: "bearer_introspect" };
        }
      }

      return {
        ok: false,
        status: 401,
        code: "UNAUTHENTICATED",
        message: "Invalid or expired Bearer credentials.",
      };
    }

    // 3. Live FyraBase Cookie introspection (skip if only an invalid embed-session cookie was present)
    if (cookieHeader) {
      const otherCookies = Object.keys(cookies).filter((k) => k !== cookieName);
      if (otherCookies.length > 0) {
        const liveSession = await introspectLiveSession(req);
        if (liveSession) {
          return { ok: true, session: liveSession, source: "cookie_introspect" };
        }
      }
    }

    // 4. FAIL-CLOSED: Zero anonymous fallback!
    return {
      ok: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication required; no valid Fyra session or Bearer token present.",
    };
  };

  const verifyTicketWithFyraBase = async (
    ticket: string
  ): Promise<OAuth2EmbedTicketVerifyResult | null> => {
    const cleanTicket = ticket.trim();
    if (!cleanTicket) return null;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (clientSecret) {
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64")}`;
    } else {
      headers["X-Fyraxbase-Client-Id"] = clientId;
    }

    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}/api/v1/oauth2/embed-tickets:verify`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ticket: cleanTicket, ...(clientSecret ? {} : { clientId }) }),
      });
    } catch {
      return null;
    }

    if (!res.ok) return null;
    let parsed: OAuth2EmbedTicketVerifyResult;
    try {
      parsed = (await res.json()) as OAuth2EmbedTicketVerifyResult;
    } catch {
      return null;
    }
    if (!parsed || parsed.active !== true || !String(parsed.sub || "").trim()) {
      return null;
    }
    return parsed;
  };

  const performEmbedExchange = async (
    req: FyraRequestLike,
    body: Record<string, unknown>
  ): Promise<{
    status: number;
    body: Record<string, unknown>;
    setCookie?: string;
    corsOrigin?: string;
  }> => {
    const reqOrigin = getHeaderValue(req, "origin");
    let corsOrigin: string | undefined;
    if (reqOrigin) {
      if (hasExplicitAllowedOrigins || allowLoopback) {
        if (!isAllowedOrigin(reqOrigin)) {
          return {
            status: 403,
            body: {
              ok: false,
              code: "FORBIDDEN_ORIGIN",
              message: `Origin "${reqOrigin}" is not permitted for embed-exchange.`,
            },
          };
        }
        corsOrigin = normalizeOrigin(reqOrigin) ?? undefined;
      }
    }

    const rawTicket = typeof body.ticket === "string" ? body.ticket.trim() : "";
    const bodyWorkspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
    let session: FyraServerSession | null = null;

    if (rawTicket) {
      const verified = await verifyTicketWithFyraBase(rawTicket);
      if (!verified) {
        return {
          status: 401,
          body: {
            ok: false,
            code: "INVALID_EMBED_TICKET",
            message: "Embed ticket is invalid, expired, or already consumed.",
          },
          corsOrigin,
        };
      }
      const nowSec = Math.floor(nowMs() / 1000);
      session = {
        sub: String(verified.sub).trim(),
        username: String(verified.username || verified.sub).trim(),
        displayName: String(verified.displayName || verified.username || verified.sub).trim(),
        ...(verified.email ? { email: String(verified.email).trim() } : {}),
        tenantId: String(verified.tenantId || "").trim(),
        tenantCode: String(verified.tenantCode || "").trim(),
        ...(verified.tenantName ? { tenantName: String(verified.tenantName).trim() } : {}),
        workspaceId: String(verified.workspaceId || bodyWorkspaceId || "").trim(),
        ...(verified.workspaceCode ? { workspaceCode: String(verified.workspaceCode).trim() } : {}),
        ...(verified.workspaceName ? { workspaceName: String(verified.workspaceName).trim() } : {}),
        roles: normalizeStringArray(verified.roles),
        permissions: normalizeStringArray(verified.permissions),
        actions: normalizeStringArray(verified.actions),
        iat: nowSec,
        exp: nowSec + Math.floor(sessionTtlMs / 1000),
        clientId: String(verified.clientId || clientId).trim(),
        authSource: "embed_session",
      };
    } else if (allowLiveSessionFallback) {
      const live = await introspectLiveSession(req);
      if (live) {
        session = {
          ...live,
          workspaceId: live.workspaceId || bodyWorkspaceId,
          authSource: "embed_session",
        };
      }
    }

    if (!session) {
      return {
        status: 401,
        body: {
          ok: false,
          code: "UNAUTHENTICATED",
          message: "A valid single-use embed ticket is required.",
        },
        corsOrigin,
      };
    }

    const embedToken = signSessionToken(session);
    const isSecure = detectHttpsRequest(req, options.cookieSecure);
    const setCookie = buildCookieString(cookieName, embedToken, sessionTtlMs, isSecure);

    return {
      status: 200,
      body: {
        ok: true,
        embedToken,
        session,
        workspaceId: session.workspaceId,
      },
      setCookie,
      corsOrigin,
    };
  };

  const handleEmbedExchange = async (
    req: NodeHttpRequestLike,
    res: NodeHttpResponseLike
  ): Promise<void> => {
    const method = (req.method || "GET").toUpperCase();
    if (method !== "POST") {
      writeJsonNode(res, 405, {
        ok: false,
        code: "METHOD_NOT_ALLOWED",
        message: "embed-exchange requires HTTP POST with a JSON body.",
      });
      return;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBodyNode(req);
    } catch (err) {
      const status = err instanceof FyraServerAuthError ? err.status : 400;
      const code = err instanceof FyraServerAuthError ? err.code : "INVALID_BODY";
      const message = err instanceof Error ? err.message : "Invalid request body.";
      writeJsonNode(res, status, { ok: false, code, message });
      return;
    }

    const result = await performEmbedExchange(req, body);
    const extraHeaders: Record<string, string> = {};
    if (result.corsOrigin) {
      extraHeaders["Access-Control-Allow-Origin"] = result.corsOrigin;
      extraHeaders["Access-Control-Allow-Credentials"] = "true";
      extraHeaders["Vary"] = "Origin";
    }
    if (result.setCookie) {
      appendSetCookieNode(res, result.setCookie);
    }
    writeJsonNode(res, result.status, result.body, extraHeaders);
  };

  const handleEmbedExchangeWeb = async (request: Request): Promise<Response> => {
    if (request.method.toUpperCase() !== "POST") {
      return new Response(
        JSON.stringify({
          ok: false,
          code: "METHOD_NOT_ALLOWED",
          message: "embed-exchange requires HTTP POST with a JSON body.",
        }),
        { status: 405, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
      );
    }

    let body: Record<string, unknown> = {};
    try {
      const text = await request.text();
      if (text.trim()) {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return new Response(
            JSON.stringify({ ok: false, code: "INVALID_BODY", message: "Request body must be a JSON object." }),
            { status: 400, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
          );
        }
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return new Response(
        JSON.stringify({ ok: false, code: "INVALID_JSON", message: "Malformed JSON request body." }),
        { status: 400, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
      );
    }

    const result = await performEmbedExchange(request, body);
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    if (result.corsOrigin) {
      headers.set("Access-Control-Allow-Origin", result.corsOrigin);
      headers.set("Access-Control-Allow-Credentials", "true");
      headers.set("Vary", "Origin");
    }
    if (result.setCookie) {
      headers.append("Set-Cookie", result.setCookie);
    }
    return new Response(JSON.stringify(result.body), { status: result.status, headers });
  };

  const createNodeMiddlewareFn = (
    middlewareOptions?: FyraNodeMiddlewareOptions
  ): FyraExpressMiddleware => {
    const skipPaths = middlewareOptions?.skipPaths ?? [];
    return async (req, res, next) => {
      const pathname = normalizePathname(req.url);
      for (const pattern of skipPaths) {
        if (typeof pattern === "string" ? pathname === pattern : pattern.test(pathname)) {
          next?.();
          return;
        }
      }
      const result = await authenticateRequest(req);
      req.fyraAuth = result;
      if (!result.ok) {
        if (middlewareOptions?.onUnauthorized) {
          middlewareOptions.onUnauthorized(req, res, result);
          return;
        }
        writeJsonNode(
          res,
          401,
          { ok: false, code: result.code, message: result.message },
          { "WWW-Authenticate": 'Bearer realm="fyraxbase"' }
        );
        return;
      }
      req.fyraSession = result.session;
      next?.();
    };
  };

  return {
    cookieName,
    sessionTtlMs,
    isAllowedOrigin,
    verifyJwt,
    signSessionToken,
    verifySessionToken,
    introspectLiveSession,
    authenticateRequest,
    authenticateWebRequest: (request: Request) => authenticateRequest(request),
    handleEmbedExchange,
    handleEmbedExchangeWeb,
    createNodeMiddleware: createNodeMiddlewareFn,
    requireAction,
    requirePermission,
    requireWorkspace,
  };
}

function isFyraServerAuthInstance(
  value: FyraServerAuth | FyraServerAuthOptions
): value is FyraServerAuth {
  return (
    typeof (value as FyraServerAuth).createNodeMiddleware === "function" &&
    typeof (value as FyraServerAuth).authenticateWebRequest === "function"
  );
}

/**
 * Convenience Express/Connect/Node HTTP fail-closed auth middleware factory.
 */
export function createNodeMiddleware(
  authOrOptions: FyraServerAuth | (FyraServerAuthOptions & FyraNodeMiddlewareOptions),
  middlewareOptions?: FyraNodeMiddlewareOptions
): FyraExpressMiddleware {
  if (isFyraServerAuthInstance(authOrOptions)) {
    return authOrOptions.createNodeMiddleware(middlewareOptions);
  }
  const auth = createFyraServerAuth(authOrOptions);
  return auth.createNodeMiddleware({
    skipPaths: authOrOptions.skipPaths,
    onUnauthorized: authOrOptions.onUnauthorized,
    ...middlewareOptions,
  });
}

/**
 * Convenience Fetch API `Request` authenticator for Fastify, Hono, Next.js Route Handlers, etc.
 */
export function authenticateWebRequest(
  request: Request,
  authOrOptions: FyraServerAuth | FyraServerAuthOptions
): Promise<FyraAuthResult> {
  const auth = isFyraServerAuthInstance(authOrOptions)
    ? authOrOptions
    : createFyraServerAuth(authOrOptions);
  return auth.authenticateWebRequest(request);
}

/**
 * Fail-closed guard enforcing that `req.fyraSession` includes the required action(s).
 */
export function requireAction(action: string | readonly string[]): FyraExpressMiddleware {
  const required = (Array.isArray(action) ? action : [action])
    .map((a) => String(a || "").trim())
    .filter(Boolean);
  if (required.length === 0) {
    throw new FyraServerAuthError("INVALID_CONFIG", "requireAction requires at least one non-empty action.", 500);
  }
  return (req, res, next) => {
    const session = resolveSessionFromReq(req);
    if (!session) {
      writeJsonNode(
        res,
        401,
        { ok: false, code: "UNAUTHENTICATED", message: "Authentication required." },
        { "WWW-Authenticate": 'Bearer realm="fyraxbase"' }
      );
      return;
    }
    const granted = new Set(session.actions);
    const missing = required.filter((a) => !granted.has(a));
    if (missing.length > 0) {
      writeJsonNode(res, 403, {
        ok: false,
        code: "FORBIDDEN_ACTION",
        message: `Missing required action(s): ${missing.join(", ")}`,
        requiredActions: required,
      });
      return;
    }
    next?.();
  };
}

/**
 * Fail-closed guard enforcing that `req.fyraSession` includes the required permission(s).
 */
export function requirePermission(permission: string | readonly string[]): FyraExpressMiddleware {
  const required = (Array.isArray(permission) ? permission : [permission])
    .map((p) => String(p || "").trim())
    .filter(Boolean);
  if (required.length === 0) {
    throw new FyraServerAuthError(
      "INVALID_CONFIG",
      "requirePermission requires at least one non-empty permission.",
      500
    );
  }
  return (req, res, next) => {
    const session = resolveSessionFromReq(req);
    if (!session) {
      writeJsonNode(
        res,
        401,
        { ok: false, code: "UNAUTHENTICATED", message: "Authentication required." },
        { "WWW-Authenticate": 'Bearer realm="fyraxbase"' }
      );
      return;
    }
    const granted = new Set(session.permissions);
    const missing = required.filter((p) => !granted.has(p));
    if (missing.length > 0) {
      writeJsonNode(res, 403, {
        ok: false,
        code: "FORBIDDEN_PERMISSION",
        message: `Missing required permission(s): ${missing.join(", ")}`,
        requiredPermissions: required,
      });
      return;
    }
    next?.();
  };
}

/**
 * Fail-closed guard enforcing active workspace isolation:
 * - Rejects unauthenticated requests with 401.
 * - Rejects sessions without an active `workspaceId` with 403 `WORKSPACE_REQUIRED`.
 * - Rejects mismatched workspace headers or route params with 403 `WORKSPACE_MISMATCH`.
 */
export function requireWorkspace(
  expected?: string | ((req: FyraAuthenticatedRequest) => string | undefined)
): FyraExpressMiddleware {
  return (req, res, next) => {
    const session = resolveSessionFromReq(req);
    if (!session) {
      writeJsonNode(
        res,
        401,
        { ok: false, code: "UNAUTHENTICATED", message: "Authentication required." },
        { "WWW-Authenticate": 'Bearer realm="fyraxbase"' }
      );
      return;
    }
    const sessionWs = session.workspaceId.trim();
    if (!sessionWs) {
      writeJsonNode(res, 403, {
        ok: false,
        code: "WORKSPACE_REQUIRED",
        message: "Active workspace context is required for this endpoint.",
      });
      return;
    }
    const explicitTarget =
      typeof expected === "function"
        ? String(expected(req) || "").trim()
        : typeof expected === "string"
          ? expected.trim()
          : "";
    const headerTarget =
      getHeaderValue(req, "x-fyraxbase-workspace") || getHeaderValue(req, "x-workspace-id");
    const targetWs = explicitTarget || headerTarget;
    if (targetWs && targetWs !== sessionWs) {
      writeJsonNode(res, 403, {
        ok: false,
        code: "WORKSPACE_MISMATCH",
        message: "Requested workspace does not match authenticated session workspace.",
      });
      return;
    }
    next?.();
  };
}

/**
 * Signs an `X-Fyra-MCP-Assertion` token (`<base64url(JSON)>.<hex(HMAC-SHA256)>`)
 * interoperable with Go/Python/PHP SDKs and Fyra Connector Sidecar.
 */
export function signMcpAssertion(secret: string, claims: SignMcpAssertionInput): string {
  const cleanSecret = String(secret || "").trim();
  if (cleanSecret.length < MCP_ASSERTION_MIN_SECRET_LEN) {
    throw new FyraMcpAssertionError(
      "invalid_secret",
      `MCP assertion secret must be at least ${MCP_ASSERTION_MIN_SECRET_LEN} characters.`,
      500
    );
  }
  const tenantId = String(claims.tenant_id || "").trim();
  const actorId = String(claims.actor_id || claims.user_id || "").trim();
  const userId = String(claims.user_id || claims.actor_id || "").trim();
  if (!tenantId || !actorId || actorId !== userId) {
    throw new FyraMcpAssertionError(
      "invalid_claims",
      "signMcpAssertion requires non-empty tenant_id and matching user_id/actor_id.",
      400
    );
  }
  const nowSec =
    typeof claims.nowSec === "number" && Number.isFinite(claims.nowSec)
      ? Math.floor(claims.nowSec)
      : Math.floor(Date.now() / 1000);
  const iat =
    typeof claims.iat === "number" && Number.isFinite(claims.iat) && claims.iat > 0
      ? Math.floor(claims.iat)
      : nowSec;
  const ttlSec = Math.max(1, Math.min(300, Math.floor(claims.ttlSec ?? 60)));
  const exp =
    typeof claims.exp === "number" && Number.isFinite(claims.exp) && claims.exp > 0
      ? Math.floor(claims.exp)
      : iat + ttlSec;

  const payload: Record<string, unknown> = {
    v: 1,
    tenant_id: tenantId,
    actor_id: actorId,
    user_id: userId,
    roles: normalizeStringArray(claims.roles).slice(0, 16),
    ...(claims.workspace_id?.trim() ? { workspace_id: claims.workspace_id.trim() } : {}),
    ...(claims.tool_name?.trim() ? { tool_name: claims.tool_name.trim() } : {}),
    ...(claims.app_id?.trim() ? { app_id: claims.app_id.trim() } : {}),
    ...(claims.session_id?.trim() ? { session_id: claims.session_id.trim() } : {}),
    iat,
    exp,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sigHex = crypto
    .createHmac("sha256", Buffer.from(cleanSecret, "utf8"))
    .update(payloadB64, "ascii")
    .digest("hex");
  return `${payloadB64}.${sigHex}`;
}

/**
 * Fail-closed HMAC-SHA256 verification of `X-Fyra-MCP-Assertion` for Node.js MCP servers.
 * Accepts a Node `IncomingMessage`, Web `Request`, headers object, or raw assertion string.
 * Verifies constant-time HMAC signature, `exp`/`iat`, `tenant_id`, `user_id`/`actor_id`,
 * and optional `workspace_id` / `tool_name` constraints.
 */
export function verifyMcpAssertion(
  reqOrToken: FyraRequestLike | Record<string, string | string[] | undefined> | string,
  secret: string,
  options?: VerifyMcpAssertionOptions
): FyraMcpAssertionClaims {
  const cleanSecret = String(secret || "").trim();
  if (cleanSecret.length < MCP_ASSERTION_MIN_SECRET_LEN) {
    throw new FyraMcpAssertionError(
      "invalid_secret",
      `MCP assertion secret must be at least ${MCP_ASSERTION_MIN_SECRET_LEN} characters.`,
      500
    );
  }

  let rawToken = "";
  if (typeof reqOrToken === "string") {
    rawToken = reqOrToken.trim();
  } else if (reqOrToken && typeof reqOrToken === "object") {
    if (isWebRequest(reqOrToken) || "headers" in reqOrToken) {
      rawToken = getHeaderValue(reqOrToken as FyraRequestLike, "x-fyra-mcp-assertion");
    } else {
      for (const [k, v] of Object.entries(reqOrToken)) {
        if (k.toLowerCase() === "x-fyra-mcp-assertion") {
          rawToken = Array.isArray(v) ? v.join(",").trim() : typeof v === "string" ? v.trim() : "";
          break;
        }
      }
    }
  }

  if (!rawToken) {
    throw new FyraMcpAssertionError(
      "missing_mcp_assertion",
      "X-Fyra-MCP-Assertion header is required.",
      401
    );
  }
  if (rawToken.length > MCP_ASSERTION_MAX_TOKEN_LEN) {
    throw new FyraMcpAssertionError(
      "invalid_token_format",
      "X-Fyra-MCP-Assertion exceeds maximum length.",
      401
    );
  }

  const parts = rawToken.split(".");
  if (parts.length !== 2) {
    throw new FyraMcpAssertionError(
      "invalid_token_format",
      "Expected <base64url>.<hex> assertion format.",
      401
    );
  }
  const [payloadB64, sigHex] = parts;
  if (!BASE64URL_RE.test(payloadB64) || !HEX64_RE.test(sigHex)) {
    throw new FyraMcpAssertionError(
      "invalid_token_format",
      "Malformed base64url payload or hex signature.",
      401
    );
  }

  const expectedBuf = crypto
    .createHmac("sha256", Buffer.from(cleanSecret, "utf8"))
    .update(payloadB64, "ascii")
    .digest();
  const providedBuf = Buffer.from(sigHex, "hex");
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    throw new FyraMcpAssertionError(
      "invalid_signature",
      "X-Fyra-MCP-Assertion HMAC-SHA256 verification failed.",
      401
    );
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    throw new FyraMcpAssertionError(
      "invalid_payload_json",
      "X-Fyra-MCP-Assertion payload is not valid JSON.",
      401
    );
  }

  const version = payload.v === undefined ? 1 : payload.v;
  const tenantId = typeof payload.tenant_id === "string" ? payload.tenant_id.trim() : "";
  const rawUserId = typeof payload.user_id === "string" ? payload.user_id.trim() : "";
  const rawActorId = typeof payload.actor_id === "string" ? payload.actor_id.trim() : "";
  if (rawUserId && rawActorId && rawUserId !== rawActorId) {
    throw new FyraMcpAssertionError(
      "invalid_payload_claims",
      "Conflicting user_id and actor_id claims in X-Fyra-MCP-Assertion.",
      401
    );
  }
  const resolvedUserId = rawUserId || rawActorId;
  const exp = payload.exp;
  const iat = payload.iat;

  if (
    version !== 1 ||
    !tenantId ||
    !resolvedUserId ||
    typeof exp !== "number" ||
    !Number.isInteger(exp) ||
    exp <= 0
  ) {
    throw new FyraMcpAssertionError(
      "invalid_payload_claims",
      "Missing or invalid required claims (tenant_id, user_id/actor_id, exp).",
      401
    );
  }
  if (iat !== undefined && (typeof iat !== "number" || !Number.isInteger(iat) || iat <= 0)) {
    throw new FyraMcpAssertionError(
      "invalid_payload_claims",
      "Invalid iat claim in X-Fyra-MCP-Assertion.",
      401
    );
  }

  const nowSec =
    typeof options?.nowSec === "number" && Number.isFinite(options.nowSec)
      ? Math.floor(options.nowSec)
      : Math.floor(Date.now() / 1000);
  const skewSec =
    typeof options?.clockSkewSec === "number" && options.clockSkewSec >= 0
      ? Math.floor(options.clockSkewSec)
      : MCP_ASSERTION_DEFAULT_CLOCK_SKEW_SEC;

  if (nowSec > exp + skewSec) {
    throw new FyraMcpAssertionError(
      "assertion_expired",
      "X-Fyra-MCP-Assertion has expired.",
      401
    );
  }
  if (typeof iat === "number" && iat > nowSec + skewSec) {
    throw new FyraMcpAssertionError(
      "assertion_not_yet_valid",
      "X-Fyra-MCP-Assertion iat claim is in the future.",
      401
    );
  }

  const expectedTenant = options?.expectedTenantId?.trim();
  if (expectedTenant && tenantId !== expectedTenant) {
    throw new FyraMcpAssertionError(
      "tenant_mismatch",
      "X-Fyra-MCP-Assertion tenant_id does not match expected tenant.",
      403
    );
  }

  const workspaceId = typeof payload.workspace_id === "string" ? payload.workspace_id.trim() : "";
  const expectedWorkspace = options?.expectedWorkspaceId?.trim();
  if (options?.requireWorkspaceId && !workspaceId) {
    throw new FyraMcpAssertionError(
      "missing_workspace_id",
      "X-Fyra-MCP-Assertion missing required workspace_id claim.",
      403
    );
  }
  if (expectedWorkspace && workspaceId !== expectedWorkspace) {
    throw new FyraMcpAssertionError(
      "workspace_mismatch",
      "X-Fyra-MCP-Assertion workspace_id does not match expected workspace.",
      403
    );
  }

  const toolName = typeof payload.tool_name === "string" ? payload.tool_name.trim() : "";
  const expectedTool = options?.expectedToolName?.trim();
  if (options?.requireToolName && !toolName) {
    throw new FyraMcpAssertionError(
      "missing_tool_name",
      "X-Fyra-MCP-Assertion missing required tool_name claim.",
      403
    );
  }
  if (expectedTool && toolName !== expectedTool) {
    throw new FyraMcpAssertionError(
      "tool_name_mismatch",
      `X-Fyra-MCP-Assertion tool_name "${toolName || "<missing>"}" does not match "${expectedTool}".`,
      403
    );
  }

  const appId = typeof payload.app_id === "string" ? payload.app_id.trim() : "";
  const sessionId = typeof payload.session_id === "string" ? payload.session_id.trim() : "";

  return {
    v: 1,
    tenant_id: tenantId,
    user_id: resolvedUserId,
    actor_id: resolvedUserId,
    ...(workspaceId ? { workspace_id: workspaceId } : {}),
    ...(toolName ? { tool_name: toolName } : {}),
    roles: normalizeStringArray(payload.roles).slice(0, 16),
    ...(appId ? { app_id: appId } : {}),
    ...(sessionId ? { session_id: sessionId } : {}),
    iat: typeof iat === "number" ? iat : exp,
    exp,
  };
}
