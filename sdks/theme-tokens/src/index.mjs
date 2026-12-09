/**
 * Zero-dependency runtime helper for ADR-011 L1.5 `@fyraopen/theme-tokens`.
 * Safely applies validated `--fyra-*` tokens and `light`/`dark` host themes
 * without coupling third-party apps to Vue, React, or the Fyra workbench shell.
 */

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_TOKEN_NAME_RE = /^--fyra-[a-z0-9-]+$/i;
const SAFE_TOKEN_VALUE_RE = /^[A-Za-z0-9#(),.%_\s"'-]{1,128}$/;

export const FYRA_THEME_DEFAULTS = Object.freeze({
  light: Object.freeze({
    "--fyra-accent": "#1d6f5f",
    "--fyra-bg-canvas": "#f5f7f6",
    "--fyra-bg-surface": "#ffffff",
    "--fyra-text-primary": "#0f172a",
  }),
  dark: Object.freeze({
    "--fyra-accent": "#2dd4bf",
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
    targetElement ||
    (typeof document !== "undefined" ? document.documentElement : null);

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
