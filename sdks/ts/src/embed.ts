/**
 * Zero-dependency browser-side unified container bridge for FyraX-Web,
 * FyraXCode Studio, FyraX-Desktop, and FyraX-Mobile implementing the
 * canonical ADR-011 `fyra.mfe.v1` superset protocol.
 *
 * Supports all 5 on-demand capability pillars while preserving 100% backward
 * compatibility with `MFE_READY` / `MFE_INIT_CONTEXT` / `MFE_THEME_CHANGE`:
 * 1. Lifecycle & auto-height (`sendReady`, `reportResize`)
 * 2. Context, 30s one-shot ticket & theme sync (`onInitContext`, `onThemeChange`, `getContext`)
 * 3. Standard Host RPC actions (`notify`, `navigate`, `setTitle`, `setBreadcrumb`,
 *    `setDirty`, `requestRefreshTicket`, `invokeAction`)
 * 4. Cross-app Pub/Sub event bus (`emitEvent`, `onEvent`)
 * 5. Optional mobile hardware capabilities negotiated via `hostCapabilities`
 *    (`ar.open`, `filebox.pick`, `chat.shareCard`)
 *
 * Security guarantees:
 * - Never sends or accepts `targetOrigin = "*"` (strict allowlist of trusted host origins).
 * - Never handles or stores `client_secret` in the browser; delivers the 30-second one-shot
 *   `ticket` to the guest app so the guest's own backend calls
 *   `POST /api/v1/oauth2/embed-tickets:verify`.
 */

export const FYRA_MFE_PROTOCOL = "fyra.mfe.v1" as const;

/** Exact Electron Desktop renderer origin for FyraX-Desktop (`fyraharness`). */
export const FYRA_DESKTOP_APP_ORIGIN = "dsh-app://app" as const;

export type IgnorableEmbedErrorCode =
  | "aborted"
  | "abort"
  | "cancelled"
  | "canceled"
  | "bridge_destroyed"
  | "superseded"
  | "aborterror";

/**
 * Canonical lowercase error codes representing benign aborts, cancellations,
 * superseded operations, or bridge teardown. These MUST NEVER be reported to
 * the host shell via `fyrax:embed-error` or treated as fatal auth failures.
 */
export const IGNORABLE_EMBED_ERROR_CODES: ReadonlySet<string> = new Set<string>([
  "aborted",
  "abort",
  "cancelled",
  "canceled",
  "bridge_destroyed",
  "superseded",
  "aborterror",
]);

const EXTRA_IGNORABLE_ABORT_TOKENS: ReadonlySet<string> = new Set<string>([
  "abort_err",
  "err_aborted",
  "err_canceled",
  "err_cancelled",
  "cancelederror",
  "cancellederror",
]);

const BRIDGE_DESTROYED_MESSAGE_RE = /fyra embed bridge.*destroyed/i;

export interface FyraEmbedTaggedError extends Error {
  code: string;
}

function createTaggedEmbedError(message: string, code: string): FyraEmbedTaggedError {
  const err = new Error(message) as FyraEmbedTaggedError;
  err.code = code;
  if (code === "aborted") {
    err.name = "AbortError";
  }
  return err;
}

function isIgnorableCodeToken(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return false;
  return (
    IGNORABLE_EMBED_ERROR_CODES.has(normalized) ||
    EXTRA_IGNORABLE_ABORT_TOKENS.has(normalized)
  );
}

/**
 * Returns true if `errorOrCode` represents a benign abort, cancellation,
 * superseded operation, or bridge-destroyed error that must never trigger
 * `onFatalAuthError` or `fyrax:embed-error`.
 */
export function isIgnorableEmbedAbortError(errorOrCode: unknown): boolean {
  const visited = new Set<unknown>();
  const inspect = (val: unknown, depth: number): boolean => {
    if (val === null || val === undefined || depth > 4) return false;
    if (typeof val === "string") {
      return isIgnorableCodeToken(val) || BRIDGE_DESTROYED_MESSAGE_RE.test(val);
    }
    if (typeof val !== "object") return false;
    if (visited.has(val)) return false;
    visited.add(val);

    const record = val as Record<string, unknown>;
    if (typeof record.code === "string" && isIgnorableCodeToken(record.code)) {
      return true;
    }
    if (typeof record.name === "string" && isIgnorableCodeToken(record.name)) {
      return true;
    }
    if (
      typeof record.message === "string" &&
      (isIgnorableCodeToken(record.message) || BRIDGE_DESTROYED_MESSAGE_RE.test(record.message))
    ) {
      return true;
    }
    if ("reason" in record && inspect(record.reason, depth + 1)) {
      return true;
    }
    if ("cause" in record && inspect(record.cause, depth + 1)) {
      return true;
    }
    return false;
  };
  return inspect(errorOrCode, 0);
}

export type FyraMfeTheme = "light" | "dark";

export type FyraMfeNotifyType = "info" | "success" | "warning" | "error";

export interface FyraMfeBreadcrumbItem {
  label: string;
  target?: string;
}

export interface FyraHostCapabilitiesFlags {
  /**
   * Tells embedded L2 apps whether the host shell already provides the standard
   * topbar / user menu chrome (e.g. `true` for `fyrax-web`, `false` for `fyrax-desktop`).
   */
  readonly hostChrome?: boolean;
  /** Optional list of named host capability strings (e.g. `"notify"`, `"ar.open"`). */
  readonly capabilities?: readonly string[];
  readonly [capability: string]: boolean | readonly string[] | undefined;
}

export type FyraHostCapabilitiesInput = readonly string[] | FyraHostCapabilitiesFlags;

export interface FyraMfeThemeTokensChangePayload {
  theme?: FyraMfeTheme;
  paletteId?: string;
  accentColor?: string;
  themeTokens?: Record<string, string>;
}

export interface FyraEmbedInitContext {
  /** 30-second single-use ticket; MUST be verified server-side via /api/v1/oauth2/embed-tickets:verify */
  ticket: string;
  clientId: string;
  moduleKey: string;
  appKey?: string;
  tenantId: string;
  tenantCode: string;
  workspaceId: string;
  projectKey?: string;
  userName?: string;
  theme: FyraMfeTheme;
  paletteId?: string;
  accentColor?: string;
  themeTokens?: Readonly<Record<string, string>>;
  locale: string;
  verifyEndpoint: string;
  platform?: string;
  surface?: "web" | "desktop" | "mobile";
  mobileMode?: "native" | "dedicated_h5" | "responsive_web" | "desktop_only";
  /**
   * Tells embedded L2 apps whether the host shell already provides the standard
   * topbar / user menu chrome (e.g. `true` for `fyrax-web`, `false` for `fyrax-desktop`).
   */
  hostChrome?: boolean;
  hostCapabilities?: readonly string[];
}

export interface FyraMfeNavigatePayload {
  readonly requestId: string;
  readonly route: string;
  readonly moduleKey?: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly replace?: boolean;
}

export type FyraMfeNavigateHandler = (
  payload: FyraMfeNavigatePayload,
  hostOrigin: string
) => void | boolean | Record<string, unknown> | Promise<void | boolean | Record<string, unknown>>;

export interface FyraMfeAckPayload {
  readonly requestId: string;
  readonly ok: boolean;
  readonly result?: Record<string, unknown>;
  readonly code?: string;
  readonly error?: string;
}

export interface FyraRefreshTicketOptions {
  /** Target workspace ID to bind the refreshed embed ticket to. */
  readonly workspaceId?: string;
  /** Optional guest application identifier forwarded to the host. */
  readonly appId?: string;
  /** Maximum time in milliseconds to wait for a refreshed ticket before timing out. */
  readonly timeoutMs?: number;
  /**
   * Optional bounded delay (ms) before falling back to legacy
   * `fyrax:request-embed-ticket` if the host neither acks nor rejects the
   * canonical `fyra:mfe:action` (`refresh-ticket`) RPC.
   */
  readonly legacyFallbackDelayMs?: number;
  /** Optional AbortSignal to cancel the in-flight ticket request cleanly. */
  readonly signal?: AbortSignal;
}

export interface FyraEmbedBridgeOptions {
  /**
   * Explicit list of trusted FyraX-Web / FyraXCode / FyraX-Desktop / FyraX-Mobile host origins
   * (e.g. ["https://fyrax.bimcc.com", "dsh-app://app"]).
   * Wildcard "*" is explicitly rejected to prevent cross-origin ticket leakage.
   */
  allowedHostOrigins: string[];
  /** Called once the host responds to `MFE_READY` / `fyra:mfe:ready` with a new ticket in context. */
  onInitContext?: (ctx: FyraEmbedInitContext, hostOrigin: string) => void | Promise<void>;
  /**
   * Called on every `fyra:mfe:context` / `MFE_INIT_CONTEXT` message from a trusted host,
   * including ticketless metadata or workspace-switch updates. `ctx.ticket` reflects only
   * the ticket delivered on that specific message (`""` if ticketless).
   */
  onContext?: (ctx: FyraEmbedInitContext, hostOrigin: string) => void | Promise<void>;
  /** Called whenever the host toggles light/dark theme (`MFE_THEME_CHANGE` or context update). */
  onThemeChange?: (theme: FyraMfeTheme, hostOrigin: string, accentColor?: string) => void;
  /** Called whenever initial or subsequent host context/theme messages carry an updated `locale`. */
  onLocaleChange?: (locale: string, hostOrigin: string) => void;
  /**
   * Called whenever initial or subsequent `fyra:mfe:context` or `MFE_THEME_CHANGE` messages
   * carry updated `theme`, `paletteId`, `accentColor`, or `themeTokens`.
   */
  onThemeTokensChange?: (
    payload: FyraMfeThemeTokensChangePayload,
    hostOrigin: string
  ) => void;
  /** Optional Host->Guest SPA navigation handler (`fyra:mfe:navigate`); advertises `spa-navigate` capability. */
  onNavigate?: FyraMfeNavigateHandler;
  /**
   * Called whenever the host broadcasts a `fyra:mfe:event` logout signal
   * (`event === "session.logout"` or `topic === "session.logout"`).
   */
  onSessionLogout?: (payload: unknown, hostOrigin: string) => void;
  /** Optional handshake timeout in milliseconds (default 10000ms). */
  timeoutMs?: number;
  /** Default RPC action timeout in milliseconds (default 8000ms). */
  actionTimeoutMs?: number;
  /** Called if the host does not respond within `timeoutMs`. */
  onTimeout?: () => void;
  /** Optional guest capability advertisement sent during `fyra:mfe:ready`. */
  capabilities?: string[];
  /** Whether to automatically emit `fyra:mfe:ready` on creation when embedded (default `true`). */
  autoReady?: boolean;
}

export interface FyraEmbedBridgeHandle {
  /** Sends `fyra:mfe:ready` + legacy `MFE_READY` to each allowed host origin. */
  sendReady: (meta?: { title?: string; height?: number; capabilities?: string[] }) => void;
  /** Dynamically appends sanitized trusted host origins (rejects `"*"` and invalid origins). */
  addAllowedOrigins: (extraOrigins: readonly string[]) => void;
  /** Registers a Host->Guest `fyra:mfe:navigate` handler and advertises `spa-navigate` capability. */
  onNavigate: (handler: FyraMfeNavigateHandler) => () => void;
  /** Reports content height (clamped 1..4000px) to auto-sizing iframe hosts. */
  reportResize: (height: number) => boolean;
  /** Returns the latest received host context snapshot (if any). */
  getContext: () => FyraEmbedInitContext | null;
  /** Checks whether the active host advertises a capability (e.g. `ar.open`). */
  hasHostCapability: (capability: string) => boolean;
  /** Invokes any allowlisted `fyra:mfe:action` RPC with `requestId` Promise ack. */
  invokeAction: (
    action: string,
    payload?: Record<string, unknown>,
    options?: { timeoutMs?: number; signal?: AbortSignal }
  ) => Promise<Record<string, unknown>>;
  /** Displays a native host toast/banner notification. */
  notify: (input: { type?: FyraMfeNotifyType; message: string }) => Promise<Record<string, unknown>>;
  /** Requests host-level cross-app navigation. */
  navigate: (input: {
    target?: string;
    appKey?: string;
    pageKey?: string;
    query?: Record<string, unknown>;
  }) => Promise<Record<string, unknown>>;
  /** Updates the host container title bar. */
  setTitle: (title: string) => Promise<Record<string, unknown>>;
  /** Updates the host breadcrumb trail. */
  setBreadcrumb: (items: Array<string | FyraMfeBreadcrumbItem>) => Promise<Record<string, unknown>>;
  /** Signals unsaved dirty state for host navigation guard. */
  setDirty: (dirty: boolean, reason?: string) => Promise<Record<string, unknown>>;
  /**
   * Requests a fresh 30-second one-shot embed ticket from the host.
   * Uses canonical `fyra:mfe:action` (`refresh-ticket`) with bounded legacy fallback to
   * `fyrax:request-embed-ticket` -> `fyrax:embed-ticket` only on `unsupported_action:*`
   * or bounded fallback timeout.
   */
  requestRefreshTicket: (options?: FyraRefreshTicketOptions) => Promise<Record<string, unknown>>;
  /**
   * Reports a fatal embed error to the locked `trustedParentOrigin` (`fyrax:embed-error`).
   * Strictly enforces origin locking (never `"*"`) and suppresses ignorable abort/cancel codes.
   */
  emitEmbedError: (code: string, reason?: string) => boolean;
  /** Publishes an event on the cross-app host event bus (`fyra:mfe:event`). */
  emitEvent: (topic: string, payload?: unknown) => boolean;
  /** Subscribes to host/cross-app events on `topic` (or `"*"` wildcard). Returns unsubscribe fn. */
  onEvent: (topic: string, listener: (payload: unknown, topic: string) => void) => () => void;
  /** Subscribes to host `session.logout` broadcasts (`fyra:mfe:event` with `event`/`topic === "session.logout"`). */
  onSessionLogout: (listener: (payload: unknown, hostOrigin: string) => void) => () => void;
  /** Detaches listeners and timers cleanly (call on component unmount). */
  destroy: () => void;
  /** True when the current window is embedded inside a parent frame or mobile WebView host. */
  readonly isEmbedded: boolean;
  /** Verified host origin locked after the first authenticated host message (or `null` if unlocked). */
  readonly trustedParentOrigin: string | null;
}

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_PALETTE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SAFE_TOPIC_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

/**
 * Normalizes a trusted MFE origin.
 * Allows strictly `https:`, `http:`, and the exact FyraX-Desktop Electron renderer
 * origin `dsh-app://app` (never arbitrary `dsh-app://` hosts, credentials, ports,
 * wildcards `*`, or `javascript:` / `data:` / `file:`).
 */
export function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return null;
    }
    if (parsed.protocol === "dsh-app:") {
      if (
        /^dsh-app:\/\/app(?:[/?#]|$)/i.test(trimmed) &&
        parsed.host.toLowerCase() === "app" &&
        parsed.hostname.toLowerCase() === "app" &&
        !parsed.port
      ) {
        return FYRA_DESKTOP_APP_ORIGIN;
      }
      return null;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const MAX_SAFE_THEME_TOKENS = 64;
const UNSAFE_CSS_TOKEN_VALUE_RE =
  /(?:url\s*\(|image-set\s*\(|expression\s*\(|javascript\s*:|@import|[;{}<>\\]|[\u0000-\u001f\u007f])/i;

function readSafePaletteId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return SAFE_PALETTE_ID_RE.test(trimmed) ? trimmed : undefined;
}

function readSafeThemeTokens(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_SAFE_THEME_TOKENS) break;
    if (typeof v !== "string") continue;
    const trimmed = v.trim();
    if (
      !/^--fyra-[a-z0-9-]+$/i.test(k) ||
      trimmed.length === 0 ||
      trimmed.length > 128 ||
      UNSAFE_CSS_TOKEN_VALUE_RE.test(trimmed)
    ) {
      continue;
    }
    out[k] = trimmed;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function parseHostCapabilities(
  rawCaps: unknown,
  rawHostChrome: unknown
): { hostCapabilities?: string[]; hostChrome?: boolean } {
  let hostChrome: boolean | undefined =
    typeof rawHostChrome === "boolean" ? rawHostChrome : undefined;
  let caps: string[] | undefined;

  if (Array.isArray(rawCaps)) {
    const list: string[] = [];
    const seen = new Set<string>();
    for (const item of rawCaps) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || trimmed.length > 64 || seen.has(trimmed)) continue;
      seen.add(trimmed);
      list.push(trimmed);
    }
    caps = list;
    if (hostChrome === undefined && (seen.has("hostChrome") || seen.has("host-chrome"))) {
      hostChrome = true;
    }
  } else if (rawCaps && typeof rawCaps === "object") {
    const obj = rawCaps as Record<string, unknown>;
    if (hostChrome === undefined && typeof obj.hostChrome === "boolean") {
      hostChrome = obj.hostChrome;
    }
    const list: string[] = [];
    const seen = new Set<string>();
    if (Array.isArray(obj.capabilities)) {
      for (const item of obj.capabilities) {
        if (typeof item !== "string") continue;
        const trimmed = item.trim();
        if (!trimmed || trimmed.length > 64 || seen.has(trimmed)) continue;
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    for (const [key, value] of Object.entries(obj)) {
      if (key === "capabilities") continue;
      const trimmed = key.trim();
      if (!trimmed || trimmed.length > 64) continue;
      if (value === true && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }
    caps = list;
  }

  return {
    ...(caps ? { hostCapabilities: caps } : {}),
    ...(typeof hostChrome === "boolean" ? { hostChrome } : {}),
  };
}

function shallowTokensEqual(
  a?: Readonly<Record<string, string>>,
  b?: Readonly<Record<string, string>>
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function themeTokensPayloadEqual(
  a: FyraMfeThemeTokensChangePayload | null,
  b: FyraMfeThemeTokensChangePayload
): boolean {
  if (!a) return false;
  return (
    a.theme === b.theme &&
    a.paletteId === b.paletteId &&
    a.accentColor === b.accentColor &&
    shallowTokensEqual(a.themeTokens, b.themeTokens)
  );
}

function parseContextFields(p: Record<string, unknown>): FyraEmbedInitContext {
  const rawAccent = typeof p.accentColor === "string" ? p.accentColor.trim() : "";
  const safePaletteId = readSafePaletteId(p.paletteId);
  const safeTokens = readSafeThemeTokens(p.themeTokens);
  const { hostCapabilities: rawCaps, hostChrome } = parseHostCapabilities(
    p.hostCapabilities,
    p.hostChrome
  );
  return {
    ticket: typeof p.ticket === "string" ? p.ticket.trim() : "",
    clientId: typeof p.clientId === "string" ? p.clientId : "",
    moduleKey: typeof p.moduleKey === "string" ? p.moduleKey : "",
    ...(typeof p.appKey === "string" && p.appKey.trim() ? { appKey: p.appKey.trim() } : {}),
    tenantId: typeof p.tenantId === "string" ? p.tenantId : "",
    tenantCode: typeof p.tenantCode === "string" ? p.tenantCode : "",
    workspaceId: typeof p.workspaceId === "string" ? p.workspaceId : "",
    ...(typeof p.projectKey === "string" && p.projectKey.trim() ? { projectKey: p.projectKey.trim() } : {}),
    ...(typeof p.userName === "string" && p.userName.trim() ? { userName: p.userName.trim() } : {}),
    theme: p.theme === "dark" ? "dark" : "light",
    ...(safePaletteId ? { paletteId: safePaletteId } : {}),
    ...(SAFE_HEX_COLOR_RE.test(rawAccent) ? { accentColor: rawAccent } : {}),
    ...(safeTokens ? { themeTokens: safeTokens } : {}),
    locale: typeof p.locale === "string" && p.locale.trim() ? p.locale.trim() : "zh-CN",
    verifyEndpoint: typeof p.verifyEndpoint === "string" ? p.verifyEndpoint : "",
    ...(typeof p.platform === "string" && p.platform.trim() ? { platform: p.platform.trim() } : {}),
    ...(p.surface === "web" || p.surface === "desktop" || p.surface === "mobile"
      ? { surface: p.surface }
      : {}),
    ...(p.mobileMode === "native" ||
    p.mobileMode === "dedicated_h5" ||
    p.mobileMode === "responsive_web" ||
    p.mobileMode === "desktop_only"
      ? { mobileMode: p.mobileMode }
      : {}),
    ...(typeof hostChrome === "boolean" ? { hostChrome } : {}),
    ...(rawCaps ? { hostCapabilities: rawCaps } : {}),
  };
}

/**
 * Returns true if the current page is loaded inside an iframe (FyraX-Web /
 * FyraXCode Studio / FyraX-Desktop) or a FyraX-Mobile WebView host (`window.FyraMobileBridge`).
 */
export function isEmbeddedInFyraBox(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.self !== window.top) return true;
  } catch {
    // Cross-origin frame access throws SecurityError, which proves embedded state.
    return true;
  }
  try {
    const winRecord = window as unknown as Record<string, unknown>;
    if (winRecord.FyraMobileBridge && typeof winRecord.FyraMobileBridge === "object") {
      return true;
    }
    const params = new URLSearchParams(window.location.search);
    const embedVal = (params.get("embed") || params.get("embedded") || "").trim().toLowerCase();
    return (
      embedVal === "fyrabox" ||
      embedVal === "fyrax-web" ||
      embedVal === "fyrax-desktop" ||
      embedVal === "1" ||
      embedVal === "true"
    );
  } catch {
    return false;
  }
}

function isUnsupportedActionAck(code: unknown, error: unknown): boolean {
  const c = typeof code === "string" ? code.trim().toLowerCase() : "";
  const e = typeof error === "string" ? error.trim().toLowerCase() : "";
  return (
    c === "unsupported_action" ||
    c.startsWith("unsupported_action:") ||
    c === "not_implemented" ||
    e === "unsupported_action" ||
    e.startsWith("unsupported_action:")
  );
}

function extractLegacyTicket(data: Record<string, unknown>): string {
  if (typeof data.ticket === "string" && data.ticket.trim()) {
    return data.ticket.trim();
  }
  if (data.result && typeof data.result === "object" && !Array.isArray(data.result)) {
    const resTicket = (data.result as Record<string, unknown>).ticket;
    if (typeof resTicket === "string" && resTicket.trim()) return resTicket.trim();
  }
  if (data.payload && typeof data.payload === "object" && !Array.isArray(data.payload)) {
    const payloadTicket = (data.payload as Record<string, unknown>).ticket;
    if (typeof payloadTicket === "string" && payloadTicket.trim()) return payloadTicket.trim();
  }
  return "";
}

/**
 * Connects an embedded web application to any Fyra host shell (`FyraX-Web`,
 * `FyraXCode Studio`, `FyraX-Desktop`, `FyraX-Mobile`) over unified `fyra.mfe.v1`.
 */
export function createFyraEmbedBridge(options: FyraEmbedBridgeOptions): FyraEmbedBridgeHandle {
  const normalizedOrigins = Array.from(
    new Set(
      (options.allowedHostOrigins || [])
        .map(normalizeOrigin)
        .filter((o): o is string => Boolean(o))
    )
  );
  if (normalizedOrigins.length === 0) {
    throw new Error(
      "createFyraEmbedBridge requires at least one valid http(s) or dsh-app://app origin in allowedHostOrigins (wildcard '*' is forbidden)."
    );
  }
  const allowedSet = new Set(normalizedOrigins);
  const embedded = isEmbeddedInFyraBox();
  const instanceId = `mfe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const defaultActionTimeoutMs =
    typeof options.actionTimeoutMs === "number" && options.actionTimeoutMs >= 100
      ? Math.min(30_000, Math.round(options.actionTimeoutMs))
      : 8_000;

  let connected = false;
  let destroyed = false;
  let activeHostOrigin: string | null = null;
  let latestContext: FyraEmbedInitContext | null = null;
  let lastHandledTicket: string | null = null;
  let lastNotifiedLocale: string | null = null;
  let lastNotifiedThemeTokens: FyraMfeThemeTokensChangePayload | null = null;
  let requestSeq = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let navigateHandler: FyraMfeNavigateHandler | null =
    typeof options.onNavigate === "function" ? options.onNavigate : null;

  const pendingActions = new Map<
    string,
    {
      resolve: (value: Record<string, unknown>) => void;
      reject: (reason: Error) => void;
      timer: ReturnType<typeof setTimeout>;
      action: string;
      cleanup?: () => void;
      onUnsupportedAction?: () => boolean;
    }
  >();
  const pendingLegacyTickets = new Map<
    string,
    {
      requestId: string;
      resolve: (value: Record<string, unknown>) => void;
      reject: (reason: Error) => void;
      cleanup: () => void;
    }
  >();
  const topicListeners = new Map<string, Set<(payload: unknown, topic: string) => void>>();
  const sessionLogoutListeners = new Set<(payload: unknown, hostOrigin: string) => void>();

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const addAllowedOrigins = (extraOrigins: readonly string[]): void => {
    if (!Array.isArray(extraOrigins)) return;
    for (const raw of extraOrigins) {
      if (typeof raw !== "string") continue;
      const normalized = normalizeOrigin(raw);
      if (!normalized || allowedSet.has(normalized)) continue;
      allowedSet.add(normalized);
      normalizedOrigins.push(normalized);
    }
  };

  const resolvePostTarget = (): { targetWindow: Window; origins: string[] } | null => {
    if (typeof window === "undefined") return null;
    if (window.parent && window.parent !== window) {
      return {
        targetWindow: window.parent,
        origins: activeHostOrigin ? [activeHostOrigin] : normalizedOrigins,
      };
    }
    // Top-level FyraX-Mobile WebView host responder runs in the same window.
    const selfOrigin = normalizeOrigin(window.location?.origin || "");
    const hasMobileBridge = Boolean(
      (window as unknown as Record<string, unknown>).FyraMobileBridge
    );
    if (selfOrigin && (allowedSet.has(selfOrigin) || hasMobileBridge)) {
      return { targetWindow: window, origins: [selfOrigin] };
    }
    return null;
  };

  const postRawToHost = (message: Record<string, unknown>): boolean => {
    if (destroyed) return false;
    const resolved = resolvePostTarget();
    if (!resolved) return false;
    let delivered = false;
    for (const origin of resolved.origins) {
      const safeOrigin = normalizeOrigin(origin);
      if (!safeOrigin) continue;
      try {
        resolved.targetWindow.postMessage(message, safeOrigin);
        delivered = true;
      } catch {
        // Ignore cross-origin mismatch when multiple allowed host origins are configured
      }
    }
    return delivered;
  };

  const postToHost = (message: Record<string, unknown>): boolean =>
    postRawToHost({ protocol: FYRA_MFE_PROTOCOL, instanceId, ...message });

  const emitLocaleIfChanged = (explicitLocale: string | undefined, origin: string) => {
    if (!explicitLocale || explicitLocale === lastNotifiedLocale) return;
    lastNotifiedLocale = explicitLocale;
    options.onLocaleChange?.(explicitLocale, origin);
  };

  const emitThemeTokensIfChanged = (
    payload: FyraMfeThemeTokensChangePayload,
    hasThemeVisualUpdate: boolean,
    origin: string
  ) => {
    if (!hasThemeVisualUpdate) return;
    if (themeTokensPayloadEqual(lastNotifiedThemeTokens, payload)) return;
    const snapshot: FyraMfeThemeTokensChangePayload = {
      ...(payload.theme ? { theme: payload.theme } : {}),
      ...(payload.paletteId ? { paletteId: payload.paletteId } : {}),
      ...(payload.accentColor ? { accentColor: payload.accentColor } : {}),
      ...(payload.themeTokens ? { themeTokens: { ...payload.themeTokens } } : {}),
    };
    lastNotifiedThemeTokens = snapshot;
    options.onThemeTokensChange?.(
      {
        ...snapshot,
        ...(snapshot.themeTokens ? { themeTokens: { ...snapshot.themeTokens } } : {}),
      },
      origin
    );
  };

  const handleContextMessage = (rawPayload: Record<string, unknown>, origin: string) => {
    const prev = latestContext;
    const prevTheme = prev?.theme;
    const parsed = parseContextFields(rawPayload);
    const explicitTheme: FyraMfeTheme | undefined =
      rawPayload.theme === "dark" || rawPayload.theme === "light" ? rawPayload.theme : undefined;
    const explicitPaletteId = readSafePaletteId(rawPayload.paletteId);
    const explicitAccent =
      typeof rawPayload.accentColor === "string" &&
      SAFE_HEX_COLOR_RE.test(rawPayload.accentColor.trim())
        ? rawPayload.accentColor.trim()
        : undefined;
    const explicitTokens = readSafeThemeTokens(rawPayload.themeTokens);
    const explicitLocale =
      typeof rawPayload.locale === "string" && rawPayload.locale.trim()
        ? rawPayload.locale.trim()
        : undefined;
    const paletteChanged = Boolean(
      explicitPaletteId && prev?.paletteId && explicitPaletteId !== prev.paletteId
    );
    const nextTheme: FyraMfeTheme = explicitTheme ?? prev?.theme ?? parsed.theme;
    const nextPaletteId = explicitPaletteId ?? prev?.paletteId;
    const nextAccent = explicitAccent ?? (paletteChanged ? undefined : prev?.accentColor);
    let nextTokens: Record<string, string> | undefined = explicitTokens
      ? paletteChanged
        ? { ...explicitTokens }
        : { ...(prev?.themeTokens || {}), ...explicitTokens }
      : paletteChanged
        ? undefined
        : prev?.themeTokens
          ? { ...prev.themeTokens }
          : undefined;
    if (
      nextTokens &&
      explicitAccent &&
      (!explicitTokens || !explicitTokens["--fyra-accent"]) &&
      nextTokens["--fyra-accent"]
    ) {
      nextTokens = { ...nextTokens, "--fyra-accent": explicitAccent };
    }
    const nextLocale = explicitLocale ?? prev?.locale ?? parsed.locale;
    const nextHostChrome =
      typeof parsed.hostChrome === "boolean" ? parsed.hostChrome : prev?.hostChrome;
    const nextHostCapabilities = parsed.hostCapabilities ?? prev?.hostCapabilities;

    const merged: FyraEmbedInitContext = prev
      ? {
          ticket: parsed.ticket || prev.ticket,
          clientId: parsed.clientId || prev.clientId,
          moduleKey: parsed.moduleKey || prev.moduleKey,
          ...(parsed.appKey || prev.appKey ? { appKey: parsed.appKey || prev.appKey } : {}),
          tenantId: parsed.tenantId || prev.tenantId,
          tenantCode: parsed.tenantCode || prev.tenantCode,
          workspaceId: parsed.workspaceId || prev.workspaceId,
          ...(parsed.projectKey || prev.projectKey ? { projectKey: parsed.projectKey || prev.projectKey } : {}),
          ...(parsed.userName || prev.userName ? { userName: parsed.userName || prev.userName } : {}),
          theme: nextTheme,
          ...(nextPaletteId ? { paletteId: nextPaletteId } : {}),
          ...(nextAccent ? { accentColor: nextAccent } : {}),
          ...(nextTokens ? { themeTokens: nextTokens } : {}),
          locale: nextLocale,
          verifyEndpoint: parsed.verifyEndpoint || prev.verifyEndpoint,
          ...(parsed.platform || prev.platform ? { platform: parsed.platform || prev.platform } : {}),
          ...(parsed.surface || prev.surface ? { surface: parsed.surface || prev.surface } : {}),
          ...(parsed.mobileMode || prev.mobileMode
            ? { mobileMode: parsed.mobileMode || prev.mobileMode }
            : {}),
          ...(typeof nextHostChrome === "boolean" ? { hostChrome: nextHostChrome } : {}),
          ...(nextHostCapabilities ? { hostCapabilities: nextHostCapabilities } : {}),
        }
      : {
          ...parsed,
          theme: nextTheme,
          ...(nextPaletteId ? { paletteId: nextPaletteId } : {}),
          ...(nextAccent ? { accentColor: nextAccent } : {}),
          ...(nextTokens ? { themeTokens: nextTokens } : {}),
          locale: nextLocale,
          ...(typeof nextHostChrome === "boolean" ? { hostChrome: nextHostChrome } : {}),
          ...(nextHostCapabilities ? { hostCapabilities: nextHostCapabilities } : {}),
        };
    activeHostOrigin = origin;
    latestContext = merged;
    if (
      merged.ticket ||
      parsed.workspaceId ||
      parsed.tenantId ||
      parsed.clientId ||
      parsed.platform ||
      parsed.verifyEndpoint ||
      parsed.hostCapabilities
    ) {
      connected = true;
      clearTimer();
    }
    if (merged.ticket && merged.ticket !== lastHandledTicket) {
      lastHandledTicket = merged.ticket;
      connected = true;
      clearTimer();
      void options.onInitContext?.(merged, origin);
    }
    if (options.onContext) {
      void options.onContext({ ...merged, ticket: parsed.ticket }, origin);
    }
    if (options.onThemeChange && explicitTheme && prevTheme !== merged.theme) {
      options.onThemeChange(merged.theme, origin, merged.accentColor);
    }
    emitLocaleIfChanged(explicitLocale, origin);
    emitThemeTokensIfChanged(
      {
        theme: merged.theme,
        ...(merged.paletteId ? { paletteId: merged.paletteId } : {}),
        ...(merged.accentColor ? { accentColor: merged.accentColor } : {}),
        ...(merged.themeTokens ? { themeTokens: merged.themeTokens } : {}),
      },
      Boolean(explicitTheme || explicitPaletteId || explicitAccent || explicitTokens),
      origin
    );
  };

  const handleMessage = (event: MessageEvent) => {
    if (destroyed || typeof window === "undefined") return;
    const isEmbeddedIframe = Boolean(window.parent && window.parent !== window);
    const hasMobileBridge = Boolean(
      (window as unknown as Record<string, unknown>).FyraMobileBridge
    );
    // Strictly authenticate message source:
    // - Inside an iframe: MUST originate from window.parent (blocks sibling iframes / popups)
    // - Top-level native mobile WebView: ONLY allow event.source === window when FyraMobileBridge is present
    const sourceAllowed = isEmbeddedIframe
      ? event.source === window.parent
      : hasMobileBridge && event.source === window;
    if (!sourceAllowed) return;

    const normalizedEventOrigin = normalizeOrigin(event.origin || "");
    const originAllowed =
      (normalizedEventOrigin !== null && allowedSet.has(normalizedEventOrigin)) ||
      (!isEmbeddedIframe &&
        hasMobileBridge &&
        event.origin === window.location?.origin);
    if (!originAllowed) return;
    const canonicalOrigin = normalizedEventOrigin ?? event.origin;

    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return;

    // 0. Legacy fallback reply: fyrax:embed-ticket (origin + source already strictly verified)
    if (data.type === "fyrax:embed-ticket") {
      if (pendingLegacyTickets.size === 0) return;
      const reqId = typeof data.requestId === "string" ? data.requestId.trim() : "";
      const legacyEntry = reqId
        ? pendingLegacyTickets.get(reqId)
        : pendingLegacyTickets.values().next().value;
      if (!legacyEntry) return;
      activeHostOrigin = canonicalOrigin;
      const ticket = extractLegacyTicket(data);
      const errMsg =
        typeof data.error === "string" && data.error.trim()
          ? data.error.trim()
          : typeof data.reason === "string" && data.reason.trim()
            ? data.reason.trim()
            : "";
      if (data.ok === false || (errMsg && !ticket)) {
        const code =
          typeof data.code === "string" && data.code.trim()
            ? data.code.trim()
            : "legacy_ticket_error";
        legacyEntry.reject(
          createTaggedEmbedError(errMsg || "Host rejected legacy embed ticket request.", code)
        );
        return;
      }
      if (!ticket) {
        legacyEntry.reject(
          createTaggedEmbedError(
            "Host legacy embed ticket reply did not include a ticket.",
            "missing_embed_ticket"
          )
        );
        return;
      }
      if (latestContext) {
        latestContext = { ...latestContext, ticket };
      }
      const nested =
        data.result && typeof data.result === "object" && !Array.isArray(data.result)
          ? (data.result as Record<string, unknown>)
          : data.payload && typeof data.payload === "object" && !Array.isArray(data.payload)
            ? (data.payload as Record<string, unknown>)
            : null;
      const { type: _type, protocol: _protocol, ...rest } = data;
      const resultObj: Record<string, unknown> = {
        ...(nested ? nested : {}),
        ...rest,
        ticket,
        ok: true,
      };
      legacyEntry.resolve(resultObj);
      return;
    }

    if (data.protocol !== FYRA_MFE_PROTOCOL) return;

    // 1. Legacy MFE_INIT_CONTEXT
    if (data.type === "MFE_INIT_CONTEXT" && data.payload && typeof data.payload === "object") {
      handleContextMessage(data.payload as Record<string, unknown>, canonicalOrigin);
      return;
    }

    const unwrapPayload = (raw: Record<string, unknown>): Record<string, unknown> => {
      if (!raw.payload || typeof raw.payload !== "object" || Array.isArray(raw.payload)) {
        return raw;
      }
      const merged: Record<string, unknown> = { ...(raw.payload as Record<string, unknown>) };
      for (const [key, value] of Object.entries(raw)) {
        if (value !== undefined) {
          merged[key] = value;
        }
      }
      return merged;
    };

    // 2. Canonical ADR-011 fyra:mfe:context (defensively unwrap legacy nested payload; top-level takes precedence)
    if (data.type === "fyra:mfe:context") {
      handleContextMessage(unwrapPayload(data), canonicalOrigin);
      return;
    }

    // 3. Legacy MFE_THEME_CHANGE (defensively unwrap nested payload; top-level takes precedence)
    if (data.type === "MFE_THEME_CHANGE") {
      const themeSource = unwrapPayload(data);
      const explicitTheme: FyraMfeTheme | undefined =
        themeSource.theme === "dark" || themeSource.theme === "light"
          ? themeSource.theme
          : undefined;
      const resolvedTheme: FyraMfeTheme | undefined = explicitTheme ?? latestContext?.theme;
      const explicitPaletteId = readSafePaletteId(themeSource.paletteId);
      const explicitAccent =
        typeof themeSource.accentColor === "string" &&
        SAFE_HEX_COLOR_RE.test(themeSource.accentColor.trim())
          ? themeSource.accentColor.trim()
          : undefined;
      const explicitTokens = readSafeThemeTokens(themeSource.themeTokens);
      const explicitLocale =
        typeof themeSource.locale === "string" && themeSource.locale.trim()
          ? themeSource.locale.trim()
          : undefined;
      const { hostCapabilities: explicitCaps, hostChrome: explicitHostChrome } =
        parseHostCapabilities(themeSource.hostCapabilities, themeSource.hostChrome);
      const paletteChanged = Boolean(
        explicitPaletteId &&
          latestContext?.paletteId &&
          explicitPaletteId !== latestContext.paletteId
      );
      const nextPaletteId = explicitPaletteId ?? latestContext?.paletteId;
      const nextAccent = explicitAccent ?? (paletteChanged ? undefined : latestContext?.accentColor);
      let nextTokens: Record<string, string> | undefined = explicitTokens
        ? paletteChanged
          ? { ...explicitTokens }
          : { ...(latestContext?.themeTokens || {}), ...explicitTokens }
        : paletteChanged
          ? undefined
          : latestContext?.themeTokens
            ? { ...latestContext.themeTokens }
            : undefined;
      if (
        nextTokens &&
        explicitAccent &&
        (!explicitTokens || !explicitTokens["--fyra-accent"]) &&
        nextTokens["--fyra-accent"]
      ) {
        nextTokens = { ...nextTokens, "--fyra-accent": explicitAccent };
      }

      activeHostOrigin = canonicalOrigin;
      if (latestContext) {
        const updated: FyraEmbedInitContext = {
          ...latestContext,
          theme: resolvedTheme ?? latestContext.theme,
          locale: explicitLocale ?? latestContext.locale,
        };
        if (nextPaletteId) updated.paletteId = nextPaletteId;
        else delete updated.paletteId;
        if (nextAccent) updated.accentColor = nextAccent;
        else delete updated.accentColor;
        if (nextTokens) updated.themeTokens = nextTokens;
        else delete updated.themeTokens;
        if (typeof explicitHostChrome === "boolean") updated.hostChrome = explicitHostChrome;
        if (explicitCaps) updated.hostCapabilities = explicitCaps;
        latestContext = updated;
      }
      if (resolvedTheme && (explicitTheme || explicitAccent)) {
        options.onThemeChange?.(resolvedTheme, canonicalOrigin, explicitAccent);
      }
      emitLocaleIfChanged(explicitLocale, canonicalOrigin);
      emitThemeTokensIfChanged(
        {
          ...(resolvedTheme ? { theme: resolvedTheme } : {}),
          ...(nextPaletteId ? { paletteId: nextPaletteId } : {}),
          ...(nextAccent ? { accentColor: nextAccent } : {}),
          ...(nextTokens ? { themeTokens: nextTokens } : {}),
        },
        Boolean(explicitTheme || explicitPaletteId || explicitAccent || explicitTokens),
        canonicalOrigin
      );
      return;
    }

    // 4. Canonical RPC ack (fyra:mfe:ack)
    if (data.type === "fyra:mfe:ack" && typeof data.requestId === "string") {
      activeHostOrigin = canonicalOrigin;
      const entry = pendingActions.get(data.requestId);
      if (!entry) return;
      if (data.ok === false) {
        if (entry.onUnsupportedAction && isUnsupportedActionAck(data.code, data.error)) {
          pendingActions.delete(data.requestId);
          if (entry.onUnsupportedAction()) {
            return;
          }
        }
        pendingActions.delete(data.requestId);
        clearTimeout(entry.timer);
        const errMsg =
          typeof data.error === "string" && data.error.trim()
            ? data.error.trim()
            : "Host rejected MFE action";
        const err = new Error(errMsg) as Error & { code?: string };
        if (typeof data.code === "string" && data.code.trim()) {
          err.code = data.code.trim();
        }
        entry.reject(err);
        return;
      }
      pendingActions.delete(data.requestId);
      clearTimeout(entry.timer);
      const resultObj =
        data.result && typeof data.result === "object" && !Array.isArray(data.result)
          ? ({ ...(data.result as Record<string, unknown>), ok: true } as Record<string, unknown>)
          : ({ ok: true } as Record<string, unknown>);
      if (
        entry.action === "refresh-ticket" &&
        typeof resultObj.ticket === "string" &&
        resultObj.ticket.trim() &&
        latestContext
      ) {
        latestContext = { ...latestContext, ticket: resultObj.ticket.trim() };
      }
      entry.resolve(resultObj);
      return;
    }

    // 5. Host -> Guest SPA navigate (fyra:mfe:navigate)
    if (data.type === "fyra:mfe:navigate" && typeof data.requestId === "string") {
      const requestId = data.requestId.trim();
      const route = typeof data.route === "string" ? data.route.trim() : "";
      if (!requestId) return;
      activeHostOrigin = canonicalOrigin;

      const replyAck = (ack: Omit<FyraMfeAckPayload, "requestId">) => {
        if (destroyed) return;
        const resolved = resolvePostTarget();
        if (!resolved) return;
        try {
          resolved.targetWindow.postMessage(
            {
              protocol: FYRA_MFE_PROTOCOL,
              type: "fyra:mfe:ack",
              instanceId,
              requestId,
              ok: ack.ok,
              ...(ack.result ? { result: ack.result } : {}),
              ...(ack.code ? { code: ack.code } : {}),
              ...(ack.error ? { error: ack.error } : {}),
            },
            canonicalOrigin
          );
        } catch {
          // Ignore postMessage failure if parent closed
        }
      };

      if (!route) {
        replyAck({ ok: false, code: "invalid_route", error: "fyra:mfe:navigate requires a non-empty route." });
        return;
      }
      if (!navigateHandler) {
        replyAck({
          ok: false,
          code: "not_supported",
          error: "Guest application has not registered an onNavigate handler.",
        });
        return;
      }

      const payload: FyraMfeNavigatePayload = {
        requestId,
        route,
        ...(typeof data.moduleKey === "string" && data.moduleKey.trim()
          ? { moduleKey: data.moduleKey.trim() }
          : {}),
        ...(data.query && typeof data.query === "object" && !Array.isArray(data.query)
          ? { query: data.query as Record<string, unknown> }
          : {}),
        ...(typeof data.replace === "boolean" ? { replace: data.replace } : {}),
      };

      const handlerRef = navigateHandler;
      void Promise.resolve()
        .then(() => handlerRef(payload, canonicalOrigin))
        .then((res) => {
          if (res === false) {
            replyAck({ ok: false, code: "navigation_declined", error: "Guest declined navigation." });
            return;
          }
          const resultObj =
            res && typeof res === "object" && !Array.isArray(res)
              ? (res as Record<string, unknown>)
              : { route: payload.route, navigated: true };
          replyAck({ ok: true, result: resultObj });
        })
        .catch((err: unknown) => {
          replyAck({
            ok: false,
            code: "navigation_failed",
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return;
    }

    // 6. Cross-app event bus (fyra:mfe:event) — supports both canonical `topic` and `event` alias (e.g. `session.logout`)
    if (data.type === "fyra:mfe:event") {
      const topic =
        typeof data.topic === "string" && data.topic.trim()
          ? data.topic.trim()
          : typeof data.event === "string" && data.event.trim()
            ? data.event.trim()
            : "";
      if (!topic || !SAFE_TOPIC_RE.test(topic)) return;
      activeHostOrigin = canonicalOrigin;
      if (topic === "session.logout") {
        if (latestContext && latestContext.ticket) {
          latestContext = { ...latestContext, ticket: "" };
        }
        try {
          options.onSessionLogout?.(data.payload, canonicalOrigin);
        } catch {
          // Isolate observer errors
        }
        for (const fn of [...sessionLogoutListeners]) {
          try {
            fn(data.payload, canonicalOrigin);
          } catch {
            // Isolate subscriber errors
          }
        }
      }
      for (const bucketKey of [topic, "*"]) {
        const listeners = topicListeners.get(bucketKey);
        if (!listeners) continue;
        for (const fn of listeners) {
          try {
            fn(data.payload, topic);
          } catch {
            // Isolate subscriber errors
          }
        }
      }
    }
  };

  const buildCapabilitiesList = (extra?: string[]): string[] => {
    const set = new Set<string>(extra || options.capabilities || []);
    if (navigateHandler) {
      set.add("spa-navigate");
    }
    return Array.from(set).slice(0, 32);
  };

  const sendReady = (meta?: { title?: string; height?: number; capabilities?: string[] }) => {
    if (destroyed) return;
    const caps = buildCapabilitiesList(meta?.capabilities);
    // Send canonical ADR-011 fyra:mfe:ready + legacy MFE_READY for dual-host compatibility
    postToHost({
      type: "fyra:mfe:ready",
      ...(meta?.title ? { title: meta.title.slice(0, 120) } : {}),
      ...(typeof meta?.height === "number" && Number.isFinite(meta.height)
        ? { height: Math.max(1, Math.min(4000, Math.round(meta.height))) }
        : {}),
      capabilities: caps,
    });
    if (typeof window !== "undefined" && window.parent && window.parent !== window) {
      const targets = activeHostOrigin ? [activeHostOrigin] : normalizedOrigins;
      for (const origin of targets) {
        try {
          window.parent.postMessage({ protocol: FYRA_MFE_PROTOCOL, type: "MFE_READY" }, origin);
        } catch {
          // Ignore origin mismatch
        }
      }
    }
  };

  const onNavigate = (handler: FyraMfeNavigateHandler): (() => void) => {
    navigateHandler = handler;
    if (embedded && !destroyed) {
      postToHost({
        type: "fyra:mfe:ready",
        capabilities: buildCapabilitiesList(),
      });
    }
    return () => {
      if (navigateHandler === handler) {
        navigateHandler = null;
      }
    };
  };

  const reportResize = (height: number): boolean => {
    if (!Number.isFinite(height) || height <= 0) return false;
    return postToHost({
      type: "fyra:mfe:resize",
      height: Math.max(1, Math.min(4000, Math.round(height))),
    });
  };

  const invokeAction = (
    action: string,
    payload: Record<string, unknown> = {},
    actionOptions?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<Record<string, unknown>> => {
    if (destroyed) {
      return Promise.reject(
        createTaggedEmbedError("Fyra embed bridge has been destroyed.", "bridge_destroyed")
      );
    }
    const signal = actionOptions?.signal;
    if (signal?.aborted) {
      return Promise.reject(
        createTaggedEmbedError(`Host action "${action}" aborted.`, "aborted")
      );
    }
    requestSeq += 1;
    const requestId = `req-${instanceId}-${requestSeq}`;
    const timeoutMs =
      typeof actionOptions?.timeoutMs === "number" && actionOptions.timeoutMs >= 50
        ? Math.min(30_000, Math.round(actionOptions.timeoutMs))
        : defaultActionTimeoutMs;

    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(actionTimer);
        pendingActions.delete(requestId);
        if (signal) {
          signal.removeEventListener("abort", onAbort);
        }
      };
      const finishResolve = (value: Record<string, unknown>) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };
      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const onAbort = () => {
        finishReject(createTaggedEmbedError(`Host action "${action}" aborted.`, "aborted"));
      };
      const actionTimer = setTimeout(() => {
        finishReject(
          createTaggedEmbedError(
            `Host action "${action}" timed out after ${timeoutMs}ms.`,
            "timeout"
          )
        );
      }, timeoutMs);

      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }
      pendingActions.set(requestId, {
        resolve: finishResolve,
        reject: finishReject,
        timer: actionTimer,
        action,
        cleanup,
      });
      const sent = postToHost({
        type: "fyra:mfe:action",
        requestId,
        action,
        payload,
      });
      if (!sent) {
        finishReject(
          createTaggedEmbedError(`Failed to dispatch host action "${action}".`, "dispatch_failed")
        );
      }
    });
  };

  const requestRefreshTicket = (
    reqOptions?: FyraRefreshTicketOptions
  ): Promise<Record<string, unknown>> => {
    if (destroyed) {
      return Promise.reject(
        createTaggedEmbedError("Fyra embed bridge has been destroyed.", "bridge_destroyed")
      );
    }
    const signal = reqOptions?.signal;
    if (signal?.aborted) {
      return Promise.reject(createTaggedEmbedError("Refresh ticket request aborted.", "aborted"));
    }

    requestSeq += 1;
    const requestId = `req-${instanceId}-${requestSeq}`;
    const timeoutMs =
      typeof reqOptions?.timeoutMs === "number" && reqOptions.timeoutMs >= 50
        ? Math.min(30_000, Math.round(reqOptions.timeoutMs))
        : defaultActionTimeoutMs;
    const defaultFallbackDelayMs = Math.min(1_500, Math.max(50, Math.floor(timeoutMs / 2)));
    const legacyFallbackDelayMs =
      typeof reqOptions?.legacyFallbackDelayMs === "number" &&
      Number.isFinite(reqOptions.legacyFallbackDelayMs) &&
      reqOptions.legacyFallbackDelayMs >= 0
        ? Math.min(timeoutMs, Math.round(reqOptions.legacyFallbackDelayMs))
        : defaultFallbackDelayMs;

    const workspaceId =
      typeof reqOptions?.workspaceId === "string" && reqOptions.workspaceId.trim()
        ? reqOptions.workspaceId.trim()
        : undefined;
    const appId =
      typeof reqOptions?.appId === "string" && reqOptions.appId.trim()
        ? reqOptions.appId.trim()
        : undefined;

    const payload: Record<string, unknown> = {
      ...(workspaceId ? { workspaceId } : {}),
      ...(appId ? { appId } : {}),
    };

    return new Promise((resolve, reject) => {
      let settled = false;
      let legacyDispatched = false;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

      const clearFallbackTimer = () => {
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      };

      const cleanup = () => {
        clearTimeout(actionTimer);
        clearFallbackTimer();
        pendingActions.delete(requestId);
        pendingLegacyTickets.delete(requestId);
        if (signal) {
          signal.removeEventListener("abort", onAbort);
        }
      };

      const finishResolve = (value: Record<string, unknown>) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        finishReject(createTaggedEmbedError("Refresh ticket request aborted.", "aborted"));
      };

      const dispatchLegacyFallback = (): boolean => {
        if (settled || destroyed || legacyDispatched) return false;
        legacyDispatched = true;
        clearFallbackTimer();
        pendingLegacyTickets.set(requestId, {
          requestId,
          resolve: finishResolve,
          reject: finishReject,
          cleanup,
        });
        const legacySent = postRawToHost({
          type: "fyrax:request-embed-ticket",
          requestId,
          ...(appId ? { appId } : {}),
          ...(workspaceId ? { workspaceId } : {}),
        });
        if (!legacySent) {
          finishReject(
            createTaggedEmbedError(
              'Failed to dispatch legacy "fyrax:request-embed-ticket" request.',
              "dispatch_failed"
            )
          );
          return false;
        }
        return true;
      };

      const actionTimer = setTimeout(() => {
        finishReject(
          createTaggedEmbedError(
            `Host action "refresh-ticket" timed out after ${timeoutMs}ms.`,
            "timeout"
          )
        );
      }, timeoutMs);

      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }

      pendingActions.set(requestId, {
        resolve: finishResolve,
        reject: finishReject,
        timer: actionTimer,
        action: "refresh-ticket",
        cleanup,
        onUnsupportedAction: () => {
          if (legacyDispatched) return false;
          return dispatchLegacyFallback();
        },
      });

      const sent = postToHost({
        type: "fyra:mfe:action",
        requestId,
        action: "refresh-ticket",
        payload,
      });
      if (!sent) {
        finishReject(
          createTaggedEmbedError(
            'Failed to dispatch host action "refresh-ticket".',
            "dispatch_failed"
          )
        );
        return;
      }

      if (legacyFallbackDelayMs < timeoutMs) {
        fallbackTimer = setTimeout(() => {
          fallbackTimer = null;
          dispatchLegacyFallback();
        }, legacyFallbackDelayMs);
      }
    });
  };

  const emitEmbedError = (code: string, reason?: string): boolean => {
    if (destroyed || typeof window === "undefined") return false;
    const cleanCode = typeof code === "string" ? code.trim() : "";
    if (!cleanCode) return false;
    // Fail-safe suppression: never emit ignorable abort/cancel/teardown codes to parent.
    if (isIgnorableEmbedAbortError(cleanCode)) return false;
    // Strict origin locking: requires verified trustedParentOrigin, never "*".
    if (!activeHostOrigin) return false;
    const targetOrigin = normalizeOrigin(activeHostOrigin);
    if (!targetOrigin) return false;

    const isEmbeddedIframe = Boolean(window.parent && window.parent !== window);
    const hasMobileBridge = Boolean(
      (window as unknown as Record<string, unknown>).FyraMobileBridge
    );
    let targetWindow: Window | null = null;
    if (isEmbeddedIframe && allowedSet.has(targetOrigin)) {
      targetWindow = window.parent;
    } else if (
      !isEmbeddedIframe &&
      hasMobileBridge &&
      (allowedSet.has(targetOrigin) || normalizeOrigin(window.location?.origin || "") === targetOrigin)
    ) {
      targetWindow = window;
    }
    if (!targetWindow) return false;

    const cleanReason =
      typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : undefined;
    try {
      targetWindow.postMessage(
        {
          protocol: FYRA_MFE_PROTOCOL,
          type: "fyrax:embed-error",
          instanceId,
          code: cleanCode.slice(0, 128),
          ...(cleanReason ? { reason: cleanReason } : {}),
        },
        targetOrigin
      );
      return true;
    } catch {
      return false;
    }
  };

  const emitEvent = (topic: string, payload?: unknown): boolean => {
    const clean = topic.trim();
    if (!SAFE_TOPIC_RE.test(clean)) return false;
    return postToHost({
      type: "fyra:mfe:event",
      topic: clean,
      payload: payload ?? null,
      timestamp: new Date().toISOString(),
    });
  };

  const onEvent = (
    topic: string,
    listener: (payload: unknown, topic: string) => void
  ): (() => void) => {
    const clean = topic.trim();
    if (clean !== "*" && !SAFE_TOPIC_RE.test(clean)) {
      return () => {};
    }
    let bucket = topicListeners.get(clean);
    if (!bucket) {
      bucket = new Set();
      topicListeners.set(clean, bucket);
    }
    bucket.add(listener);
    return () => {
      bucket?.delete(listener);
      if (bucket && bucket.size === 0) {
        topicListeners.delete(clean);
      }
    };
  };

  const onSessionLogout = (
    listener: (payload: unknown, hostOrigin: string) => void
  ): (() => void) => {
    if (destroyed) return () => {};
    sessionLogoutListeners.add(listener);
    return () => {
      sessionLogoutListeners.delete(listener);
    };
  };

  if (typeof window !== "undefined") {
    window.addEventListener("message", handleMessage);
    const timeoutMs = options.timeoutMs ?? 10_000;
    if (embedded && timeoutMs > 0 && options.onTimeout) {
      timer = setTimeout(() => {
        if (!connected && !destroyed) {
          options.onTimeout?.();
        }
      }, timeoutMs);
    }
    if (embedded && options.autoReady !== false) {
      sendReady();
    }
  }

  return {
    sendReady,
    addAllowedOrigins,
    onNavigate,
    reportResize,
    getContext: () => (latestContext ? { ...latestContext } : null),
    hasHostCapability: (capability: string) => {
      if (capability === "hostChrome" || capability === "host-chrome") {
        if (typeof latestContext?.hostChrome === "boolean") {
          return latestContext.hostChrome;
        }
      }
      return Boolean(latestContext?.hostCapabilities?.includes(capability));
    },
    invokeAction,
    notify: ({ type = "info", message }) =>
      invokeAction("notify", { type, message: String(message || "").trim().slice(0, 300) }),
    navigate: ({ target = "", appKey = "", pageKey = "", query }) =>
      invokeAction("navigate", { target, appKey, pageKey, ...(query ? { query } : {}) }),
    setTitle: (title: string) =>
      invokeAction("set-title", { title: String(title || "").trim().slice(0, 120) }),
    setBreadcrumb: (items) =>
      invokeAction("set-breadcrumb", {
        items: items.slice(0, 8).map((item) =>
          typeof item === "string"
            ? { label: item.trim().slice(0, 60) }
            : { label: item.label.trim().slice(0, 60), target: item.target?.trim().slice(0, 120) || "" }
        ),
      }),
    setDirty: (dirty: boolean, reason = "") =>
      invokeAction("set-dirty", { dirty: Boolean(dirty), reason: reason.trim().slice(0, 160) }),
    requestRefreshTicket,
    emitEmbedError,
    emitEvent,
    onEvent,
    onSessionLogout,
    destroy() {
      destroyed = true;
      clearTimer();
      for (const entry of [...pendingActions.values()]) {
        entry.cleanup?.();
        clearTimeout(entry.timer);
        entry.reject(
          createTaggedEmbedError("Fyra embed bridge destroyed before host ack.", "bridge_destroyed")
        );
      }
      pendingActions.clear();
      for (const legacyEntry of [...pendingLegacyTickets.values()]) {
        legacyEntry.cleanup();
        legacyEntry.reject(
          createTaggedEmbedError("Fyra embed bridge destroyed before host ack.", "bridge_destroyed")
        );
      }
      pendingLegacyTickets.clear();
      topicListeners.clear();
      sessionLogoutListeners.clear();
      navigateHandler = null;
      if (typeof window !== "undefined") {
        window.removeEventListener("message", handleMessage);
      }
    },
    get isEmbedded() {
      return embedded;
    },
    get trustedParentOrigin() {
      return activeHostOrigin;
    },
  };
}

export interface FyraHostIframeLike {
  readonly contentWindow: Window | null;
}

export interface FyraHostReadyPayload {
  readonly instanceId?: string;
  readonly title?: string;
  readonly height?: number;
  readonly capabilities: readonly string[];
  readonly legacy: boolean;
}

export interface FyraHostActionMeta {
  readonly requestId: string;
  readonly instanceId?: string;
  readonly guestOrigin: string;
}

export interface FyraHostNavigateTarget {
  readonly route: string;
  readonly moduleKey?: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly replace?: boolean;
}

export type FyraHostContextPayload = Omit<Partial<FyraEmbedInitContext>, "hostCapabilities"> & {
  readonly theme: FyraMfeTheme;
  readonly hostCapabilities?: FyraHostCapabilitiesInput;
};

export interface FyraHostBridgeOptions {
  /** Target guest iframe element (or getter returning its contentWindow). */
  iframe: FyraHostIframeLike | (() => Window | null);
  /**
   * Explicit allowlist of trusted guest http(s) or `dsh-app://app` origins.
   * Wildcard "*" is strictly rejected to prevent cross-origin token/context leakage.
   */
  allowedGuestOrigins: string[];
  /** Invoked when guest sends `fyra:mfe:ready` or legacy `MFE_READY`. */
  onReady?: (payload: FyraHostReadyPayload, guestOrigin: string) => void;
  /** Invoked when guest reports auto-height via `fyra:mfe:resize`. */
  onResize?: (height: number, guestOrigin: string) => void;
  /** Invoked when guest sends `fyra:mfe:action`; returned object is sent back in `fyra:mfe:ack`. */
  onAction?: (
    action: string,
    payload: Record<string, unknown>,
    meta: FyraHostActionMeta
  ) => Record<string, unknown> | void | Promise<Record<string, unknown> | void>;
  /** Invoked when guest publishes `fyra:mfe:event`. */
  onEvent?: (topic: string, payload: unknown, guestOrigin: string) => void;
  /** Default timeout in milliseconds for `navigate()` acks (default 3000ms). */
  defaultNavigateTimeoutMs?: number;
}

export interface FyraHostBridgeHandle {
  /** Sends canonical `fyra:mfe:context` (and optionally legacy `MFE_INIT_CONTEXT`) to the guest iframe. */
  sendContext: (
    ctx: FyraHostContextPayload,
    options?: { includeLegacyAlias?: boolean }
  ) => boolean;
  /** Sends theme/token update (`fyra:mfe:context` + legacy `MFE_THEME_CHANGE`) to the guest iframe. */
  sendTheme: (
    theme: FyraMfeTheme,
    options?: {
      paletteId?: string;
      accentColor?: string;
      themeTokens?: Readonly<Record<string, string>>;
    }
  ) => boolean;
  /** Dispatches `fyra:mfe:navigate` and awaits the guest's `fyra:mfe:ack` (or timeout/error ack). */
  navigate: (
    target: FyraHostNavigateTarget,
    options?: { timeoutMs?: number }
  ) => Promise<FyraMfeAckPayload>;
  /** Publishes a cross-app `fyra:mfe:event` to the guest iframe. */
  emitEvent: (topic: string, payload?: unknown) => boolean;
  /** Checks whether the guest advertised a capability (e.g. `"spa-navigate"`). */
  hasGuestCapability: (capability: string) => boolean;
  /** Returns the latest guest capability list announced via `fyra:mfe:ready`. */
  getGuestCapabilities: () => readonly string[];
  /** Detaches event listeners and cancels pending navigation timers cleanly. */
  destroy: () => void;
}

/**
 * Host-shell counterpart of `createFyraEmbedBridge` for `FyraX-Web`, `FyraXCode Studio`,
 * or any container shell mounting `fyra.mfe.v1` iframes.
 *
 * Security invariants:
 * - Strictly validates BOTH `event.origin` (against `allowedGuestOrigins`, never `"*"`)
 *   AND `event.source === iframe.contentWindow` on every incoming message.
 * - Never calls `postMessage(..., "*")`.
 */
export function createFyraHostBridge(options: FyraHostBridgeOptions): FyraHostBridgeHandle {
  const normalizedOrigins = Array.from(
    new Set(
      (options.allowedGuestOrigins || [])
        .map(normalizeOrigin)
        .filter((o): o is string => Boolean(o))
    )
  );
  if (normalizedOrigins.length === 0) {
    throw new Error(
      "createFyraHostBridge requires at least one valid http(s) or dsh-app://app origin in allowedGuestOrigins (wildcard '*' is forbidden)."
    );
  }
  const allowedSet = new Set(normalizedOrigins);
  const defaultNavTimeoutMs =
    typeof options.defaultNavigateTimeoutMs === "number" && options.defaultNavigateTimeoutMs >= 50
      ? Math.min(30_000, Math.round(options.defaultNavigateTimeoutMs))
      : 3_000;

  let destroyed = false;
  let activeGuestOrigin: string | null = null;
  let guestCapabilities: string[] = [];
  let navSeq = 0;

  const pendingNavigates = new Map<
    string,
    {
      resolve: (ack: FyraMfeAckPayload) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  const resolveTargetWindow = (): Window | null => {
    if (typeof options.iframe === "function") {
      return options.iframe();
    }
    return options.iframe?.contentWindow ?? null;
  };

  const postToGuest = (message: Record<string, unknown>, explicitOrigin?: string): boolean => {
    if (destroyed) return false;
    const targetWindow = resolveTargetWindow();
    if (!targetWindow) return false;
    const targetOrigins = explicitOrigin
      ? [explicitOrigin]
      : activeGuestOrigin
        ? [activeGuestOrigin]
        : normalizedOrigins;
    let delivered = false;
    for (const origin of targetOrigins) {
      if (!allowedSet.has(origin)) continue;
      try {
        targetWindow.postMessage({ protocol: FYRA_MFE_PROTOCOL, ...message }, origin);
        delivered = true;
      } catch {
        // Ignore cross-origin mismatch before handshake completes
      }
    }
    return delivered;
  };

  const handleMessage = (event: MessageEvent) => {
    if (destroyed) return;
    const normalizedEventOrigin = normalizeOrigin(event.origin || "");
    if (!normalizedEventOrigin || !allowedSet.has(normalizedEventOrigin)) return;
    const targetWindow = resolveTargetWindow();
    if (!targetWindow || event.source !== targetWindow) return;

    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || data.protocol !== FYRA_MFE_PROTOCOL) return;

    // 1. Guest ready handshake
    if (data.type === "fyra:mfe:ready" || data.type === "MFE_READY") {
      activeGuestOrigin = normalizedEventOrigin;
      const legacy = data.type === "MFE_READY";
      const caps = Array.isArray(data.capabilities)
        ? data.capabilities
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .slice(0, 32)
        : guestCapabilities;
      if (!legacy) {
        guestCapabilities = caps;
      }
      options.onReady?.(
        {
          ...(typeof data.instanceId === "string" ? { instanceId: data.instanceId } : {}),
          ...(typeof data.title === "string" ? { title: data.title } : {}),
          ...(typeof data.height === "number" && Number.isFinite(data.height)
            ? { height: Math.max(1, Math.min(4000, Math.round(data.height))) }
            : {}),
          capabilities: [...guestCapabilities],
          legacy,
        },
        normalizedEventOrigin
      );
      return;
    }

    // 2. Auto-height resize
    if (data.type === "fyra:mfe:resize" && typeof data.height === "number" && Number.isFinite(data.height)) {
      activeGuestOrigin = normalizedEventOrigin;
      const clamped = Math.max(1, Math.min(4000, Math.round(data.height)));
      options.onResize?.(clamped, normalizedEventOrigin);
      return;
    }

    // 3. Guest -> Host RPC action
    if (
      data.type === "fyra:mfe:action" &&
      typeof data.requestId === "string" &&
      typeof data.action === "string"
    ) {
      activeGuestOrigin = normalizedEventOrigin;
      const requestId = data.requestId.trim();
      const action = data.action.trim();
      if (!requestId || !action) return;
      const payload =
        data.payload && typeof data.payload === "object" && !Array.isArray(data.payload)
          ? (data.payload as Record<string, unknown>)
          : {};
      if (!options.onAction) {
        postToGuest(
          {
            type: "fyra:mfe:ack",
            requestId,
            ok: false,
            code: "not_implemented",
            error: `Host has not registered a handler for action "${action}".`,
          },
          normalizedEventOrigin
        );
        return;
      }
      const meta: FyraHostActionMeta = {
        requestId,
        ...(typeof data.instanceId === "string" ? { instanceId: data.instanceId } : {}),
        guestOrigin: normalizedEventOrigin,
      };
      void Promise.resolve()
        .then(() => options.onAction!(action, payload, meta))
        .then((res) => {
          postToGuest(
            {
              type: "fyra:mfe:ack",
              requestId,
              ok: true,
              ...(res && typeof res === "object" && !Array.isArray(res) ? { result: res } : {}),
            },
            normalizedEventOrigin
          );
        })
        .catch((err: unknown) => {
          postToGuest(
            {
              type: "fyra:mfe:ack",
              requestId,
              ok: false,
              code: "action_failed",
              error: err instanceof Error ? err.message : String(err),
            },
            normalizedEventOrigin
          );
        });
      return;
    }

    // 4. Guest -> Host ack (for fyra:mfe:navigate)
    if (data.type === "fyra:mfe:ack" && typeof data.requestId === "string") {
      const pending = pendingNavigates.get(data.requestId);
      if (!pending) return;
      pendingNavigates.delete(data.requestId);
      clearTimeout(pending.timer);
      const ack: FyraMfeAckPayload = {
        requestId: data.requestId,
        ok: data.ok !== false,
        ...(data.result && typeof data.result === "object" && !Array.isArray(data.result)
          ? { result: data.result as Record<string, unknown> }
          : {}),
        ...(typeof data.code === "string" ? { code: data.code } : {}),
        ...(typeof data.error === "string" ? { error: data.error } : {}),
      };
      pending.resolve(ack);
      return;
    }

    // 5. Guest -> Host cross-app event
    if (data.type === "fyra:mfe:event" && typeof data.topic === "string") {
      const topic = data.topic.trim();
      if (!SAFE_TOPIC_RE.test(topic)) return;
      options.onEvent?.(topic, data.payload, normalizedEventOrigin);
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("message", handleMessage);
  }

  return {
    sendContext(ctx, sendOpts) {
      const safeTokens = readSafeThemeTokens(ctx.themeTokens);
      const safeAccent =
        typeof ctx.accentColor === "string" && SAFE_HEX_COLOR_RE.test(ctx.accentColor.trim())
          ? ctx.accentColor.trim()
          : undefined;
      const safePaletteId = readSafePaletteId(ctx.paletteId);
      const { hostCapabilities: parsedCaps, hostChrome: parsedHostChrome } = parseHostCapabilities(
        ctx.hostCapabilities,
        ctx.hostChrome
      );
      const {
        paletteId: _rawPalette,
        accentColor: _rawAccent,
        themeTokens: _rawTokens,
        ...restCtx
      } = ctx;
      const canonical = {
        type: "fyra:mfe:context",
        ...restCtx,
        theme: ctx.theme === "dark" ? "dark" : "light",
        ...(safePaletteId ? { paletteId: safePaletteId } : {}),
        ...(safeAccent ? { accentColor: safeAccent } : {}),
        ...(safeTokens ? { themeTokens: safeTokens } : {}),
        ...(typeof parsedHostChrome === "boolean" ? { hostChrome: parsedHostChrome } : {}),
      };
      const ok = postToGuest(canonical);
      if (sendOpts?.includeLegacyAlias && ctx.ticket) {
        postToGuest({
          type: "MFE_INIT_CONTEXT",
          payload: {
            ticket: ctx.ticket,
            clientId: ctx.clientId ?? "",
            moduleKey: ctx.moduleKey ?? "",
            ...(ctx.appKey ? { appKey: ctx.appKey } : {}),
            tenantId: ctx.tenantId ?? "",
            tenantCode: ctx.tenantCode ?? "",
            workspaceId: ctx.workspaceId ?? "",
            ...(ctx.projectKey ? { projectKey: ctx.projectKey } : {}),
            theme: ctx.theme === "dark" ? "dark" : "light",
            ...(safePaletteId ? { paletteId: safePaletteId } : {}),
            ...(safeAccent ? { accentColor: safeAccent } : {}),
            ...(safeTokens ? { themeTokens: safeTokens } : {}),
            locale: ctx.locale ?? "zh-CN",
            verifyEndpoint: ctx.verifyEndpoint ?? "",
            ...(ctx.platform ? { platform: ctx.platform } : {}),
            ...(ctx.surface ? { surface: ctx.surface } : {}),
            ...(ctx.mobileMode ? { mobileMode: ctx.mobileMode } : {}),
            ...(typeof parsedHostChrome === "boolean" ? { hostChrome: parsedHostChrome } : {}),
            ...(parsedCaps ? { hostCapabilities: parsedCaps } : {}),
          },
        });
      }
      return ok;
    },

    sendTheme(theme, themeOpts) {
      const normalizedTheme: FyraMfeTheme = theme === "dark" ? "dark" : "light";
      const safePaletteId = readSafePaletteId(themeOpts?.paletteId);
      const safeAccent =
        typeof themeOpts?.accentColor === "string" &&
        SAFE_HEX_COLOR_RE.test(themeOpts.accentColor.trim())
          ? themeOpts.accentColor.trim()
          : undefined;
      const safeTokens = readSafeThemeTokens(themeOpts?.themeTokens);
      const sentCanonical = postToGuest({
        type: "fyra:mfe:context",
        theme: normalizedTheme,
        ...(safePaletteId ? { paletteId: safePaletteId } : {}),
        ...(safeAccent ? { accentColor: safeAccent } : {}),
        ...(safeTokens ? { themeTokens: safeTokens } : {}),
      });
      const sentLegacy = postToGuest({
        type: "MFE_THEME_CHANGE",
        theme: normalizedTheme,
        ...(safePaletteId ? { paletteId: safePaletteId } : {}),
        ...(safeAccent ? { accentColor: safeAccent } : {}),
        ...(safeTokens ? { themeTokens: safeTokens } : {}),
      });
      return sentCanonical || sentLegacy;
    },

    navigate(target, navOpts) {
      const route = String(target?.route || "").trim();
      navSeq += 1;
      const requestId = `nav-${Date.now().toString(36)}-${navSeq}`;
      if (destroyed) {
        return Promise.resolve({
          requestId,
          ok: false,
          code: "bridge_destroyed",
          error: "Fyra host bridge has been destroyed.",
        });
      }
      if (!route) {
        return Promise.resolve({
          requestId,
          ok: false,
          code: "invalid_route",
          error: "navigate requires a non-empty route.",
        });
      }
      const timeoutMs =
        typeof navOpts?.timeoutMs === "number" && navOpts.timeoutMs >= 50
          ? Math.min(30_000, Math.round(navOpts.timeoutMs))
          : defaultNavTimeoutMs;

      return new Promise((resolve) => {
        const navTimer = setTimeout(() => {
          if (pendingNavigates.has(requestId)) {
            pendingNavigates.delete(requestId);
            resolve({
              requestId,
              ok: false,
              code: "timeout",
              error: `Guest did not acknowledge fyra:mfe:navigate within ${timeoutMs}ms.`,
            });
          }
        }, timeoutMs);

        pendingNavigates.set(requestId, { resolve, timer: navTimer });
        const sent = postToGuest({
          type: "fyra:mfe:navigate",
          requestId,
          route,
          ...(target.moduleKey?.trim() ? { moduleKey: target.moduleKey.trim() } : {}),
          ...(target.query ? { query: target.query } : {}),
          ...(typeof target.replace === "boolean" ? { replace: target.replace } : {}),
        });
        if (!sent) {
          clearTimeout(navTimer);
          pendingNavigates.delete(requestId);
          resolve({
            requestId,
            ok: false,
            code: "dispatch_failed",
            error: "Unable to dispatch fyra:mfe:navigate to guest iframe.",
          });
        }
      });
    },

    emitEvent(topic, payload) {
      const clean = topic.trim();
      if (!SAFE_TOPIC_RE.test(clean)) return false;
      return postToGuest({
        type: "fyra:mfe:event",
        topic: clean,
        payload: payload ?? null,
        timestamp: new Date().toISOString(),
      });
    },

    hasGuestCapability(capability) {
      return guestCapabilities.includes(capability);
    },

    getGuestCapabilities() {
      return [...guestCapabilities];
    },

    destroy() {
      destroyed = true;
      for (const [requestId, pending] of pendingNavigates) {
        clearTimeout(pending.timer);
        pending.resolve({
          requestId,
          ok: false,
          code: "bridge_destroyed",
          error: "Fyra host bridge destroyed before guest ack.",
        });
      }
      pendingNavigates.clear();
      if (typeof window !== "undefined") {
        window.removeEventListener("message", handleMessage);
      }
    },
  };
}

export type FyraEmbedAuthPhase =
  | "idle"
  | "bootstrapping"
  | "authenticated"
  | "unauthenticated"
  | "error";

export type FyraEmbedRefreshReason =
  | "bootstrap"
  | "unauthorized"
  | "workspace_switch"
  | "host_context"
  | "manual";

export interface FyraEmbedAuthState<TSession = unknown> {
  readonly phase: FyraEmbedAuthPhase;
  readonly session: TSession | null;
  readonly activeWorkspaceId: string | null;
  readonly hostOrigin: string | null;
  readonly hostContext: FyraEmbedInitContext | null;
  readonly error: Error | null;
  readonly errorCode: string | null;
  readonly isEmbedded: boolean;
}

export interface FyraEmbedBootstrapInput<TSession = unknown> {
  /**
   * One-shot embed ticket extracted from URL query params (e.g. `?ticket=...`).
   * Reserved synchronously before any async `loadConfig()` or host context message can race.
   */
  readonly urlTicket?: string | null;
  /** Optional OIDC authorization-code callback handler (highest bootstrap priority). */
  readonly oidcCallback?: (signal: AbortSignal) => Promise<TSession | null>;
  /** Optional existing cookie/token session restore handler (runs after oidcCallback & urlTicket). */
  readonly restore?: (signal: AbortSignal) => Promise<TSession | null>;
  /** Optional initial workspaceId hint for ticket exchange. */
  readonly workspaceId?: string;
}

export interface FyraEmbedRefreshOptions {
  readonly reason: FyraEmbedRefreshReason;
  readonly workspaceId?: string;
  readonly appId?: string;
  /** Optional one-shot ticket already delivered by the host (e.g., via `fyra:mfe:context`). */
  readonly ticket?: string;
  /**
   * Bypasses failure cooldown. Defaults to `true` for `"workspace_switch"`, `"manual"`,
   * and direct ticket deliveries unless explicitly set to `false`.
   */
  readonly force?: boolean;
  /** Optional timeout override in milliseconds for host `requestRefreshTicket` RPC. */
  readonly timeoutMs?: number;
}

export interface FyraEmbedExchangeContext {
  readonly reason: "url_ticket" | FyraEmbedRefreshReason;
  readonly workspaceId?: string;
  readonly hostOrigin: string | null;
  readonly hostContext: FyraEmbedInitContext | null;
  readonly signal: AbortSignal;
}

export interface FyraEmbedAuthErrorInfo {
  readonly code: string;
  readonly reason: string;
  readonly error: unknown;
  readonly source: "bootstrap" | "ticket_exchange" | "refresh" | "host_context";
}

export interface FyraEmbedAuthControllerOptions<TSession = unknown> {
  /**
   * Optional embed bridge handle (or lazy getter returning the bridge) used for
   * `trustedParentOrigin`, `requestRefreshTicket`, and `emitEmbedError`.
   */
  readonly bridge?: FyraEmbedBridgeHandle | (() => FyraEmbedBridgeHandle | null) | null;
  /**
   * Whether the app is running embedded in a Fyra host shell.
   * Defaults to `bridge?.isEmbedded ?? isEmbeddedInFyraBox()`.
   */
  readonly isEmbedded?: boolean | (() => boolean);
  /** Optional guest app identifier forwarded in `requestRefreshTicket` calls. */
  readonly appId?: string;
  /**
   * Optional async config loader executed during `bootstrap()` AFTER `urlTicket`
   * has been synchronously reserved (e.g., loading `/api/auth/config` and calling
   * `bridge.addAllowedOrigins(...)`).
   */
  readonly loadConfig?: (signal: AbortSignal) => Promise<void> | void;
  /**
   * Exchanges a single-use 30-second embed ticket with the guest app's backend
   * and returns the authenticated session (or `null` if rejected without throwing).
   */
  readonly exchangeTicket: (
    ticket: string,
    ctx: FyraEmbedExchangeContext
  ) => Promise<TSession | null>;
  /** Optional custom ticket requester overriding `bridge.requestRefreshTicket`. */
  readonly requestTicket?: (options: {
    workspaceId?: string;
    appId?: string;
    timeoutMs?: number;
    signal: AbortSignal;
  }) => Promise<string | Record<string, unknown> | null>;
  /** Optional extractor returning the active workspaceId for a session object. */
  readonly getSessionWorkspaceId?: (session: TSession) => string | null | undefined;
  /** Optional dirty-state guard blocking automatic workspace switches while unsaved edits exist. */
  readonly isDirty?: () => boolean;
  /** Invoked when a workspace switch context arrives while `isDirty()` returns `true`. */
  readonly onDeferredWorkspaceSwitch?: (ctx: FyraEmbedInitContext, hostOrigin: string) => void;
  /** Invoked on every state transition with an immutable state snapshot. */
  readonly onStateChange?: (state: FyraEmbedAuthState<TSession>) => void;
  /** Invoked when a session is established or refreshed. */
  readonly onAuthenticated?: (
    session: TSession,
    meta: {
      reason: "oidc" | "url_ticket" | "restore" | FyraEmbedRefreshReason;
      workspaceId: string | null;
    }
  ) => void;
  /**
   * Invoked ONLY on genuine non-abort, non-superseded fatal auth failures.
   * Never called when the operation's captured AbortSignal is aborted or
   * `isIgnorableEmbedAbortError(err)` is true.
   */
  readonly onFatalAuthError?: (info: FyraEmbedAuthErrorInfo) => void;
  /**
   * Invoked when the host broadcasts a `session.logout` event (`fyra:mfe:event`
   * with `event === "session.logout"` or `topic === "session.logout"`) after local
   * session state has been cleared.
   */
  readonly onSessionLogout?: (payload: unknown, hostOrigin?: string) => void | Promise<void>;
  /**
   * Whether to automatically emit `fyrax:embed-error` via `bridge.emitEmbedError`
   * on genuine fatal auth errors (default `true`).
   */
  readonly emitHostErrorOnFatal?: boolean;
  /** Failure cooldown window in milliseconds for non-forced refreshes (default `5000`). */
  readonly refreshCooldownMs?: number;
  /** Default timeout in milliseconds for `requestRefreshTicket` calls. */
  readonly refreshTimeoutMs?: number;
  /** Maximum number of single-use tickets remembered by the FIFO deduper (default `64`). */
  readonly maxConsumedTickets?: number;
  /** Optional clock provider (defaults to `Date.now`). */
  readonly now?: () => number;
}

export interface FyraEmbedAuthControllerHandle<TSession = unknown> {
  /** Returns an immutable snapshot of the current authentication state machine. */
  getState: () => FyraEmbedAuthState<TSession>;
  /** Subscribes to state transitions; returns an unsubscribe function. */
  subscribe: (listener: (state: FyraEmbedAuthState<TSession>) => void) => () => void;
  /**
   * Runs the serialized startup sequence:
   * reserves `urlTicket` synchronously -> optional `loadConfig()` ->
   * `oidcCallback` > `urlTicket` > `restore()` > (if embedded & trusted host) `refreshSession({ reason: "bootstrap" })`.
   */
  bootstrap: (input?: FyraEmbedBootstrapInput<TSession>) => Promise<TSession | null>;
  /**
   * Processes incoming `fyra:mfe:context` / `MFE_INIT_CONTEXT` messages from the host bridge.
   * Never triggers competing `refresh-ticket` RPCs while `urlTicket` is reserved or bootstrap is running.
   */
  handleHostContext: (
    ctx: FyraEmbedInitContext,
    hostOrigin: string
  ) => Promise<TSession | null>;
  /**
   * Single-flight session refresh with failure cooldown. Coalesces concurrent
   * `unauthorized` / `bootstrap` / `manual` calls; `force: true` (and `workspace_switch` /
   * `manual` by default) bypasses failure cooldown.
   */
  refreshSession: (options?: Partial<FyraEmbedRefreshOptions>) => Promise<TSession | null>;
  /** Returns true if `ticket` has already been claimed by the single-use FIFO deduper. */
  hasConsumedTicket: (ticket: string) => boolean;
  /** Sets or clears session state externally (e.g., standalone login form). */
  setSession: (session: TSession | null, options?: { workspaceId?: string | null }) => void;
  /** Clears session state and aborts in-flight refresh operations without emitting host errors. */
  clearSession: () => void;
  /**
   * Handles a host-initiated `session.logout` broadcast (`fyra:mfe:event`), clearing local
   * session state cleanly and invoking `options.onSessionLogout`.
   */
  handleSessionLogout: (payload?: unknown, hostOrigin?: string) => void;
  /** Aborts all in-flight operations cleanly without calling `onFatalAuthError` or `emitEmbedError`. */
  destroy: () => void;
}

function normalizeNonEmptyString(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractTicketFromResult(result: unknown): string | undefined {
  if (typeof result === "string") {
    return normalizeNonEmptyString(result);
  }
  if (result && typeof result === "object" && !Array.isArray(result)) {
    return normalizeNonEmptyString((result as Record<string, unknown>).ticket);
  }
  return undefined;
}

function normalizeAuthError(
  err: unknown,
  fallbackCode: string
): { error: Error; code: string } {
  if (err instanceof Error) {
    const rawCode = (err as { code?: unknown }).code;
    const code = normalizeNonEmptyString(rawCode) ?? fallbackCode;
    return { error: err, code };
  }
  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    const msg =
      normalizeNonEmptyString(record.message) ??
      normalizeNonEmptyString(record.reason) ??
      normalizeNonEmptyString(record.error) ??
      "Embedded authentication failed.";
    const code = normalizeNonEmptyString(record.code) ?? fallbackCode;
    return { error: createTaggedEmbedError(msg, code), code };
  }
  const msg =
    typeof err === "string" && err.trim()
      ? err.trim()
      : "Embedded authentication failed.";
  return { error: createTaggedEmbedError(msg, fallbackCode), code: fallbackCode };
}

/**
 * Canonical zero-dependency embedded authentication & bootstrap state machine
 * for Fyra micro-frontend applications (`FyraOffice`, `FyraFileBox`, `FyraChat`,
 * and third-party `fyra.mfe.v1` guests).
 *
 * Prevents bootstrap races, duplicate one-shot ticket exchanges, leaked abort
 * errors from superseded operations, and 401 refresh storms.
 */
export function createFyraEmbedAuthController<TSession = unknown>(
  options: FyraEmbedAuthControllerOptions<TSession>
): FyraEmbedAuthControllerHandle<TSession> {
  const maxConsumedTickets =
    typeof options.maxConsumedTickets === "number" && options.maxConsumedTickets >= 1
      ? Math.floor(options.maxConsumedTickets)
      : 64;
  const refreshCooldownMs =
    typeof options.refreshCooldownMs === "number" && options.refreshCooldownMs >= 0
      ? options.refreshCooldownMs
      : 5_000;
  const now = typeof options.now === "function" ? options.now : () => Date.now();

  const getBridge = (): FyraEmbedBridgeHandle | null => {
    if (typeof options.bridge === "function") {
      return options.bridge() ?? null;
    }
    return options.bridge ?? null;
  };

  const resolveIsEmbedded = (): boolean => {
    if (typeof options.isEmbedded === "function") {
      return Boolean(options.isEmbedded());
    }
    if (typeof options.isEmbedded === "boolean") {
      return options.isEmbedded;
    }
    const bridge = getBridge();
    if (bridge) return bridge.isEmbedded;
    return isEmbeddedInFyraBox();
  };

  const getTrustedHostOrigin = (): string | null => {
    return state.hostOrigin ?? getBridge()?.trustedParentOrigin ?? null;
  };

  const extractSessionWorkspaceId = (session: TSession): string | null => {
    if (typeof options.getSessionWorkspaceId === "function") {
      const explicit = normalizeNonEmptyString(options.getSessionWorkspaceId(session));
      if (explicit) return explicit;
    }
    if (session && typeof session === "object" && !Array.isArray(session)) {
      const record = session as Record<string, unknown>;
      const fromField = normalizeNonEmptyString(record.workspaceId);
      if (fromField) return fromField;
    }
    return null;
  };

  let destroyed = false;
  let bootstrapInFlight = false;
  let reservedUrlTicket: string | null = null;
  let pendingContextTicket: string | null = null;
  let lastRefreshFailureAt: number | null = null;
  let authEpoch = 0;

  let state: FyraEmbedAuthState<TSession> = Object.freeze({
    phase: "idle",
    session: null,
    activeWorkspaceId: null,
    hostOrigin: getBridge()?.trustedParentOrigin ?? null,
    hostContext: getBridge()?.getContext() ?? null,
    error: null,
    errorCode: null,
    isEmbedded: resolveIsEmbedded(),
  });

  const subscribers = new Set<(next: FyraEmbedAuthState<TSession>) => void>();
  const consumedTickets = new Set<string>();
  const inFlightTicketExchanges = new Map<string, Promise<TSession | null>>();
  const activeControllers = new Set<AbortController>();
  let activeAuthController: AbortController | null = null;
  let inFlightBootstrap: Promise<TSession | null> | null = null;
  let boundLogoutBridge: FyraEmbedBridgeHandle | null = null;
  let unbindLogoutBridge: (() => void) | null = null;
  let inFlightRefresh: {
    promise: Promise<TSession | null>;
    workspaceId?: string;
    reason: FyraEmbedRefreshReason;
    controller: AbortController;
  } | null = null;

  const setState = (patch: Partial<FyraEmbedAuthState<TSession>>) => {
    if (destroyed) return;
    state = Object.freeze({
      ...state,
      ...patch,
      isEmbedded: resolveIsEmbedded(),
    });
    try {
      options.onStateChange?.(state);
    } catch {
      // Isolate observer errors
    }
    for (const listener of [...subscribers]) {
      try {
        listener(state);
      } catch {
        // Isolate subscriber errors
      }
    }
  };

  const claimTicket = (rawTicket: string): boolean => {
    const ticket = rawTicket.trim();
    if (!ticket) return false;
    if (consumedTickets.has(ticket)) return false;
    if (consumedTickets.size >= maxConsumedTickets) {
      const oldest = consumedTickets.values().next().value;
      if (oldest !== undefined) {
        consumedTickets.delete(oldest);
      }
    }
    consumedTickets.add(ticket);
    return true;
  };

  const hasConsumedTicket = (rawTicket: string): boolean => {
    const ticket = rawTicket.trim();
    return ticket.length > 0 && consumedTickets.has(ticket);
  };

  const beginOperation = (opOptions?: {
    supersedeCurrent?: boolean;
    parentSignal?: AbortSignal;
  }) => {
    if (opOptions?.supersedeCurrent && activeAuthController) {
      activeAuthController.abort(
        createTaggedEmbedError("Embedded auth operation superseded.", "superseded")
      );
    }
    const opController = new AbortController();
    const opSignal = opController.signal;
    activeControllers.add(opController);
    if (opOptions?.supersedeCurrent) {
      activeAuthController = opController;
    }

    const parentSignal = opOptions?.parentSignal;
    let onParentAbort: (() => void) | null = null;
    if (parentSignal) {
      if (parentSignal.aborted) {
        opController.abort(
          parentSignal.reason ??
            createTaggedEmbedError("Embedded auth parent operation aborted.", "aborted")
        );
      } else {
        onParentAbort = () => {
          opController.abort(
            parentSignal.reason ??
              createTaggedEmbedError("Embedded auth parent operation aborted.", "aborted")
          );
        };
        parentSignal.addEventListener("abort", onParentAbort, { once: true });
      }
    }

    const finish = () => {
      if (parentSignal && onParentAbort) {
        parentSignal.removeEventListener("abort", onParentAbort);
        onParentAbort = null;
      }
      activeControllers.delete(opController);
      if (activeAuthController === opController) {
        activeAuthController = null;
      }
    };

    return { controller: opController, signal: opSignal, finish };
  };

  const commitAuthenticated = (
    session: TSession,
    reason: "oidc" | "url_ticket" | "restore" | FyraEmbedRefreshReason,
    fallbackWorkspaceId?: string
  ): TSession => {
    authEpoch += 1;
    lastRefreshFailureAt = null;
    const nextWorkspaceId =
      extractSessionWorkspaceId(session) ??
      normalizeNonEmptyString(fallbackWorkspaceId) ??
      normalizeNonEmptyString(state.hostContext?.workspaceId) ??
      state.activeWorkspaceId ??
      null;
    setState({
      phase: "authenticated",
      session,
      activeWorkspaceId: nextWorkspaceId,
      error: null,
      errorCode: null,
    });
    try {
      options.onAuthenticated?.(session, { reason, workspaceId: nextWorkspaceId });
    } catch {
      // Isolate observer errors
    }
    return session;
  };

  const reportFatalError = (
    err: unknown,
    source: FyraEmbedAuthErrorInfo["source"],
    opSignal: AbortSignal
  ): void => {
    if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
      return;
    }
    const fallbackCode =
      source === "ticket_exchange"
        ? "ticket_exchange_failed"
        : source === "refresh"
          ? "ticket_refresh_failed"
          : "embed_auth_failed";
    const { error, code } = normalizeAuthError(err, fallbackCode);
    if (isIgnorableEmbedAbortError(code)) {
      return;
    }
    setState({
      phase: "error",
      session: null,
      error,
      errorCode: code,
    });
    try {
      options.onFatalAuthError?.({
        code,
        reason: error.message,
        error: err,
        source,
      });
    } catch {
      // Isolate observer errors
    }
    if (options.emitHostErrorOnFatal !== false) {
      getBridge()?.emitEmbedError(code, error.message);
    }
  };

  const exchangeTicketWithDedupe = async (
    rawTicket: string,
    reason: "url_ticket" | FyraEmbedRefreshReason,
    workspaceId: string | undefined,
    opSignal: AbortSignal
  ): Promise<{ session: TSession | null; deduplicated: boolean }> => {
    const ticket = rawTicket.trim();
    if (!ticket) return { session: null, deduplicated: false };

    const existing = inFlightTicketExchanges.get(ticket);
    if (existing) {
      const existingSession = await existing;
      if (destroyed || opSignal.aborted) {
        return { session: null, deduplicated: true };
      }
      return { session: existingSession, deduplicated: true };
    }

    if (!claimTicket(ticket)) {
      return {
        session: state.phase === "authenticated" ? state.session : null,
        deduplicated: true,
      };
    }

    const exchangePromise = (async (): Promise<TSession | null> => {
      const exchanged = await options.exchangeTicket(ticket, {
        reason,
        ...(workspaceId ? { workspaceId } : {}),
        hostOrigin: getTrustedHostOrigin(),
        hostContext: state.hostContext,
        signal: opSignal,
      });
      if (destroyed || opSignal.aborted) {
        return null;
      }
      if (exchanged !== null && exchanged !== undefined) {
        return commitAuthenticated(exchanged, reason, workspaceId);
      }
      return null;
    })();

    inFlightTicketExchanges.set(ticket, exchangePromise);
    try {
      const session = await exchangePromise;
      return { session, deduplicated: false };
    } finally {
      if (inFlightTicketExchanges.get(ticket) === exchangePromise) {
        inFlightTicketExchanges.delete(ticket);
      }
    }
  };

  const refreshSessionInternal = async (
    refreshOpts?: Partial<FyraEmbedRefreshOptions>,
    parentSignal?: AbortSignal
  ): Promise<TSession | null> => {
    if (destroyed) return null;

    const reason: FyraEmbedRefreshReason = refreshOpts?.reason ?? "manual";
    const directTicket = normalizeNonEmptyString(refreshOpts?.ticket);
    const targetWorkspaceId =
      normalizeNonEmptyString(refreshOpts?.workspaceId) ??
      normalizeNonEmptyString(state.hostContext?.workspaceId);
    const targetAppId =
      normalizeNonEmptyString(refreshOpts?.appId) ??
      normalizeNonEmptyString(options.appId);
    const force =
      typeof refreshOpts?.force === "boolean"
        ? refreshOpts.force
        : reason === "workspace_switch" || reason === "manual" || Boolean(directTicket);

    // Coalesce concurrent refreshes unless a forced workspace switch targets a different workspace.
    if (inFlightRefresh) {
      const workspaceConflict = Boolean(
        targetWorkspaceId &&
          targetWorkspaceId !== inFlightRefresh.workspaceId &&
          (reason === "workspace_switch" || refreshOpts?.force === true)
      );
      if (!workspaceConflict) {
        return inFlightRefresh.promise;
      }
      inFlightRefresh.controller.abort(
        createTaggedEmbedError("Refresh superseded by workspace switch.", "superseded")
      );
      inFlightRefresh = null;
    }

    // Failure cooldown guard (bypassed when force === true).
    if (
      !force &&
      lastRefreshFailureAt !== null &&
      refreshCooldownMs > 0 &&
      now() - lastRefreshFailureAt < refreshCooldownMs
    ) {
      return null;
    }

    const op = beginOperation({
      supersedeCurrent: !parentSignal,
      parentSignal,
    });
    const opSignal = op.signal;

    const entry: {
      promise: Promise<TSession | null>;
      workspaceId?: string;
      reason: FyraEmbedRefreshReason;
      controller: AbortController;
    } = {
      promise: null as unknown as Promise<TSession | null>,
      workspaceId: targetWorkspaceId,
      reason,
      controller: op.controller,
    };

    let refreshFinished = false;
    const run = async (): Promise<TSession | null> => {
      const startEpoch = authEpoch;
      try {
        let ticket = directTicket;
        if (!ticket) {
          const bridge = getBridge();
          const timeoutMs = refreshOpts?.timeoutMs ?? options.refreshTimeoutMs;
          if (!options.requestTicket && !bridge) {
            return null;
          }
          const rawTicketRes = options.requestTicket
            ? await options.requestTicket({
                ...(targetWorkspaceId ? { workspaceId: targetWorkspaceId } : {}),
                ...(targetAppId ? { appId: targetAppId } : {}),
                ...(typeof timeoutMs === "number" ? { timeoutMs } : {}),
                signal: opSignal,
              })
            : await bridge!.requestRefreshTicket({
                ...(targetWorkspaceId ? { workspaceId: targetWorkspaceId } : {}),
                ...(targetAppId ? { appId: targetAppId } : {}),
                ...(typeof timeoutMs === "number" ? { timeoutMs } : {}),
                signal: opSignal,
              });
          if (destroyed || opSignal.aborted) return null;
          ticket = extractTicketFromResult(rawTicketRes);
          if (!ticket) {
            // Host may have delivered the ticket concurrently via fyra:mfe:context while ack returned empty.
            if (authEpoch > startEpoch && state.phase === "authenticated" && state.session !== null) {
              return state.session;
            }
            throw createTaggedEmbedError(
              "Host did not return an embed ticket.",
              "missing_embed_ticket"
            );
          }
        }

        const { session } = await exchangeTicketWithDedupe(
          ticket,
          reason,
          targetWorkspaceId,
          opSignal
        );
        if (destroyed || opSignal.aborted) return null;
        if (session !== null && session !== undefined) {
          return session;
        }
        if (reason === "workspace_switch" || state.phase !== "authenticated") {
          setState({
            phase: "unauthenticated",
            session: null,
            error: null,
            errorCode: null,
          });
        }
        return null;
      } catch (err) {
        if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
          return null;
        }
        lastRefreshFailureAt = now();
        reportFatalError(err, directTicket ? "ticket_exchange" : "refresh", opSignal);
        return null;
      } finally {
        refreshFinished = true;
        op.finish();
        if (inFlightRefresh === entry) {
          inFlightRefresh = null;
        }
      }
    };

    entry.promise = run();
    if (!refreshFinished) {
      inFlightRefresh = entry;
    }
    return entry.promise;
  };

  const bootstrap = async (
    input?: FyraEmbedBootstrapInput<TSession>
  ): Promise<TSession | null> => {
    if (destroyed) return null;
    ensureBridgeLogoutSubscription();

    const incomingUrlTicket = normalizeNonEmptyString(input?.urlTicket) ?? null;
    if (
      inFlightBootstrap &&
      (!incomingUrlTicket || incomingUrlTicket === reservedUrlTicket)
    ) {
      return inFlightBootstrap;
    }

    // Reserve urlTicket and mark bootstrapInFlight SYNCHRONOUSLY before any async work!
    reservedUrlTicket = incomingUrlTicket;
    bootstrapInFlight = true;

    const op = beginOperation({ supersedeCurrent: true });
    const opSignal = op.signal;

    setState({
      phase: "bootstrapping",
      error: null,
      errorCode: null,
    });

    let bootstrapFinished = false;
    let bootstrapPromise: Promise<TSession | null> | null = null;

    const run = async (): Promise<TSession | null> => {
      let lastError: unknown = null;
      let lastErrorSource: FyraEmbedAuthErrorInfo["source"] = "bootstrap";

      try {
        if (options.loadConfig) {
          await options.loadConfig(opSignal);
          if (destroyed || opSignal.aborted) return null;
        }

        // Priority 1: OIDC callback
        if (input?.oidcCallback) {
          try {
            const oidcSession = await input.oidcCallback(opSignal);
            if (destroyed || opSignal.aborted) return null;
            if (oidcSession !== null && oidcSession !== undefined) {
              reservedUrlTicket = null;
              return commitAuthenticated(oidcSession, "oidc", input.workspaceId);
            }
          } catch (err) {
            if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
              return null;
            }
            lastError = err;
            lastErrorSource = "bootstrap";
          }
        }

        // Priority 2: Reserved URL ticket
        const urlTicket = reservedUrlTicket;
        if (urlTicket) {
          const targetWs =
            normalizeNonEmptyString(input?.workspaceId) ??
            normalizeNonEmptyString(state.hostContext?.workspaceId);
          // Exchange immediately; claimTicket runs synchronously before first await inside exchangeTicketWithDedupe,
          // then we clear reservedUrlTicket right after starting the promise.
          try {
            const exchangeP = exchangeTicketWithDedupe(
              urlTicket,
              "url_ticket",
              targetWs,
              opSignal
            );
            reservedUrlTicket = null;
            const { session: ticketSession } = await exchangeP;
            if (destroyed || opSignal.aborted) return null;
            if (ticketSession !== null && ticketSession !== undefined) {
              return ticketSession;
            }
          } catch (err) {
            reservedUrlTicket = null;
            if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
              return null;
            }
            lastError = err;
            lastErrorSource = "ticket_exchange";
          }
        }

        // Priority 3: Restore existing session
        if (input?.restore) {
          try {
            const restored = await input.restore(opSignal);
            if (destroyed || opSignal.aborted) return null;
            if (restored !== null && restored !== undefined) {
              return commitAuthenticated(restored, "restore", input.workspaceId);
            }
          } catch (err) {
            if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
              return null;
            }
            lastError = err;
            lastErrorSource = "bootstrap";
          }
        }

        // Priority 4: Embedded + trusted host -> single-flight refreshSession({ reason: "bootstrap" })
        const deferredHostTicket =
          pendingContextTicket && !hasConsumedTicket(pendingContextTicket)
            ? pendingContextTicket
            : null;
        pendingContextTicket = null;

        const embeddedNow = resolveIsEmbedded();
        const hasTrustedHost = Boolean(getTrustedHostOrigin() || options.requestTicket);
        if (embeddedNow && (deferredHostTicket || hasTrustedHost)) {
          const refreshed = await refreshSessionInternal(
            {
              reason: "bootstrap",
              workspaceId:
                normalizeNonEmptyString(input?.workspaceId) ??
                normalizeNonEmptyString(state.hostContext?.workspaceId),
              ...(deferredHostTicket ? { ticket: deferredHostTicket } : {}),
            },
            opSignal
          );
          if (destroyed || opSignal.aborted) return null;
          if (refreshed !== null && refreshed !== undefined) {
            return refreshed;
          }
          if (state.phase === "error") {
            return null;
          }
        }

        if (lastError !== null) {
          reportFatalError(lastError, lastErrorSource, opSignal);
          return null;
        }

        setState({
          phase: "unauthenticated",
          session: null,
          error: null,
          errorCode: null,
        });
        return null;
      } catch (err) {
        if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
          return null;
        }
        reportFatalError(err, "bootstrap", opSignal);
        return null;
      } finally {
        bootstrapFinished = true;
        reservedUrlTicket = null;
        bootstrapInFlight = false;
        op.finish();
        if (inFlightBootstrap === bootstrapPromise) {
          inFlightBootstrap = null;
        }
      }
    };

    bootstrapPromise = run();
    if (!bootstrapFinished) {
      inFlightBootstrap = bootstrapPromise;
    }
    return bootstrapPromise;
  };

  const handleHostContext = async (
    ctx: FyraEmbedInitContext,
    hostOrigin: string
  ): Promise<TSession | null> => {
    if (destroyed) return null;
    ensureBridgeLogoutSubscription();

    const canonicalOrigin = normalizeOrigin(hostOrigin) ?? hostOrigin;
    const incomingTicket = normalizeNonEmptyString(ctx.ticket) ?? "";
    const incomingWorkspaceId = normalizeNonEmptyString(ctx.workspaceId) ?? "";

    setState({
      hostOrigin: canonicalOrigin || state.hostOrigin,
      hostContext: { ...ctx },
    });

    // 1. Authenticated workspace switch check (respects isDirty guard)
    if (
      state.phase === "authenticated" &&
      state.activeWorkspaceId &&
      incomingWorkspaceId &&
      state.activeWorkspaceId !== incomingWorkspaceId
    ) {
      if (options.isDirty?.()) {
        try {
          options.onDeferredWorkspaceSwitch?.({ ...ctx }, canonicalOrigin);
        } catch {
          // Isolate observer errors
        }
        return state.session;
      }
      return refreshSessionInternal({
        reason: "workspace_switch",
        workspaceId: incomingWorkspaceId,
        ...(incomingTicket ? { ticket: incomingTicket } : {}),
        force: true,
      });
    }

    // 2. While URL ticket is reserved or bootstrap is active: NEVER trigger a competing refresh-ticket RPC!
    if (reservedUrlTicket !== null || bootstrapInFlight) {
      if (
        incomingTicket &&
        incomingTicket !== reservedUrlTicket &&
        !hasConsumedTicket(incomingTicket)
      ) {
        pendingContextTicket = incomingTicket;
      }
      return state.session;
    }

    // 3. Present & unconsumed ticket from host context -> exchange safely via single-use deduper
    if (incomingTicket) {
      if (inFlightTicketExchanges.has(incomingTicket)) {
        return inFlightTicketExchanges.get(incomingTicket)!;
      }
      if (hasConsumedTicket(incomingTicket)) {
        return state.session;
      }
      const op = beginOperation({ supersedeCurrent: false });
      const opSignal = op.signal;
      try {
        const { session } = await exchangeTicketWithDedupe(
          incomingTicket,
          "host_context",
          incomingWorkspaceId || undefined,
          opSignal
        );
        if (destroyed || opSignal.aborted) return null;
        return session;
      } catch (err) {
        if (destroyed || opSignal.aborted || isIgnorableEmbedAbortError(err)) {
          return null;
        }
        reportFatalError(err, "host_context", opSignal);
        return null;
      } finally {
        op.finish();
      }
    }

    // 4. Ticketless context: only trigger refresh if bootstrap already finished unauthenticated
    if (state.phase === "unauthenticated" && resolveIsEmbedded()) {
      return refreshSessionInternal({
        reason: "host_context",
        ...(incomingWorkspaceId ? { workspaceId: incomingWorkspaceId } : {}),
      });
    }

    return state.session;
  };

  const setSession = (
    session: TSession | null,
    setOpts?: { workspaceId?: string | null }
  ): void => {
    if (destroyed) return;
    if (session === null) {
      clearSession();
      return;
    }
    const nextWorkspaceId =
      normalizeNonEmptyString(setOpts?.workspaceId) ??
      extractSessionWorkspaceId(session) ??
      state.activeWorkspaceId ??
      null;
    authEpoch += 1;
    lastRefreshFailureAt = null;
    setState({
      phase: "authenticated",
      session,
      activeWorkspaceId: nextWorkspaceId,
      error: null,
      errorCode: null,
    });
  };

  const clearSession = (): void => {
    if (destroyed) return;
    for (const ctrl of [...activeControllers]) {
      ctrl.abort(createTaggedEmbedError("Session cleared.", "superseded"));
    }
    activeControllers.clear();
    activeAuthController = null;
    inFlightRefresh = null;
    reservedUrlTicket = null;
    pendingContextTicket = null;
    lastRefreshFailureAt = null;
    setState({
      phase: "unauthenticated",
      session: null,
      activeWorkspaceId: null,
      error: null,
      errorCode: null,
    });
  };

  const handleSessionLogout = (payload?: unknown, hostOrigin?: string): void => {
    if (destroyed) return;
    clearSession();
    try {
      const res = options.onSessionLogout?.(payload, hostOrigin ?? getTrustedHostOrigin() ?? undefined);
      if (res && typeof (res as Promise<unknown>).catch === "function") {
        void (res as Promise<unknown>).catch(() => {
          // Isolate observer rejections
        });
      }
    } catch {
      // Isolate observer errors
    }
  };

  const ensureBridgeLogoutSubscription = (): void => {
    if (destroyed) return;
    const bridge = getBridge();
    if (!bridge || bridge === boundLogoutBridge) return;
    unbindLogoutBridge?.();
    boundLogoutBridge = bridge;
    if (typeof bridge.onSessionLogout === "function") {
      unbindLogoutBridge = bridge.onSessionLogout((payload, hostOrigin) => {
        handleSessionLogout(payload, hostOrigin);
      });
    } else if (typeof bridge.onEvent === "function") {
      unbindLogoutBridge = bridge.onEvent("session.logout", (payload) => {
        handleSessionLogout(payload, bridge.trustedParentOrigin ?? undefined);
      });
    } else {
      unbindLogoutBridge = null;
    }
  };

  ensureBridgeLogoutSubscription();

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unbindLogoutBridge?.();
    unbindLogoutBridge = null;
    boundLogoutBridge = null;
    reservedUrlTicket = null;
    pendingContextTicket = null;
    bootstrapInFlight = false;
    inFlightBootstrap = null;
    inFlightRefresh = null;
    for (const ctrl of [...activeControllers]) {
      ctrl.abort(createTaggedEmbedError("Auth controller destroyed.", "bridge_destroyed"));
    }
    activeControllers.clear();
    activeAuthController = null;
    inFlightTicketExchanges.clear();
    subscribers.clear();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      if (destroyed) return () => {};
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },
    bootstrap,
    handleHostContext,
    refreshSession: (refreshOpts) => refreshSessionInternal(refreshOpts),
    hasConsumedTicket,
    setSession,
    clearSession,
    handleSessionLogout,
    destroy,
  };
}
