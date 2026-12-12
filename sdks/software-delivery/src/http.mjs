export class DeliveryError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "DeliveryError";
    this.status = status;
  }
}

export const isUuid = value => typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

// PostgreSQL and Go may serialize the same instant with Z or a numeric offset.
export function timestamp(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

export function endpoint(origin, path) {
  const url = new URL(origin);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      !(url.protocol === "https:" || (local && url.protocol === "http:"))) {
    throw new TypeError("Expected an HTTPS origin or HTTP loopback origin");
  }
  return new URL(path, url);
}

export async function request(url, { fetch: send = globalThis.fetch, signal, token, body } = {}) {
  const headers = new Headers({ Accept: "application/json" });
  if (token !== undefined) {
    if (typeof token !== "string" || !token || /\s/.test(token)) throw new TypeError("Invalid access token");
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const response = await send(url, {
    method: body === undefined ? "GET" : "POST", headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(10000), credentials: "omit", redirect: "error", cache: "no-store",
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new DeliveryError(response.status, `Unexpected HTTP status ${response.status}`);
  }
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new TypeError("Expected a JSON object");
  return data;
}
