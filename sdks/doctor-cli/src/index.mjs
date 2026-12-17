import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const APP_KEY_RE = /^[a-z][a-z0-9._-]{1,63}$/;
const ORIGIN_RE = /^https?:\/\/[^/\s*]+$/;
const HTTP_URL_RE = /^https?:\/\//;
const PROTOCOL_URL_RE = /^(?:fyrax|fyra|fyrabox|fyraconvert):\/\//;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MODULE_KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PRESET_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const SAFE_BFF_ROLE_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SEARCH_PATH_RE = /^\/(?!\/)[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%{}-]{0,255}$/;

const INTEGRATION_MODES = new Set(["manifest_only", "manifest_oidc", "oidc_only"]);
const CONTAINER_MODES = new Set(["embedded_iframe", "redirect_window", "native_shell", "api_only"]);
const EMBED_MODES = new Set(["iframe", "redirect"]);
const WORKSPACE_MODES = new Set(["not_required", "optional", "required"]);
const DOCUMENT_MODES = new Set(["local", "personal_cloud", "workspace_governed"]);
const DATA_CLASSES = new Set(["public", "internal", "confidential"]);
const WEB_SURFACE_MODES = new Set(["iframe", "redirect", "responsive_web"]);
const MOBILE_SURFACE_MODES = new Set(["native", "dedicated_h5", "responsive_web", "desktop_only"]);
const DESKTOP_SURFACE_MODES = new Set(["iframe", "redirect", "native", "desktop_only"]);

const TOP_LEVEL_MANIFEST_KEYS = new Set([
  "schemaVersion",
  "appKey",
  "name",
  "version",
  "subtitle",
  "description",
  "category",
  "categoryLabel",
  "icon",
  "accent",
  "integrationMode",
  "containerMode",
  "embedMode",
  "workspaceMode",
  "passWorkspaceParam",
  "documentModes",
  "governanceModel",
  "billingProductKey",
  "tags",
  "surfaces",
  "launchUrl",
  "desktopDownloadUrl",
  "desktopProtocolUrl",
  "allowedOrigins",
  "redirectUris",
  "oidc",
  "capabilities",
  "container",
  "modules",
  "ai",
]);

const DEFAULT_IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
]);

const SCANNABLE_EXT_RE =
  /\.(md|ya?ml|json|ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|svelte|go|py|php|java|kt|cs|rb|rs|toml|env|ini|conf|html|htm|css|sh|ps1|txt)$/i;

const PLACEHOLDER_VALUE_RE =
  /^(?:\$\{[^}]+\}|<[^>]+>|%[^%]+%|YOUR_|CHANGE_ME|REPLACE_ME|EXAMPLE|PLACEHOLDER|DUMMY|TEST_ONLY)/i;

const SCAN_RULES = [
  {
    code: "secret.openai_or_api_key",
    severity: "error",
    message: "Potential API key literal (sk-...) detected",
    regex: /\bsk-[A-Za-z0-9]{24,}\b/g,
  },
  {
    code: "secret.gitlab_pat",
    severity: "error",
    message: "Potential GitLab personal access token (glpat-...) detected",
    regex: /glpat-[A-Za-z0-9_-]{18,}/g,
  },
  {
    code: "secret.github_pat",
    severity: "error",
    message: "Potential GitHub token (ghp_...) detected",
    regex: /ghp_[A-Za-z0-9]{24,}/g,
  },
  {
    code: "secret.cloud_key",
    severity: "error",
    message: "Potential cloud provider access key literal detected",
    regex: /(?:LTAI[A-Za-z0-9]{12,}|AKID[A-Za-z0-9]{20,})/g,
  },
  {
    code: "secret.private_key_block",
    severity: "error",
    message: "Embedded PEM private key material detected",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  },
  {
    code: "secret.hardcoded_client_secret",
    severity: "error",
    message: "Potential hardcoded client_secret literal detected",
    regex: /\b(?:client_secret|clientSecret)\b\s*[:=]\s*["']([^"'\r\n]{8,})["']/g,
    ignoreMatch(match) {
      const val = String(match[1] || "").trim();
      return !val || PLACEHOLDER_VALUE_RE.test(val) || val.startsWith("env:");
    },
  },
  {
    code: "security.wildcard_target_origin",
    severity: "error",
    message: 'Forbidden wildcard targetOrigin ("*") detected; specify a strict origin allowlist',
    regex: /\btargetOrigin\s*:\s*["']\*["']/g,
  },
  {
    code: "security.wildcard_post_message",
    severity: "error",
    message: 'Forbidden postMessage(..., "*") wildcard targetOrigin detected',
    regex: /\.postMessage\s*\([^)\r\n]*,\s*["']\*["']\s*\)/g,
  },
  {
    code: "config.hardcoded_loopback_port",
    severity: "error",
    message: "Hardcoded loopback port (127.0.0.1:4173 / :18090 / :8080) detected; read from environment config instead",
    regex: /\b127\.0\.0\.1:(?:4173|18090|8080)\b/g,
  },
  {
    code: "config.legacy_fyra_port",
    severity: "error",
    message: "Legacy Fyra port (:8444-:8447) detected; migrate to clean HTTPS 443 subdomain (e.g. https://fyrax.bimcc.com)",
    regex: /(?:https?:\/\/[A-Za-z0-9.-]+|localhost|127\.0\.0\.1):(?:8444|8445|8446|8447)\b/g,
  },
  {
    code: "security.local_owner_fallback",
    severity: "error",
    message: 'Production fail-open "local-owner" fallback identity detected; enforce fail-closed HTTP 401 auth',
    regex: /\blocal-owner\b/g,
  },
];

function makeCheck(id, status, message, details = undefined) {
  const entry = { id, status, message };
  if (details !== undefined) {
    entry.details = details;
  }
  return entry;
}

function summarizeChecks(suite, target, checks) {
  let passed = 0;
  let failed = 0;
  let warnings = 0;
  for (const c of checks) {
    if (c.status === "pass") passed += 1;
    else if (c.status === "fail") failed += 1;
    else if (c.status === "warn") warnings += 1;
  }
  return {
    suite,
    target,
    ok: failed === 0,
    summary: { total: checks.length, passed, failed, warnings },
    checks,
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidHttpUrl(value) {
  if (typeof value !== "string" || !HTTP_URL_RE.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidOrigin(value) {
  if (typeof value !== "string" || !ORIGIN_RE.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin === value;
  } catch {
    return false;
  }
}

function signBffProbeHeaders({ secret, actor, tenant, method, pathname, keyId, roles, signatureVersion }) {
  const cleanActor = String(actor || "fyra-doctor").trim() || "fyra-doctor";
  const cleanTenant = String(tenant || "default").trim() || "default";
  const cleanMethod = String(method || "POST").trim().toUpperCase() || "POST";
  const rawPath = String(pathname || "/").split("?")[0].split("#")[0].trim();
  const withLeading = !rawPath ? "/" : rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const cleanPath = withLeading.replace(/\/+$/, "") || "/";
  const ts = String(Math.floor(Date.now() / 1000));

  const rawRoles = Array.isArray(roles)
    ? roles.flatMap((r) => String(r || "").split(","))
    : typeof roles === "string"
      ? roles.split(",")
      : [];
  const safeRoles = [];
  const seenRoles = new Set();
  for (const item of rawRoles) {
    if (safeRoles.length >= 16) break;
    const clean = item.trim();
    if (!clean || !SAFE_BFF_ROLE_RE.test(clean) || seenRoles.has(clean)) continue;
    seenRoles.add(clean);
    safeRoles.push(clean);
  }
  const normalizedRoles = safeRoles.sort().join(",");
  const ver = signatureVersion === "v2" || normalizedRoles.length > 0 ? "v2" : "v1";
  const canonical =
    ver === "v2"
      ? `${ts}.${cleanTenant}.${cleanActor}.${normalizedRoles}.${cleanMethod}.${cleanPath}`
      : `${ts}.${cleanTenant}.${cleanActor}.${cleanMethod}.${cleanPath}`;
  const sig = "sha256=" + crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");

  return {
    "X-Fyra-Actor": cleanActor,
    "X-Fyra-Tenant": cleanTenant,
    "X-Fyra-Timestamp": ts,
    "X-Fyra-Signature": sig,
    ...(keyId && String(keyId).trim() ? { "X-Fyra-Key-Id": String(keyId).trim() } : {}),
    ...(ver === "v2" ? { "X-Fyra-Signature-Version": "v2" } : {}),
    ...(normalizedRoles ? { "X-Fyra-Roles": normalizedRoles } : {}),
  };
}

function validateSurfaceEntry(name, value, checks) {
  if (!isPlainObject(value)) {
    checks.push(
      makeCheck(`manifest.surfaces.${name}`, "fail", `surfaces.${name} must be an object ({ enabled?, launchUrl?, entryUrl?, mode? }).`)
    );
    return;
  }
  const isDesktop = name === "desktop";
  const allowed = isDesktop
    ? new Set(["enabled", "launchUrl", "entryUrl", "protocolUrl", "downloadUrl", "mode"])
    : new Set(["enabled", "launchUrl", "entryUrl", "mode"]);
  const allowedModes = isDesktop ? DESKTOP_SURFACE_MODES : name === "mobile" ? MOBILE_SURFACE_MODES : WEB_SURFACE_MODES;

  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      checks.push(makeCheck(`manifest.surfaces.${name}.${key}`, "fail", `Unknown property surfaces.${name}.${key}.`));
    }
  }
  if (value.enabled !== undefined && typeof value.enabled !== "boolean") {
    checks.push(makeCheck(`manifest.surfaces.${name}.enabled`, "fail", `surfaces.${name}.enabled must be a boolean.`));
  }
  if (value.launchUrl !== undefined && !isValidHttpUrl(value.launchUrl)) {
    checks.push(makeCheck(`manifest.surfaces.${name}.launchUrl`, "fail", `surfaces.${name}.launchUrl must be a valid http(s) URL.`));
  }
  if (value.entryUrl !== undefined && !isValidHttpUrl(value.entryUrl)) {
    checks.push(makeCheck(`manifest.surfaces.${name}.entryUrl`, "fail", `surfaces.${name}.entryUrl must be a valid http(s) URL.`));
  }
  if (isDesktop && value.downloadUrl !== undefined && !isValidHttpUrl(value.downloadUrl)) {
    checks.push(makeCheck(`manifest.surfaces.desktop.downloadUrl`, "fail", `surfaces.desktop.downloadUrl must be a valid http(s) URL.`));
  }
  if (isDesktop && value.protocolUrl !== undefined && (typeof value.protocolUrl !== "string" || !PROTOCOL_URL_RE.test(value.protocolUrl))) {
    checks.push(
      makeCheck(`manifest.surfaces.desktop.protocolUrl`, "fail", `surfaces.desktop.protocolUrl must be a valid URI scheme (e.g. fyra-erp://open).`)
    );
  }
  if (value.mode !== undefined && !allowedModes.has(value.mode)) {
    checks.push(
      makeCheck(
        `manifest.surfaces.${name}.mode`,
        "fail",
        `surfaces.${name}.mode must be one of: ${Array.from(allowedModes).join(", ")}.`
      )
    );
  }
}

/**
 * Validate a parsed canonical `fyra.app-manifest.v1` object (1:1 with FyraBase).
 * @param {unknown} manifest
 * @param {string} [target]
 */
export function validateManifest(manifest, target = "<inline>") {
  const checks = [];
  if (!isPlainObject(manifest)) {
    checks.push(makeCheck("manifest.object", "fail", "Manifest root must be a JSON object."));
    return summarizeChecks("manifest", target, checks);
  }

  for (const key of Object.keys(manifest)) {
    if (!TOP_LEVEL_MANIFEST_KEYS.has(key)) {
      checks.push(makeCheck(`manifest.unknown.${key}`, "fail", `Unexpected top-level property "${key}".`));
    }
  }

  if (manifest.schemaVersion === "fyra.app-manifest.v1") {
    checks.push(makeCheck("manifest.schemaVersion", "pass", 'schemaVersion locked to "fyra.app-manifest.v1".'));
  } else {
    checks.push(
      makeCheck("manifest.schemaVersion", "fail", `schemaVersion must be "fyra.app-manifest.v1", got ${JSON.stringify(manifest.schemaVersion)}.`)
    );
  }

  if (typeof manifest.appKey === "string" && APP_KEY_RE.test(manifest.appKey)) {
    checks.push(makeCheck("manifest.appKey", "pass", `Valid appKey "${manifest.appKey}".`));
  } else {
    checks.push(makeCheck("manifest.appKey", "fail", "appKey must match ^[a-z][a-z0-9._-]{1,63}$."));
  }

  if (typeof manifest.name === "string" && manifest.name.trim().length > 0 && manifest.name.length <= 120) {
    checks.push(makeCheck("manifest.name", "pass", `Valid name "${manifest.name}".`));
  } else {
    checks.push(makeCheck("manifest.name", "fail", "name must be a non-empty string up to 120 chars."));
  }

  if (manifest.version !== undefined && (typeof manifest.version !== "string" || manifest.version.length < 1 || manifest.version.length > 64)) {
    checks.push(makeCheck("manifest.version", "fail", "version must be a string between 1 and 64 chars."));
  }
  if (manifest.subtitle !== undefined && (typeof manifest.subtitle !== "string" || manifest.subtitle.length > 200)) {
    checks.push(makeCheck("manifest.subtitle", "fail", "subtitle must be a string up to 200 chars."));
  }
  if (manifest.description !== undefined && (typeof manifest.description !== "string" || manifest.description.length > 600)) {
    checks.push(makeCheck("manifest.description", "fail", "description must be a string up to 600 chars."));
  }
  if (manifest.category !== undefined && (typeof manifest.category !== "string" || manifest.category.length < 1 || manifest.category.length > 64)) {
    checks.push(makeCheck("manifest.category", "fail", "category must be a string between 1 and 64 chars."));
  }
  if (
    manifest.categoryLabel !== undefined &&
    (typeof manifest.categoryLabel !== "string" || manifest.categoryLabel.length < 1 || manifest.categoryLabel.length > 80)
  ) {
    checks.push(makeCheck("manifest.categoryLabel", "fail", "categoryLabel must be a string between 1 and 80 chars."));
  }
  if (manifest.icon !== undefined && (typeof manifest.icon !== "string" || manifest.icon.length > 256)) {
    checks.push(makeCheck("manifest.icon", "fail", "icon must be a string up to 256 chars."));
  }
  if (manifest.accent !== undefined && (typeof manifest.accent !== "string" || !HEX_COLOR_RE.test(manifest.accent))) {
    checks.push(makeCheck("manifest.accent", "fail", "accent must be a 6-digit hex color (#RRGGBB)."));
  }
  if (manifest.integrationMode !== undefined && !INTEGRATION_MODES.has(manifest.integrationMode)) {
    checks.push(
      makeCheck("manifest.integrationMode", "fail", `integrationMode must be one of: ${Array.from(INTEGRATION_MODES).join(", ")}.`)
    );
  }
  if (manifest.containerMode !== undefined && !CONTAINER_MODES.has(manifest.containerMode)) {
    checks.push(
      makeCheck("manifest.containerMode", "fail", `containerMode must be one of: ${Array.from(CONTAINER_MODES).join(", ")}.`)
    );
  }
  if (manifest.embedMode !== undefined && !EMBED_MODES.has(manifest.embedMode)) {
    checks.push(
      makeCheck("manifest.embedMode", "fail", `embedMode must be one of: ${Array.from(EMBED_MODES).join(", ")}.`)
    );
  }
  if (manifest.passWorkspaceParam !== undefined && typeof manifest.passWorkspaceParam !== "boolean") {
    checks.push(makeCheck("manifest.passWorkspaceParam", "fail", "passWorkspaceParam must be a boolean."));
  }
  if (manifest.documentModes !== undefined) {
    if (!Array.isArray(manifest.documentModes) || manifest.documentModes.some((d) => !DOCUMENT_MODES.has(d))) {
      checks.push(
        makeCheck("manifest.documentModes", "fail", `documentModes entries must be in: ${Array.from(DOCUMENT_MODES).join(", ")}.`)
      );
    }
  }
  if (
    manifest.governanceModel !== undefined &&
    (typeof manifest.governanceModel !== "string" || manifest.governanceModel.length < 1 || manifest.governanceModel.length > 64)
  ) {
    checks.push(makeCheck("manifest.governanceModel", "fail", "governanceModel must be a string between 1 and 64 chars."));
  }
  if (manifest.billingProductKey !== undefined && (typeof manifest.billingProductKey !== "string" || !APP_KEY_RE.test(manifest.billingProductKey))) {
    checks.push(makeCheck("manifest.billingProductKey", "fail", "billingProductKey must match ^[a-z][a-z0-9._-]{1,63}$."));
  }
  if (manifest.tags !== undefined && (!Array.isArray(manifest.tags) || manifest.tags.some((t) => typeof t !== "string" || t.length < 1 || t.length > 48))) {
    checks.push(makeCheck("manifest.tags", "fail", "tags must be an array of non-empty strings (<=48 chars)."));
  }
  if (
    manifest.capabilities !== undefined &&
    (!Array.isArray(manifest.capabilities) || manifest.capabilities.some((c) => typeof c !== "string" || c.length < 1 || c.length > 64))
  ) {
    checks.push(makeCheck("manifest.capabilities", "fail", "capabilities must be an array of non-empty strings (<=64 chars)."));
  }
  if (manifest.desktopDownloadUrl !== undefined && !isValidHttpUrl(manifest.desktopDownloadUrl)) {
    checks.push(makeCheck("manifest.desktopDownloadUrl", "fail", "desktopDownloadUrl must be a valid http(s) URL."));
  }
  if (
    manifest.desktopProtocolUrl !== undefined &&
    (typeof manifest.desktopProtocolUrl !== "string" || !PROTOCOL_URL_RE.test(manifest.desktopProtocolUrl))
  ) {
    checks.push(makeCheck("manifest.desktopProtocolUrl", "fail", "desktopProtocolUrl must be a valid URI scheme."));
  }

  if (typeof manifest.workspaceMode === "string" && WORKSPACE_MODES.has(manifest.workspaceMode)) {
    checks.push(makeCheck("manifest.workspaceMode", "pass", `Valid workspaceMode "${manifest.workspaceMode}".`));
  } else {
    checks.push(
      makeCheck("manifest.workspaceMode", "fail", "workspaceMode must be one of: not_required, optional, required.")
    );
  }

  if (!isPlainObject(manifest.surfaces)) {
    checks.push(makeCheck("manifest.surfaces", "fail", "surfaces must be an object ({ web?, desktop?, mobile? })."));
  } else {
    const surfaceFailBefore = checks.filter((c) => c.status === "fail").length;
    const allowedSurfaceKeys = new Set(["web", "desktop", "mobile"]);
    for (const key of Object.keys(manifest.surfaces)) {
      if (!allowedSurfaceKeys.has(key)) {
        checks.push(makeCheck(`manifest.surfaces.unknown.${key}`, "fail", `Unknown surface key "${key}".`));
      } else {
        validateSurfaceEntry(key, manifest.surfaces[key], checks);
      }
    }
    if (checks.filter((c) => c.status === "fail").length === surfaceFailBefore) {
      checks.push(makeCheck("manifest.surfaces", "pass", "Multi-surface policy (web/desktop/mobile) is valid."));
    }
  }

  let launchOrigin = null;
  if (manifest.launchUrl !== undefined) {
    if (isValidHttpUrl(manifest.launchUrl) && manifest.launchUrl.length <= 1024) {
      launchOrigin = new URL(manifest.launchUrl).origin;
      checks.push(makeCheck("manifest.launchUrl", "pass", `Valid launchUrl (${launchOrigin}).`));
    } else {
      checks.push(makeCheck("manifest.launchUrl", "fail", "launchUrl must be a valid http(s) URL up to 1024 chars."));
    }
  }

  const requiresOrigins = manifest.containerMode !== "api_only";
  if (manifest.allowedOrigins === undefined) {
    if (requiresOrigins) {
      checks.push(makeCheck("manifest.allowedOrigins", "fail", "allowedOrigins is required unless containerMode is api_only."));
    }
  } else if (!Array.isArray(manifest.allowedOrigins) || manifest.allowedOrigins.length === 0 || manifest.allowedOrigins.length > 32) {
    checks.push(makeCheck("manifest.allowedOrigins", "fail", "allowedOrigins must be a non-empty array (1..32 items)."));
  } else {
    const seen = new Set();
    let originError = false;
    for (const origin of manifest.allowedOrigins) {
      if (typeof origin !== "string" || origin.includes("*") || !isValidOrigin(origin)) {
        checks.push(
          makeCheck("manifest.allowedOrigins", "fail", `Invalid or wildcard origin in allowedOrigins: ${JSON.stringify(origin)}.`)
        );
        originError = true;
      } else if (seen.has(origin)) {
        checks.push(makeCheck("manifest.allowedOrigins", "fail", `Duplicate origin in allowedOrigins: "${origin}".`));
        originError = true;
      } else {
        seen.add(origin);
      }
    }
    if (!originError) {
      checks.push(makeCheck("manifest.allowedOrigins", "pass", `Strict origin allowlist verified (${seen.size} origin(s), zero wildcards).`));
      if (launchOrigin && !seen.has(launchOrigin)) {
        checks.push(
          makeCheck(
            "manifest.launchUrlOriginMatch",
            "warn",
            `launchUrl origin "${launchOrigin}" is not listed in allowedOrigins.`
          )
        );
      }
    }
  }

  if (manifest.redirectUris !== undefined) {
    if (!Array.isArray(manifest.redirectUris) || manifest.redirectUris.length > 32) {
      checks.push(makeCheck("manifest.redirectUris", "fail", "redirectUris must be an array of at most 32 http(s) URLs."));
    } else {
      const seen = new Set();
      let ok = true;
      for (const uri of manifest.redirectUris) {
        if (!isValidHttpUrl(uri) || seen.has(uri)) {
          checks.push(makeCheck("manifest.redirectUris", "fail", `Invalid or duplicate redirectUri: ${JSON.stringify(uri)}.`));
          ok = false;
        }
        seen.add(uri);
      }
      if (ok) {
        checks.push(makeCheck("manifest.redirectUris", "pass", `Verified ${seen.size} redirect URI(s).`));
      }
    }
  }

  if (manifest.oidc !== undefined) {
    if (!isPlainObject(manifest.oidc)) {
      checks.push(makeCheck("manifest.oidc", "fail", "oidc must be an object."));
    } else {
      const allowedOidc = new Set([
        "bindExistingClientId",
        "clientId",
        "clientType",
        "redirectUris",
        "allowedScopes",
        "grantTypes",
        "allowedOrigins",
      ]);
      let oidcOk = true;
      for (const k of Object.keys(manifest.oidc)) {
        if (!allowedOidc.has(k)) {
          checks.push(makeCheck(`manifest.oidc.${k}`, "fail", `Unknown oidc property "${k}".`));
          oidcOk = false;
        }
      }
      if (manifest.oidc.clientType !== undefined && manifest.oidc.clientType !== "confidential" && manifest.oidc.clientType !== "public") {
        checks.push(makeCheck("manifest.oidc.clientType", "fail", 'oidc.clientType must be "confidential" or "public".'));
        oidcOk = false;
      }
      if (manifest.oidc.redirectUris !== undefined) {
        if (!Array.isArray(manifest.oidc.redirectUris) || manifest.oidc.redirectUris.some((u) => !isValidHttpUrl(u))) {
          checks.push(makeCheck("manifest.oidc.redirectUris", "fail", "oidc.redirectUris must contain valid http(s) URLs."));
          oidcOk = false;
        }
      }
      if (manifest.oidc.allowedOrigins !== undefined) {
        if (!Array.isArray(manifest.oidc.allowedOrigins) || manifest.oidc.allowedOrigins.some((o) => !isValidOrigin(o) || String(o).includes("*"))) {
          checks.push(makeCheck("manifest.oidc.allowedOrigins", "fail", "oidc.allowedOrigins must contain valid non-wildcard http(s) origins."));
          oidcOk = false;
        }
      }
      if (oidcOk) {
        checks.push(makeCheck("manifest.oidc", "pass", "OIDC configuration block is valid."));
      }
    }
  }

  if (manifest.container !== undefined) {
    if (!isPlainObject(manifest.container)) {
      checks.push(makeCheck("manifest.container", "fail", "container must be an object."));
    } else {
      const allowed = new Set([
        "protocol",
        "supportsSpaNavigate",
        "supportsSetDirty",
        "embedParam",
        "allowedHostOrigins",
        "searchPath",
        "supportsNotifications",
        "supportsEmbeddedQuery",
      ]);
      let containerOk = true;
      for (const key of Object.keys(manifest.container)) {
        if (!allowed.has(key)) {
          checks.push(makeCheck(`manifest.container.${key}`, "fail", `Unknown container property "${key}".`));
          containerOk = false;
        }
      }
      if (manifest.container.protocol !== undefined && manifest.container.protocol !== "fyra.mfe.v1") {
        checks.push(makeCheck("manifest.container.protocol", "fail", 'container.protocol must be "fyra.mfe.v1".'));
        containerOk = false;
      }
      if (manifest.container.supportsSpaNavigate !== undefined && typeof manifest.container.supportsSpaNavigate !== "boolean") {
        checks.push(makeCheck("manifest.container.supportsSpaNavigate", "fail", "container.supportsSpaNavigate must be a boolean."));
        containerOk = false;
      }
      if (manifest.container.supportsSetDirty !== undefined && typeof manifest.container.supportsSetDirty !== "boolean") {
        checks.push(makeCheck("manifest.container.supportsSetDirty", "fail", "container.supportsSetDirty must be a boolean."));
        containerOk = false;
      }
      if (
        manifest.container.embedParam !== undefined &&
        (typeof manifest.container.embedParam !== "string" || manifest.container.embedParam.length > 64)
      ) {
        checks.push(makeCheck("manifest.container.embedParam", "fail", "container.embedParam must be a string up to 64 chars."));
        containerOk = false;
      }
      if (manifest.container.allowedHostOrigins !== undefined) {
        if (!Array.isArray(manifest.container.allowedHostOrigins) || manifest.container.allowedHostOrigins.length > 32) {
          checks.push(makeCheck("manifest.container.allowedHostOrigins", "fail", "container.allowedHostOrigins must be an array (<=32)."));
          containerOk = false;
        } else {
          for (const ho of manifest.container.allowedHostOrigins) {
            if (!isValidOrigin(ho)) {
              checks.push(makeCheck("manifest.container.allowedHostOrigins", "fail", `Invalid host origin: ${JSON.stringify(ho)}.`));
              containerOk = false;
            }
          }
        }
      }
      if (
        manifest.container.searchPath !== undefined &&
        (typeof manifest.container.searchPath !== "string" ||
          manifest.container.searchPath.length > 256 ||
          !SEARCH_PATH_RE.test(manifest.container.searchPath))
      ) {
        checks.push(
          makeCheck(
            "manifest.container.searchPath",
            "fail",
            "container.searchPath must be a safe relative SPA route starting with '/' (not '//') up to 256 chars."
          )
        );
        containerOk = false;
      }
      if (
        manifest.container.supportsNotifications !== undefined &&
        typeof manifest.container.supportsNotifications !== "boolean"
      ) {
        checks.push(
          makeCheck("manifest.container.supportsNotifications", "fail", "container.supportsNotifications must be a boolean.")
        );
        containerOk = false;
      }
      if (
        manifest.container.supportsEmbeddedQuery !== undefined &&
        typeof manifest.container.supportsEmbeddedQuery !== "boolean"
      ) {
        checks.push(
          makeCheck("manifest.container.supportsEmbeddedQuery", "fail", "container.supportsEmbeddedQuery must be a boolean.")
        );
        containerOk = false;
      }
      if (containerOk) {
        checks.push(makeCheck("manifest.container", "pass", "Container declaration (fyra.mfe.v1) is valid."));
      }
    }
  }

  if (manifest.modules !== undefined) {
    if (!Array.isArray(manifest.modules) || manifest.modules.length > 64) {
      checks.push(makeCheck("manifest.modules", "fail", "modules must be an array of at most 64 entries."));
    } else {
      const seenKeys = new Set();
      let modOk = true;
      const allowedModKeys = new Set([
        "moduleKey",
        "name",
        "description",
        "path",
        "icon",
        "embedMode",
        "requiredPermission",
        "sortOrder",
        "keepAlive",
      ]);
      for (let i = 0; i < manifest.modules.length; i += 1) {
        const mod = manifest.modules[i];
        if (!isPlainObject(mod)) {
          checks.push(makeCheck(`manifest.modules[${i}]`, "fail", `modules[${i}] must be an object.`));
          modOk = false;
          continue;
        }
        for (const k of Object.keys(mod)) {
          if (!allowedModKeys.has(k)) {
            checks.push(makeCheck(`manifest.modules[${i}].${k}`, "fail", `Unknown module property "${k}".`));
            modOk = false;
          }
        }
        if (typeof mod.moduleKey !== "string" || !MODULE_KEY_RE.test(mod.moduleKey)) {
          checks.push(
            makeCheck(`manifest.modules[${i}].moduleKey`, "fail", `Invalid moduleKey in modules[${i}] (must match ^[a-z0-9][a-z0-9._-]{0,63}$).`)
          );
          modOk = false;
        } else if (seenKeys.has(mod.moduleKey)) {
          checks.push(makeCheck(`manifest.modules[${i}].moduleKey`, "fail", `Duplicate moduleKey "${mod.moduleKey}".`));
          modOk = false;
        } else {
          seenKeys.add(mod.moduleKey);
        }
        if (typeof mod.name !== "string" || mod.name.trim().length === 0 || mod.name.length > 120) {
          checks.push(makeCheck(`manifest.modules[${i}].name`, "fail", `modules[${i}].name must be 1..120 chars.`));
          modOk = false;
        }
        if (typeof mod.path !== "string" || mod.path.trim().length === 0 || mod.path.length > 512) {
          checks.push(makeCheck(`manifest.modules[${i}].path`, "fail", `modules[${i}].path must be 1..512 chars.`));
          modOk = false;
        }
        if (mod.embedMode !== undefined && !EMBED_MODES.has(mod.embedMode)) {
          checks.push(makeCheck(`manifest.modules[${i}].embedMode`, "fail", `modules[${i}].embedMode must be iframe or redirect.`));
          modOk = false;
        }
        if (mod.sortOrder !== undefined && (!Number.isInteger(mod.sortOrder) || mod.sortOrder < 0 || mod.sortOrder > 10000)) {
          checks.push(makeCheck(`manifest.modules[${i}].sortOrder`, "fail", `modules[${i}].sortOrder must be integer 0..10000.`));
          modOk = false;
        }
        if (mod.keepAlive !== undefined && typeof mod.keepAlive !== "boolean") {
          checks.push(makeCheck(`manifest.modules[${i}].keepAlive`, "fail", `modules[${i}].keepAlive must be boolean.`));
          modOk = false;
        }
      }
      if (modOk) {
        checks.push(makeCheck("manifest.modules", "pass", `Validated ${manifest.modules.length} module definition(s).`));
      }
    }
  }

  if (manifest.ai !== undefined) {
    if (!isPlainObject(manifest.ai)) {
      checks.push(makeCheck("manifest.ai", "fail", "ai must be an object."));
    } else {
      const allowedAiKeys = new Set([
        "presetId",
        "agentPreset",
        "mcpEndpoint",
        "mcpEndpoints",
        "clientToolsPolicy",
        "readonlyOnly",
        "dataClass",
      ]);
      let aiOk = true;
      for (const k of Object.keys(manifest.ai)) {
        if (!allowedAiKeys.has(k)) {
          checks.push(makeCheck(`manifest.ai.${k}`, "fail", `Unknown ai property "${k}".`));
          aiOk = false;
        }
      }
      if (manifest.ai.presetId !== undefined && (typeof manifest.ai.presetId !== "string" || !PRESET_ID_RE.test(manifest.ai.presetId))) {
        checks.push(makeCheck("manifest.ai.presetId", "fail", "ai.presetId has invalid syntax."));
        aiOk = false;
      }
      if (manifest.ai.agentPreset !== undefined && (typeof manifest.ai.agentPreset !== "string" || !PRESET_ID_RE.test(manifest.ai.agentPreset))) {
        checks.push(makeCheck("manifest.ai.agentPreset", "fail", "ai.agentPreset has invalid syntax."));
        aiOk = false;
      }
      if (manifest.ai.mcpEndpoint !== undefined && !isValidHttpUrl(manifest.ai.mcpEndpoint)) {
        checks.push(makeCheck("manifest.ai.mcpEndpoint", "fail", "ai.mcpEndpoint must be a valid http(s) URL."));
        aiOk = false;
      }
      if (manifest.ai.mcpEndpoints !== undefined) {
        if (!Array.isArray(manifest.ai.mcpEndpoints) || manifest.ai.mcpEndpoints.length > 16) {
          checks.push(makeCheck("manifest.ai.mcpEndpoints", "fail", "ai.mcpEndpoints must be an array of at most 16 http(s) URLs."));
          aiOk = false;
        } else {
          const seen = new Set();
          for (const ep of manifest.ai.mcpEndpoints) {
            if (!isValidHttpUrl(ep) || seen.has(ep)) {
              checks.push(makeCheck("manifest.ai.mcpEndpoints", "fail", `Invalid or duplicate MCP endpoint: ${JSON.stringify(ep)}.`));
              aiOk = false;
            }
            seen.add(ep);
          }
        }
      }
      if (manifest.ai.clientToolsPolicy !== undefined) {
        const policy = manifest.ai.clientToolsPolicy;
        if (!isPlainObject(policy)) {
          checks.push(makeCheck("manifest.ai.clientToolsPolicy", "fail", "ai.clientToolsPolicy must be an object."));
          aiOk = false;
        } else {
          const allowedPolicy = new Set(["enabled", "maxRounds", "maxCallsPerRound", "waitTimeoutMs", "allowImageAttachments"]);
          for (const k of Object.keys(policy)) {
            if (!allowedPolicy.has(k)) {
              checks.push(makeCheck(`manifest.ai.clientToolsPolicy.${k}`, "fail", `Unknown clientToolsPolicy field "${k}".`));
              aiOk = false;
            }
          }
          if (policy.enabled !== undefined && typeof policy.enabled !== "boolean") {
            checks.push(makeCheck("manifest.ai.clientToolsPolicy.enabled", "fail", "enabled must be boolean."));
            aiOk = false;
          }
          if (policy.maxRounds !== undefined && (!Number.isInteger(policy.maxRounds) || policy.maxRounds < 1 || policy.maxRounds > 12)) {
            checks.push(makeCheck("manifest.ai.clientToolsPolicy.maxRounds", "fail", "maxRounds must be integer 1..12."));
            aiOk = false;
          }
          if (
            policy.maxCallsPerRound !== undefined &&
            (!Number.isInteger(policy.maxCallsPerRound) || policy.maxCallsPerRound < 1 || policy.maxCallsPerRound > 4)
          ) {
            checks.push(makeCheck("manifest.ai.clientToolsPolicy.maxCallsPerRound", "fail", "maxCallsPerRound must be integer 1..4."));
            aiOk = false;
          }
          if (
            policy.waitTimeoutMs !== undefined &&
            (!Number.isInteger(policy.waitTimeoutMs) || policy.waitTimeoutMs < 5000 || policy.waitTimeoutMs > 120000)
          ) {
            checks.push(makeCheck("manifest.ai.clientToolsPolicy.waitTimeoutMs", "fail", "waitTimeoutMs must be integer 5000..120000."));
            aiOk = false;
          }
          if (policy.allowImageAttachments !== undefined && typeof policy.allowImageAttachments !== "boolean") {
            checks.push(makeCheck("manifest.ai.clientToolsPolicy.allowImageAttachments", "fail", "allowImageAttachments must be boolean."));
            aiOk = false;
          }
        }
      }
      if (manifest.ai.readonlyOnly !== undefined && manifest.ai.readonlyOnly !== true) {
        checks.push(
          makeCheck("manifest.ai.readonlyOnly", "fail", "ai.readonlyOnly must be strictly true (canApply: false governance invariant).")
        );
        aiOk = false;
      }
      if (manifest.ai.dataClass !== undefined && !DATA_CLASSES.has(manifest.ai.dataClass)) {
        checks.push(makeCheck("manifest.ai.dataClass", "fail", "ai.dataClass must be one of: public, internal, confidential."));
        aiOk = false;
      }
      if (aiOk) {
        checks.push(makeCheck("manifest.ai", "pass", "AI/MCP governance configuration is valid."));
      }
    }
  }

  return summarizeChecks("manifest", target, checks);
}

/**
 * Load and validate a `fyra.app-manifest.v1` JSON file from disk.
 * @param {string} filePath
 */
export function validateManifestFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return summarizeChecks("manifest", resolved, [
      makeCheck("manifest.file", "fail", `Manifest file not found: ${resolved}`),
    ]);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolved, "utf8"));
  } catch (err) {
    return summarizeChecks("manifest", resolved, [
      makeCheck("manifest.json", "fail", `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`),
    ]);
  }
  return validateManifest(parsed, resolved);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
  try {
    const mergedHeaders = {
      Connection: "close",
      ...(options.headers || {}),
    };
    const res = await fetch(url, { ...options, headers: mergedHeaders, signal: controller.signal });
    return { res, controller };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probe a FyraHarness Server Mode or Trusted-BFF endpoint for compliance.
 * @param {{
 *   url: string,
 *   origin?: string,
 *   ssePath?: string,
 *   sseMethod?: string,
 *   bffSecret?: string,
 *   actor?: string,
 *   tenant?: string,
 *   keyId?: string,
 *   roles?: string | string[],
 *   signatureVersion?: "v1" | "v2",
 *   headers?: Record<string, string>,
 *   timeoutMs?: number
 * }} options
 */
export async function probeHarness(options) {
  const baseUrl = String(options?.url || "").trim().replace(/\/+$/, "");
  const timeoutMs = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 8000;
  const extraHeaders = isPlainObject(options?.headers) ? { ...options.headers } : {};
  const checks = [];

  if (!isValidHttpUrl(baseUrl)) {
    checks.push(makeCheck("harness.url", "fail", `Invalid harness base URL: ${JSON.stringify(baseUrl)}`));
    return summarizeChecks("harness", baseUrl, checks);
  }

  let detectedAuthMode = null;

  // 1. /healthz probe
  try {
    const { res } = await fetchWithTimeout(`${baseUrl}/healthz`, { method: "GET", headers: extraHeaders }, timeoutMs);
    const bodyText = await res.text();
    let jsonBody = null;
    try {
      jsonBody = JSON.parse(bodyText);
    } catch {
      jsonBody = null;
    }
    if (res.status === 200 && jsonBody && (jsonBody.ok === true || jsonBody.status === "ok")) {
      const mode = jsonBody?.standalone_mode?.auth_mode;
      if (typeof mode === "string" && mode.trim()) {
        detectedAuthMode = mode.trim().toLowerCase();
      }
      checks.push(makeCheck("harness.healthz", "pass", `GET /healthz returned 200 OK (${jsonBody.status || "ok"}).`, jsonBody));
    } else {
      checks.push(
        makeCheck(
          "harness.healthz",
          "fail",
          `GET /healthz returned HTTP ${res.status} with unexpected body: ${bodyText.slice(0, 200)}`
        )
      );
    }
  } catch (err) {
    checks.push(makeCheck("harness.healthz", "fail", `GET /healthz failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  // 2. CORS preflight check (untrusted origin rejection + optional trusted origin allow)
  const corsPath = "/api/dsh/v1/sessions";
  const untrustedOrigin = "https://untrusted-probe.invalid";
  try {
    const { res } = await fetchWithTimeout(
      `${baseUrl}${corsPath}`,
      {
        method: "OPTIONS",
        headers: {
          Origin: untrustedOrigin,
          "Access-Control-Request-Method": "GET",
        },
      },
      timeoutMs
    );
    await res.body?.cancel?.().catch(() => {});
    const acao = (res.headers.get("access-control-allow-origin") || "").trim();
    const acac = (res.headers.get("access-control-allow-credentials") || "").trim().toLowerCase();
    if (acao === untrustedOrigin) {
      checks.push(
        makeCheck("harness.cors.untrusted", "fail", `CORS echoed untrusted Origin "${untrustedOrigin}" in Access-Control-Allow-Origin.`)
      );
    } else if (acao === "*" && acac === "true") {
      checks.push(
        makeCheck("harness.cors.untrusted", "fail", "CORS returned wildcard '*' together with Access-Control-Allow-Credentials: true.")
      );
    } else if (acao === "*") {
      checks.push(
        makeCheck("harness.cors.untrusted", "warn", "CORS returned wildcard Access-Control-Allow-Origin: *; prefer an explicit origin allowlist.")
      );
    } else {
      checks.push(
        makeCheck("harness.cors.untrusted", "pass", `CORS rejected untrusted origin (HTTP ${res.status}, ACAO=${acao || "<omitted>"}).`)
      );
    }
  } catch (err) {
    checks.push(makeCheck("harness.cors.untrusted", "fail", `CORS preflight probe failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  if (options?.origin) {
    const trustedOrigin = String(options.origin).trim();
    try {
      const { res } = await fetchWithTimeout(
        `${baseUrl}${corsPath}`,
        {
          method: "OPTIONS",
          headers: {
            Origin: trustedOrigin,
            "Access-Control-Request-Method": "POST",
          },
        },
        timeoutMs
      );
      await res.body?.cancel?.().catch(() => {});
      const acao = (res.headers.get("access-control-allow-origin") || "").trim();
      if (acao === trustedOrigin) {
        checks.push(makeCheck("harness.cors.trusted", "pass", `CORS allowed expected origin "${trustedOrigin}".`));
      } else {
        checks.push(
          makeCheck(
            "harness.cors.trusted",
            "fail",
            `CORS did not allow expected origin "${trustedOrigin}" (received ACAO=${acao || "<omitted>"}, HTTP ${res.status}).`
          )
        );
      }
    } catch (err) {
      checks.push(makeCheck("harness.cors.trusted", "fail", `Trusted-origin CORS probe failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  // 3. Forbidden browser credential header rejection check (HTTP 400 expected)
  try {
    const { res } = await fetchWithTimeout(
      `${baseUrl}${corsPath}`,
      {
        method: "GET",
        headers: {
          ...extraHeaders,
          Authorization: "Bearer doctor-invalid-probe",
          "x-api-key": "doctor-invalid-probe",
        },
      },
      timeoutMs
    );
    await res.body?.cancel?.().catch(() => {});
    if (res.status === 400) {
      checks.push(makeCheck("harness.forbidden_credentials", "pass", "Forbidden browser credential headers rejected with HTTP 400."));
    } else {
      checks.push(
        makeCheck(
          "harness.forbidden_credentials",
          "fail",
          `Expected HTTP 400 when sending forbidden Authorization/x-api-key headers, got HTTP ${res.status}.`
        )
      );
    }
  } catch (err) {
    checks.push(
      makeCheck("harness.forbidden_credentials", "fail", `Credential header probe failed: ${err instanceof Error ? err.message : String(err)}`)
    );
  }

  // 4. SSE streaming header check (defaults to canonical /api/dsh/v1/sessions/doctor-probe/chat)
  const rawSsePath = options?.ssePath ? String(options.ssePath) : "/api/dsh/v1/sessions/doctor-probe/chat";
  const ssePath = rawSsePath.startsWith("/") ? rawSsePath : `/${rawSsePath}`;
  const sseMethod = String(options?.sseMethod || "POST").toUpperCase();
  const bffSecret = typeof options?.bffSecret === "string" && options.bffSecret.trim() ? options.bffSecret.trim() : "";
  const hasExplicitCreds =
    Boolean(bffSecret) ||
    Object.keys(extraHeaders).some((k) => {
      const lower = k.toLowerCase();
      return lower === "authorization" || lower === "x-fyra-signature" || lower === "cookie";
    });
  const authEnforced = Boolean(detectedAuthMode && detectedAuthMode !== "open");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`SSE probe timed out after ${timeoutMs}ms`)), timeoutMs);
    try {
      const signedHeaders = bffSecret
        ? signBffProbeHeaders({
            secret: bffSecret,
            actor: options?.actor,
            tenant: options?.tenant,
            method: sseMethod,
            pathname: ssePath,
            keyId: options?.keyId,
            roles: options?.roles,
            signatureVersion: options?.signatureVersion,
          })
        : {};
      const fetchInit = {
        method: sseMethod,
        headers: {
          Connection: "close",
          Accept: "text/event-stream",
          ...(sseMethod === "POST" ? { "Content-Type": "application/json" } : {}),
          ...extraHeaders,
          ...signedHeaders,
        },
        signal: controller.signal,
      };
      if (sseMethod === "POST") {
        fetchInit.body = JSON.stringify({ prompt: "fyra-doctor-sse-probe", stream: true });
      }
      const res = await fetch(`${baseUrl}${ssePath}`, fetchInit);
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const cacheControl = (res.headers.get("cache-control") || "").toLowerCase();
      const xAccelBuffering = (res.headers.get("x-accel-buffering") || "").toLowerCase();
      controller.abort();
      await res.body?.cancel?.().catch(() => {});

      const isSse = contentType.includes("text/event-stream");
      const hasNoCache = cacheControl.includes("no-cache") || cacheControl.includes("no-store");
      if (res.status === 200 && isSse && hasNoCache) {
        checks.push(
          makeCheck(
            "harness.sse_headers",
            "pass",
            `SSE endpoint ${sseMethod} ${ssePath} returned text/event-stream with Cache-Control: ${cacheControl || "no-cache"}${xAccelBuffering ? ` and X-Accel-Buffering: ${xAccelBuffering}` : ""}.`
          )
        );
      } else if (!hasExplicitCreds && authEnforced && (res.status === 401 || res.status === 403)) {
        checks.push(
          makeCheck(
            "harness.sse_headers",
            "pass",
            `PASS (auth_enforced): ${sseMethod} ${ssePath} enforced HTTP ${res.status} under auth_mode="${detectedAuthMode}". Supply --bff-secret to verify authenticated SSE stream headers.`,
            { auth_enforced: true, auth_mode: detectedAuthMode, status: res.status }
          )
        );
      } else if (res.status === 200 && isSse && !hasNoCache) {
        checks.push(
          makeCheck(
            "harness.sse_headers",
            "fail",
            `SSE endpoint returned text/event-stream but Cache-Control ("${cacheControl}") is missing no-cache.`
          )
        );
      } else {
        checks.push(
          makeCheck(
            "harness.sse_headers",
            "fail",
            `SSE endpoint ${sseMethod} ${ssePath} returned HTTP ${res.status} with Content-Type "${contentType || "<missing>"}" (expected 200 text/event-stream).`
          )
        );
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    checks.push(makeCheck("harness.sse_headers", "fail", `SSE header probe failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  return summarizeChecks("harness", baseUrl, checks);
}

/**
 * Probe a Streamable HTTP MCP JSON-RPC 2.0 server for fail-closed unauth rejection,
 * initialize, tools/list, schema, and read-only governance compliance.
 * @param {{ url: string, headers?: Record<string, string>, allowUnauthenticated?: boolean, timeoutMs?: number }} options
 */
export async function probeMcp(options) {
  const endpoint = String(options?.url || "").trim();
  const timeoutMs = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 8000;
  const extraHeaders = isPlainObject(options?.headers) ? { ...options.headers } : {};
  const allowUnauthenticated = Boolean(options?.allowUnauthenticated);
  const checks = [];

  if (!isValidHttpUrl(endpoint)) {
    checks.push(makeCheck("mcp.url", "fail", `Invalid MCP URL: ${JSON.stringify(endpoint)}`));
    return summarizeChecks("mcp", endpoint, checks);
  }

  const hasAuthHeader = Object.keys(extraHeaders).some((k) => {
    const lower = k.toLowerCase();
    return lower === "x-fyra-mcp-assertion" || lower === "authorization" || lower === "cookie";
  });

  async function callRpc(id, method, params, includeExtraHeaders = true) {
    const reqHeaders = {
      Connection: "close",
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (includeExtraHeaders) {
      Object.assign(reqHeaders, extraHeaders);
    } else {
      for (const [k, v] of Object.entries(extraHeaders)) {
        const lower = k.toLowerCase();
        if (lower === "x-fyra-mcp-assertion" || lower === "authorization" || lower === "cookie") continue;
        reqHeaders[k] = v;
      }
    }
    const { res } = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      },
      timeoutMs
    );
    const raw = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    return { status: res.status, raw, parsed };
  }

  // 0. Fail-closed unauthenticated probe (WITHOUT X-Fyra-MCP-Assertion)
  let unauthRejected = false;
  try {
    const unauthList = await callRpc(9001, "tools/list", {}, false);
    const rejectedByHttp = unauthList.status === 401 || unauthList.status === 403;
    const rejectedByRpc = unauthList.status === 200 && unauthList.parsed?.error?.code === -32001;
    if (rejectedByHttp || rejectedByRpc) {
      unauthRejected = true;
      checks.push(
        makeCheck(
          "mcp.unauth_rejection",
          "pass",
          rejectedByHttp
            ? `Unauthenticated MCP tools/list rejected fail-closed with HTTP ${unauthList.status}.`
            : "Unauthenticated MCP tools/list rejected fail-closed with JSON-RPC -32001 (missing_mcp_assertion)."
        )
      );
    } else if (unauthList.status === 200 && !unauthList.parsed?.error) {
      checks.push(
        makeCheck(
          "mcp.unauth_rejection",
          allowUnauthenticated ? "warn" : "fail",
          "P0 FAIL: Unauthenticated MCP tools/list returned HTTP 200 without X-Fyra-MCP-Assertion; enforce fail-closed 401/403 or JSON-RPC -32001."
        )
      );
    } else {
      checks.push(
        makeCheck(
          "mcp.unauth_rejection",
          "warn",
          `Unauthenticated MCP tools/list returned unexpected HTTP ${unauthList.status} (expected 401/403 or JSON-RPC -32001).`
        )
      );
    }
  } catch (err) {
    checks.push(
      makeCheck("mcp.unauth_rejection", "fail", `Unauthenticated MCP probe failed: ${err instanceof Error ? err.message : String(err)}`)
    );
  }

  // 1. initialize
  try {
    const initRes = await callRpc(1, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "fyra-doctor", version: "1.1.1" },
    });
    const result = initRes.parsed?.result;
    if (
      initRes.status === 200 &&
      initRes.parsed?.jsonrpc === "2.0" &&
      !initRes.parsed?.error &&
      typeof result?.protocolVersion === "string" &&
      isPlainObject(result?.serverInfo)
    ) {
      checks.push(
        makeCheck(
          "mcp.initialize",
          "pass",
          `MCP initialize succeeded (${result.serverInfo.name || "unknown"}@${result.serverInfo.version || "?"}, protocol ${result.protocolVersion}).`
        )
      );
    } else if (!hasAuthHeader && (initRes.status === 401 || initRes.status === 403)) {
      checks.push(
        makeCheck(
          "mcp.initialize",
          "pass",
          `PASS (auth_enforced): MCP initialize enforced HTTP ${initRes.status}. Supply -H "X-Fyra-MCP-Assertion: ..." to inspect serverInfo.`
        )
      );
    } else {
      checks.push(
        makeCheck(
          "mcp.initialize",
          "fail",
          `MCP initialize failed (HTTP ${initRes.status}): ${initRes.raw.slice(0, 240)}`
        )
      );
    }
  } catch (err) {
    checks.push(makeCheck("mcp.initialize", "fail", `MCP initialize request failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  // 2. tools/list + schema & read-only governance check
  try {
    if (!hasAuthHeader && unauthRejected) {
      checks.push(
        makeCheck(
          "mcp.tools_list",
          "pass",
          'PASS (auth_enforced): tools/list enforced X-Fyra-MCP-Assertion. Supply -H "X-Fyra-MCP-Assertion: ..." to inspect tool schemas & annotations.'
        )
      );
    } else {
      const listRes = await callRpc(2, "tools/list", {});
      const tools = listRes.parsed?.result?.tools;
      if (listRes.status !== 200 || listRes.parsed?.jsonrpc !== "2.0" || listRes.parsed?.error || !Array.isArray(tools)) {
        checks.push(
          makeCheck("mcp.tools_list", "fail", `MCP tools/list failed (HTTP ${listRes.status}): ${listRes.raw.slice(0, 240)}`)
        );
      } else {
        checks.push(makeCheck("mcp.tools_list", "pass", `MCP tools/list returned ${tools.length} tool(s).`));
        let schemaOk = true;
        let readonlyOk = true;
        let missingHintCount = 0;

        for (const tool of tools) {
          const name = typeof tool?.name === "string" ? tool.name.trim() : "";
          if (!name) {
            checks.push(makeCheck("mcp.tool_schema", "fail", "Found MCP tool entry with missing/empty name."));
            schemaOk = false;
            continue;
          }
          const schema = tool.inputSchema;
          if (!isPlainObject(schema) || schema.type !== "object") {
            checks.push(
              makeCheck(`mcp.tool_schema.${name}`, "fail", `Tool "${name}" inputSchema must be a JSON Schema object with type: "object".`)
            );
            schemaOk = false;
          }
          const annotations = isPlainObject(tool.annotations) ? tool.annotations : {};
          if (annotations.destructiveHint === true || annotations.canApply === true || tool.canApply === true) {
            checks.push(
              makeCheck(
                `mcp.tool_readonly.${name}`,
                "fail",
                `Tool "${name}" violates read-only/sandbox governance (destructiveHint=true or canApply=true).`
              )
            );
            readonlyOk = false;
          } else if (annotations.readOnlyHint === false && annotations.canApply !== false) {
            checks.push(
              makeCheck(
                `mcp.tool_readonly.${name}`,
                "fail",
                `Tool "${name}" sets readOnlyHint=false without enforcing canApply=false.`
              )
            );
            readonlyOk = false;
          } else if (annotations.readOnlyHint === undefined && annotations.canApply === undefined) {
            missingHintCount += 1;
          }
        }

        if (schemaOk) {
          checks.push(makeCheck("mcp.tool_schema", "pass", `All ${tools.length} tool inputSchema definitions use type: "object".`));
        }
        if (readonlyOk && missingHintCount === 0) {
          checks.push(makeCheck("mcp.tool_readonly", "pass", "All tools satisfy read-only / canApply: false governance constraints."));
        } else if (readonlyOk && missingHintCount > 0) {
          checks.push(
            makeCheck(
              "mcp.tool_readonly",
              "warn",
              `${missingHintCount} tool(s) omit explicit annotations.readOnlyHint/canApply; add annotations for strict governance.`
            )
          );
        }
      }
    }
  } catch (err) {
    checks.push(makeCheck("mcp.tools_list", "fail", `MCP tools/list request failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  return summarizeChecks("mcp", endpoint, checks);
}

function parseCspFrameAncestors(cspHeader) {
  if (!cspHeader || typeof cspHeader !== "string") return null;
  for (const directive of cspHeader.split(";")) {
    const trimmed = directive.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    if (tokens[0]?.toLowerCase() === "frame-ancestors") {
      return tokens.slice(1);
    }
  }
  return null;
}

function cspSourceMatchesOrigin(source, hostOrigin, appOrigin) {
  const token = String(source || "").trim();
  if (!token) return false;
  const lower = token.toLowerCase();
  if (lower === "'none'") return false;
  if (lower === "*") return true;
  if (lower === "'self'") return hostOrigin === appOrigin;
  let parsedHost;
  try {
    parsedHost = new URL(hostOrigin);
  } catch {
    return false;
  }
  if (lower === "https:" || lower === "http:") {
    return parsedHost.protocol === lower;
  }
  if (token.startsWith("http://") || token.startsWith("https://")) {
    const wildcardMatch = token.match(/^(https?):\/\/\*\.([^/:]+)(?::(\d+))?$/i);
    if (wildcardMatch) {
      const [, scheme, suffix, port] = wildcardMatch;
      if (parsedHost.protocol !== `${scheme.toLowerCase()}:`) return false;
      if (port && parsedHost.port !== port) return false;
      return parsedHost.hostname.toLowerCase().endsWith(`.${suffix.toLowerCase()}`);
    }
    try {
      return new URL(token).origin === hostOrigin;
    } catch {
      return false;
    }
  }
  if (token.startsWith("*.")) {
    const suffix = token.slice(2).toLowerCase();
    return parsedHost.hostname.toLowerCase().endsWith(`.${suffix}`);
  }
  return parsedHost.host.toLowerCase() === lower || parsedHost.hostname.toLowerCase() === lower;
}

function getSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie().filter(Boolean);
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

async function readBodyPrefix(res, maxBytes = 1024) {
  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text().catch(() => "");
    return text.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const remaining = maxBytes - total;
        chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
        total += Math.min(value.byteLength, remaining);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString("utf8");
}

/**
 * Live compliance probe for a Fyra-integrated business application (`fyra-doctor check-app`).
 * Verifies:
 * 1. Fail-closed auth on protected API path(s) (P0 FAIL on non-HTML HTTP 200 without credentials; SPA HTML fallback clearly flagged),
 * 2. Iframe embeddability (`X-Frame-Options` & `CSP frame-ancestors` vs `--host-origin`),
 * 3. Embed-exchange fail-closed behavior (`POST /api/auth/embed-exchange` with bogus ticket -> 400/401/403; skippable via `--embed-exchange none` or `--skip-embed-exchange`),
 * 4. Optional MCP endpoint unauthenticated rejection (P0 FAIL if HTTP 200 without `X-Fyra-MCP-Assertion`).
 * @param {{
 *   url: string,
 *   apiPaths?: string | string[],
 *   embedExchange?: string,
 *   skipEmbedExchange?: boolean,
 *   mcpUrl?: string,
 *   hostOrigin?: string,
 *   headers?: Record<string, string>,
 *   timeoutMs?: number
 * }} options
 */
export async function checkApp(options) {
  const rawUrl = String(options?.url || "").trim().replace(/\/+$/, "");
  const timeoutMs = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 8000;
  const extraHeaders = isPlainObject(options?.headers) ? { ...options.headers } : {};
  const checks = [];

  if (!isValidHttpUrl(rawUrl)) {
    checks.push(makeCheck("app.url", "fail", `Invalid app URL: ${JSON.stringify(rawUrl)}`));
    return summarizeChecks("check-app", rawUrl, checks);
  }

  const appOrigin = new URL(rawUrl).origin;
  const isAppHttps = appOrigin.startsWith("https://");
  const rawHostOrigin = String(options?.hostOrigin || "").trim();
  const hostOrigin = rawHostOrigin && isValidOrigin(rawHostOrigin) ? new URL(rawHostOrigin).origin : "";
  if (rawHostOrigin && !hostOrigin) {
    checks.push(makeCheck("app.host_origin", "fail", `Invalid --host-origin value: ${JSON.stringify(rawHostOrigin)}`));
    return summarizeChecks("check-app", rawUrl, checks);
  }

  const explicitApiPaths = Array.isArray(options?.apiPaths)
    ? options.apiPaths.flatMap((p) => String(p || "").split(",")).map((p) => p.trim()).filter(Boolean)
    : typeof options?.apiPaths === "string" && options.apiPaths.trim()
      ? options.apiPaths.split(",").map((p) => p.trim()).filter(Boolean)
      : [];
  const apiPathsToCheck = explicitApiPaths.length > 0 ? explicitApiPaths : ["/api/me"];

  // Check 1: Fail-Closed Auth on protected API paths (zero credentials)
  for (const rawPath of apiPathsToCheck) {
    const targetUrl = isValidHttpUrl(rawPath)
      ? rawPath
      : `${rawUrl}${rawPath.startsWith("/") ? rawPath : `/${rawPath}`}`;
    const checkId = apiPathsToCheck.length === 1 ? "app.auth.fail_closed" : `app.auth.fail_closed.${rawPath}`;
    try {
      const cleanHeaders = {};
      for (const [k, v] of Object.entries(extraHeaders)) {
        const lower = k.toLowerCase();
        if (lower === "authorization" || lower === "cookie" || lower === "x-fyra-embed-session") continue;
        cleanHeaders[k] = v;
      }
      const { res } = await fetchWithTimeout(targetUrl, { method: "GET", headers: cleanHeaders }, timeoutMs);
      if (res.status === 200) {
        const rawContentType = (res.headers.get("content-type") || "").trim();
        const contentTypeLower = rawContentType.toLowerCase();
        const mediaType = contentTypeLower.split(";")[0].trim();
        const isHtmlContentType =
          contentTypeLower.includes("text/html") || contentTypeLower.includes("application/xhtml+xml");
        let isHtml = isHtmlContentType;
        if (isHtmlContentType) {
          await res.body?.cancel?.().catch(() => {});
        } else {
          const bodyPrefix = (await readBodyPrefix(res, 1024))
            .replace(/^\uFEFF/, "")
            .trimStart()
            .toLowerCase();
          if (bodyPrefix.startsWith("<!doctype html") || bodyPrefix.startsWith("<html")) {
            isHtml = true;
          }
        }

        if (isHtml) {
          const htmlType = contentTypeLower.includes("application/xhtml+xml")
            ? "application/xhtml+xml"
            : "text/html";
          checks.push(
            makeCheck(
              checkId,
              "fail",
              `Unauthenticated GET ${rawPath} returned HTTP 200 (${htmlType} — SPA fallback detected, NOT a protected JSON API). Pass the real JSON API route via --api-path <route>.`,
              { spa_fallback: true, status: 200, content_type: rawContentType || null }
            )
          );
        } else {
          const displayContentType = mediaType || rawContentType || "unknown";
          checks.push(
            makeCheck(
              checkId,
              "fail",
              `P0 FAIL: Unauthenticated GET ${rawPath} returned HTTP 200 (${displayContentType}; anonymous/fail-open bypass detected); expected HTTP 401/403.`,
              { fail_open: true, status: 200, content_type: rawContentType || null }
            )
          );
        }
      } else if (res.status === 401 || res.status === 403) {
        await res.body?.cancel?.().catch(() => {});
        checks.push(
          makeCheck(checkId, "pass", `Unauthenticated GET ${rawPath} failed closed with HTTP ${res.status}.`)
        );
      } else if (res.status === 404 && explicitApiPaths.length === 0) {
        await res.body?.cancel?.().catch(() => {});
        checks.push(
          makeCheck(
            checkId,
            "warn",
            `Default protected API probe GET ${rawPath} returned HTTP 404; pass --api-path /api/... to target a protected route.`
          )
        );
      } else {
        await res.body?.cancel?.().catch(() => {});
        checks.push(
          makeCheck(
            checkId,
            "fail",
            `Unauthenticated GET ${rawPath} returned unexpected HTTP ${res.status} (expected 401 or 403).`
          )
        );
      }
    } catch (err) {
      checks.push(
        makeCheck(checkId, "fail", `Protected API probe GET ${rawPath} failed: ${err instanceof Error ? err.message : String(err)}`)
      );
    }
  }

  // Check 2: Iframe Embeddability (X-Frame-Options & CSP frame-ancestors)
  try {
    const { res } = await fetchWithTimeout(
      rawUrl,
      { method: "GET", headers: { Accept: "text/html,*/*", ...extraHeaders } },
      timeoutMs
    );
    await res.body?.cancel?.().catch(() => {});

    const xfo = (res.headers.get("x-frame-options") || "").trim().toUpperCase();
    const csp = (res.headers.get("content-security-policy") || "").trim();
    const frameAncestors = parseCspFrameAncestors(csp);
    const isCrossOriginHost = Boolean(hostOrigin && hostOrigin !== appOrigin);

    if (xfo === "DENY") {
      checks.push(
        makeCheck(
          "app.embed.x_frame_options",
          "fail",
          "X-Frame-Options: DENY blocks iframe embedding inside FyraX-Web / FyraX-Desktop."
        )
      );
    } else if (xfo === "SAMEORIGIN") {
      if (isCrossOriginHost) {
        checks.push(
          makeCheck(
            "app.embed.x_frame_options",
            "fail",
            `X-Frame-Options: SAMEORIGIN blocks cross-origin Fyra host "${hostOrigin}". Remove X-Frame-Options and configure CSP frame-ancestors.`
          )
        );
      } else if (!hostOrigin) {
        checks.push(
          makeCheck(
            "app.embed.x_frame_options",
            "fail",
            "X-Frame-Options: SAMEORIGIN blocks cross-origin Fyra hosts. Remove X-Frame-Options and allow trusted hosts via CSP frame-ancestors."
          )
        );
      } else {
        checks.push(
          makeCheck(
            "app.embed.x_frame_options",
            "pass",
            `X-Frame-Options: SAMEORIGIN allows same-origin host "${hostOrigin}".`
          )
        );
      }
    } else {
      checks.push(
        makeCheck(
          "app.embed.x_frame_options",
          "pass",
          `X-Frame-Options does not block iframe embedding (${xfo || "<omitted>"}).`
        )
      );
    }

    if (frameAncestors) {
      const hasNone = frameAncestors.some((t) => t.toLowerCase() === "'none'");
      if (hasNone) {
        checks.push(
          makeCheck(
            "app.embed.csp_frame_ancestors",
            "fail",
            "CSP frame-ancestors 'none' blocks all iframe embedding."
          )
        );
      } else if (hostOrigin) {
        const matched = frameAncestors.some((src) => cspSourceMatchesOrigin(src, hostOrigin, appOrigin));
        if (matched) {
          checks.push(
            makeCheck(
              "app.embed.csp_frame_ancestors",
              "pass",
              `CSP frame-ancestors allows host origin "${hostOrigin}" (${frameAncestors.join(" ")}).`
            )
          );
        } else {
          checks.push(
            makeCheck(
              "app.embed.csp_frame_ancestors",
              "fail",
              `CSP frame-ancestors (${frameAncestors.join(" ")}) blocks --host-origin "${hostOrigin}".`
            )
          );
        }
      } else if (frameAncestors.length === 1 && frameAncestors[0].toLowerCase() === "'self'") {
        checks.push(
          makeCheck(
            "app.embed.csp_frame_ancestors",
            "warn",
            "CSP frame-ancestors 'self' only permits same-origin embedding; add your Fyra host origin(s) for cross-origin embed."
          )
        );
      } else {
        checks.push(
          makeCheck(
            "app.embed.csp_frame_ancestors",
            "pass",
            `CSP frame-ancestors configured (${frameAncestors.join(" ")}).`
          )
        );
      }
    } else {
      checks.push(
        makeCheck(
          "app.embed.csp_frame_ancestors",
          "warn",
          "CSP frame-ancestors header is absent; set explicit Content-Security-Policy: frame-ancestors 'self' https://fyrax.bimcc.com."
        )
      );
    }
  } catch (err) {
    checks.push(
      makeCheck("app.embed.headers", "fail", `GET ${rawUrl} failed while inspecting iframe headers: ${err instanceof Error ? err.message : String(err)}`)
    );
  }

  // Check 3: Embed-Exchange Fail-Closed (strictly ON by default; skippable only via --embed-exchange none or --skip-embed-exchange)
  const rawEmbedExchangeInput =
    options?.embedExchange === undefined || options?.embedExchange === null
      ? ""
      : String(options.embedExchange).trim();
  const skipEmbedExchange =
    Boolean(options?.skipEmbedExchange) || rawEmbedExchangeInput.toLowerCase() === "none";

  if (skipEmbedExchange) {
    checks.push(
      makeCheck(
        "app.embed_exchange.skipped",
        "warn",
        "Embed-exchange check skipped (--embed-exchange none / --skip-embed-exchange); valid only for local-first or OIDC-only apps without iframe ticket exchange.",
        { skipped: true }
      )
    );
  } else {
    const rawExchange = rawEmbedExchangeInput || "/api/auth/embed-exchange";
    const exchangeUrl = isValidHttpUrl(rawExchange)
      ? rawExchange
      : `${rawUrl}${rawExchange.startsWith("/") ? rawExchange : `/${rawExchange}`}`;
    try {
      const { res } = await fetchWithTimeout(
        exchangeUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(hostOrigin ? { Origin: hostOrigin } : {}),
            ...extraHeaders,
          },
          body: JSON.stringify({ ticket: "invalid-doctor-probe" }),
        },
        timeoutMs
      );
      await res.body?.cancel?.().catch(() => {});
      const setCookies = getSetCookieHeaders(res.headers);

      if (res.status === 200) {
        checks.push(
          makeCheck(
            "app.embed_exchange.fail_closed",
            "fail",
            `P0 FAIL: POST ${rawExchange} accepted invalid ticket "invalid-doctor-probe" with HTTP 200; must fail closed with 400/401/403.`
          )
        );
      } else if (res.status === 400 || res.status === 401 || res.status === 403) {
        checks.push(
          makeCheck(
            "app.embed_exchange.fail_closed",
            "pass",
            `POST ${rawExchange} rejected invalid embed ticket fail-closed with HTTP ${res.status}.`
          )
        );
      } else {
        checks.push(
          makeCheck(
            "app.embed_exchange.fail_closed",
            "fail",
            `POST ${rawExchange} returned unexpected HTTP ${res.status} for invalid ticket (expected 400/401/403).`
          )
        );
      }

      if (setCookies.length > 0) {
        let cookieIssue = false;
        for (const sc of setCookies) {
          const lower = sc.toLowerCase();
          const isClearing = /max-age\s*=\s*0\b/.test(lower) || /expires\s*=\s*thu,\s*01\s+jan\s+1970/.test(lower);
          if (!isClearing) {
            checks.push(
              makeCheck(
                "app.embed_exchange.set_cookie",
                "fail",
                `P0 FAIL: POST ${rawExchange} emitted Set-Cookie on an invalid ticket probe.`
              )
            );
            cookieIssue = true;
          }
          if (!lower.includes("httponly")) {
            checks.push(
              makeCheck(
                "app.embed_exchange.cookie_flags",
                "fail",
                "Set-Cookie returned by embed-exchange is missing HttpOnly flag."
              )
            );
            cookieIssue = true;
          }
          if (isAppHttps && (!lower.includes("secure") || !lower.includes("samesite=none"))) {
            checks.push(
              makeCheck(
                "app.embed_exchange.cookie_flags",
                "warn",
                "HTTPS embed-exchange Set-Cookie should include SameSite=None; Secure for cross-origin iframe SSO."
              )
            );
          }
        }
        if (!cookieIssue) {
          checks.push(
            makeCheck("app.embed_exchange.set_cookie", "pass", "Set-Cookie response on failed probe only clears cookie with HttpOnly.")
          );
        }
      }
    } catch (err) {
      checks.push(
        makeCheck(
          "app.embed_exchange.fail_closed",
          "fail",
          `POST ${rawExchange} probe failed: ${err instanceof Error ? err.message : String(err)}`
        )
      );
    }
  }

  // Check 4: Optional MCP Unauth Rejection
  const mcpUrl = String(options?.mcpUrl || "").trim();
  if (mcpUrl) {
    if (!isValidHttpUrl(mcpUrl)) {
      checks.push(makeCheck("app.mcp.unauth_rejection", "fail", `Invalid --mcp-url: ${JSON.stringify(mcpUrl)}`));
    } else {
      try {
        const sendMcpProbe = async (method, params) => {
          const { res } = await fetchWithTimeout(
            mcpUrl,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json, text/event-stream",
              },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
            },
            timeoutMs
          );
          const raw = await res.text();
          let parsed = null;
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = null;
          }
          return { status: res.status, parsed };
        };

        const listProbe = await sendMcpProbe("tools/list", {});
        const callProbe = await sendMcpProbe("tools/call", { name: "doctor_probe", arguments: {} });
        const isRejected = (r) => r.status === 401 || r.status === 403 || (r.status === 200 && r.parsed?.error?.code === -32001);
        const isAccepted200 = (r) => r.status === 200 && !r.parsed?.error;

        if (isAccepted200(listProbe) || isAccepted200(callProbe)) {
          checks.push(
            makeCheck(
              "app.mcp.unauth_rejection",
              "fail",
              "P0 FAIL: Unauthenticated MCP POST (tools/list or tools/call) without X-Fyra-MCP-Assertion returned HTTP 200; expected 401/403 or JSON-RPC -32001."
            )
          );
        } else if (isRejected(listProbe) && isRejected(callProbe)) {
          checks.push(
            makeCheck(
              "app.mcp.unauth_rejection",
              "pass",
              `Unauthenticated MCP POST (tools/list & tools/call) rejected fail-closed (HTTP ${listProbe.status}/${callProbe.status}).`
            )
          );
        } else {
          checks.push(
            makeCheck(
              "app.mcp.unauth_rejection",
              "fail",
              `Unauthenticated MCP POST returned unexpected status (tools/list HTTP ${listProbe.status}, tools/call HTTP ${callProbe.status}); expected 401/403.`
            )
          );
        }
      } catch (err) {
        checks.push(
          makeCheck("app.mcp.unauth_rejection", "fail", `MCP unauth probe failed: ${err instanceof Error ? err.message : String(err)}`)
        );
      }
    }
  }

  return summarizeChecks("check-app", rawUrl, checks);
}

/**
 * Run zero-secret & wildcard-origin static scan on a directory or single file.
 * @param {string} targetPath
 * @param {{ ignoreDirs?: string[], maxFileBytes?: number }} [options]
 */
export function scanDirectory(targetPath, options = {}) {
  const resolved = path.resolve(targetPath);
  const ignoreDirs = new Set([...DEFAULT_IGNORE_DIRS, ...(options.ignoreDirs || [])]);
  const maxFileBytes = Number(options.maxFileBytes) > 0 ? Number(options.maxFileBytes) : 2 * 1024 * 1024;
  const checks = [];
  const findings = [];
  let filesScanned = 0;

  if (!fs.existsSync(resolved)) {
    checks.push(makeCheck("scan.path", "fail", `Scan target does not exist: ${resolved}`));
    return { ...summarizeChecks("scan", resolved, checks), filesScanned, findings };
  }

  function scanFile(filePath) {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return;
    }
    if (!stat.isFile() || stat.size > maxFileBytes) return;
    if (!SCANNABLE_EXT_RE.test(path.basename(filePath))) return;

    const text = fs.readFileSync(filePath, "utf8");
    filesScanned += 1;
    const lines = text.split(/\r?\n/);

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      for (const rule of SCAN_RULES) {
        rule.regex.lastIndex = 0;
        let match;
        while ((match = rule.regex.exec(line)) !== null) {
          if (typeof rule.ignoreMatch === "function" && rule.ignoreMatch(match)) {
            continue;
          }
          findings.push({
            file: path.relative(resolved, filePath) || path.basename(filePath),
            line: i + 1,
            code: rule.code,
            severity: rule.severity,
            message: rule.message,
          });
        }
      }
    }

    // File-level anti-pattern rule: hand-rolled createFyraEmbedBridge calling embed-exchange without createFyraEmbedAuthController
    if (
      /\bcreateFyraEmbedBridge\b/.test(text) &&
      /\bembed-exchange\b/.test(text) &&
      !/\bcreateFyraEmbedAuthController\b/.test(text)
    ) {
      const bridgeLine = lines.findIndex((l) => /\bcreateFyraEmbedBridge\b/.test(l)) + 1;
      findings.push({
        file: path.relative(resolved, filePath) || path.basename(filePath),
        line: bridgeLine > 0 ? bridgeLine : 1,
        code: "embed.hand_rolled_exchange",
        severity: "error",
        message:
          "Hand-rolled createFyraEmbedBridge calling embed-exchange without createFyraEmbedAuthController; use createFyraEmbedAuthController to avoid bootstrap races and duplicate ticket exchanges",
      });
    }
  }

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ignoreDirs.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        scanFile(path.join(dir, entry.name));
      }
    }
  }

  const rootStat = fs.statSync(resolved);
  if (rootStat.isFile()) {
    scanFile(resolved);
  } else {
    walk(resolved);
  }

  if (findings.length === 0) {
    checks.push(
      makeCheck("scan.zero_secret_and_origin", "pass", `Scanned ${filesScanned} file(s); zero secrets and zero wildcard targetOrigin findings.`)
    );
  } else {
    for (const f of findings) {
      checks.push(makeCheck(f.code, "fail", `${f.file}:${f.line} — ${f.message}`, f));
    }
  }

  return { ...summarizeChecks("scan", resolved, checks), filesScanned, findings };
}

/**
 * Run multiple suites together (`all` subcommand).
 */
export async function runAllChecks(options = {}) {
  const reports = [];
  if (options.manifest) {
    reports.push(validateManifestFile(options.manifest));
  }
  if (options.harnessUrl) {
    reports.push(
      await probeHarness({
        url: options.harnessUrl,
        origin: options.origin,
        ssePath: options.ssePath,
        sseMethod: options.sseMethod,
        bffSecret: options.bffSecret,
        actor: options.actor,
        tenant: options.tenant,
        keyId: options.keyId,
        roles: options.roles,
        signatureVersion: options.signatureVersion,
        headers: options.headers,
        timeoutMs: options.timeoutMs,
      })
    );
  }
  if (options.mcpUrl) {
    reports.push(
      await probeMcp({
        url: options.mcpUrl,
        headers: options.headers,
        allowUnauthenticated: options.allowUnauthenticated,
        timeoutMs: options.timeoutMs,
      })
    );
  }
  if (options.appUrl) {
    reports.push(
      await checkApp({
        url: options.appUrl,
        apiPaths: options.apiPaths,
        embedExchange: options.embedExchange,
        skipEmbedExchange: options.skipEmbedExchange,
        mcpUrl: options.appMcpUrl,
        hostOrigin: options.hostOrigin,
        headers: options.headers,
        timeoutMs: options.timeoutMs,
      })
    );
  }
  if (options.scanDir) {
    reports.push(scanDirectory(options.scanDir));
  }

  const totals = { total: 0, passed: 0, failed: 0, warnings: 0 };
  for (const r of reports) {
    totals.total += r.summary.total;
    totals.passed += r.summary.passed;
    totals.failed += r.summary.failed;
    totals.warnings += r.summary.warnings;
  }
  return {
    suite: "all",
    ok: reports.length > 0 && totals.failed === 0,
    summary: totals,
    reports,
  };
}

export function formatReport(report) {
  const lines = [];
  if (report.suite === "all") {
    lines.push(`fyra-doctor all (${report.ok ? "PASS" : "FAIL"})`);
    for (const sub of report.reports || []) {
      lines.push("");
      lines.push(formatReport(sub));
    }
    lines.push("");
    lines.push(
      `Summary: ${report.summary.passed} passed, ${report.summary.warnings} warning(s), ${report.summary.failed} failed (${report.summary.total} checks)`
    );
    return lines.join("\n");
  }

  lines.push(`[${report.ok ? "PASS" : "FAIL"}] ${report.suite}: ${report.target}`);
  for (const c of report.checks || []) {
    const tag = c.status === "pass" ? "OK  " : c.status === "warn" ? "WARN" : "FAIL";
    lines.push(`  [${tag}] ${c.id}: ${c.message}`);
  }
  lines.push(
    `  -> ${report.summary.passed} passed, ${report.summary.warnings} warning(s), ${report.summary.failed} failed`
  );
  return lines.join("\n");
}

function parseArgs(argv) {
  const positional = [];
  const flags = { headers: {}, apiPaths: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      flags.json = true;
    } else if (arg === "--allow-unauth") {
      flags["allow-unauth"] = true;
    } else if (arg === "--skip-embed-exchange") {
      flags["skip-embed-exchange"] = true;
    } else if (arg.startsWith("--skip-embed-exchange=")) {
      const val = arg.slice("--skip-embed-exchange=".length).trim().toLowerCase();
      flags["skip-embed-exchange"] = val === "true" || val === "1" || val === "yes";
    } else if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg === "--header" || arg === "-H") {
      const raw = argv[++i] || "";
      const idx = raw.indexOf(":");
      if (idx > 0) {
        flags.headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
      }
    } else if (arg === "--api-path") {
      const val = argv[++i];
      if (val) flags.apiPaths.push(val);
    } else if (arg.startsWith("--api-path=")) {
      const val = arg.slice("--api-path=".length);
      if (val) flags.apiPaths.push(val);
    } else if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 0) {
        flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else {
        flags[arg.slice(2)] = argv[++i];
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

export const CLI_USAGE = `fyra-doctor — Fyra Ecosystem Integration Compliance CLI

Usage:
  fyra-doctor manifest <file> [--json]
  fyra-doctor check-app --url <appUrl> [--api-path /api/...] [--embed-exchange /api/auth/embed-exchange|none] [--skip-embed-exchange] [--mcp-url <mcpUrl>] [--host-origin https://fyrax.example.com] [--timeout <ms>] [--json]
  fyra-doctor harness --url <baseUrl> [--origin <origin>] [--sse-path <path>] [--sse-method POST|GET] [--bff-secret <secret>] [--actor <id>] [--tenant <id>] [--key-id <kid>] [--roles <csv>] [--header "K: V"] [--timeout <ms>] [--json]
  fyra-doctor mcp --url <endpointUrl> [--header "K: V"] [--allow-unauth] [--timeout <ms>] [--json]
  fyra-doctor scan <dir> [--json]
  fyra-doctor all [--manifest <file>] [--app-url <url>] [--harness-url <url>] [--mcp-url <url>] [--scan-dir <dir>] [--origin <origin>] [--host-origin <origin>] [--api-path /api/...] [--embed-exchange <path>|none] [--skip-embed-exchange] [--sse-path <path>] [--bff-secret <secret>] [--actor <id>] [--tenant <id>] [--key-id <kid>] [--json]
`;

/**
 * Execute CLI arguments and return `{ exitCode, output, report }`.
 * @param {string[]} argv
 */
export async function runCli(argv) {
  const { positional, flags } = parseArgs(argv);
  const cmd = positional[0];

  if (!cmd || flags.help) {
    return { exitCode: flags.help ? 0 : 2, output: CLI_USAGE, report: null };
  }

  let report;
  if (cmd === "manifest") {
    const file = positional[1] || flags.file || flags.manifest;
    if (!file) {
      return { exitCode: 2, output: "Error: manifest subcommand requires <file>.\n\n" + CLI_USAGE, report: null };
    }
    report = validateManifestFile(file);
  } else if (cmd === "harness") {
    const url = flags.url || positional[1];
    if (!url) {
      return { exitCode: 2, output: "Error: harness subcommand requires --url <baseUrl>.\n\n" + CLI_USAGE, report: null };
    }
    report = await probeHarness({
      url,
      origin: flags.origin,
      ssePath: flags["sse-path"],
      sseMethod: flags["sse-method"],
      bffSecret: flags["bff-secret"],
      actor: flags.actor,
      tenant: flags.tenant,
      keyId: flags["key-id"],
      roles: flags.roles,
      signatureVersion: flags["signature-version"],
      headers: flags.headers,
      timeoutMs: flags.timeout ? Number(flags.timeout) : undefined,
    });
  } else if (cmd === "check-app") {
    const url = flags.url || positional[1];
    if (!url) {
      return { exitCode: 2, output: "Error: check-app subcommand requires --url <appUrl>.\n\n" + CLI_USAGE, report: null };
    }
    report = await checkApp({
      url,
      apiPaths: flags.apiPaths,
      embedExchange: flags["embed-exchange"],
      skipEmbedExchange: Boolean(flags["skip-embed-exchange"]),
      mcpUrl: flags["mcp-url"],
      hostOrigin: flags["host-origin"],
      headers: flags.headers,
      timeoutMs: flags.timeout ? Number(flags.timeout) : undefined,
    });
  } else if (cmd === "mcp") {
    const url = flags.url || positional[1];
    if (!url) {
      return { exitCode: 2, output: "Error: mcp subcommand requires --url <endpointUrl>.\n\n" + CLI_USAGE, report: null };
    }
    report = await probeMcp({
      url,
      headers: flags.headers,
      allowUnauthenticated: Boolean(flags["allow-unauth"]),
      timeoutMs: flags.timeout ? Number(flags.timeout) : undefined,
    });
  } else if (cmd === "scan") {
    const dir = positional[1] || flags.dir || ".";
    report = scanDirectory(dir);
  } else if (cmd === "all") {
    const manifest = flags.manifest;
    const appUrl = flags["app-url"];
    const harnessUrl = flags["harness-url"];
    const mcpUrl = flags["mcp-url"];
    const scanDir = flags["scan-dir"];
    if (!manifest && !appUrl && !harnessUrl && !mcpUrl && !scanDir) {
      return {
        exitCode: 2,
        output: "Error: all subcommand requires at least one of --manifest, --app-url, --harness-url, --mcp-url, or --scan-dir.\n\n" + CLI_USAGE,
        report: null,
      };
    }
    report = await runAllChecks({
      manifest,
      appUrl,
      apiPaths: flags.apiPaths,
      embedExchange: flags["embed-exchange"],
      skipEmbedExchange: Boolean(flags["skip-embed-exchange"]),
      hostOrigin: flags["host-origin"],
      harnessUrl,
      origin: flags.origin,
      ssePath: flags["sse-path"],
      sseMethod: flags["sse-method"],
      bffSecret: flags["bff-secret"],
      actor: flags.actor,
      tenant: flags.tenant,
      keyId: flags["key-id"],
      roles: flags.roles,
      signatureVersion: flags["signature-version"],
      mcpUrl,
      allowUnauthenticated: Boolean(flags["allow-unauth"]),
      scanDir,
      headers: flags.headers,
      timeoutMs: flags.timeout ? Number(flags.timeout) : undefined,
    });
  } else {
    return { exitCode: 2, output: `Error: unknown subcommand "${cmd}".\n\n` + CLI_USAGE, report: null };
  }

  const output = flags.json ? JSON.stringify(report, null, 2) : formatReport(report);
  return { exitCode: report.ok ? 0 : 1, output, report };
}
