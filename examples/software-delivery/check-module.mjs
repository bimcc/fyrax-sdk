import { createModuleRewardsClient } from "../../sdks/software-delivery/src/index.mjs";

const [origin, appKey, moduleKey] = process.argv.slice(2);
const { FYRA_TENANT_ID: tenantId, FYRA_USER_ID: userId } = process.env;
if (!origin || !appKey || !moduleKey || !tenantId || !userId || !process.env.FYRA_ACCESS_TOKEN) {
  console.error("Usage: node check-module.mjs <base-origin> <appKey> <moduleKey>");
  console.error("Pass FYRA_TENANT_ID, FYRA_USER_ID and FYRA_ACCESS_TOKEN via the process environment.");
  process.exitCode = 2;
} else {
  const client = createModuleRewardsClient({ origin, tenantId, userId, getAccessToken: () => process.env.FYRA_ACCESS_TOKEN });
  const { allowed, source, validUntil, onlineOnly, pointsCost, durationSeconds } = await client.get({ appKey, moduleKey });
  console.log(JSON.stringify({ allowed, source, validUntil, onlineOnly, pointsCost, durationSeconds }, null, 2));
}
