/**
 * Zero-dependency runtime helper for ADR-011 L1.5 `@fyraopen/theme-tokens`.
 * Safely applies validated `--fyra-*` tokens and `light`/`dark` host themes
 * without coupling third-party apps to Vue, React, or the Fyra workbench shell.
 */

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_TOKEN_NAME_RE = /^--fyra-[a-z0-9-]+$/i;
const SAFE_TOKEN_VALUE_RE = /^[A-Za-z0-9#(),.%_\s"'-]{1,128}$/;

export const DEFAULT_FYRA_PALETTE_ID = "indigo";

export const FYRA_COLOR_PALETTES = Object.freeze([
  Object.freeze({
    id: "indigo",
    labelZh: "靛蓝默认",
    labelEn: "Indigo",
    light: "#4f46e5",
    dark: "#6366f1",
    lightHover: "#4338ca",
    darkHover: "#818cf8",
    lightSoft: "rgba(79, 70, 229, 0.12)",
    darkSoft: "rgba(99, 102, 241, 0.18)",
  }),
  Object.freeze({
    id: "ocean",
    labelZh: "商务蓝",
    labelEn: "Ocean Blue",
    light: "#2563eb",
    dark: "#3b82f6",
    lightHover: "#1d4ed8",
    darkHover: "#60a5fa",
    lightSoft: "rgba(37, 99, 235, 0.12)",
    darkSoft: "rgba(59, 130, 246, 0.18)",
  }),
  Object.freeze({
    id: "emerald",
    labelZh: "翡翠青",
    labelEn: "Emerald Teal",
    light: "#0d9488",
    dark: "#14b8a6",
    lightHover: "#0f766e",
    darkHover: "#2dd4bf",
    lightSoft: "rgba(13, 148, 136, 0.12)",
    darkSoft: "rgba(20, 184, 166, 0.18)",
  }),
  Object.freeze({
    id: "violet",
    labelZh: "星云紫",
    labelEn: "Nebula Violet",
    light: "#7c3aed",
    dark: "#8b5cf6",
    lightHover: "#6d28d9",
    darkHover: "#a78bfa",
    lightSoft: "rgba(124, 58, 237, 0.12)",
    darkSoft: "rgba(139, 92, 246, 0.18)",
  }),
  Object.freeze({
    id: "amber",
    labelZh: "暖琥珀",
    labelEn: "Warm Amber",
    light: "#d97706",
    dark: "#f59e0b",
    lightHover: "#b45309",
    darkHover: "#fbbf24",
    lightSoft: "rgba(217, 119, 6, 0.12)",
    darkSoft: "rgba(245, 158, 11, 0.18)",
  }),
]);

export const FYRA_THEME_DEFAULTS = Object.freeze({
  light: Object.freeze({
    "--fyra-accent": "#4f46e5",
    "--fyra-accent-hover": "#4338ca",
    "--fyra-accent-soft": "rgba(79, 70, 229, 0.12)",
    "--fyra-bg-canvas": "#f5f7f6",
    "--fyra-bg-surface": "#ffffff",
    "--fyra-text-primary": "#0f172a",
  }),
  dark: Object.freeze({
    "--fyra-accent": "#6366f1",
    "--fyra-accent-hover": "#818cf8",
    "--fyra-accent-soft": "rgba(99, 102, 241, 0.18)",
    "--fyra-bg-canvas": "#0b1116",
    "--fyra-bg-surface": "#111921",
    "--fyra-text-primary": "#f1f5f9",
  }),
});

export const FYRA_DOCUMENT_TIER_TOKENS = Object.freeze({
  light: Object.freeze({
    "--fyra-tier-local-bg": "#f1f5f9",
    "--fyra-tier-local-fg": "#475569",
    "--fyra-tier-local-border": "#cbd5e1",
    "--fyra-tier-personal-bg": "#eef2ff",
    "--fyra-tier-personal-fg": "#4338ca",
    "--fyra-tier-personal-border": "#c7d2fe",
    "--fyra-tier-ws-file-bg": "#ecfeff",
    "--fyra-tier-ws-file-fg": "#0e7490",
    "--fyra-tier-ws-file-border": "#a5f3fc",
    "--fyra-tier-ws-governed-bg": "#ecfdf5",
    "--fyra-tier-ws-governed-fg": "#0f766e",
    "--fyra-tier-ws-governed-border": "#99f6e4",
    "--fyra-tier-review-bg": "#eff6ff",
    "--fyra-tier-review-fg": "#1d4ed8",
    "--fyra-tier-review-border": "#bfdbfe",
    "--fyra-tier-warn-bg": "#fffbeb",
    "--fyra-tier-warn-fg": "#b45309",
    "--fyra-tier-warn-border": "#fde68a",
    "--fyra-tier-danger-bg": "#fef2f2",
    "--fyra-tier-danger-fg": "#b91c1c",
    "--fyra-tier-danger-border": "#fecaca",
  }),
  dark: Object.freeze({
    "--fyra-tier-local-bg": "rgba(148, 163, 184, 0.16)",
    "--fyra-tier-local-fg": "#cbd5e1",
    "--fyra-tier-local-border": "rgba(148, 163, 184, 0.34)",
    "--fyra-tier-personal-bg": "rgba(129, 140, 248, 0.18)",
    "--fyra-tier-personal-fg": "#c7d2fe",
    "--fyra-tier-personal-border": "rgba(129, 140, 248, 0.38)",
    "--fyra-tier-ws-file-bg": "rgba(34, 211, 238, 0.16)",
    "--fyra-tier-ws-file-fg": "#a5f3fc",
    "--fyra-tier-ws-file-border": "rgba(34, 211, 238, 0.34)",
    "--fyra-tier-ws-governed-bg": "rgba(20, 184, 166, 0.18)",
    "--fyra-tier-ws-governed-fg": "#5eead4",
    "--fyra-tier-ws-governed-border": "rgba(20, 184, 166, 0.40)",
    "--fyra-tier-review-bg": "rgba(96, 165, 250, 0.18)",
    "--fyra-tier-review-fg": "#93c5fd",
    "--fyra-tier-review-border": "rgba(96, 165, 250, 0.38)",
    "--fyra-tier-warn-bg": "rgba(251, 191, 36, 0.18)",
    "--fyra-tier-warn-fg": "#fcd34d",
    "--fyra-tier-warn-border": "rgba(251, 191, 36, 0.38)",
    "--fyra-tier-danger-bg": "rgba(248, 113, 113, 0.18)",
    "--fyra-tier-danger-fg": "#fca5a5",
    "--fyra-tier-danger-border": "rgba(248, 113, 113, 0.40)",
  }),
});

/**
 * Sanitizes an incoming `themeTokens` dictionary from `fyra.mfe.v1` or
 * `fyra.portal-manifest.v1`, keeping only safe `--fyra-*` CSS variable pairs.
 */
export function sanitizeFyraThemeTokens(rawTokens) {
  const safe = {};
  if (!rawTokens || typeof rawTokens !== "object" || Array.isArray(rawTokens)) {
    return safe;
  }
  for (const [key, val] of Object.entries(rawTokens)) {
    if (typeof val !== "string") continue;
    const trimmed = val.trim();
    if (
      SAFE_TOKEN_NAME_RE.test(key) &&
      SAFE_TOKEN_VALUE_RE.test(trimmed) &&
      !trimmed.toLowerCase().includes("url(") &&
      !trimmed.toLowerCase().includes("expression(")
    ) {
      safe[key] = trimmed;
    }
  }
  return safe;
}

/**
 * Looks up a standard Fyra enterprise color palette by `id` (case-insensitive),
 * falling back to the canonical default `indigo` palette when unrecognized.
 */
export function getFyraPalette(id) {
  if (typeof id === "string") {
    const normalized = id.trim().toLowerCase();
    const match = FYRA_COLOR_PALETTES.find((p) => p.id === normalized);
    if (match) return match;
  }
  return FYRA_COLOR_PALETTES[0];
}

/**
 * Applies `light` / `dark` theme, optional validated `accentColor`, and safe
 * `--fyra-*` CSS variables onto `targetElement` (defaults to `document.documentElement`).
 */
export function applyFyraThemeTokens(options = {}, targetElement) {
  const theme = options.theme === "dark" ? "dark" : "light";
  const accentColor =
    typeof options.accentColor === "string" && SAFE_HEX_COLOR_RE.test(options.accentColor.trim())
      ? options.accentColor.trim()
      : undefined;
  const tokens = sanitizeFyraThemeTokens(options.tokens);
  if (accentColor && !tokens["--fyra-accent"]) {
    tokens["--fyra-accent"] = accentColor;
  }

  const el =
    targetElement !== undefined
      ? targetElement
      : typeof document !== "undefined"
        ? document.documentElement
        : null;

  if (el) {
    if (el.dataset) {
      el.dataset.theme = theme;
      el.dataset.fyraTheme = theme;
    } else if (typeof el.setAttribute === "function") {
      el.setAttribute("data-theme", theme);
      el.setAttribute("data-fyra-theme", theme);
    }
    if (el.style && typeof el.style.setProperty === "function") {
      for (const [k, v] of Object.entries(tokens)) {
        el.style.setProperty(k, v);
      }
    }
  }

  return { theme, accentColor, appliedTokens: tokens };
}

/**
 * Applies a named Fyra color palette (`indigo`, `ocean`, `emerald`, `violet`, `amber`)
 * for the given `light`/`dark` theme by delegating to `applyFyraThemeTokens`.
 */
export function applyFyraPalette(paletteId, theme = "light", targetElement) {
  const palette = getFyraPalette(paletteId);
  const resolvedTheme = theme === "dark" ? "dark" : "light";
  const accentColor = resolvedTheme === "dark" ? palette.dark : palette.light;
  const accentHover = resolvedTheme === "dark" ? palette.darkHover : palette.lightHover;
  const accentSoft = resolvedTheme === "dark" ? palette.darkSoft : palette.lightSoft;

  const result = applyFyraThemeTokens(
    {
      theme: resolvedTheme,
      accentColor,
      tokens: {
        "--fyra-accent": accentColor,
        "--fyra-accent-hover": accentHover,
        "--fyra-accent-soft": accentSoft,
      },
    },
    targetElement
  );

  const el =
    targetElement !== undefined
      ? targetElement
      : typeof document !== "undefined"
        ? document.documentElement
        : null;

  if (el) {
    if (el.dataset) {
      el.dataset.fyraPalette = palette.id;
    } else if (typeof el.setAttribute === "function") {
      el.setAttribute("data-fyra-palette", palette.id);
    }
  }

  return {
    ...result,
    paletteId: palette.id,
    palette,
  };
}
