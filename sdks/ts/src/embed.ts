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

export type FyraMfeTheme = "light" | "dark";

export type FyraMfeNotifyType = "info" | "success" | "warning" | "error";

export interface FyraMfeBreadcrumbItem {
  label: string;
  target?: string;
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
  accentColor?: string;
  themeTokens?: Readonly<Record<string, string>>;
  locale: string;
  verifyEndpoint: string;
  platform?: string;
  surface?: "web" | "desktop" | "mobile";
  mobileMode?: "native" | "dedicated_h5" | "responsive_web" | "desktop_only";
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
   * Explicit list of trusted FyraX-Web / FyraXCode / FyraX-Mobile host origins
   * (e.g. ["https://fyrax.bimcc.com", "https://fyra.bimcc.com:8444"]).
   * Wildcard "*" is explicitly rejected to prevent cross-origin ticket leakage.
   */
  allowedHostOrigins: string[];
  /** Called once the host responds to `MFE_READY` / `fyra:mfe:ready` with context. */
  onInitContext: (ctx: FyraEmbedInitContext, hostOrigin: string) => void | Promise<void>;
  /** Called whenever the host toggles light/dark theme (`MFE_THEME_CHANGE` or context update). */
  onThemeChange?: (theme: FyraMfeTheme, hostOrigin: string, accentColor?: string) => void;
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
const SAFE_TOPIC_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) {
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

function parseContextFields(p: Record<string, unknown>): FyraEmbedInitContext {
  const rawAccent = typeof p.accentColor === "string" ? p.accentColor.trim() : "";
  const rawCaps = Array.isArray(p.hostCapabilities)
    ? p.hostCapabilities.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : undefined;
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
    ...(SAFE_HEX_COLOR_RE.test(rawAccent) ? { accentColor: rawAccent } : {}),
    ...(readSafeThemeTokens(p.themeTokens) ? { themeTokens: readSafeThemeTokens(p.themeTokens) } : {}),
    locale: typeof p.locale === "string" ? p.locale : "zh-CN",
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
    ...(rawCaps ? { hostCapabilities: rawCaps } : {}),
  };
}

/**
 * Returns true if the current page is loaded inside an iframe (FyraX-Web /
 * FyraXCode Studio) or a FyraX-Mobile WebView host (`window.FyraMobileBridge`).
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
    const embedVal = params.get("embed") || params.get("embedded");
    return embedVal === "fyrabox" || embedVal === "fyrax-web" || embedVal === "1" || embedVal === "true";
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
      "createFyraEmbedBridge requires at least one valid http(s) origin in allowedHostOrigins (wildcard '*' is forbidden)."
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

  const handleContextMessage = (rawPayload: Record<string, unknown>, origin: string) => {
    const prev = latestContext;
    const prevTheme = prev?.theme;
    const parsed = parseContextFields(rawPayload);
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
          theme: parsed.theme,
          ...(parsed.accentColor || prev.accentColor
            ? { accentColor: parsed.accentColor || prev.accentColor }
            : {}),
          ...(parsed.themeTokens || prev.themeTokens
            ? { themeTokens: { ...(prev.themeTokens || {}), ...(parsed.themeTokens || {}) } }
            : {}),
          locale: parsed.locale || prev.locale,
          verifyEndpoint: parsed.verifyEndpoint || prev.verifyEndpoint,
          ...(parsed.platform || prev.platform ? { platform: parsed.platform || prev.platform } : {}),
          ...(parsed.surface || prev.surface ? { surface: parsed.surface || prev.surface } : {}),
          ...(parsed.mobileMode || prev.mobileMode
            ? { mobileMode: parsed.mobileMode || prev.mobileMode }
            : {}),
          ...(parsed.hostCapabilities || prev.hostCapabilities
            ? { hostCapabilities: parsed.hostCapabilities || prev.hostCapabilities }
            : {}),
        }
      : parsed;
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

    const originAllowed =
      allowedSet.has(event.origin) ||
      (!isEmbeddedIframe &&
        hasMobileBridge &&
        event.origin === window.location?.origin);
    if (!originAllowed) return;

    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || data.protocol !== FYRA_MFE_PROTOCOL) return;

    // 1. Legacy MFE_INIT_CONTEXT
    if (data.type === "MFE_INIT_CONTEXT" && data.payload && typeof data.payload === "object") {
      handleContextMessage(data.payload as Record<string, unknown>, event.origin);
      return;
    }

    // 2. Canonical ADR-011 fyra:mfe:context
    if (data.type === "fyra:mfe:context") {
      handleContextMessage(data, event.origin);
      return;
    }

    // 3. Legacy MFE_THEME_CHANGE
    if (data.type === "MFE_THEME_CHANGE") {
      const theme: FyraMfeTheme = data.theme === "dark" ? "dark" : "light";
      const accent =
        typeof data.accentColor === "string" && SAFE_HEX_COLOR_RE.test(data.accentColor.trim())
          ? data.accentColor.trim()
          : undefined;
      if (latestContext) {
        latestContext = { ...latestContext, theme, ...(accent ? { accentColor: accent } : {}) };
      }
      options.onThemeChange?.(theme, event.origin, accent);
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
      activeHostOrigin = event.origin;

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
            event.origin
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
        .then(() => handlerRef(payload, event.origin))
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
    hasHostCapability: (capability: string) =>
      Boolean(latestContext?.hostCapabilities?.includes(capability)),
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

export type FyraHostContextPayload = Partial<FyraEmbedInitContext> & {
  readonly theme: FyraMfeTheme;
};

export interface FyraHostBridgeOptions {
  /** Target guest iframe element (or getter returning its contentWindow). */
  iframe: FyraHostIframeLike | (() => Window | null);
  /**
   * Explicit allowlist of trusted guest http(s) origins.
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
    options?: { accentColor?: string; themeTokens?: Readonly<Record<string, string>> }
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
      "createFyraHostBridge requires at least one valid http(s) origin in allowedGuestOrigins (wildcard '*' is forbidden)."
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
    if (!allowedSet.has(event.origin)) return;
    const targetWindow = resolveTargetWindow();
    if (!targetWindow || event.source !== targetWindow) return;

    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || data.protocol !== FYRA_MFE_PROTOCOL) return;

    // 1. Guest ready handshake
    if (data.type === "fyra:mfe:ready" || data.type === "MFE_READY") {
      activeGuestOrigin = event.origin;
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
        event.origin
      );
      return;
    }

    // 2. Auto-height resize
    if (data.type === "fyra:mfe:resize" && typeof data.height === "number" && Number.isFinite(data.height)) {
      activeGuestOrigin = event.origin;
      const clamped = Math.max(1, Math.min(4000, Math.round(data.height)));
      options.onResize?.(clamped, event.origin);
      return;
    }

    // 3. Guest -> Host RPC action
    if (
      data.type === "fyra:mfe:action" &&
      typeof data.requestId === "string" &&
      typeof data.action === "string"
    ) {
      activeGuestOrigin = event.origin;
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
          event.origin
        );
        return;
      }
      const meta: FyraHostActionMeta = {
        requestId,
        ...(typeof data.instanceId === "string" ? { instanceId: data.instanceId } : {}),
        guestOrigin: event.origin,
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
            event.origin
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
            event.origin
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
      options.onEvent?.(topic, data.payload, event.origin);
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
      const canonical = {
        type: "fyra:mfe:context",
        ...ctx,
        theme: ctx.theme === "dark" ? "dark" : "light",
        ...(safeAccent ? { accentColor: safeAccent } : {}),
        ...(safeTokens ? { themeTokens: safeTokens } : {}),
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
            ...(safeAccent ? { accentColor: safeAccent } : {}),
            locale: ctx.locale ?? "zh-CN",
            verifyEndpoint: ctx.verifyEndpoint ?? "",
            ...(ctx.platform ? { platform: ctx.platform } : {}),
            ...(ctx.surface ? { surface: ctx.surface } : {}),
            ...(ctx.mobileMode ? { mobileMode: ctx.mobileMode } : {}),
            ...(ctx.hostCapabilities ? { hostCapabilities: ctx.hostCapabilities } : {}),
          },
        });
      }
      return ok;
    },

    sendTheme(theme, themeOpts) {
      const normalizedTheme: FyraMfeTheme = theme === "dark" ? "dark" : "light";
      const safeAccent =
        typeof themeOpts?.accentColor === "string" &&
        SAFE_HEX_COLOR_RE.test(themeOpts.accentColor.trim())
          ? themeOpts.accentColor.trim()
          : undefined;
      const safeTokens = readSafeThemeTokens(themeOpts?.themeTokens);
      const sentCanonical = postToGuest({
        type: "fyra:mfe:context",
        theme: normalizedTheme,
        ...(safeAccent ? { accentColor: safeAccent } : {}),
        ...(safeTokens ? { themeTokens: safeTokens } : {}),
      });
      const sentLegacy = postToGuest({
        type: "MFE_THEME_CHANGE",
        theme: normalizedTheme,
        ...(safeAccent ? { accentColor: safeAccent } : {}),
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
