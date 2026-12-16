import type {
  DesktopLiteUpdateReleaseInfo,
  DesktopLiteUpdaterState,
} from "./bridge-types.js";
import { isSafeExternalUrl, type DesktopLiteConfig } from "./config.js";
import { DEFAULT_HTTP_TIMEOUT_MS, readFirstNonEmptyString, readFirstObject } from "./http-client.js";

export const DEFAULT_UPDATER_PACKAGE_NAME = "fyrax-desktop-lite" as const;
export const DEFAULT_UPDATER_CHANNEL = "stable" as const;

export function mapNodePlatformToReleasePlatform(platform: string): string {
  const lower = platform.toLowerCase();
  if (lower === "win32" || lower === "windows") return "windows";
  if (lower === "darwin" || lower === "macos") return "macos";
  if (lower === "linux") return "linux";
  if (lower === "android") return "android";
  return lower;
}

export function mapNodeArchToReleaseArch(arch: string): string {
  const lower = arch.toLowerCase();
  if (lower === "x64" || lower === "amd64") return "x64";
  if (lower === "arm64" || lower === "aarch64") return "arm64";
  if (lower === "universal") return "universal";
  return lower;
}

export function resolveUpdatesCheckUrl(
  config: DesktopLiteConfig,
  activeFyraxbaseOrigin: string
): string {
  const rawFeed = config.autoUpdate.feedUrl?.trim();
  if (rawFeed) {
    const clean = rawFeed.replace(/\/+$/, "");
    if (clean.endsWith("/api/v1/updates/check")) {
      return clean;
    }
    try {
      const parsed = new URL(clean);
      if (parsed.pathname === "/" || parsed.pathname === "") {
        return `${parsed.origin}/api/v1/updates/check`;
      }
      return `${clean}/api/v1/updates/check`;
    } catch {
      return `${activeFyraxbaseOrigin.replace(/\/+$/, "")}/api/v1/updates/check`;
    }
  }
  return `${activeFyraxbaseOrigin.replace(/\/+$/, "")}/api/v1/updates/check`;
}

function resolveDownloadUrl(rawDownloadUrl: string | undefined, checkEndpointUrl: string): string | undefined {
  if (!rawDownloadUrl) return undefined;
  const trimmed = rawDownloadUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) {
    try {
      const baseOrigin = new URL(checkEndpointUrl).origin;
      const full = `${baseOrigin}${trimmed}`;
      return isSafeExternalUrl(full) ? full : undefined;
    } catch {
      return undefined;
    }
  }
  return isSafeExternalUrl(trimmed) ? trimmed : undefined;
}

export interface DesktopUpdaterManagerOptions {
  config: DesktopLiteConfig;
  getFyraxbaseOrigin: () => string;
  fetchImpl?: typeof fetch;
  platform?: string;
  arch?: string;
  now?: () => Date;
  onAutoUpdateCheck?: (config: DesktopLiteConfig) => Promise<void> | void;
}

/**
 * FyraRelease Auto-Updater client calling:
 *   `GET <releaseOrigin>/api/v1/updates/check?package=...&platform=...&arch=...&channel=...&currentVersion=...`
 *
 * Security invariant: NEVER forwards user FyraBase `Authorization` or `Cookie` headers
 * to public software release endpoints.
 */
export class DesktopUpdaterManager {
  private readonly config: DesktopLiteConfig;
  private readonly getFyraxbaseOrigin: () => string;
  private readonly fetchImpl: typeof fetch;
  private readonly platform: string;
  private readonly arch: string;
  private readonly now: () => Date;
  private readonly onAutoUpdateCheck?: (config: DesktopLiteConfig) => Promise<void> | void;
  private state: DesktopLiteUpdaterState;

  constructor(options: DesktopUpdaterManagerOptions) {
    this.config = options.config;
    this.getFyraxbaseOrigin = options.getFyraxbaseOrigin;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.platform = mapNodePlatformToReleasePlatform(options.platform ?? process.platform);
    this.arch = mapNodeArchToReleaseArch(options.arch ?? process.arch);
    this.now = options.now ?? (() => new Date());
    this.onAutoUpdateCheck = options.onAutoUpdateCheck;

    const packageName = options.config.autoUpdate.packageName || DEFAULT_UPDATER_PACKAGE_NAME;
    const channel = options.config.autoUpdate.channel || DEFAULT_UPDATER_CHANNEL;
    this.state = {
      status: "idle",
      enabled: Boolean(options.config.autoUpdate.enabled),
      currentVersion: options.config.version,
      packageName,
      platform: this.platform,
      arch: this.arch,
      channel,
      feedUrl: resolveUpdatesCheckUrl(options.config, options.getFyraxbaseOrigin()),
      updateAvailable: false,
    };
  }

  getState(): DesktopLiteUpdaterState {
    return {
      ...this.state,
      feedUrl: resolveUpdatesCheckUrl(this.config, this.getFyraxbaseOrigin()),
      ...(this.state.release
        ? {
            release: {
              ...this.state.release,
              ...(this.state.release.notes ? { notes: { ...this.state.release.notes } } : {}),
            },
          }
        : {}),
    };
  }

  async checkForUpdates(): Promise<DesktopLiteUpdaterState> {
    const checkEndpoint = resolveUpdatesCheckUrl(this.config, this.getFyraxbaseOrigin());
    const packageName = this.config.autoUpdate.packageName || DEFAULT_UPDATER_PACKAGE_NAME;
    const channel = this.config.autoUpdate.channel || DEFAULT_UPDATER_CHANNEL;

    this.state = {
      ...this.state,
      status: "checking",
      feedUrl: checkEndpoint,
      error: undefined,
    };

    if (this.onAutoUpdateCheck) {
      await Promise.resolve(this.onAutoUpdateCheck(this.config));
    }

    const requestUrl = new URL(checkEndpoint);
    requestUrl.searchParams.set("package", packageName);
    requestUrl.searchParams.set("platform", this.platform);
    requestUrl.searchParams.set("arch", this.arch);
    requestUrl.searchParams.set("channel", channel);
    requestUrl.searchParams.set("version", this.config.version);
    requestUrl.searchParams.set("currentVersion", this.config.version);

    try {
      const response = await this.fetchImpl(requestUrl.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(DEFAULT_HTTP_TIMEOUT_MS),
      });

      const text = await response.text();
      let parsed: Record<string, unknown> = {};
      if (text) {
        try {
          const raw = JSON.parse(text);
          if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            parsed = raw as Record<string, unknown>;
          }
        } catch {
          parsed = {};
        }
      }

      if (!response.ok) {
        throw new Error(
          readFirstNonEmptyString(parsed, ["message", "error"]) ||
            `Update check failed (${response.status}).`
        );
      }

      const updateAvailable =
        parsed.updateAvailable === true || parsed.update_available === true;
      const releaseObj = readFirstObject(parsed, ["release"]);
      const checkedAt = this.now().toISOString();

      let release: DesktopLiteUpdateReleaseInfo | undefined;
      if (updateAvailable && releaseObj) {
        const version = readFirstNonEmptyString(releaseObj, ["version"]);
        if (version) {
          const notesObj = readFirstObject(releaseObj, ["notes"]);
          const zh = readFirstNonEmptyString(notesObj, ["zh", "zh-CN"]);
          const en = readFirstNonEmptyString(notesObj, ["en", "en-US"]);
          const downloadUrl = resolveDownloadUrl(
            readFirstNonEmptyString(releaseObj, ["downloadUrl", "download_url"]),
            checkEndpoint
          );
          const id = readFirstNonEmptyString(releaseObj, ["id"]);
          const appKey = readFirstNonEmptyString(releaseObj, ["appKey", "app_key"]);
          const filename = readFirstNonEmptyString(releaseObj, ["filename"]);
          const sha256 = readFirstNonEmptyString(releaseObj, ["sha256"]);
          const sha512 = readFirstNonEmptyString(releaseObj, ["sha512"]);
          const publishedAt = readFirstNonEmptyString(releaseObj, ["publishedAt", "published_at"]);
          const size =
            typeof releaseObj.size === "number" && Number.isSafeInteger(releaseObj.size) && releaseObj.size > 0
              ? releaseObj.size
              : undefined;

          release = {
            ...(id ? { id } : {}),
            ...(appKey ? { appKey } : {}),
            packageName:
              readFirstNonEmptyString(releaseObj, ["package", "packageName"]) ?? packageName,
            version,
            platform: readFirstNonEmptyString(releaseObj, ["platform"]) ?? this.platform,
            arch: readFirstNonEmptyString(releaseObj, ["arch"]) ?? this.arch,
            channel: readFirstNonEmptyString(releaseObj, ["channel"]) ?? channel,
            ...(filename ? { filename } : {}),
            ...(size !== undefined ? { size } : {}),
            ...(sha256 ? { sha256 } : {}),
            ...(sha512 ? { sha512 } : {}),
            ...(downloadUrl ? { downloadUrl } : {}),
            ...(zh || en ? { notes: { ...(zh ? { zh } : {}), ...(en ? { en } : {}) } } : {}),
            ...(publishedAt ? { publishedAt } : {}),
          };
        }
      }

      this.state = {
        status: updateAvailable && release ? "available" : "up-to-date",
        enabled: Boolean(this.config.autoUpdate.enabled),
        currentVersion: this.config.version,
        packageName,
        platform: this.platform,
        arch: this.arch,
        channel,
        feedUrl: checkEndpoint,
        updateAvailable: Boolean(updateAvailable && release),
        checkedAt,
        ...(release ? { release } : {}),
      };
      return this.getState();
    } catch (err) {
      const checkedAt = this.now().toISOString();
      this.state = {
        status: "error",
        enabled: Boolean(this.config.autoUpdate.enabled),
        currentVersion: this.config.version,
        packageName,
        platform: this.platform,
        arch: this.arch,
        channel,
        feedUrl: checkEndpoint,
        updateAvailable: false,
        checkedAt,
        error: err instanceof Error ? err.message : String(err),
      };
      return this.getState();
    }
  }
}
