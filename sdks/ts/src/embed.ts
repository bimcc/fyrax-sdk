/**
 * Zero-dependency browser-side bridge for FyraX-Web / FyraXCode Studio iframe integration
 * implementing the canonical `fyra.mfe.v1` postMessage handshake protocol.
 *
 * Security guarantees:
 * - Never sends or accepts `targetOrigin = "*"` (strict allowlist of trusted host origins).
 * - Never handles or stores `client_secret` in the browser; delivers the 30-second one-shot
 *   `ticket` to the guest app so the guest's own backend calls
 *   `POST /api/v1/oauth2/embed-tickets:verify`.
 */

export const FYRA_MFE_PROTOCOL = "fyra.mfe.v1" as const;

export type FyraMfeTheme = "light" | "dark";

export interface FyraEmbedInitContext {
  /** 30-second single-use ticket; MUST be verified server-side via /api/v1/oauth2/embed-tickets:verify */
  ticket: string;
  clientId: string;
  moduleKey: string;
  tenantId: string;
  tenantCode: string;
  workspaceId: string;
  theme: FyraMfeTheme;
  locale: string;
  verifyEndpoint: string;
}

export interface FyraEmbedBridgeOptions {
  /**
   * Explicit list of trusted FyraX-Web / host origins (e.g. ["https://fyra.bimcc.com:8444"]).
   * Wildcard "*" is explicitly rejected to prevent cross-origin ticket leakage.
   */
  allowedHostOrigins: string[];
  /** Called once the host responds to `MFE_READY` with `MFE_INIT_CONTEXT`. */
  onInitContext: (ctx: FyraEmbedInitContext, hostOrigin: string) => void | Promise<void>;
  /** Called whenever the host toggles light/dark theme (`MFE_THEME_CHANGE`). */
  onThemeChange?: (theme: FyraMfeTheme, hostOrigin: string) => void;
  /** Optional handshake timeout in milliseconds (default 10000ms). */
  timeoutMs?: number;
  /** Called if the host does not respond within `timeoutMs`. */
  onTimeout?: () => void;
}

export interface FyraEmbedBridgeHandle {
  /** Sends `MFE_READY` to each allowed host origin via `window.parent.postMessage`. */
  sendReady: () => void;
  /** Detaches listeners and timers cleanly (call on component unmount). */
  destroy: () => void;
  /** True when the current window is embedded inside a parent frame. */
  readonly isEmbedded: boolean;
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Returns true if the current page is loaded inside an iframe (e.g. FyraX-Web or FyraXCode Studio).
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
    const params = new URLSearchParams(window.location.search);
    return params.get("embed") === "fyrabox" || params.get("embed") === "1";
  } catch {
    return false;
  }
}

/**
 * Connects an embedded web application to its FyraX-Web / FyraXCode Studio host shell over `fyra.mfe.v1`.
 *
 * Typical usage:
 * ```ts
 * import { createFyraEmbedBridge } from "@fyraxbase/sdk/embed";
 *
 * const bridge = createFyraEmbedBridge({
 *   allowedHostOrigins: ["https://fyra.bimcc.com:8444"],
 *   async onInitContext(ctx) {
 *     // Exchange 30s one-shot ticket via YOUR OWN backend (never put client_secret in frontend!)
 *     await fetch("/api/auth/fyra-embed-login", {
 *       method: "POST",
 *       headers: { "Content-Type": "application/json" },
 *       body: JSON.stringify({ ticket: ctx.ticket, workspaceId: ctx.workspaceId }),
 *     });
 *     document.documentElement.dataset.theme = ctx.theme;
 *   },
 *   onThemeChange(theme) {
 *     document.documentElement.dataset.theme = theme;
 *   },
 * });
 * ```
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

  let connected = false;
  let destroyed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const handleMessage = (event: MessageEvent) => {
    if (destroyed) return;
    if (!allowedSet.has(event.origin)) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || data.protocol !== FYRA_MFE_PROTOCOL) return;

    if (data.type === "MFE_INIT_CONTEXT" && data.payload && typeof data.payload === "object") {
      const p = data.payload as Record<string, unknown>;
      const ticket = typeof p.ticket === "string" ? p.ticket.trim() : "";
      if (!ticket) return;
      connected = true;
      clearTimer();
      const ctx: FyraEmbedInitContext = {
        ticket,
        clientId: typeof p.clientId === "string" ? p.clientId : "",
        moduleKey: typeof p.moduleKey === "string" ? p.moduleKey : "",
        tenantId: typeof p.tenantId === "string" ? p.tenantId : "",
        tenantCode: typeof p.tenantCode === "string" ? p.tenantCode : "",
        workspaceId: typeof p.workspaceId === "string" ? p.workspaceId : "",
        theme: p.theme === "dark" ? "dark" : "light",
        locale: typeof p.locale === "string" ? p.locale : "zh-CN",
        verifyEndpoint: typeof p.verifyEndpoint === "string" ? p.verifyEndpoint : "",
      };
      void options.onInitContext(ctx, event.origin);
      return;
    }

    if (data.type === "MFE_THEME_CHANGE" && options.onThemeChange) {
      const theme: FyraMfeTheme = data.theme === "dark" ? "dark" : "light";
      options.onThemeChange(theme, event.origin);
    }
  };

  const sendReady = () => {
    if (destroyed || typeof window === "undefined" || !window.parent || window.parent === window) {
      return;
    }
    for (const origin of normalizedOrigins) {
      try {
        window.parent.postMessage(
          {
            protocol: FYRA_MFE_PROTOCOL,
            type: "MFE_READY",
          },
          origin
        );
      } catch {
        // Ignore cross-origin mismatch when multiple allowed host origins are configured
      }
    }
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
    destroy() {
      destroyed = true;
      clearTimer();
      if (typeof window !== "undefined") {
        window.removeEventListener("message", handleMessage);
      }
    },
    get isEmbedded() {
      return embedded;
    },
  };
}
