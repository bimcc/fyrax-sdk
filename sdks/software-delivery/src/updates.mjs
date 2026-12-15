import { endpoint, isUuid, request, timestamp } from "./http.mjs";

// Product identifiers are aliases. They do not map commercial editions or individual pack grants.
export const DELIVERY_TARGETS = Object.freeze({
  "fyraxconvert-desktop": Object.freeze({ appKey: "fyraconvert", websiteId: "fyraxconvert", licenseId: "fyrax3d-convert" }),
  "fyraspan-desktop": Object.freeze({ appKey: "fyraspan", websiteId: "fyraspan", licenseId: "fyraspan" }),
  "fyrax-desktop": Object.freeze({ appKey: "fyrax", websiteId: "fyrax", licenseId: null }),
  "fyrax-android": Object.freeze({ appKey: "fyrax", websiteId: "fyrax", licenseId: null }),
});

const version = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/;
const digest512 = /^[A-Za-z0-9+/]{85}[AQgw]==$/;
const validVersion = value => typeof value === "string" && value.length <= 80 && version.test(value);

/** Read public release metadata. Never carry a user's FyraBase authorization into this request. */
export async function checkForUpdate({ origin, package: pkg, platform, arch, channel = "stable", version: current, fetch, signal }) {
  if (!Object.hasOwn(DELIVERY_TARGETS, pkg) || !["windows", "linux", "macos", "android"].includes(platform) ||
      !["x64", "arm64", "universal"].includes(arch) || !["stable", "beta"].includes(channel) || !validVersion(current)) {
    throw new TypeError("Invalid public update query");
  }
  const url = endpoint(origin, "/api/v1/updates/check");
  url.search = new URLSearchParams({ package: pkg, platform, arch, channel, version: current });
  const result = await request(url, { fetch, signal });
  if (result.updateAvailable === false && !Object.hasOwn(result, "release")) return { updateAvailable: false };
  const r = result.release;
  if (result.updateAvailable !== true || !r || r.package !== pkg || r.appKey !== DELIVERY_TARGETS[pkg].appKey ||
      r.platform !== platform || r.arch !== arch || r.channel !== channel || !validVersion(r.version) ||
      (channel === "stable" && r.version.includes("-")) || !isUuid(r.id) ||
      r.downloadUrl !== `/api/v1/downloads/${r.id}` || typeof r.filename !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,175}$/.test(r.filename) || !Number.isSafeInteger(r.size) || r.size < 1 ||
      typeof r.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(r.sha256) ||
      typeof r.sha512 !== "string" || !digest512.test(r.sha512) ||
      typeof r.notes?.zh !== "string" || typeof r.notes.en !== "string" || !timestamp(r.publishedAt)) {
    throw new TypeError("Invalid or mismatched public release");
  }
  // Only expose the public contract, even when an upstream adds internal fields.
  const { id, appKey, version, filename, size, sha256, sha512, publishedAt, downloadUrl } = r;
  return { updateAvailable: true, release: {
    id, appKey, package: pkg, platform, arch, channel, version, filename, size, sha256, sha512,
    notes: { zh: r.notes.zh, en: r.notes.en }, publishedAt, downloadUrl,
  } };
}
