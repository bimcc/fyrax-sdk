import {
  FYRA_DESKTOP_APP_ORIGIN,
  createFyraEmbedAuthController,
  createFyraEmbedBridge,
  isEmbeddedInFyraBox,
  type FyraEmbedAuthControllerHandle,
  type FyraEmbedBridgeHandle,
  type FyraEmbedInitContext,
} from "@fyraopen/fyrax-sdk/embed";

export type LegacyModuleKey = "quality" | "safety";

export interface LegacyUserSession {
  userId: string;
  username: string;
  displayName: string;
  tenantId: string;
  workspaceId: string;
  roles: string[];
}

export interface EmbedLayoutState {
  isEmbedded: boolean;
  hideLegacyTopbar: boolean;
  hideLegacySidebar: boolean;
  activeModule: LegacyModuleKey;
}

const VALID_MODULES = new Set<LegacyModuleKey>(["quality", "safety"]);

/**
 * Resolves module-level iframe embedding parameters (`?embed=1&module=quality`)
 * so the legacy Vue 3 shell hides duplicate topbar/sidebar chrome when hosted in FyraX.
 */
export function resolveEmbedLayoutState(search: string = window.location.search): EmbedLayoutState {
  const params = new URLSearchParams(search);
  const embedFlag = (params.get("embed") || "").trim().toLowerCase();
  const isEmbedded =
    isEmbeddedInFyraBox() ||
    embedFlag === "1" ||
    embedFlag === "true" ||
    embedFlag === "fyrabox";
  const rawModule = (params.get("module") || "quality").trim().toLowerCase() as LegacyModuleKey;
  const activeModule: LegacyModuleKey = VALID_MODULES.has(rawModule) ? rawModule : "quality";

  return {
    isEmbedded,
    hideLegacyTopbar: isEmbedded,
    hideLegacySidebar: isEmbedded,
    activeModule,
  };
}

export interface InitLegacyFyraEmbedOptions {
  /** Strict allowlist of trusted Fyra host origins (NEVER pass "*"). */
  allowedHostOrigins?: string[];
  /** Called whenever the host requests SPA module navigation (`quality` / `safety`). */
  onModuleNavigate?: (moduleKey: LegacyModuleKey, route: string) => void;
  /** Called after local PHP session is cleared due to host `session.logout` broadcast. */
  onSessionCleared?: () => void;
  /** Called when host toggles light/dark theme. */
  onThemeChange?: (theme: "light" | "dark") => void;
}

export interface LegacyFyraEmbedRuntime {
  readonly layout: EmbedLayoutState;
  readonly bridge: FyraEmbedBridgeHandle | null;
  readonly authController: FyraEmbedAuthControllerHandle<LegacyUserSession>;
  bootstrap: () => Promise<LegacyUserSession | null>;
  destroy: () => void;
}

/**
 * Boots the canonical `fyra.mfe.v1` bridge + serialized `createFyraEmbedAuthController`
 * for a legacy Vue 3 + PHP application.
 */
export function initLegacyFyraEmbed(
  options: InitLegacyFyraEmbedOptions = {}
): LegacyFyraEmbedRuntime {
  const layout = resolveEmbedLayoutState();
  const allowedHostOrigins = options.allowedHostOrigins?.length
    ? options.allowedHostOrigins
    : ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN];

  let bridge: FyraEmbedBridgeHandle | null = null;
  let controllerRef: FyraEmbedAuthControllerHandle<LegacyUserSession> | null = null;

  if (layout.isEmbedded) {
    bridge = createFyraEmbedBridge({
      allowedHostOrigins,
      capabilities: ["spa-navigate", "dirty-guard"],
      onInitContext(ctx: FyraEmbedInitContext, hostOrigin: string) {
        void controllerRef?.handleHostContext(ctx, hostOrigin);
      },
      onContext(ctx: FyraEmbedInitContext, hostOrigin: string) {
        void controllerRef?.handleHostContext(ctx, hostOrigin);
      },
      onNavigate(payload) {
        const key = (payload.moduleKey || payload.route.replace(/^\/+/, "")).toLowerCase();
        const targetModule: LegacyModuleKey = VALID_MODULES.has(key as LegacyModuleKey)
          ? (key as LegacyModuleKey)
          : "quality";
        options.onModuleNavigate?.(targetModule, payload.route);
        return { navigated: true, moduleKey: targetModule };
      },
      onThemeChange(theme) {
        options.onThemeChange?.(theme);
      },
    });
  }

  const authController = createFyraEmbedAuthController<LegacyUserSession>({
    bridge: () => bridge,
    isEmbedded: () => layout.isEmbedded,
    appId: "legacy-quality-php",
    getSessionWorkspaceId: (session) => session.workspaceId,
    async exchangeTicket(ticket, ctx) {
      const response = await fetch("/api/fyra/embed-exchange.php", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ticket,
          workspaceId: ctx.workspaceId,
          moduleKey: layout.activeModule,
        }),
        signal: ctx.signal,
      });
      if (!response.ok) {
        throw new Error(`embed_exchange_http_${response.status}`);
      }
      const data = (await response.json()) as { authenticated?: boolean; session?: LegacyUserSession };
      if (!data.authenticated || !data.session) {
        return null;
      }
      return data.session;
    },
    async onSessionLogout() {
      // Tear down the legacy PHP session cookie cleanly when the Fyra host signs out.
      try {
        await fetch("/api/fyra/embed-exchange.php?action=logout", {
          method: "POST",
          credentials: "include",
        });
      } catch {
        // Ignore network errors during host-initiated logout teardown.
      }
      options.onSessionCleared?.();
    },
  });

  controllerRef = authController;

  return {
    layout,
    bridge,
    authController,
    async bootstrap() {
      const params = new URLSearchParams(window.location.search);
      const urlTicket = params.get("ticket") || params.get("embed_ticket") || undefined;
      return authController.bootstrap({
        urlTicket,
        async restore(signal) {
          const res = await fetch("/api/fyra/embed-exchange.php?action=me", {
            credentials: "include",
            signal,
          });
          if (!res.ok) return null;
          const body = (await res.json()) as { authenticated?: boolean; session?: LegacyUserSession };
          return body.authenticated && body.session ? body.session : null;
        },
      });
    },
    destroy() {
      authController.destroy();
      bridge?.destroy();
    },
  };
}
