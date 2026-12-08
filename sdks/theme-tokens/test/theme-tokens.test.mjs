import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyFyraThemeTokens, sanitizeFyraThemeTokens } from "../src/index.mjs";

test("tokens.css exposes light and dark --fyra-* variables", () => {
  const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  assert.match(css, /--fyra-accent:/);
  assert.match(css, /--fyra-bg-canvas:/);
  assert.match(css, /data-theme="dark"/);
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
