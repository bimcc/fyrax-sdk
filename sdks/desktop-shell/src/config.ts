import { readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export const DESKTOP_LITE_CONFIG_SCHEMA_VERSION = "fyra.desktop-lite.config.v1" as const;
export const DEFAULT_FYRAXBASE_ORIGIN = "https://fyrax.bimcc.com" as const;
export const DEFAULT_HARNESS_SERVER_URL = "https://fyrax.bimcc.com/api/dsh/v1" as const;
export const DEFAULT_DEEP_LINK_SCHEME = "fyrax" as const;
export const DEFAULT_AUTH_WINDOW_MODE = "system-browser" as const;
export const DEFAULT_OFFICIAL_SERVER_LABEL = "FyraBase 官方服务器" as const;

export type DesktopLiteAuthWindowMode = "system-browser" | "embedded-window";

export type DesktopLiteTitleBarStyle =
  | "default"
  | "hidden"
  | "hiddenInset"
  | "customButtonsOnHover";

export interface DesktopLiteWindowConfig {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  titleBarStyle: DesktopLiteTitleBarStyle;
}

export interface DesktopLiteFeaturesConfig {
  chat: boolean;
  filebox: boolean;
  aiSidecar: boolean;
  singleAppMode: boolean;
}

export interface DesktopLiteAutoUpdateConfig {
  enabled: boolean;
  feedUrl?: string;
  channel?: string;
  packageName?: string;
}

export interface DesktopLiteConfig {
  schemaVersion: typeof DESKTOP_LITE_CONFIG_SCHEMA_VERSION;
  appId: string;
  brandName: string;
  productSubtitle: string;
  version: string;
  startUrl: string;
  fyraxbaseOrigin: string;
  harnessServerUrl: string;
  allowedOrigins: string[];
  allowedAuthOrigins?: string[];
  officialServerLabel?: string;
  hideOfficialPreset?: boolean;
  deepLinkScheme: string;
  authWindowMode: DesktopLiteAuthWindowMode;
  singleInstance: boolean;
  tray: boolean;
  trayIconPath?: string;
  autoUpdate: DesktopLiteAutoUpdateConfig;
  window: DesktopLiteWindowConfig;
  features: DesktopLiteFeaturesConfig;
}

export interface DesktopLiteConfigInput {
  schemaVersion?: string;
  appId: string;
  brandName: string;
  productSubtitle?: string;
  version?: string;
  startUrl: string;
  fyraxbaseOrigin?: string;
  harnessServerUrl?: string;
  allowedOrigins?: string[];
  allowedAuthOrigins?: string[];
  officialServerLabel?: string;
  hideOfficialPreset?: boolean;
  deepLinkScheme?: string;
  authWindowMode?: DesktopLiteAuthWindowMode;
  singleInstance?: boolean;
  tray?: boolean;
  trayIconPath?: string;
  autoUpdate?: Partial<DesktopLiteAutoUpdateConfig>;
  window?: Partial<DesktopLiteWindowConfig>;
  features?: Partial<DesktopLiteFeaturesConfig>;
}

export class DesktopLiteConfigError extends Error {
  readonly code: string;
  readonly field?: string;

  constructor(code: string, message: string, field?: string) {
    super(message);
    this.name = "DesktopLiteConfigError";
    this.code = code;
    this.field = field;
  }
}

const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const BLOCKED_DEEP_LINK_SCHEMES = new Set([
  "http",
  "https",
  "javascript",
  "vbscript",
  "jscript",
  "data",
  "file",
  "blob",
  "about",
  "ftp",
  "ftps",
  "ws",
  "wss",
  "chrome",
  "chrome-extension",
  "edge",
  "devtools",
  "view-source",
  "filesystem",
  "mailto",
  "tel",
  "sms",
  "smb",
  "ssh",
  "sftp",
  "ldap",
  "ldaps",
  "ms-msdt",
  "search-ms",
  "cmd",
  "powershell",
  "shell",
  "telnet",
  "rlogin",
  "jar",
]);

const VALID_TITLE_BAR_STYLES = new Set<DesktopLiteTitleBarStyle>([
  "default",
  "hidden",
  "hiddenInset",
  "customButtonsOnHover",
]);

const VALID_AUTH_WINDOW_MODES = new Set<DesktopLiteAuthWindowMode>([
  "system-browser",
  "embedded-window",
]);

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const WHITESPACE_RE = /\s/;
const APP_ID_RE = /^[A-Za-z][A-Za-z0-9._-]{1,127}$/;
const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const SCHEME_RE = /^[a-z][a-z0-9+.-]{1,31}$/;
const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_LABEL_RE = /^[a-z]{2,24}$/;

const TOP_LEVEL_KEYS = new Set([
  "schemaVersion",
  "appId",
  "brandName",
  "productSubtitle",
  "version",
  "startUrl",
  "fyraxbaseOrigin",
  "harnessServerUrl",
  "allowedOrigins",
  "allowedAuthOrigins",
  "officialServerLabel",
  "hideOfficialPreset",
  "deepLinkScheme",
  "authWindowMode",
  "singleInstance",
  "tray",
  "trayIconPath",
  "autoUpdate",
  "window",
  "features",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertNoPrototypePollution(value: unknown, path = "$"): void {
  if (value === null || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoPrototypePollution(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (!isPlainObject(value)) {
    throw new DesktopLiteConfigError(
      "INVALID_OBJECT_PROTOTYPE",
      `Unsupported non-plain object at "${path}".`,
      path
    );
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      throw new DesktopLiteConfigError(
        "PROTOTYPE_POLLUTION_REJECTED",
        `Forbidden key "${key}" detected at "${path}".`,
        `${path}.${key}`
      );
    }
    assertNoPrototypePollution(value[key], `${path}.${key}`);
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "127.0.0.1" ||
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

export function parseTrustedHttpUrl(
  raw: unknown,
  field: string,
  options: { requireOriginOnly?: boolean; forbidHash?: boolean } = {}
): URL {
  if (typeof raw !== "string") {
    throw new DesktopLiteConfigError("INVALID_URL", `"${field}" must be a string.`, field);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new DesktopLiteConfigError(
      "INVALID_URL",
      `"${field}" must be a non-empty URL up to 2048 characters.`,
      field
    );
  }
  if (CONTROL_CHAR_RE.test(trimmed) || WHITESPACE_RE.test(trimmed) || trimmed.includes("\\")) {
    throw new DesktopLiteConfigError(
      "INVALID_URL",
      `"${field}" contains disallowed control characters, whitespace, or backslashes.`,
      field
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DesktopLiteConfigError("INVALID_URL", `"${field}" is not a valid URL.`, field);
  }

  if (parsed.username !== "" || parsed.password !== "") {
    throw new DesktopLiteConfigError(
      "CREDENTIALS_NOT_ALLOWED",
      `"${field}" must not include embedded credentials.`,
      field
    );
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto === "https:") {
    if (!parsed.hostname) {
      throw new DesktopLiteConfigError("INVALID_URL", `"${field}" must include a host.`, field);
    }
  } else if (proto === "http:") {
    if (!isLoopbackHostname(parsed.hostname)) {
      throw new DesktopLiteConfigError(
        "UNTRUSTED_SCHEME",
        `"${field}" only allows http:// for loopback hosts (127.0.0.1, localhost, [::1]); use https:// for remote hosts.`,
        field
      );
    }
  } else {
    throw new DesktopLiteConfigError(
      "UNTRUSTED_SCHEME",
      `"${field}" uses disallowed URL scheme "${parsed.protocol}". Only https:// or loopback http:// is permitted.`,
      field
    );
  }

  if (options.forbidHash && parsed.hash !== "") {
    throw new DesktopLiteConfigError(
      "HASH_NOT_ALLOWED",
      `"${field}" must not include a URL hash fragment.`,
      field
    );
  }

  if (options.requireOriginOnly) {
    if ((parsed.pathname !== "" && parsed.pathname !== "/") || parsed.search !== "" || parsed.hash !== "") {
      throw new DesktopLiteConfigError(
        "ORIGIN_ONLY_REQUIRED",
        `"${field}" must be a pure origin without path, query, or hash.`,
        field
      );
    }
  }

  return parsed;
}

interface ParsedWildcardOrigin {
  labels: string[];
  leadingWildcard: boolean;
  trailingWildcard: boolean;
  middleLabels: string[];
  port: string | null;
}

function parseWildcardOriginPattern(entry: string): ParsedWildcardOrigin | null {
  if (!entry.includes("*")) {
    return null;
  }
  const trimmed = entry.trim();
  if (
    CONTROL_CHAR_RE.test(trimmed) ||
    WHITESPACE_RE.test(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("@") ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `Invalid wildcard origin pattern "${entry}".`,
      "allowedOrigins"
    );
  }
  if (!trimmed.toLowerCase().startsWith("https://")) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `Wildcard origin pattern "${entry}" must use https://.`,
      "allowedOrigins"
    );
  }

  let authority = trimmed.slice("https://".length);
  if (authority.endsWith("/")) {
    authority = authority.slice(0, -1);
  }
  if (!authority || authority.includes("/")) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `Wildcard origin pattern "${entry}" must not include a path.`,
      "allowedOrigins"
    );
  }

  let hostPart = authority;
  let port: string | null = null;
  const colonIdx = authority.lastIndexOf(":");
  if (colonIdx !== -1) {
    hostPart = authority.slice(0, colonIdx);
    const rawPort = authority.slice(colonIdx + 1);
    if (!/^[0-9]{1,5}$/.test(rawPort)) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        `Invalid port in wildcard origin pattern "${entry}".`,
        "allowedOrigins"
      );
    }
    const numericPort = Number(rawPort);
    if (numericPort < 1 || numericPort > 65535) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        `Port out of range in wildcard origin pattern "${entry}".`,
        "allowedOrigins"
      );
    }
    port = String(numericPort);
  }

  const labels = hostPart.toLowerCase().split(".");
  if (labels.length < 3) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `Wildcard origin pattern "${entry}" is too broad; specify at least a concrete domain label (e.g. https://*.bimcc.com or https://*.bimcc.*).`,
      "allowedOrigins"
    );
  }

  const leadingWildcard = labels[0] === "*";
  const trailingWildcard = labels[labels.length - 1] === "*";
  const middleStart = leadingWildcard ? 1 : 0;
  const middleEnd = trailingWildcard ? labels.length - 1 : labels.length;
  const middleLabels = labels.slice(middleStart, middleEnd);

  if (middleLabels.length === 0) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `Wildcard origin pattern "${entry}" must include at least one concrete domain label.`,
      "allowedOrigins"
    );
  }

  for (const label of middleLabels) {
    if (label === "*" || !DNS_LABEL_RE.test(label)) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        `Wildcard origin pattern "${entry}" contains invalid label "${label}".`,
        "allowedOrigins"
      );
    }
  }

  return {
    labels,
    leadingWildcard,
    trailingWildcard,
    middleLabels,
    port,
  };
}

function normalizeAllowedOriginEntry(raw: unknown, index: number, fieldName = "allowedOrigins"): string {
  if (typeof raw !== "string") {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `"${fieldName}[${index}]" must be a string.`,
      `${fieldName}[${index}]`
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new DesktopLiteConfigError(
      "INVALID_ALLOWED_ORIGIN",
      `"${fieldName}[${index}]" must not be empty.`,
      `${fieldName}[${index}]`
    );
  }

  if (trimmed.includes("*")) {
    const parsedWildcard = parseWildcardOriginPattern(trimmed);
    if (!parsedWildcard) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        `"${fieldName}[${index}]" is not a valid wildcard pattern.`,
        `${fieldName}[${index}]`
      );
    }
    const host = parsedWildcard.labels.join(".");
    return parsedWildcard.port ? `https://${host}:${parsedWildcard.port}` : `https://${host}`;
  }

  const parsed = parseTrustedHttpUrl(trimmed, `${fieldName}[${index}]`, {
    requireOriginOnly: true,
  });
  return parsed.origin;
}

function matchesWildcardOrigin(candidate: URL, pattern: ParsedWildcardOrigin): boolean {
  if (candidate.protocol.toLowerCase() !== "https:") {
    return false;
  }
  if (pattern.port !== null) {
    const candidatePort = candidate.port || "443";
    if (candidatePort !== pattern.port) {
      return false;
    }
  }

  const host = candidate.hostname.toLowerCase();
  if (!host || host.includes("..") || host.startsWith(".") || host.endsWith(".")) {
    return false;
  }
  const hostLabels = host.split(".");
  for (const label of hostLabels) {
    if (!DNS_LABEL_RE.test(label)) {
      return false;
    }
  }

  let endIdx = hostLabels.length;
  if (pattern.trailingWildcard) {
    const tld = hostLabels[hostLabels.length - 1];
    if (!tld || !TLD_LABEL_RE.test(tld)) {
      return false;
    }
    endIdx -= 1;
  }

  const middleLen = pattern.middleLabels.length;
  if (pattern.leadingWildcard) {
    // Require at least one subdomain label before middleLabels.
    if (endIdx < middleLen + 1) {
      return false;
    }
    const startIdx = endIdx - middleLen;
    for (let i = 0; i < middleLen; i += 1) {
      if (hostLabels[startIdx + i] !== pattern.middleLabels[i]) {
        return false;
      }
    }
    return true;
  }

  if (endIdx !== middleLen) {
    return false;
  }
  for (let i = 0; i < middleLen; i += 1) {
    if (hostLabels[i] !== pattern.middleLabels[i]) {
      return false;
    }
  }
  return true;
}

function validateBoolean(value: unknown, defaultValue: boolean, field: string): boolean {
  if (value === undefined) {
    return defaultValue;
  }
  if (typeof value !== "boolean") {
    throw new DesktopLiteConfigError("INVALID_BOOLEAN", `"${field}" must be a boolean.`, field);
  }
  return value;
}

function validateDimension(
  value: unknown,
  defaultValue: number,
  min: number,
  max: number,
  field: string
): number {
  if (value === undefined) {
    return defaultValue;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new DesktopLiteConfigError(
      "INVALID_DIMENSION",
      `"${field}" must be an integer between ${min} and ${max}.`,
      field
    );
  }
  return value;
}

function validateDeepLinkScheme(raw: unknown): string {
  if (raw === undefined) {
    return DEFAULT_DEEP_LINK_SCHEME;
  }
  if (typeof raw !== "string") {
    throw new DesktopLiteConfigError(
      "INVALID_SCHEME",
      '"deepLinkScheme" must be a string.',
      "deepLinkScheme"
    );
  }
  const trimmed = raw.trim().toLowerCase();
  if (!SCHEME_RE.test(trimmed)) {
    throw new DesktopLiteConfigError(
      "INVALID_SCHEME",
      `"deepLinkScheme" ("${raw}") must match RFC 3986 lowercase scheme syntax /^[a-z][a-z0-9+.-]{1,31}$/ without ":".`,
      "deepLinkScheme"
    );
  }
  if (BLOCKED_DEEP_LINK_SCHEMES.has(trimmed)) {
    throw new DesktopLiteConfigError(
      "BLOCKED_SCHEME",
      `"deepLinkScheme" ("${trimmed}") is reserved or unsafe and cannot be registered.`,
      "deepLinkScheme"
    );
  }
  return trimmed;
}

function validateAuthWindowMode(raw: unknown): DesktopLiteAuthWindowMode {
  if (raw === undefined) {
    return DEFAULT_AUTH_WINDOW_MODE;
  }
  if (
    typeof raw !== "string" ||
    !VALID_AUTH_WINDOW_MODES.has(raw.trim() as DesktopLiteAuthWindowMode)
  ) {
    throw new DesktopLiteConfigError(
      "INVALID_AUTH_WINDOW_MODE",
      '"authWindowMode" must be either "system-browser" or "embedded-window".',
      "authWindowMode"
    );
  }
  return raw.trim() as DesktopLiteAuthWindowMode;
}

function validateWindowConfig(raw: unknown): DesktopLiteWindowConfig {
  if (raw === undefined) {
    return {
      width: 1360,
      height: 860,
      minWidth: 960,
      minHeight: 640,
      titleBarStyle: "default",
    };
  }
  if (!isPlainObject(raw)) {
    throw new DesktopLiteConfigError("INVALID_WINDOW", '"window" must be an object.', "window");
  }

  const width = validateDimension(raw.width, 1360, 480, 7680, "window.width");
  const height = validateDimension(raw.height, 860, 360, 4320, "window.height");
  const minWidth = validateDimension(raw.minWidth, Math.min(960, width), 320, 7680, "window.minWidth");
  const minHeight = validateDimension(raw.minHeight, Math.min(640, height), 240, 4320, "window.minHeight");

  if (minWidth > width) {
    throw new DesktopLiteConfigError(
      "INVALID_DIMENSION",
      '"window.minWidth" must not exceed "window.width".',
      "window.minWidth"
    );
  }
  if (minHeight > height) {
    throw new DesktopLiteConfigError(
      "INVALID_DIMENSION",
      '"window.minHeight" must not exceed "window.height".',
      "window.minHeight"
    );
  }

  const rawTitleBarStyle = raw.titleBarStyle ?? "default";
  if (
    typeof rawTitleBarStyle !== "string" ||
    !VALID_TITLE_BAR_STYLES.has(rawTitleBarStyle as DesktopLiteTitleBarStyle)
  ) {
    throw new DesktopLiteConfigError(
      "INVALID_TITLE_BAR_STYLE",
      '"window.titleBarStyle" must be one of "default", "hidden", "hiddenInset", "customButtonsOnHover".',
      "window.titleBarStyle"
    );
  }

  return {
    width,
    height,
    minWidth,
    minHeight,
    titleBarStyle: rawTitleBarStyle as DesktopLiteTitleBarStyle,
  };
}

function validateFeaturesConfig(raw: unknown): DesktopLiteFeaturesConfig {
  if (raw === undefined) {
    return {
      chat: true,
      filebox: true,
      aiSidecar: true,
      singleAppMode: false,
    };
  }
  if (!isPlainObject(raw)) {
    throw new DesktopLiteConfigError(
      "INVALID_FEATURES",
      '"features" must be an object.',
      "features"
    );
  }
  return {
    chat: validateBoolean(raw.chat, true, "features.chat"),
    filebox: validateBoolean(raw.filebox, true, "features.filebox"),
    aiSidecar: validateBoolean(raw.aiSidecar, true, "features.aiSidecar"),
    singleAppMode: validateBoolean(raw.singleAppMode, false, "features.singleAppMode"),
  };
}

function validateAutoUpdateConfig(raw: unknown): DesktopLiteAutoUpdateConfig {
  if (raw === undefined) {
    return { enabled: false };
  }
  if (!isPlainObject(raw)) {
    throw new DesktopLiteConfigError(
      "INVALID_AUTO_UPDATE",
      '"autoUpdate" must be an object.',
      "autoUpdate"
    );
  }
  const enabled = validateBoolean(raw.enabled, false, "autoUpdate.enabled");
  let feedUrl: string | undefined;
  if (raw.feedUrl !== undefined) {
    const parsed = parseTrustedHttpUrl(raw.feedUrl, "autoUpdate.feedUrl", { forbidHash: true });
    feedUrl = parsed.toString().replace(/\/+$/, "");
  }
  let channel: string | undefined;
  if (raw.channel !== undefined) {
    if (typeof raw.channel !== "string" || !/^[a-z0-9._-]{1,32}$/i.test(raw.channel.trim())) {
      throw new DesktopLiteConfigError(
        "INVALID_AUTO_UPDATE_CHANNEL",
        '"autoUpdate.channel" must be 1..32 alphanumeric/._- characters.',
        "autoUpdate.channel"
      );
    }
    channel = raw.channel.trim();
  }
  let packageName: string | undefined;
  if (raw.packageName !== undefined) {
    if (typeof raw.packageName !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(raw.packageName.trim())) {
      throw new DesktopLiteConfigError(
        "INVALID_AUTO_UPDATE_PACKAGE",
        '"autoUpdate.packageName" must be 1..64 alphanumeric/._- characters.',
        "autoUpdate.packageName"
      );
    }
    packageName = raw.packageName.trim();
  }
  return {
    enabled,
    ...(feedUrl !== undefined ? { feedUrl } : {}),
    ...(channel !== undefined ? { channel } : {}),
    ...(packageName !== undefined ? { packageName } : {}),
  };
}

export function validateDesktopLiteConfig(raw: unknown): DesktopLiteConfig {
  if (!isPlainObject(raw)) {
    throw new DesktopLiteConfigError(
      "INVALID_CONFIG_ROOT",
      "Desktop Lite config must be a plain JSON object."
    );
  }

  assertNoPrototypePollution(raw, "$");

  for (const key of Object.keys(raw)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new DesktopLiteConfigError(
        "UNKNOWN_CONFIG_FIELD",
        `Unknown top-level config field "${key}".`,
        key
      );
    }
  }

  if (raw.schemaVersion !== undefined && raw.schemaVersion !== DESKTOP_LITE_CONFIG_SCHEMA_VERSION) {
    throw new DesktopLiteConfigError(
      "UNSUPPORTED_SCHEMA_VERSION",
      `"schemaVersion" must be "${DESKTOP_LITE_CONFIG_SCHEMA_VERSION}".`,
      "schemaVersion"
    );
  }

  if (typeof raw.appId !== "string" || !APP_ID_RE.test(raw.appId.trim())) {
    throw new DesktopLiteConfigError(
      "INVALID_APP_ID",
      '"appId" is required and must match /^[A-Za-z][A-Za-z0-9._-]{1,127}$/.',
      "appId"
    );
  }
  const appId = raw.appId.trim();

  if (typeof raw.brandName !== "string") {
    throw new DesktopLiteConfigError(
      "INVALID_BRAND_NAME",
      '"brandName" is required and must be a non-empty string.',
      "brandName"
    );
  }
  const brandName = raw.brandName.trim();
  if (!brandName || brandName.length > 120 || CONTROL_CHAR_RE.test(brandName)) {
    throw new DesktopLiteConfigError(
      "INVALID_BRAND_NAME",
      '"brandName" must be 1..120 printable characters without control characters.',
      "brandName"
    );
  }

  let productSubtitle = "";
  if (raw.productSubtitle !== undefined) {
    if (typeof raw.productSubtitle !== "string") {
      throw new DesktopLiteConfigError(
        "INVALID_PRODUCT_SUBTITLE",
        '"productSubtitle" must be a string.',
        "productSubtitle"
      );
    }
    const trimmed = raw.productSubtitle.trim();
    if (trimmed.length > 200 || CONTROL_CHAR_RE.test(trimmed)) {
      throw new DesktopLiteConfigError(
        "INVALID_PRODUCT_SUBTITLE",
        '"productSubtitle" must be at most 200 characters without control characters.',
        "productSubtitle"
      );
    }
    productSubtitle = trimmed;
  }

  let version = "1.0.0";
  if (raw.version !== undefined) {
    if (typeof raw.version !== "string" || !VERSION_RE.test(raw.version.trim())) {
      throw new DesktopLiteConfigError(
        "INVALID_VERSION",
        '"version" must be a valid version string (e.g. "1.0.0").',
        "version"
      );
    }
    version = raw.version.trim();
  }

  const startUrlParsed = parseTrustedHttpUrl(raw.startUrl, "startUrl");
  const startUrl = startUrlParsed.toString();

  const fyraxbaseOriginParsed = parseTrustedHttpUrl(
    raw.fyraxbaseOrigin ?? DEFAULT_FYRAXBASE_ORIGIN,
    "fyraxbaseOrigin",
    { requireOriginOnly: true }
  );
  const fyraxbaseOrigin = fyraxbaseOriginParsed.origin;

  const harnessServerParsed = parseTrustedHttpUrl(
    raw.harnessServerUrl ?? DEFAULT_HARNESS_SERVER_URL,
    "harnessServerUrl",
    { forbidHash: true }
  );
  const harnessServerUrl = harnessServerParsed.toString().replace(/\/+$/, "");

  const allowedOriginsSet = new Set<string>([
    startUrlParsed.origin,
    fyraxbaseOrigin,
    harnessServerParsed.origin,
  ]);

  if (raw.allowedOrigins !== undefined) {
    if (!Array.isArray(raw.allowedOrigins)) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        '"allowedOrigins" must be an array of origin strings.',
        "allowedOrigins"
      );
    }
    for (let i = 0; i < raw.allowedOrigins.length; i += 1) {
      allowedOriginsSet.add(normalizeAllowedOriginEntry(raw.allowedOrigins[i], i, "allowedOrigins"));
    }
  }

  let allowedAuthOrigins: string[] | undefined;
  if (raw.allowedAuthOrigins !== undefined) {
    if (!Array.isArray(raw.allowedAuthOrigins)) {
      throw new DesktopLiteConfigError(
        "INVALID_ALLOWED_ORIGIN",
        '"allowedAuthOrigins" must be an array of origin strings.',
        "allowedAuthOrigins"
      );
    }
    const authSet = new Set<string>();
    for (let i = 0; i < raw.allowedAuthOrigins.length; i += 1) {
      authSet.add(normalizeAllowedOriginEntry(raw.allowedAuthOrigins[i], i, "allowedAuthOrigins"));
    }
    allowedAuthOrigins = Array.from(authSet);
  }

  let officialServerLabel: string | undefined;
  if (raw.officialServerLabel !== undefined) {
    if (typeof raw.officialServerLabel !== "string") {
      throw new DesktopLiteConfigError(
        "INVALID_OFFICIAL_SERVER_LABEL",
        '"officialServerLabel" must be a string.',
        "officialServerLabel"
      );
    }
    const trimmed = raw.officialServerLabel.trim();
    if (!trimmed || trimmed.length > 120 || CONTROL_CHAR_RE.test(trimmed)) {
      throw new DesktopLiteConfigError(
        "INVALID_OFFICIAL_SERVER_LABEL",
        '"officialServerLabel" must be 1..120 printable characters without control characters.',
        "officialServerLabel"
      );
    }
    officialServerLabel = trimmed;
  }

  const hideOfficialPreset =
    raw.hideOfficialPreset !== undefined
      ? validateBoolean(raw.hideOfficialPreset, false, "hideOfficialPreset")
      : undefined;

  const deepLinkScheme = validateDeepLinkScheme(raw.deepLinkScheme);
  const authWindowMode = validateAuthWindowMode(raw.authWindowMode);
  const singleInstance = validateBoolean(raw.singleInstance, true, "singleInstance");
  const tray = validateBoolean(raw.tray, true, "tray");

  let trayIconPath: string | undefined;
  if (raw.trayIconPath !== undefined) {
    if (typeof raw.trayIconPath !== "string") {
      throw new DesktopLiteConfigError(
        "INVALID_TRAY_ICON_PATH",
        '"trayIconPath" must be a string.',
        "trayIconPath"
      );
    }
    const trimmed = raw.trayIconPath.trim();
    if (!trimmed || trimmed.length > 512 || CONTROL_CHAR_RE.test(trimmed)) {
      throw new DesktopLiteConfigError(
        "INVALID_TRAY_ICON_PATH",
        '"trayIconPath" must be a non-empty path without control characters.',
        "trayIconPath"
      );
    }
    trayIconPath = trimmed;
  }

  const autoUpdate = validateAutoUpdateConfig(raw.autoUpdate);
  const windowConfig = validateWindowConfig(raw.window);
  const features = validateFeaturesConfig(raw.features);

  return {
    schemaVersion: DESKTOP_LITE_CONFIG_SCHEMA_VERSION,
    appId,
    brandName,
    productSubtitle,
    version,
    startUrl,
    fyraxbaseOrigin,
    harnessServerUrl,
    allowedOrigins: Array.from(allowedOriginsSet),
    ...(allowedAuthOrigins !== undefined ? { allowedAuthOrigins } : {}),
    ...(officialServerLabel !== undefined ? { officialServerLabel } : {}),
    ...(hideOfficialPreset !== undefined ? { hideOfficialPreset } : {}),
    deepLinkScheme,
    authWindowMode,
    singleInstance,
    tray,
    ...(trayIconPath !== undefined ? { trayIconPath } : {}),
    autoUpdate,
    window: windowConfig,
    features,
  };
}

/**
 * Checks whether a candidate URL matches an explicit list of exact origins or scoped HTTPS wildcards.
 * Strictly rejects dangerous schemes, credentials, and non-loopback HTTP.
 */
export function isOriginMatchedByList(url: string, allowedList: readonly string[]): boolean {
  if (typeof url !== "string" || !url.trim() || url.length > 4096) {
    return false;
  }
  const trimmed = url.trim();
  if (CONTROL_CHAR_RE.test(trimmed) || WHITESPACE_RE.test(trimmed) || trimmed.includes("\\")) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto !== "https:" && !(proto === "http:" && isLoopbackHostname(parsed.hostname))) {
    return false;
  }

  const candidateOrigin = parsed.origin;
  for (const allowedEntry of allowedList) {
    if (allowedEntry.includes("*")) {
      try {
        const wildcard = parseWildcardOriginPattern(allowedEntry);
        if (wildcard && matchesWildcardOrigin(parsed, wildcard)) {
          return true;
        }
      } catch {
        continue;
      }
    } else if (candidateOrigin === allowedEntry) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a candidate URL belongs to the config's allowlisted origins.
 * Strictly rejects dangerous schemes, credentials, and non-loopback HTTP.
 */
export function isOriginAllowed(url: string, config: DesktopLiteConfig): boolean {
  return isOriginMatchedByList(url, config.allowedOrigins);
}

/**
 * Checks whether a URL is safe to hand to `shell.openExternal(...)`.
 * Permits strictly `https://` and loopback `http://127.0.0.1` / `http://localhost` / `http://[::1]`.
 * Blocks credentials, control chars, `javascript:`, `file:`, `data:`, `vbscript:`, `blob:`, `about:`,
 * and non-loopback `http://`.
 */
export function isSafeExternalUrl(url: string): boolean {
  if (typeof url !== "string" || !url.trim() || url.length > 4096) {
    return false;
  }
  const trimmed = url.trim();
  if (CONTROL_CHAR_RE.test(trimmed) || WHITESPACE_RE.test(trimmed) || trimmed.includes("\\")) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto === "https:") {
    return Boolean(parsed.hostname);
  }
  if (proto === "http:") {
    return isLoopbackHostname(parsed.hostname);
  }
  return false;
}

/**
 * Loads and validates a `fyrax-desktop.config.json` file with strict
 * prototype-pollution detection during JSON parsing.
 */
export function loadConfigFromFile(filePath: string): DesktopLiteConfig {
  const resolvedPath = resolve(filePath);
  let rawText: string;
  try {
    rawText = readFileSync(resolvedPath, "utf8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new DesktopLiteConfigError(
      "CONFIG_FILE_READ_FAILED",
      `Failed to read config file "${resolvedPath}": ${message}`,
      "filePath"
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText, (key, value) => {
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        throw new DesktopLiteConfigError(
          "PROTOTYPE_POLLUTION_REJECTED",
          `Forbidden JSON key "${key}" detected in "${resolvedPath}".`,
          key
        );
      }
      return value;
    });
  } catch (err) {
    if (err instanceof DesktopLiteConfigError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new DesktopLiteConfigError(
      "INVALID_JSON",
      `Invalid JSON in "${resolvedPath}": ${message}`,
      "filePath"
    );
  }

  const validated = validateDesktopLiteConfig(parsed);
  if (validated.trayIconPath && !isAbsolute(validated.trayIconPath)) {
    validated.trayIconPath = resolve(dirname(resolvedPath), validated.trayIconPath);
  }
  return validated;
}
