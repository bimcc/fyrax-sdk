import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FYRA_DOCUMENT_TIER_TOKENS,
  applyFyraThemeTokens,
  sanitizeFyraThemeTokens,
} from "../src/index.mjs";

test("tokens.css exposes light and dark --fyra-* variables", () => {
  const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  assert.match(css, /--fyra-accent:/);
  assert.match(css, /--fyra-bg-canvas:/);
  assert.match(css, /data-theme="dark"/);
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
