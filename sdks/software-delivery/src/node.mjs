import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DeliveryError, endpoint } from "./http.mjs";
import { checkForUpdate } from "./updates.mjs";

class DownloadError extends Error {}

function originOf(value) {
  try {
    if (typeof value === "string") return endpoint(value, "/").origin;
  } catch { /* Invalid URL errors may contain the original value. */ }
  throw new TypeError("Expected an HTTPS origin or HTTP loopback origin");
}

async function installerStream(url, allowed, size, signal) {
  const options = {
    credentials: "omit", redirect: "manual", cache: "no-store", referrerPolicy: "no-referrer",
    headers: { "Accept-Encoding": "identity" }, signal,
  };
  let response = await fetch(url, options);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const location = response.headers.get("location");
    const target = location && new URL(location, url);
    if (!target || !["http:", "https:"].includes(target.protocol) || !allowed.has(target.origin) ||
        target.username || target.password || target.hash ||
        (url.protocol === "https:" && target.protocol !== "https:")) {
      throw new DownloadError("Unapproved download redirect");
    }
    response = await fetch(target, options);
  }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new DeliveryError(response.status, `Unexpected download HTTP status ${response.status}`);
  }
  const length = response.headers.get("content-length");
  if (length !== null && Number(length) !== size) {
    await response.body.cancel();
    throw new DownloadError("Download size mismatch");
  }
  return Readable.fromWeb(response.body);
}

async function saveInstaller(url, allowed, directory, release, signal) {
  // Avoid Windows device names and trailing dots even when checking Windows packages on other hosts.
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(release.filename) || release.filename.endsWith(".")) {
    throw new DownloadError("Invalid installer filename");
  }
  const path = join(directory, release.filename);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    await lstat(path);
    throw new DownloadError("Download destination already exists");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporary = join(directory, `.fyra-${randomUUID()}.part`);
  const handle = await open(temporary, "wx", 0o600);
  try {
    const input = await installerStream(url, allowed, release.size, signal);
    const sha256 = createHash("sha256"), sha512 = createHash("sha512");
    let size = 0;
    const verify = new Transform({ transform(chunk, _, done) {
      size += chunk.length;
      if (size > release.size) return done(new DownloadError("Download size mismatch"));
      sha256.update(chunk);
      sha512.update(chunk);
      done(null, chunk);
    } });
    await pipeline(input, verify, handle.createWriteStream(), { signal });
    if (size !== release.size) throw new DownloadError("Download size mismatch");
    if (sha256.digest("hex") !== release.sha256 || sha512.digest("base64") !== release.sha512) {
      throw new DownloadError("Download checksum mismatch");
    }
    signal.throwIfAborted();
    // link publishes verified bytes atomically and refuses a concurrent writer's destination.
    await link(temporary, path);
    return path;
  } finally {
    try { await handle.close(); } finally { await unlink(temporary); }
  }
}

/** Node / Electron main process only. This API never runs the installer. */
export async function downloadUpdate({ origin, package: pkg, platform, arch, version, channel, directory, allowedDownloadOrigins = [], signal }) {
  const base = originOf(origin);
  if (typeof directory !== "string" || !directory.trim() || !Array.isArray(allowedDownloadOrigins)) {
    throw new TypeError("Expected a download directory and optional list of storage origins");
  }
  const root = resolve(directory);
  const allowed = new Set(allowedDownloadOrigins.map(originOf));
  let transfer;
  try {
    const result = await checkForUpdate({ origin: base, package: pkg, platform, arch, version, channel, signal });
    if (!result.updateAvailable) return result;
    const url = new URL(result.release.downloadUrl, base);
    url.searchParams.set("source", "client");
    transfer = signal ?? AbortSignal.timeout(15 * 60_000);
    const path = await saveInstaller(url, allowed, root, result.release, transfer);
    return { ...result, path };
  } catch (error) {
    // Neither a signed URL, an upstream response body nor a local filesystem error should reach the UI.
    if (signal?.aborted || transfer?.aborted || error?.name === "TimeoutError") {
      if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
      throw new DOMException("Download timed out", "TimeoutError");
    }
    if (error instanceof DownloadError || error instanceof DeliveryError) throw error;
    if (error?.code === "EEXIST") throw new DownloadError("Download destination already exists");
    throw new DownloadError(transfer ? "Unable to download or save update" : "Unable to check for updates");
  }
}
