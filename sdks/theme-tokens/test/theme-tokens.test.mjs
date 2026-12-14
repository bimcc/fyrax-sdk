import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_FYRA_PALETTE_ID,
  FYRA_COLOR_PALETTES,
  FYRA_DOCUMENT_TIER_TOKENS,
  FYRA_THEME_DEFAULTS,
  applyFyraPalette,
  applyFyraThemeTokens,
  getFyraPalette,
  sanitizeFyraThemeTokens,
} from "../src/index.mjs";

test("tokens.css exposes light and dark --fyra-* variables aligned to canonical indigo", () => {
  const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  const darkSplitIdx = css.indexOf(':root[data-theme="dark"]');
  assert.ok(darkSplitIdx > 0, "tokens.css must define dark theme block");
  const lightBlock = css.slice(0, darkSplitIdx);
  const darkBlock = css.slice(darkSplitIdx);

  assert.match(lightBlock, /--fyra-accent:\s*#4f46e5;/);
  assert.match(lightBlock, /--fyra-accent-hover:\s*#4338ca;/);
  assert.match(darkBlock, /--fyra-accent:\s*#6366f1;/);
  assert.match(darkBlock, /--fyra-accent-hover:\s*#818cf8;/);
  assert.match(css, /--fyra-bg-canvas:/);
  assert.match(css, /data-theme="dark"/);
  assert.equal(FYRA_THEME_DEFAULTS.light["--fyra-accent"], "#4f46e5");
  assert.equal(FYRA_THEME_DEFAULTS.dark["--fyra-accent"], "#6366f1");
});

test("tokens.css exposes ADR-013 v2 light & dark --fyra-tier-* tokens and .fyra-doc-origin-pill tone selectors", () => {
  const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  const darkSplitIdx = css.indexOf(':root[data-theme="dark"]');
  assert.ok(darkSplitIdx > 0, "tokens.css must define dark theme block");
  const lightBlock = css.slice(0, darkSplitIdx);
  const darkBlock = css.slice(darkSplitIdx);

  for (const [token, value] of Object.entries(FYRA_DOCUMENT_TIER_TOKENS.light)) {
    assert.ok(
      lightBlock.includes(`${token}: ${value};`),
      `Light theme block missing ${token}: ${value};`
    );
  }
  for (const [token, value] of Object.entries(FYRA_DOCUMENT_TIER_TOKENS.dark)) {
    assert.ok(
      darkBlock.includes(`${token}: ${value};`),
      `Dark theme block missing ${token}: ${value};`
    );
  }

  assert.match(css, /\.fyra-doc-origin-pill\s*\{/);
  for (const tone of ["local", "personal", "ws_file", "ws_governed", "review", "warn", "danger"]) {
    assert.ok(
      css.includes(`.fyra-doc-origin-pill[data-tone="${tone}"]`),
      `tokens.css missing .fyra-doc-origin-pill[data-tone="${tone}"]`
    );
  }

  // Ensure sanitizeFyraThemeTokens accepts all ADR-013 tier tokens
  assert.deepEqual(
    sanitizeFyraThemeTokens(FYRA_DOCUMENT_TIER_TOKENS.dark),
    FYRA_DOCUMENT_TIER_TOKENS.dark
  );
});

test("sanitizeFyraThemeTokens keeps safe --fyra-* tokens and blocks CSS injection", () => {
  const safe = sanitizeFyraThemeTokens({
    "--fyra-accent": "#2563eb",
    "--fyra-radius-md": "12px",
    "--evil-var": "#000000",
    "--fyra-bg-canvas": "url(https://evil.example/x)",
    "--fyra-text-primary": "expression(alert(1))",
  });
  assert.deepEqual(safe, {
    "--fyra-accent": "#2563eb",
    "--fyra-radius-md": "12px",
  });
});

test("applyFyraThemeTokens syncs data-theme and --fyra-accent onto target element", () => {
  const props = {};
  const fakeRoot = {
    dataset: {},
    style: {
      setProperty(k, v) {
        props[k] = v;
      },
    },
  };
  const res = applyFyraThemeTokens(
    { theme: "dark", accentColor: "#0ea5e9", tokens: { "--fyra-radius-md": "8px" } },
    fakeRoot
  );
  assert.equal(res.theme, "dark");
  assert.equal(fakeRoot.dataset.theme, "dark");
  assert.equal(fakeRoot.dataset.fyraTheme, "dark");
  assert.equal(props["--fyra-accent"], "#0ea5e9");
  assert.equal(props["--fyra-radius-md"], "8px");
});

test("FYRA_COLOR_PALETTES exports all 5 curated enterprise palettes and getFyraPalette resolves with indigo fallback", () => {
  assert.equal(DEFAULT_FYRA_PALETTE_ID, "indigo");
  assert.equal(FYRA_COLOR_PALETTES.length, 5);
  assert.deepEqual(
    FYRA_COLOR_PALETTES.map((p) => [p.id, p.labelZh, p.light, p.dark]),
    [
      ["indigo", "靛蓝默认", "#4f46e5", "#6366f1"],
      ["ocean", "商务蓝", "#2563eb", "#3b82f6"],
      ["emerald", "翡翠青", "#0d9488", "#14b8a6"],
      ["violet", "星云紫", "#7c3aed", "#8b5cf6"],
      ["amber", "暖琥珀", "#d97706", "#f59e0b"],
    ]
  );

  for (const palette of FYRA_COLOR_PALETTES) {
    assert.ok(palette.labelEn.length > 0);
    const sanitized = sanitizeFyraThemeTokens({
      "--fyra-accent": palette.light,
      "--fyra-accent-hover": palette.lightHover,
      "--fyra-accent-soft": palette.lightSoft,
    });
    assert.equal(sanitized["--fyra-accent"], palette.light);
    assert.equal(sanitized["--fyra-accent-hover"], palette.lightHover);
    assert.equal(sanitized["--fyra-accent-soft"], palette.lightSoft);

    const sanitizedDark = sanitizeFyraThemeTokens({
      "--fyra-accent": palette.dark,
      "--fyra-accent-hover": palette.darkHover,
      "--fyra-accent-soft": palette.darkSoft,
    });
    assert.equal(sanitizedDark["--fyra-accent"], palette.dark);
    assert.equal(sanitizedDark["--fyra-accent-hover"], palette.darkHover);
    assert.equal(sanitizedDark["--fyra-accent-soft"], palette.darkSoft);
  }

  assert.equal(getFyraPalette("ocean").id, "ocean");
  assert.equal(getFyraPalette(" EMERALD ").id, "emerald");
  assert.equal(getFyraPalette("violet").dark, "#8b5cf6");
  assert.equal(getFyraPalette("amber").light, "#d97706");
  assert.equal(getFyraPalette("nonexistent").id, "indigo");
  assert.equal(getFyraPalette(undefined).id, "indigo");
  assert.equal(getFyraPalette(null).id, "indigo");
});

test("applyFyraPalette applies named palette tokens for light/dark themes and updates dataset/attributes", () => {
  const lightProps = {};
  const lightRoot = {
    dataset: {},
    style: {
      setProperty(k, v) {
        lightProps[k] = v;
      },
    },
  };
  const lightRes = applyFyraPalette("emerald", "light", lightRoot);
  assert.equal(lightRes.paletteId, "emerald");
  assert.equal(lightRes.theme, "light");
  assert.equal(lightRes.accentColor, "#0d9488");
  assert.equal(lightRoot.dataset.theme, "light");
  assert.equal(lightRoot.dataset.fyraTheme, "light");
  assert.equal(lightRoot.dataset.fyraPalette, "emerald");
  assert.equal(lightProps["--fyra-accent"], "#0d9488");
  assert.equal(lightProps["--fyra-accent-hover"], "#0f766e");
  assert.equal(lightProps["--fyra-accent-soft"], "rgba(13, 148, 136, 0.12)");

  const darkAttrs = {};
  const darkProps = {};
  const darkRoot = {
    setAttribute(k, v) {
      darkAttrs[k] = v;
    },
    style: {
      setProperty(k, v) {
        darkProps[k] = v;
      },
    },
  };
  const darkRes = applyFyraPalette("amber", "dark", darkRoot);
  assert.equal(darkRes.paletteId, "amber");
  assert.equal(darkRes.theme, "dark");
  assert.equal(darkRes.accentColor, "#f59e0b");
  assert.equal(darkAttrs["data-theme"], "dark");
  assert.equal(darkAttrs["data-fyra-theme"], "dark");
  assert.equal(darkAttrs["data-fyra-palette"], "amber");
  assert.equal(darkProps["--fyra-accent"], "#f59e0b");
  assert.equal(darkProps["--fyra-accent-hover"], "#fbbf24");
  assert.equal(darkProps["--fyra-accent-soft"], "rgba(245, 158, 11, 0.18)");

  // Unknown palette id safely falls back to canonical indigo
  const fallbackRes = applyFyraPalette("unknown", "dark", null);
  assert.equal(fallbackRes.paletteId, "indigo");
  assert.equal(fallbackRes.accentColor, "#6366f1");
  assert.equal(fallbackRes.appliedTokens["--fyra-accent"], "#6366f1");
});
