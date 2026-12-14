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

export interface FyraEmbedBridgeOptions {
  /**
   * Explicit list of trusted FyraX-Web / FyraXCode / FyraX-Desktop / FyraX-Mobile host origins
   * (e.g. ["https://fyrax.bimcc.com", "https://fyra.bimcc.com:8444", "dsh-app://app"]).
   * Wildcard "*" is explicitly rejected to prevent cross-origin ticket leakage.
   */
  allowedHostOrigins: string[];
  /** Called once the host responds to `MFE_READY` / `fyra:mfe:ready` with context. */
  onInitContext: (ctx: FyraEmbedInitContext, hostOrigin: string) => void | Promise<void>;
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
  /** Optional handshake timeout in milliseconds (default 10000ms). */
  timeoutMs?: number;
  /** Default RPC action timeout in milliseconds (default 8000ms). */
  actionTimeoutMs?: number;
  /** Called if the host does not respond within `timeoutMs`. */
  onTimeout?: () => void;
  /** Optional guest capability advertisement sent during `fyra:mfe:ready`. */
  capabilities?: string[];
}

export interface FyraEmbedBridgeHandle {
  /** Sends `fyra:mfe:ready` + legacy `MFE_READY` to each allowed host origin. */
  sendReady: (meta?: { title?: string; height?: number; capabilities?: string[] }) => void;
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
    options?: { timeoutMs?: number }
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
  /** Requests a fresh 30-second one-shot embed ticket from the host. */
  requestRefreshTicket: () => Promise<Record<string, unknown>>;
  /** Publishes an event on the cross-app host event bus (`fyra:mfe:event`). */
  emitEvent: (topic: string, payload?: unknown) => boolean;
  /** Subscribes to host/cross-app events on `topic` (or `"*"` wildcard). Returns unsubscribe fn. */
  onEvent: (topic: string, listener: (payload: unknown, topic: string) => void) => () => void;
  /** Detaches listeners and timers cleanly (call on component unmount). */
  destroy: () => void;
  /** True when the current window is embedded inside a parent frame or mobile WebView host. */
  readonly isEmbedded: boolean;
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
    }
  >();
  const topicListeners = new Map<string, Set<(payload: unknown, topic: string) => void>>();

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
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

  const postToHost = (message: Record<string, unknown>): boolean => {
    if (destroyed) return false;
    const resolved = resolvePostTarget();
    if (!resolved) return false;
    let delivered = false;
    for (const origin of resolved.origins) {
      try {
        resolved.targetWindow.postMessage(
          { protocol: FYRA_MFE_PROTOCOL, instanceId, ...message },
          origin
        );
        delivered = true;
      } catch {
        // Ignore cross-origin mismatch when multiple allowed host origins are configured
      }
    }
    return delivered;
  };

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
    if (merged.ticket && merged.ticket !== lastHandledTicket) {
      lastHandledTicket = merged.ticket;
      connected = true;
      clearTimer();
      void options.onInitContext(merged, origin);
    }
    if (options.onThemeChange && prevTheme && prevTheme !== merged.theme) {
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
    if (!data || typeof data !== "object" || data.protocol !== FYRA_MFE_PROTOCOL) return;

    // 1. Legacy MFE_INIT_CONTEXT
    if (data.type === "MFE_INIT_CONTEXT" && data.payload && typeof data.payload === "object") {
      handleContextMessage(data.payload as Record<string, unknown>, canonicalOrigin);
      return;
    }

    // 2. Canonical ADR-011 fyra:mfe:context (defensively unwrap legacy nested payload; top-level takes precedence)
    if (data.type === "fyra:mfe:context") {
      const ctxSource =
        data.payload && typeof data.payload === "object" && !Array.isArray(data.payload)
          ? { ...(data.payload as Record<string, unknown>), ...data }
          : data;
      handleContextMessage(ctxSource, canonicalOrigin);
      return;
    }

    // 3. Legacy MFE_THEME_CHANGE
    if (data.type === "MFE_THEME_CHANGE") {
      const explicitTheme: FyraMfeTheme | undefined =
        data.theme === "dark" || data.theme === "light" ? data.theme : undefined;
      const theme: FyraMfeTheme = explicitTheme ?? latestContext?.theme ?? "light";
      const explicitPaletteId = readSafePaletteId(data.paletteId);
      const explicitAccent =
        typeof data.accentColor === "string" && SAFE_HEX_COLOR_RE.test(data.accentColor.trim())
          ? data.accentColor.trim()
          : undefined;
      const explicitTokens = readSafeThemeTokens(data.themeTokens);
      const explicitLocale =
        typeof data.locale === "string" && data.locale.trim() ? data.locale.trim() : undefined;
      const { hostCapabilities: explicitCaps, hostChrome: explicitHostChrome } =
        parseHostCapabilities(data.hostCapabilities, data.hostChrome);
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
          theme,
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
      options.onThemeChange?.(theme, canonicalOrigin, explicitAccent);
      emitLocaleIfChanged(explicitLocale, canonicalOrigin);
      emitThemeTokensIfChanged(
        {
          theme,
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
      const entry = pendingActions.get(data.requestId);
      if (!entry) return;
      pendingActions.delete(data.requestId);
      clearTimeout(entry.timer);
      if (data.ok === false) {
        const errMsg =
          typeof data.error === "string" && data.error.trim()
            ? data.error.trim()
            : "Host rejected MFE action";
        entry.reject(new Error(errMsg));
        return;
      }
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

    // 6. Cross-app event bus (fyra:mfe:event)
    if (data.type === "fyra:mfe:event" && typeof data.topic === "string") {
      const topic = data.topic.trim();
      if (!SAFE_TOPIC_RE.test(topic)) return;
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
      for (const origin of normalizedOrigins) {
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
    actionOptions?: { timeoutMs?: number }
  ): Promise<Record<string, unknown>> => {
    if (destroyed) {
      return Promise.reject(new Error("Fyra embed bridge has been destroyed."));
    }
    requestSeq += 1;
    const requestId = `req-${instanceId}-${requestSeq}`;
    const timeoutMs =
      typeof actionOptions?.timeoutMs === "number" && actionOptions.timeoutMs >= 100
        ? Math.min(30_000, Math.round(actionOptions.timeoutMs))
        : defaultActionTimeoutMs;

    return new Promise((resolve, reject) => {
      const actionTimer = setTimeout(() => {
        if (pendingActions.has(requestId)) {
          pendingActions.delete(requestId);
          reject(new Error(`Host action "${action}" timed out after ${timeoutMs}ms.`));
        }
      }, timeoutMs);
      pendingActions.set(requestId, { resolve, reject, timer: actionTimer, action });
      const sent = postToHost({
        type: "fyra:mfe:action",
        requestId,
        action,
        payload,
      });
      if (!sent) {
        clearTimeout(actionTimer);
        pendingActions.delete(requestId);
        reject(new Error(`Failed to dispatch host action "${action}".`));
      }
    });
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
    if (embedded) {
      sendReady();
    }
  }

  return {
    sendReady,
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
    requestRefreshTicket: () => invokeAction("refresh-ticket", {}),
    emitEvent,
    onEvent,
    destroy() {
      destroyed = true;
      clearTimer();
      for (const [, entry] of pendingActions) {
        clearTimeout(entry.timer);
        entry.reject(new Error("Fyra embed bridge destroyed before host ack."));
      }
      pendingActions.clear();
      topicListeners.clear();
      navigateHandler = null;
      if (typeof window !== "undefined") {
        window.removeEventListener("message", handleMessage);
      }
    },
    get isEmbedded() {
      return embedded;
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
