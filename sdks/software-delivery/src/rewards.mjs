import { endpoint, isUuid, request, timestamp } from "./http.mjs";

const path = "/api/v1/me/module-rewards";
const count = value => Number.isSafeInteger(value) && value >= 0;
const text = value => typeof value === "string" && value.trim().length > 0;

function assertModule(appKey, moduleKey) {
  if (!text(appKey) || !/^[a-z][a-z0-9_-]{0,63}$/.test(appKey) ||
      !text(moduleKey) || !/^[a-z0-9][a-z0-9:._-]{0,95}$/.test(moduleKey)) throw new TypeError("Expected a module identity");
}

/** One authenticated user per client. Fetch a fresh decision before each protected online action. */
export function createModuleRewardsClient({ origin, getAccessToken, tenantId, userId, fetch }) {
  const base = endpoint(origin, path);
  if (!isUuid(tenantId) || !text(userId) || !/^[1-9]\d*$/.test(userId) || typeof getAccessToken !== "function") {
    throw new TypeError("Expected an authenticated tenant and user");
  }
  async function send(url, body, signal) {
    const token = await getAccessToken();
    if (!text(token)) throw new TypeError("Expected a user access token");
    return request(url, { token, body, fetch, signal });
  }

  return {
    async get({ appKey, moduleKey }, signal) {
      assertModule(appKey, moduleKey);
      const url = new URL(base);
      url.search = new URLSearchParams({ appKey, moduleKey });
      const d = await send(url, undefined, signal);
      if (d.tenantId !== tenantId || d.userId !== userId || d.appKey !== appKey || d.moduleKey !== moduleKey ||
          d.onlineOnly !== true || !["none", "login_free", "points"].includes(d.source) ||
          d.allowed !== (d.source !== "none") || !isUuid(d.inviteCode) ||
          ![d.dailyPoints, d.referralPoints, d.pointsCost, d.durationSeconds, d.balance].every(count) ||
          (d.source === "login_free" ? d.pointsCost !== 0 || d.durationSeconds !== 0 : !d.pointsCost || !d.durationSeconds) ||
          (d.source === "points" ? !timestamp(d.validUntil) || Date.parse(d.validUntil) <= Date.now() : d.validUntil != null)) {
        throw new TypeError("Invalid or expired online module decision");
      }
      return d;
    },
    async checkIn(signal) {
      const d = await send(new URL(`${path}/check-in`, base), {}, signal);
      if (!count(d.credited) || !count(d.balance)) throw new TypeError("Invalid check-in result");
      return d;
    },
    async bindReferral(inviteCode, signal) {
      if (!isUuid(inviteCode)) throw new TypeError("Expected an invite code");
      const d = await send(new URL(`${path}/referrals`, base), { inviteCode }, signal);
      if (d.bound !== true) throw new TypeError("Invalid referral result");
      return d;
    },
    async redeem({ appKey, moduleKey, requestId }, signal) {
      assertModule(appKey, moduleKey);
      if (!text(requestId) || !/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/.test(requestId)) throw new TypeError("Expected a stable request ID");
      const d = await send(new URL(`${path}/redeem`, base), { appKey, moduleKey, requestId }, signal);
      // A replayed receipt may have expired; only get() can return a fresh access decision.
      if (d.appKey !== appKey || d.moduleKey !== moduleKey || d.requestId !== requestId ||
          !count(d.spent) || !count(d.balance) || !timestamp(d.validUntil)) {
        throw new TypeError("Invalid module redemption receipt");
      }
      return d;
    },
  };
}
