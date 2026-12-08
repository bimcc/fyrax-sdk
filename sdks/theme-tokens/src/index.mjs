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
