import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  DesktopLiteAddCustomServerInput,
  DesktopLiteServerProfilePublic,
  DesktopLiteServerProfilesState,
} from "./bridge-types.js";
import {
  DEFAULT_OFFICIAL_SERVER_LABEL,
  parseTrustedHttpUrl,
  type DesktopLiteConfig,
} from "./config.js";

export const SERVER_PROFILES_SCHEMA_VERSION = "fyra.desktop-lite.servers.v1" as const;
export const OFFICIAL_SERVER_PROFILE_ID = "official" as const;
export const PRIMARY_SERVER_PROFILE_ID = "primary" as const;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_CUSTOM_SERVERS = 32;

export interface ResolvedServerProfile {
  id: string;
  name: string;
  builtin: boolean;
  hideUrl: boolean;
  fyraxbaseOrigin: string;
  startUrl: string;
  harnessServerUrl: string;
  createdAt?: string;
}

interface PersistedCustomServerRecord {
  id: string;
  name: string;
  fyraxbaseOrigin: string;
  startUrl: string;
  harnessServerUrl: string;
  createdAt: string;
}

interface PersistedServerProfilesFile {
  schemaVersion: typeof SERVER_PROFILES_SCHEMA_VERSION;
  activeServerId: string;
  customServers: PersistedCustomServerRecord[];
  updatedAt: string;
}

export interface ServerProfileStoreOptions {
  filePath: string;
  config: DesktopLiteConfig;
  now?: () => Date;
}

function validateServerName(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Server name must be a non-empty string.");
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80 || CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error("Server name must be 1..80 printable characters without control characters.");
  }
  return trimmed;
}

function toPublicProfile(
  profile: ResolvedServerProfile,
  activeServerId: string
): DesktopLiteServerProfilePublic {
  const base: DesktopLiteServerProfilePublic = {
    id: profile.id,
    name: profile.name,
    builtin: profile.builtin,
    hideUrl: profile.hideUrl,
    active: profile.id === activeServerId,
    ...(profile.createdAt ? { createdAt: profile.createdAt } : {}),
  };
  if (profile.hideUrl) {
    return base;
  }
  return {
    ...base,
    fyraxbaseOrigin: profile.fyraxbaseOrigin,
    startUrl: profile.startUrl,
    harnessServerUrl: profile.harnessServerUrl,
  };
}

/**
 * Runtime Server Profile store persisted under `<userData>/server-profiles.json`.
 *
 * - Built-in official preset displays `"FyraBase 官方服务器"` (or white-label `config.officialServerLabel`)
 *   with `hideUrl: true` so raw `https://fyrax.bimcc.com` is never exposed in end-user UI.
 * - Supports `config.hideOfficialPreset = true` for private white-label deployments.
 * - Custom servers are validated fail-closed (`https://` or loopback `http://`, zero embedded credentials).
 */
export class ServerProfileStore {
  private readonly filePath: string;
  private readonly config: DesktopLiteConfig;
  private readonly now: () => Date;
  private readonly builtinProfile: ResolvedServerProfile;
  private activeServerId: string;
  private customServers: PersistedCustomServerRecord[] = [];
  private updatedAt: string;

  constructor(options: ServerProfileStoreOptions) {
    this.filePath = options.filePath;
    this.config = options.config;
    this.now = options.now ?? (() => new Date());

    const hideOfficial = Boolean(options.config.hideOfficialPreset);
    this.builtinProfile = hideOfficial
      ? {
          id: PRIMARY_SERVER_PROFILE_ID,
          name: options.config.officialServerLabel || options.config.brandName,
          builtin: true,
          hideUrl: true,
          fyraxbaseOrigin: options.config.fyraxbaseOrigin,
          startUrl: options.config.startUrl,
          harnessServerUrl: options.config.harnessServerUrl,
        }
      : {
          id: OFFICIAL_SERVER_PROFILE_ID,
          name: options.config.officialServerLabel || DEFAULT_OFFICIAL_SERVER_LABEL,
          builtin: true,
          hideUrl: true,
          fyraxbaseOrigin: options.config.fyraxbaseOrigin,
          startUrl: options.config.startUrl,
          harnessServerUrl: options.config.harnessServerUrl,
        };

    this.activeServerId = this.builtinProfile.id;
    this.updatedAt = this.now().toISOString();
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!existsSync(this.filePath)) {
      return;
    }
    try {
      const text = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(text, (key, value) => {
        if (FORBIDDEN_KEYS.has(key)) {
          throw new Error(`Forbidden key "${key}" in server-profiles.json`);
        }
        return value;
      }) as Partial<PersistedServerProfilesFile>;

      if (!parsed || typeof parsed !== "object" || parsed.schemaVersion !== SERVER_PROFILES_SCHEMA_VERSION) {
        return;
      }

      const loaded: PersistedCustomServerRecord[] = [];
      const seenIds = new Set<string>([this.builtinProfile.id]);
      if (Array.isArray(parsed.customServers)) {
        for (const item of parsed.customServers.slice(0, MAX_CUSTOM_SERVERS)) {
          if (!item || typeof item !== "object" || Array.isArray(item)) continue;
          const rec = item as Partial<PersistedCustomServerRecord>;
          const id = typeof rec.id === "string" ? rec.id.trim() : "";
          if (!id || seenIds.has(id) || !/^[a-zA-Z0-9._-]{2,64}$/.test(id)) continue;
          try {
            const name = validateServerName(rec.name);
            const fyraxbaseOrigin = parseTrustedHttpUrl(rec.fyraxbaseOrigin, "fyraxbaseOrigin", {
              requireOriginOnly: true,
            }).origin;
            const startUrl = parseTrustedHttpUrl(rec.startUrl, "startUrl").toString();
            const harnessServerUrl = parseTrustedHttpUrl(rec.harnessServerUrl, "harnessServerUrl", {
              forbidHash: true,
            })
              .toString()
              .replace(/\/+$/, "");
            seenIds.add(id);
            loaded.push({
              id,
              name,
              fyraxbaseOrigin,
              startUrl,
              harnessServerUrl,
              createdAt:
                typeof rec.createdAt === "string" && rec.createdAt
                  ? rec.createdAt
                  : this.now().toISOString(),
            });
          } catch {
            // Skip invalid custom entries fail-closed.
          }
        }
      }

      this.customServers = loaded;
      const requestedActive =
        typeof parsed.activeServerId === "string" ? parsed.activeServerId.trim() : "";
      if (requestedActive && seenIds.has(requestedActive)) {
        this.activeServerId = requestedActive;
      } else {
        this.activeServerId = this.builtinProfile.id;
      }
      if (typeof parsed.updatedAt === "string" && parsed.updatedAt) {
        this.updatedAt = parsed.updatedAt;
      }
    } catch {
      // Fail-closed: fall back to built-in default profile on corrupt file.
      this.customServers = [];
      this.activeServerId = this.builtinProfile.id;
    }
  }

  private persist(): void {
    this.updatedAt = this.now().toISOString();
    const payload: PersistedServerProfilesFile = {
      schemaVersion: SERVER_PROFILES_SCHEMA_VERSION,
      activeServerId: this.activeServerId,
      customServers: this.customServers,
      updatedAt: this.updatedAt,
    };
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    renameSync(tempPath, this.filePath);
  }

  private getAllResolvedProfiles(): ResolvedServerProfile[] {
    return [
      this.builtinProfile,
      ...this.customServers.map((c) => ({
        id: c.id,
        name: c.name,
        builtin: false,
        hideUrl: false,
        fyraxbaseOrigin: c.fyraxbaseOrigin,
        startUrl: c.startUrl,
        harnessServerUrl: c.harnessServerUrl,
        createdAt: c.createdAt,
      })),
    ];
  }

  getActiveProfile(): ResolvedServerProfile {
    const found = this.getAllResolvedProfiles().find((p) => p.id === this.activeServerId);
    return found ?? this.builtinProfile;
  }

  getPublicState(): DesktopLiteServerProfilesState {
    const all = this.getAllResolvedProfiles();
    const active = this.getActiveProfile();
    return {
      activeServerId: active.id,
      activeServerName: active.name,
      hideOfficialPreset: Boolean(this.config.hideOfficialPreset),
      profiles: all.map((p) => toPublicProfile(p, active.id)),
      updatedAt: this.updatedAt,
    };
  }

  selectServer(id: string): { changed: boolean; profile: ResolvedServerProfile; state: DesktopLiteServerProfilesState } {
    const targetId = typeof id === "string" ? id.trim() : "";
    const target = this.getAllResolvedProfiles().find((p) => p.id === targetId);
    if (!target) {
      throw new Error(`Unknown server profile "${targetId}".`);
    }
    const changed = this.activeServerId !== target.id;
    this.activeServerId = target.id;
    this.persist();
    return {
      changed,
      profile: target,
      state: this.getPublicState(),
    };
  }

  addCustomServer(
    input: DesktopLiteAddCustomServerInput
  ): { profile: ResolvedServerProfile; state: DesktopLiteServerProfilesState } {
    if (this.customServers.length >= MAX_CUSTOM_SERVERS) {
      throw new Error(`Maximum of ${MAX_CUSTOM_SERVERS} custom server profiles reached.`);
    }
    const name = validateServerName(input?.name);
    const fyraxbaseOrigin = parseTrustedHttpUrl(input?.fyraxbaseOrigin, "fyraxbaseOrigin", {
      requireOriginOnly: true,
    }).origin;

    const startUrl =
      typeof input?.startUrl === "string" && input.startUrl.trim()
        ? parseTrustedHttpUrl(input.startUrl, "startUrl").toString()
        : `${fyraxbaseOrigin}/`;

    const harnessServerUrl =
      typeof input?.harnessServerUrl === "string" && input.harnessServerUrl.trim()
        ? parseTrustedHttpUrl(input.harnessServerUrl, "harnessServerUrl", { forbidHash: true })
            .toString()
            .replace(/\/+$/, "")
        : `${fyraxbaseOrigin}/api/dsh/v1`;

    const record: PersistedCustomServerRecord = {
      id: `custom-${randomUUID().slice(0, 12)}`,
      name,
      fyraxbaseOrigin,
      startUrl,
      harnessServerUrl,
      createdAt: this.now().toISOString(),
    };

    this.customServers.push(record);
    this.persist();
    return {
      profile: {
        ...record,
        builtin: false,
        hideUrl: false,
      },
      state: this.getPublicState(),
    };
  }

  removeCustomServer(id: string): {
    removedActive: boolean;
    profile: ResolvedServerProfile;
    state: DesktopLiteServerProfilesState;
  } {
    const targetId = typeof id === "string" ? id.trim() : "";
    if (!targetId || targetId === this.builtinProfile.id) {
      throw new Error("Built-in default server profile cannot be removed.");
    }
    const idx = this.customServers.findIndex((s) => s.id === targetId);
    if (idx === -1) {
      throw new Error(`Custom server profile "${targetId}" not found.`);
    }
    this.customServers.splice(idx, 1);
    const removedActive = this.activeServerId === targetId;
    if (removedActive) {
      this.activeServerId = this.builtinProfile.id;
    }
    this.persist();
    return {
      removedActive,
      profile: this.getActiveProfile(),
      state: this.getPublicState(),
    };
  }
}
