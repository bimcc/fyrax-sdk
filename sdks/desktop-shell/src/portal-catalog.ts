import type {
  DesktopLitePortalApp,
  DesktopLitePortalAppDesktopSurface,
  DesktopLitePortalAppSurface,
  DesktopLitePortalCatalogResult,
} from "./bridge-types.js";
import { isSafeExternalUrl } from "./config.js";
import {
  readFirstNonEmptyString,
  readFirstObject,
  requestFyraxbaseJson,
  type FyraxbaseAuthHeaders,
} from "./http-client.js";

const DEFAULT_PORTAL_CATALOG_TTL_MS = 60_000;

function extractSafeHttpOrigin(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("*") || !isSafeExternalUrl(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto !== "https:" && proto !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function readSafeUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeExternalUrl(trimmed)) return undefined;
  return trimmed;
}

function normalizeSurface(raw: unknown): DesktopLitePortalAppSurface | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const launchUrl = readSafeUrl(obj.launchUrl ?? obj.launch_url);
  const entryUrl = readSafeUrl(obj.entryUrl ?? obj.entry_url);
  const mode = readFirstNonEmptyString(obj, ["mode"]);
  return {
    enabled: obj.enabled !== false,
    ...(launchUrl ? { launchUrl } : {}),
    ...(entryUrl ? { entryUrl } : {}),
    ...(mode ? { mode } : {}),
  };
}

function normalizeDesktopSurface(
  raw: unknown,
  fallbackLaunchUrl: string,
  fallbackProtocolUrl?: string,
  fallbackDownloadUrl?: string
): DesktopLitePortalAppDesktopSurface {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : undefined;
  const launchUrl = readSafeUrl(obj?.launchUrl ?? obj?.launch_url) ?? fallbackLaunchUrl;
  const entryUrl = readSafeUrl(obj?.entryUrl ?? obj?.entry_url);
  const protocolUrl =
    readFirstNonEmptyString(obj, ["protocolUrl", "protocol_url"]) ?? fallbackProtocolUrl;
  const downloadUrl =
    readSafeUrl(obj?.downloadUrl ?? obj?.download_url) ?? fallbackDownloadUrl;
  const mode = readFirstNonEmptyString(obj, ["mode"]);
  const enabled = obj ? obj.enabled !== false : true;
  return {
    enabled,
    ...(launchUrl ? { launchUrl } : {}),
    ...(entryUrl ? { entryUrl } : {}),
    ...(protocolUrl ? { protocolUrl } : {}),
    ...(downloadUrl ? { downloadUrl } : {}),
    ...(mode ? { mode } : {}),
  };
}

function extractMcpEndpoints(appObj: Record<string, unknown>): string[] {
  const aiObj = readFirstObject(appObj, ["ai"]);
  const rawList: unknown[] = [];
  if (Array.isArray(appObj.mcpEndpoints)) rawList.push(...appObj.mcpEndpoints);
  if (Array.isArray(appObj.mcp_endpoints)) rawList.push(...appObj.mcp_endpoints);
  if (typeof appObj.mcpEndpoint === "string") rawList.push(appObj.mcpEndpoint);
  if (typeof appObj.mcp_endpoint === "string") rawList.push(appObj.mcp_endpoint);
  if (Array.isArray(aiObj?.mcpEndpoints)) rawList.push(...aiObj.mcpEndpoints);
  if (typeof aiObj?.mcpEndpoint === "string") rawList.push(aiObj.mcpEndpoint);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const candidate of rawList) {
    const safe = readSafeUrl(candidate);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      out.push(safe);
    }
  }
  return out;
}

function normalizePortalApp(raw: unknown): DesktopLitePortalApp | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const appKey = readFirstNonEmptyString(obj, ["appKey", "app_key", "key", "id"]);
  const name = readFirstNonEmptyString(obj, ["name", "displayName", "title"]) ?? appKey;
  const rawSurfaces = readFirstObject(obj, ["surfaces"]);
  const desktopSurfaceRaw = readFirstObject(rawSurfaces, ["desktop"]);
  const rawLaunchUrl =
    readSafeUrl(obj.launchUrl ?? obj.launch_url) ??
    readSafeUrl(desktopSurfaceRaw?.launchUrl ?? desktopSurfaceRaw?.launch_url) ??
    readSafeUrl(desktopSurfaceRaw?.entryUrl ?? desktopSurfaceRaw?.entry_url);

  if (!appKey || !name || !rawLaunchUrl) {
    return null;
  }

  const origin = extractSafeHttpOrigin(obj.origin) ?? extractSafeHttpOrigin(rawLaunchUrl);
  if (!origin) {
    return null;
  }

  const subtitle = readFirstNonEmptyString(obj, ["subtitle", "description"]);
  const category = readFirstNonEmptyString(obj, ["category"]);
  const categoryLabel = readFirstNonEmptyString(obj, ["categoryLabel", "category_label"]);
  const icon = readFirstNonEmptyString(obj, ["icon"]);
  const accent = readFirstNonEmptyString(obj, ["accent"]);
  const oidcClientId = readFirstNonEmptyString(obj, ["oidcClientId", "oidc_client_id", "clientId", "client_id"]);
  const embedMode = readFirstNonEmptyString(obj, ["embedMode", "embed_mode"]);
  const embedEntryQuery =
    readFirstNonEmptyString(obj, ["embedEntryQuery", "embed_entry_query", "embedParam", "embed_param"]) ??
    (() => {
      const entryCandidate = readSafeUrl(desktopSurfaceRaw?.entryUrl ?? desktopSurfaceRaw?.entry_url);
      if (!entryCandidate) return undefined;
      try {
        const search = new URL(entryCandidate).search.replace(/^\?/, "");
        return search || undefined;
      } catch {
        return undefined;
      }
    })();
  const workspaceMode = readFirstNonEmptyString(obj, ["workspaceMode", "workspace_mode"]);
  const passWorkspaceParam =
    typeof obj.passWorkspaceParam === "boolean"
      ? obj.passWorkspaceParam
      : typeof obj.pass_workspace_param === "boolean"
        ? obj.pass_workspace_param
        : undefined;
  const tags = Array.isArray(obj.tags)
    ? obj.tags
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim())
    : undefined;

  const fallbackProtocolUrl = readFirstNonEmptyString(obj, ["desktopProtocolUrl", "desktop_protocol_url"]);
  const fallbackDownloadUrl = readSafeUrl(obj.desktopDownloadUrl ?? obj.desktop_download_url);

  const webSurface = normalizeSurface(rawSurfaces?.web);
  const mobileSurface = normalizeSurface(rawSurfaces?.mobile);
  const desktopSurface = normalizeDesktopSurface(
    desktopSurfaceRaw,
    rawLaunchUrl,
    fallbackProtocolUrl,
    fallbackDownloadUrl
  );

  return {
    appKey,
    name,
    ...(subtitle ? { subtitle } : {}),
    ...(category ? { category } : {}),
    ...(categoryLabel ? { categoryLabel } : {}),
    ...(icon ? { icon } : {}),
    ...(accent ? { accent } : {}),
    launchUrl: rawLaunchUrl,
    origin,
    ...(oidcClientId ? { oidcClientId } : {}),
    ...(embedMode ? { embedMode } : {}),
    ...(embedEntryQuery ? { embedEntryQuery } : {}),
    mcpEndpoints: extractMcpEndpoints(obj),
    ...(workspaceMode ? { workspaceMode } : {}),
    ...(passWorkspaceParam !== undefined ? { passWorkspaceParam } : {}),
    ...(tags && tags.length > 0 ? { tags } : {}),
    surfaces: {
      ...(webSurface ? { web: webSurface } : {}),
      desktop: desktopSurface,
      ...(mobileSurface ? { mobile: mobileSurface } : {}),
    },
  };
}

export interface FetchPortalCatalogOptions {
  fyraxbaseOrigin: string;
  fetchImpl?: typeof fetch;
  authHeaders?: FyraxbaseAuthHeaders;
  now?: () => Date;
}

/**
 * Fetches `<fyraxbaseOrigin>/api/v1/public/portal-catalog` and extracts validated
 * HTTPS / loopback portal app origins for dynamic runtime allowlist registration.
 */
export async function fetchPortalCatalog(
  options: FetchPortalCatalogOptions
): Promise<DesktopLitePortalCatalogResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? (() => new Date());

  const res = await requestFyraxbaseJson(
    options.fyraxbaseOrigin,
    fetchImpl,
    "GET",
    "/api/v1/public/portal-catalog",
    undefined,
    options.authHeaders
  );

  const data = res.data;
  const rawApps = Array.isArray(data.apps)
    ? data.apps
    : Array.isArray(data.items)
      ? data.items
      : [];

  const apps: DesktopLitePortalApp[] = [];
  const allowedOriginSet = new Set<string>();

  for (const entry of rawApps) {
    const normalized = normalizePortalApp(entry);
    if (!normalized) continue;
    apps.push(normalized);
    allowedOriginSet.add(normalized.origin);
    const desktopOrigin = extractSafeHttpOrigin(normalized.surfaces.desktop.launchUrl);
    if (desktopOrigin) allowedOriginSet.add(desktopOrigin);
    const desktopEntryOrigin = extractSafeHttpOrigin(normalized.surfaces.desktop.entryUrl);
    if (desktopEntryOrigin) allowedOriginSet.add(desktopEntryOrigin);
    const webOrigin = extractSafeHttpOrigin(normalized.surfaces.web?.launchUrl);
    if (webOrigin) allowedOriginSet.add(webOrigin);
  }

  const rawRedirectOrigins = data.allowedRedirectOrigins ?? data.allowed_redirect_origins;
  if (Array.isArray(rawRedirectOrigins)) {
    for (const rawOrigin of rawRedirectOrigins) {
      const safeOrigin = extractSafeHttpOrigin(rawOrigin);
      if (safeOrigin) {
        allowedOriginSet.add(safeOrigin);
      }
    }
  }

  const version =
    typeof data.version === "number" && Number.isFinite(data.version)
      ? Math.trunc(data.version)
      : 1;

  const brandName = readFirstNonEmptyString(data, ["brandName", "brand_name"]);
  const brandTagline = readFirstNonEmptyString(data, ["brandTagline", "brand_tagline"]);
  const updatedAt = readFirstNonEmptyString(data, ["updatedAt", "updated_at"]);
  const desktopDownloadUrl = readSafeUrl(data.desktopDownloadUrl ?? data.desktop_download_url);

  return {
    enabled: data.enabled !== false,
    version,
    ...(updatedAt ? { updatedAt } : {}),
    fetchedAt: now().toISOString(),
    ...(brandName ? { brandName } : {}),
    ...(brandTagline ? { brandTagline } : {}),
    ...(desktopDownloadUrl ? { desktopDownloadUrl } : {}),
    allowedOrigins: Array.from(allowedOriginSet),
    apps,
  };
}

export interface PortalCatalogManagerOptions {
  getFyraxbaseOrigin: () => string;
  getAuthHeaders?: () => FyraxbaseAuthHeaders | undefined;
  fetchImpl?: typeof fetch;
  ttlMs?: number;
  now?: () => Date;
  onOriginsDiscovered?: (origins: string[]) => void;
}

export class PortalCatalogManager {
  private readonly getFyraxbaseOrigin: () => string;
  private readonly getAuthHeaders?: () => FyraxbaseAuthHeaders | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly ttlMs: number;
  private readonly now: () => Date;
  private readonly onOriginsDiscovered?: (origins: string[]) => void;
  private cached: { origin: string; fetchedAtMs: number; result: DesktopLitePortalCatalogResult } | null = null;

  constructor(options: PortalCatalogManagerOptions) {
    this.getFyraxbaseOrigin = options.getFyraxbaseOrigin;
    this.getAuthHeaders = options.getAuthHeaders;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.ttlMs = options.ttlMs ?? DEFAULT_PORTAL_CATALOG_TTL_MS;
    this.now = options.now ?? (() => new Date());
    this.onOriginsDiscovered = options.onOriginsDiscovered;
  }

  clearCache(): void {
    this.cached = null;
  }

  getCachedCatalog(): DesktopLitePortalCatalogResult | null {
    return this.cached?.result ?? null;
  }

  findAppByKey(appKey: string): DesktopLitePortalApp | undefined {
    const clean = appKey.trim();
    if (!clean || !this.cached) return undefined;
    return this.cached.result.apps.find((a) => a.appKey === clean);
  }

  async getCatalog(options: { forceRefresh?: boolean } = {}): Promise<DesktopLitePortalCatalogResult> {
    const activeOrigin = this.getFyraxbaseOrigin().replace(/\/+$/, "");
    const nowMs = this.now().getTime();
    if (
      !options.forceRefresh &&
      this.cached &&
      this.cached.origin === activeOrigin &&
      nowMs - this.cached.fetchedAtMs < this.ttlMs
    ) {
      return this.cached.result;
    }

    const result = await fetchPortalCatalog({
      fyraxbaseOrigin: activeOrigin,
      fetchImpl: this.fetchImpl,
      authHeaders: this.getAuthHeaders?.(),
      now: this.now,
    });

    this.cached = {
      origin: activeOrigin,
      fetchedAtMs: nowMs,
      result,
    };
    if (result.allowedOrigins.length > 0) {
      this.onOriginsDiscovered?.(result.allowedOrigins);
    }
    return result;
  }
}
