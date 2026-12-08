export type PersonalPurchaseTarget = {
  tenantId: string;
  userId: string;
} & (
  | { appKey: "fyrachron" | "fyraxcode" | "fyraconvert"; workspaceId?: never }
  | { appKey: "fyrafilebox"; workspaceId: string }
);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const nilUuid = "00000000-0000-0000-0000-000000000000";

function isUuid(value: unknown): value is string {
  return typeof value === "string" && value.length === 36 && uuidPattern.test(value) && value !== nilUuid;
}

export function isPersonalPurchaseHash(hash: string): boolean {
  return /^#\/purchase(?:[/?]|$)/.test(hash);
}

/** Link fields identify the expected session and beneficiary. Prices and authority come from the server. */
export function parsePersonalPurchaseHash(hash: string): PersonalPurchaseTarget | null {
  const match = /^#\/purchase\/(fyrachron|fyraxcode|fyrafilebox|fyraconvert)\?([^#\s]+)$/u.exec(hash);
  if (!match || match[0] !== hash) return null;
  const appKey = match[1] as PersonalPurchaseTarget["appKey"];
  const pairs = new URLSearchParams(match[2]);
  const tenantId = pairs.get("tenantId");
  const userId = pairs.get("userId");
  const required = appKey === "fyrafilebox" ? ["tenantId", "userId", "workspaceId"] : ["tenantId", "userId"];
  if (match[2].split("&").length !== required.length || pairs.size !== required.length ||
      required.some(key => !pairs.has(key))) return null;
  if (!isUuid(tenantId) || !userId || /[^0-9]/.test(userId) || userId.startsWith("0") ||
      !Number.isSafeInteger(Number(userId))) return null;
  if (appKey === "fyrafilebox") {
    const workspaceId = pairs.get("workspaceId");
    return isUuid(workspaceId) ? { appKey, tenantId, userId, workspaceId } : null;
  }
  return { appKey, tenantId, userId };
}

export function buildPersonalPurchaseUrl(consoleUrl: string, target: PersonalPurchaseTarget): string {
  if (typeof consoleUrl !== "string" || !/^https?:\/\/[^/]/i.test(consoleUrl) || /[\s\\?#\u0000-\u001f\u007f]/u.test(consoleUrl)) {
    throw new TypeError("Expected an absolute console URL without query or fragment");
  }
  const url = new URL(consoleUrl);
  const loopback = url.hostname === "localhost" || url.hostname === "[::1]" || /^127(?:\.\d+){3}$/.test(url.hostname);
  if (url.username || url.password || /@/.test(consoleUrl.split("/")[2]) || (url.protocol !== "https:" && !loopback)) {
    throw new TypeError("Expected an HTTPS console URL or HTTP loopback address without credentials");
  }
  if (!target || typeof target.tenantId !== "string" || typeof target.userId !== "string" ||
      (target.workspaceId !== undefined && typeof target.workspaceId !== "string")) {
    throw new TypeError("Invalid personal purchase target");
  }
  const params = new URLSearchParams({ tenantId: target.tenantId, userId: target.userId });
  if (target.workspaceId !== undefined) params.set("workspaceId", target.workspaceId);
  const hash = "#/purchase/" + target.appKey + "?" + params.toString();
  if (!parsePersonalPurchaseHash(hash)) throw new TypeError("Invalid personal purchase target");
  url.hash = hash;
  return url.href;
}
