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
  tenantId: string;
  tenantCode: string;
  workspaceId: string;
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

function readSafeThemeTokens(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && /^--fyra-[a-z0-9-]+$/i.test(k) && v.trim().length <= 128) {
      out[k] = v.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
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
    tenantId: typeof p.tenantId === "string" ? p.tenantId : "",
    tenantCode: typeof p.tenantCode === "string" ? p.tenantCode : "",
    workspaceId: typeof p.workspaceId === "string" ? p.workspaceId : "",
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
          tenantId: parsed.tenantId || prev.tenantId,
          tenantCode: parsed.tenantCode || prev.tenantCode,
          workspaceId: parsed.workspaceId || prev.workspaceId,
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
    if (destroyed) return;
    const originAllowed =
      allowedSet.has(event.origin) ||
      (typeof window !== "undefined" &&
        event.origin === window.location?.origin &&
        Boolean((window as unknown as Record<string, unknown>).FyraMobileBridge));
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

    // 5. Cross-app event bus (fyra:mfe:event)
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

  const sendReady = (meta?: { title?: string; height?: number; capabilities?: string[] }) => {
    if (destroyed) return;
    const caps = (meta?.capabilities || options.capabilities || []).slice(0, 32);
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
      if (typeof window !== "undefined") {
        window.removeEventListener("message", handleMessage);
      }
    },
    get isEmbedded() {
      return embedded;
    },
  };
}
