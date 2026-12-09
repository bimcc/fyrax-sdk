import type {
  AppWorkspaceMode,
  EffectiveMobileSurface,
  PortalCatalogApp,
  TenantAppSurfacePolicy,
} from "./types.js";

const NATIVE_MOBILE_APP_KEYS = new Set(["fyrachat", "fyrafilebox", "guava-ar"]);

/**
 * Deterministic ADR-012 mobile visibility & launch URL resolver shared across
 * Web Admin Console, FyraX-Web, FyraX-Desktop, and FyraX-Mobile.
 *
 * Precedence:
 *   effectiveEnabled = tenantOverride.mobileEnabled
 *     ?? catalogApp.surfaces.mobile.enabled
 *     ?? (mode !== "desktop_only")
 */
export function resolveEffectiveMobileSurface(
  app: Pick<PortalCatalogApp, "appKey" | "launchUrl" | "surfaces">,
  override?: Pick<TenantAppSurfacePolicy, "mobileEnabled" | "mobileLaunchUrl"> | null
): EffectiveMobileSurface {
  const key = (app.appKey || "").trim().toLowerCase();
  const declaredMode = (app.surfaces?.mobile?.mode || "").trim().toLowerCase();
  const mode: EffectiveMobileSurface["mode"] =
    declaredMode === "native" ||
    declaredMode === "dedicated_h5" ||
    declaredMode === "responsive_web" ||
    declaredMode === "desktop_only"
      ? declaredMode
      : NATIVE_MOBILE_APP_KEYS.has(key)
        ? "native"
        : "responsive_web";

  let enabled = mode !== "desktop_only";
  if (typeof app.surfaces?.mobile?.enabled === "boolean") {
    enabled = app.surfaces.mobile.enabled;
  }
  if (typeof override?.mobileEnabled === "boolean") {
    enabled = override.mobileEnabled;
  }

  const launchUrl =
    (override?.mobileLaunchUrl || "").trim() ||
    (app.surfaces?.mobile?.launchUrl || "").trim() ||
    (app.launchUrl || "").trim();

  return { mode, enabled, launchUrl };
}

/**
 * Resolves effective workspace scope mode (`not_required` | `optional` | `required`)
 * applying tenant override -> app declaration -> safe fallback (`optional`).
 */
export function resolveEffectiveWorkspaceMode(
  app: { workspaceMode?: AppWorkspaceMode | string; passWorkspaceParam?: boolean },
  override?: Pick<TenantAppSurfacePolicy, "workspaceModeOverride"> | null,
  fallback: "not_required" | "optional" | "required" = "optional"
): "not_required" | "optional" | "required" {
  const normalize = (raw?: string | null): "not_required" | "optional" | "required" | null => {
    const v = (raw || "").trim().toLowerCase();
    if (v === "not_required" || v === "optional" || v === "required") return v;
    return null;
  };
  return normalize(override?.workspaceModeOverride) ?? normalize(app.workspaceMode) ?? fallback;
}
