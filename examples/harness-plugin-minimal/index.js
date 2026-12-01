/**
 * Host-side Cordis entry for FyraHarness (DSH).
 * Register governed business tools here — always enforce the current user's RBAC on the backend.
 */
export const name = "sample-ops-host";

export function apply(ctx, config = {}) {
  ctx.logger?.("sample-ops")?.info?.("Sample Ops plugin mounted", {
    apiBaseUrl: config.apiBaseUrl || "",
  });
}
