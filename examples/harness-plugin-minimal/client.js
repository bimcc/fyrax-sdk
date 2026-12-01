/**
 * Client-side Cordis entry for FyraHarness (DSH) Web / Electron UI.
 * Mounts into sidebar.panellist and main layout slots without nested shell chrome.
 */
export const name = "sample-ops-client";

export function apply(ctx) {
  ctx.logger?.("sample-ops-client")?.info?.("Sample Ops UI plugin ready");
}
