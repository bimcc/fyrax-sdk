/**
 * FyraHarness (DSH) Self-Contained Plugin Bundle Verifier & MCP Governance Helpers.
 * Zero external runtime dependencies (Node >= 20 ESM).
 */
import fs from "node:fs";
import path from "node:path";

export const FORBIDDEN_SECRET_PATTERNS = [
  /\b(?:sk|pk|rk|ak|tk)-(?:live|test|proj)?[-_]?[A-Za-z0-9]{20,}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /glpat-[A-Za-z0-9_-]{18,}/,
  /ghp_[A-Za-z0-9]{24,}/,
];

/**
 * Validates a FyraHarness plugin bundle directory against self-containment,
 * manifest version, Cordis patch, entry file existence, and zero-secret rules.
 *
 * @param {string} pluginDir
 * @returns {{ ok: boolean, errors: string[], warnings: string[], manifest?: Record<string, any> }}
 */
export function verifyHarnessPluginBundle(pluginDir) {
  const errors = [];
  const warnings = [];
  const absDir = path.resolve(pluginDir);
  const pkgPath = path.join(absDir, "package.json");

  if (!fs.existsSync(pkgPath)) {
    return { ok: false, errors: [`Missing package.json in ${absDir}`], warnings };
  }

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON in package.json: ${err.message}`], warnings };
  }

  if (!pkg.name || typeof pkg.name !== "string") errors.push("package.json: missing string 'name'");
  if (!pkg.version || typeof pkg.version !== "string") errors.push("package.json: missing string 'version'");
  if (pkg.type !== "module") errors.push("package.json: 'type' must be 'module'");
  if (!pkg.engines?.dsh) errors.push("package.json: missing 'engines.dsh' compatibility range (e.g. '>=0.2.0')");
  if (pkg.dsh?.manifestVersion !== 1) errors.push("package.json: 'dsh.manifestVersion' must be 1");

  // Reject unresolved workspace:* dependencies in distributable bundles
  for (const field of ["dependencies", "optionalDependencies"]) {
    const deps = pkg[field];
    if (deps && typeof deps === "object") {
      for (const [depName, spec] of Object.entries(deps)) {
        if (String(spec).startsWith("workspace:")) {
          errors.push(`package.json: ${field}.${depName} uses forbidden '${spec}' protocol in published bundle`);
        }
      }
    }
  }

  // Verify declared entry exports exist on disk
  const mainEntry = typeof pkg.exports === "object" ? pkg.exports?.["."] : undefined;
  if (!mainEntry || typeof mainEntry !== "string") {
    errors.push("package.json: missing exports['.'] host entry path");
  } else if (!fs.existsSync(path.resolve(absDir, mainEntry))) {
    errors.push(`Missing host entry file referenced by exports['.']: ${mainEntry}`);
  }

  const clientEntry = typeof pkg.exports === "object" ? pkg.exports?.["./client"] : undefined;
  if (typeof clientEntry === "string" && !fs.existsSync(path.resolve(absDir, clientEntry))) {
    errors.push(`Missing client entry file referenced by exports['./client']: ${clientEntry}`);
  }

  // Verify cordis.patch.yml if declared
  const patchRel = pkg.dsh?.bundle?.patch;
  if (!patchRel) {
    warnings.push("package.json: dsh.bundle.patch not declared (required for bundled auto-activation)");
  } else {
    const patchPath = path.resolve(absDir, patchRel);
    if (!fs.existsSync(patchPath)) {
      errors.push(`Missing Cordis patch file referenced by dsh.bundle.patch: ${patchRel}`);
    } else {
      const patchText = fs.readFileSync(patchPath, "utf8");
      if (!patchText.includes(pkg.name)) {
        warnings.push(`Cordis patch (${patchRel}) does not mention package name '${pkg.name}'`);
      }
    }
  }

  // Lightweight secret scan across top-level files
  for (const fileName of fs.readdirSync(absDir)) {
    const full = path.join(absDir, fileName);
    if (!fs.statSync(full).isFile()) continue;
    if (!/\.(mjs|cjs|js|json|ya?ml|md|ts)$/i.test(fileName)) continue;
    const text = fs.readFileSync(full, "utf8");
    for (const re of FORBIDDEN_SECRET_PATTERNS) {
      if (re.test(text)) {
        errors.push(`Potential secret material detected in ${fileName}; never ship credentials in plugins`);
        break;
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, manifest: pkg };
}

/**
 * Generates a governance-compliant MCP connector descriptor for FyraHarness (`toolLoading: "on-demand"`).
 *
 * @param {{ id: string, title: string, mcpEndpoint: string, description: string, credentialKey?: string }} input
 */
export function createEnterpriseMcpConnectorConfig(input) {
  if (!input.id || !/^[a-z][a-z0-9-]{1,63}$/.test(input.id)) {
    throw new Error("MCP connector id must match /^[a-z][a-z0-9-]{1,63}$/");
  }
  const url = new URL(input.mcpEndpoint);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("mcpEndpoint must be an http(s) URL");
  }
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    authMode: "mcp-oauth",
    transport: "streamable-http",
    mcpEndpoint: url.toString(),
    credentialKey: input.credentialKey || `mcp-client/${input.id}`,
    toolLoading: "on-demand",
    enabledByDefault: false,
  };
}
