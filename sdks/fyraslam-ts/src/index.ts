/**
 * Zero-dependency TypeScript/ESM client SDK for the fyraslam capability-first
 * compute service and immutable release data plane.
 *
 * Targets Node 20+, Deno, Bun, and server runtimes providing Web Standard
 * `fetch`, `AbortController`, `TextEncoder`, and `crypto.subtle`.
 */

export const TERMINAL_JOB_STATES = new Set<ComputeJobState>([
  "finished",
  "failed",
  "cancelled",
  "interrupted",
]);

/** Built-in capability IDs exposed by `GET /api/v1/compute/capabilities` (15 total). */
export const KNOWN_CAPABILITY_IDS = [
  "media.probe",
  "media.extract-views",
  "bim.floor-extract",
  "tour.build",
  "tour.verify",
  "ar-pack.bake",
  "ar-pack.verify",
  "reconstruct.verify",
  "splat.ablation-compare",
  "pipeline.plan",
  "llm.vision-inspect",
  "trajectory.sfm",
  "reconstruct.run",
  "alignment.dense-bim",
  "spatial.inspect",
] as const;

export type KnownComputeCapabilityId = (typeof KNOWN_CAPABILITY_IDS)[number];

/** Built-in capability ID union with forward-compatible `string` fallback. */
export type ComputeCapabilityId = KnownComputeCapabilityId | (string & {});

export type ComputeJobState =
  | "queued"
  | "running"
  | "cancelling"
  | "finished"
  | "failed"
  | "cancelled"
  | "interrupted";

export type WebhookEventType = "job.finished" | "job.failed" | "job.cancelled";

export interface HealthReadyResponse {
  ready: boolean;
}

export interface SessionInfo {
  actor: string;
  permissions: string[];
  scope?: "platform" | "projects";
  projectIds?: string[];
}

export interface CapabilityFieldSpec {
  name: string;
  label: string;
  type: "path" | "string" | "textarea" | "select" | "boolean" | "integer" | "number" | string;
  required: boolean;
  default: unknown;
  options: string[];
  placeholder: string;
  description: string;
}

export interface ComputeCapability {
  id: ComputeCapabilityId;
  title: string;
  tier: string;
  requiresGpu: boolean;
  minVramMiB: number;
  description: string;
  inputFields: CapabilityFieldSpec[];
  optionFields: CapabilityFieldSpec[];
  outputs: string[];
}

export interface ComputeCapabilitiesResponse {
  schema: string;
  qualityTiers: string[];
  activeProviders: Record<string, string | null>;
  capabilities: ComputeCapability[];
}

export interface ComputeWorkerInfo {
  id: string;
  host: string;
  kind: string;
  label: string;
  online: boolean;
  cuda: boolean;
  gpuName: string | null;
  freeVramMiB: number | null;
  totalVramMiB: number | null;
  latencyMs: number;
  detail: string;
  leasedByJobId: string | null;
  leasedAtUtc: string | null;
  busy: boolean;
  status: "offline" | "busy" | "idle" | "cpu-only" | string;
}

export interface ComputeWorkersSummary {
  total: number;
  online: number;
  cudaOnline: number;
  busy: number;
  availableGpu: number;
}

export interface ComputeWorkersSnapshot {
  schema: string;
  probedAtUtc: string | null;
  cacheAgeSeconds: number | null;
  summary: ComputeWorkersSummary;
  workers: ComputeWorkerInfo[];
}

export interface ComputeJobWorkerSummary {
  id: string;
  host: string;
  kind: string;
  gpuName: string | null;
  freeVramMiB: number | null;
  totalVramMiB: number | null;
  exclusive: boolean;
  acquiredAtUtc: string;
}

export interface ComputeJobCancellation {
  requested: boolean;
  confirmed: boolean;
  requestedBy: string | null;
  boundary: string | null;
}

export interface ComputeJobError {
  code: string;
  message: string;
}

export interface WebhookConfig {
  url: string;
  secret?: string;
  events?: WebhookEventType[];
  timeoutSeconds?: number;
}

export interface ComputeJob {
  schema: string;
  id: string;
  capability: ComputeCapabilityId;
  tier: string;
  requiresGpu: boolean;
  minVramMiB: number;
  state: ComputeJobState;
  stage: string;
  progress: number;
  inputs: Record<string, unknown>;
  options: Record<string, unknown>;
  labels: Record<string, unknown>;
  preferredWorkerId: string | null;
  workerId: string | null;
  worker: ComputeJobWorkerSummary | null;
  submittedBy: string | null;
  idempotencyKey: string | null;
  requestSha256: string;
  createdAtUtc: string;
  startedAtUtc: string | null;
  updatedAtUtc: string;
  finishedAtUtc: string | null;
  elapsedSeconds: number | null;
  cancellation: ComputeJobCancellation;
  result: Record<string, unknown> | null;
  error: ComputeJobError | null;
  logs?: string[];
  webhook?: Record<string, unknown> | null;
  inputChecksums?: Record<string, string>;
}

export interface ComputeJobList {
  schema: string;
  total: number;
  items: ComputeJob[];
}

export interface ComputeArtifactFile {
  relPath: string;
  sizeBytes: number;
  contentType: string;
  href: string;
  sha256?: string;
}

export interface ComputeArtifactsList {
  schema: string;
  jobId: string;
  totalFiles: number;
  totalBytes: number;
  truncated: boolean;
  files: ComputeArtifactFile[];
}

export interface ReleaseEntry {
  assetId: string;
  version: string;
  path: string;
  integrityState: string;
  kind?: string;
  purpose?: string;
  label?: string;
  notes?: string;
  createdAtUtc?: string;
  manifestSha256?: string;
  sourceRunId?: string;
  sourceSubpath?: string;
  [key: string]: unknown;
}

export interface ReleaseCatalogResponse {
  schema: string;
  releases: ReleaseEntry[];
  issues: string[];
}

export interface ReleaseFileEntry {
  relPath: string;
  sizeBytes: number;
  contentType: string;
  href: string;
  sha256?: string;
}

export interface ReleaseFilesList {
  schema: string;
  assetId: string;
  version: string;
  totalFiles: number;
  totalBytes: number;
  truncated: boolean;
  files: ReleaseFileEntry[];
}

export interface SubmitComputeJobOptions {
  capability: ComputeCapabilityId;
  inputs?: Record<string, unknown>;
  options?: Record<string, unknown>;
  labels?: Record<string, unknown>;
  preferredWorkerId?: string;
  inputChecksums?: Record<string, string>;
  webhook?: WebhookConfig;
  idempotencyKey?: string;
}

export interface ListComputeJobsOptions {
  capability?: ComputeCapabilityId;
  state?: ComputeJobState | string;
  projectId?: string;
  limit?: number;
}

export interface WaitForJobOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
  onProgress?: (job: ComputeJob) => void;
  signal?: AbortSignal;
}

export type RunComputeJobOptions = SubmitComputeJobOptions & WaitForJobOptions;

export interface RequestCallOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface FyraSlamClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export interface VerifyWebhookSignatureOptions {
  maxSkewSeconds?: number;
  nowUnix?: number;
}

export class FyraSlamApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly payload: Record<string, unknown> | null;

  constructor(
    status: number,
    code: string,
    message: string,
    payload: Record<string, unknown> | null = null,
  ) {
    super(`HTTP ${status} [${code}]: ${message}`);
    this.name = "FyraSlamApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

const ASCII_DIGITS_RE = /^[0-9]+$/;
const HEX_64_RE = /^[0-9a-fA-F]{64}$/;
const SAFE_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const TEXT_ENCODER = new TextEncoder();

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Verify a fyraslam webhook `X-FyraSlam-Signature` header using Web Crypto HMAC-SHA256
 * and constant-time byte XOR comparison.
 *
 * Signature contract:
 * - `X-FyraSlam-Timestamp`: ASCII Unix epoch seconds
 * - `X-FyraSlam-Signature`: `sha256=<64-hex-chars>`
 * - HMAC-SHA256 key: UTF-8 bytes of `secret`
 * - HMAC-SHA256 message: UTF-8 bytes of `${timestamp}.` concatenated with `rawBody`
 */
export async function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: Uint8Array | string,
  signature: string,
  options?: VerifyWebhookSignatureOptions,
): Promise<boolean> {
  if (typeof secret !== "string" || secret.length === 0) {
    return false;
  }
  if (typeof timestamp !== "string" || !ASCII_DIGITS_RE.test(timestamp)) {
    return false;
  }
  if (typeof signature !== "string" || !signature.startsWith("sha256=")) {
    return false;
  }

  const hexDigest = signature.slice(7);
  if (!HEX_64_RE.test(hexDigest)) {
    return false;
  }

  const tsUnix = Number.parseInt(timestamp, 10);
  if (!Number.isSafeInteger(tsUnix)) {
    return false;
  }

  const maxSkewSeconds = options?.maxSkewSeconds ?? 300;
  if (maxSkewSeconds >= 0) {
    const nowUnix = options?.nowUnix ?? Math.floor(Date.now() / 1000);
    if (Math.abs(nowUnix - tsUnix) > maxSkewSeconds) {
      return false;
    }
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (globalThis.crypto.subtle) is required for verifyWebhookSignature");
  }

  const bodyBytes = typeof rawBody === "string" ? TEXT_ENCODER.encode(rawBody) : rawBody;
  const prefixBytes = TEXT_ENCODER.encode(`${timestamp}.`);
  const message = new Uint8Array(prefixBytes.length + bodyBytes.length);
  message.set(prefixBytes, 0);
  message.set(bodyBytes, prefixBytes.length);

  const keyBytes = TEXT_ENCODER.encode(secret);
  const cryptoKey = await subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const macBuffer = await subtle.sign("HMAC", cryptoKey, message);
  const expected = new Uint8Array(macBuffer);
  const provided = hexToBytes(hexDigest);
  return constantTimeEqual(expected, provided);
}

function encodeSafeSegment(value: string, fieldName: string): string {
  if (typeof value !== "string" || !SAFE_SEGMENT_RE.test(value) || value.includes("..")) {
    throw new Error(`Invalid ${fieldName}: ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}

function validateAndEncodeRelPath(relPath: string): string {
  if (typeof relPath !== "string" || relPath.length === 0) {
    throw new Error("relPath must be a non-empty relative POSIX path");
  }
  if (relPath.startsWith("/") || relPath.startsWith("\\")) {
    throw new Error(`relPath must not start with a path separator: ${JSON.stringify(relPath)}`);
  }
  if (relPath.includes("\\")) {
    throw new Error(`relPath must use '/' separators and must not contain '\\\\': ${JSON.stringify(relPath)}`);
  }
  for (let i = 0; i < relPath.length; i += 1) {
    if (relPath.charCodeAt(i) < 32) {
      throw new Error("relPath must not contain control characters");
    }
  }
  const segments = relPath.split("/");
  const encoded: string[] = [];
  for (const seg of segments) {
    if (seg.length === 0 || seg === "." || seg === "..") {
      throw new Error(`relPath contains forbidden segment ${JSON.stringify(seg)}: ${JSON.stringify(relPath)}`);
    }
    encoded.push(encodeURIComponent(seg));
  }
  return encoded.join("/");
}

function parseApiError(status: number, statusText: string, rawText: string): FyraSlamApiError {
  let payload: Record<string, unknown> | null = null;
  let code = `http-${status}`;
  let message = statusText || `HTTP ${status}`;

  const trimmed = rawText.trim();
  if (trimmed.length > 0) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        payload = obj;
        const errObj = obj.error;
        if (errObj !== null && typeof errObj === "object" && !Array.isArray(errObj)) {
          const e = errObj as Record<string, unknown>;
          if (typeof e.code === "string" && e.code.length > 0) {
            code = e.code;
          }
          if (typeof e.message === "string" && e.message.length > 0) {
            message = e.message;
          }
        } else {
          if (typeof obj.code === "string" && obj.code.length > 0) {
            code = obj.code;
          }
          if (typeof obj.message === "string" && obj.message.length > 0) {
            message = obj.message;
          } else if (typeof obj.detail === "string" && obj.detail.length > 0) {
            message = obj.detail;
          } else if (obj.ready === false) {
            code = "service-not-ready";
            message = "Service is not ready";
          }
        }
      } else {
        message = trimmed.slice(0, 512);
      }
    } catch {
      message = trimmed.slice(0, 512);
    }
  }

  return new FyraSlamApiError(status, code, message, payload);
}

function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `sdk-${globalThis.crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `sdk-${hex}`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new Error("Aborted"));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export class FyraSlamClient {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  private readonly token: string;
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(options: FyraSlamClientOptions);
  constructor(
    baseUrl: string,
    token: string,
    options?: Omit<FyraSlamClientOptions, "baseUrl" | "token">,
  );
  constructor(
    baseUrlOrOptions: string | FyraSlamClientOptions,
    tokenArg?: string,
    extraOptions?: Omit<FyraSlamClientOptions, "baseUrl" | "token">,
  ) {
    const opts: FyraSlamClientOptions =
      typeof baseUrlOrOptions === "string"
        ? {
            baseUrl: baseUrlOrOptions,
            token: tokenArg ?? "",
            timeoutMs: extraOptions?.timeoutMs,
            fetch: extraOptions?.fetch,
          }
        : baseUrlOrOptions;

    if (typeof opts.baseUrl !== "string" || opts.baseUrl.trim().length === 0) {
      throw new Error("baseUrl must be a non-empty http:// or https:// URL");
    }
    const cleanedUrl = opts.baseUrl.trim().replace(/\/+$/, "");
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(cleanedUrl);
    } catch {
      throw new Error(`Invalid baseUrl: ${JSON.stringify(opts.baseUrl)}`);
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error(`baseUrl must use http: or https: protocol: ${JSON.stringify(opts.baseUrl)}`);
    }

    if (typeof opts.token !== "string" || opts.token.trim().length === 0) {
      throw new Error("token must be a non-empty Bearer token");
    }
    const cleanedToken = opts.token.trim();
    for (let i = 0; i < cleanedToken.length; i += 1) {
      if (cleanedToken.charCodeAt(i) < 32) {
        throw new Error("token must not contain control or newline characters");
      }
    }

    const timeoutMs = opts.timeoutMs ?? 30_000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("timeoutMs must be a positive finite number");
    }

    const fetchFn = opts.fetch ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      throw new Error("Global fetch is unavailable; pass a fetch implementation in options.fetch");
    }

    this.baseUrl = cleanedUrl;
    this.token = cleanedToken;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchFn;
  }

  private buildUrl(path: string, query?: Record<string, string | undefined>): string {
    const url = new URL(`${this.baseUrl}${path}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) {
          url.searchParams.set(k, v);
        }
      }
    }
    return url.toString();
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    callOptions?: RequestCallOptions,
  ): Promise<{ response: Response; cleanup: () => void }> {
    const controller = new AbortController();
    const timeoutMs = callOptions?.timeoutMs ?? this.timeoutMs;
    const externalSignal = callOptions?.signal;

    const onExternalAbort = () => {
      controller.abort(externalSignal?.reason ?? new Error("Request aborted"));
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        onExternalAbort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timer = setTimeout(() => {
      const err = new Error(`Request timed out after ${timeoutMs}ms`);
      err.name = "TimeoutError";
      controller.abort(err);
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    };

    try {
      const response = await this.fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      return { response, cleanup };
    } catch (err) {
      cleanup();
      throw err;
    }
  }

  private async requestJson<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    options?: {
      query?: Record<string, string | undefined>;
      body?: Record<string, unknown>;
      headers?: Record<string, string>;
      callOptions?: RequestCallOptions;
    },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      Accept: "application/json",
      ...(options?.headers ?? {}),
    };

    let serializedBody: string | undefined;
    if (method === "POST" || method === "PUT" || method === "PATCH") {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(options?.body ?? {});
    }

    const url = this.buildUrl(path, options?.query);
    const { response, cleanup } = await this.fetchWithTimeout(
      url,
      {
        method,
        headers,
        body: serializedBody,
      },
      options?.callOptions,
    );

    try {
      const rawText = await response.text();
      if (!response.ok) {
        throw parseApiError(response.status, response.statusText, rawText);
      }
      if (rawText.length === 0) {
        return {} as T;
      }
      try {
        return JSON.parse(rawText) as T;
      } catch (err) {
        throw new FyraSlamApiError(
          response.status,
          "invalid-response-json",
          `Server returned non-JSON response: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } finally {
      cleanup();
    }
  }

  private async downloadBinary(
    path: string,
    callOptions?: RequestCallOptions,
  ): Promise<Uint8Array> {
    const url = this.buildUrl(path);
    const { response, cleanup } = await this.fetchWithTimeout(
      url,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "*/*",
        },
      },
      callOptions,
    );

    try {
      if (!response.ok) {
        const rawText = await response.text();
        throw parseApiError(response.status, response.statusText, rawText);
      }
      const buffer = await response.arrayBuffer();
      return new Uint8Array(buffer);
    } finally {
      cleanup();
    }
  }

  // ---- Health, session, capabilities & worker pool ----

  healthReady(callOptions?: RequestCallOptions): Promise<HealthReadyResponse> {
    return this.requestJson<HealthReadyResponse>("GET", "/health/ready", { callOptions });
  }

  session(callOptions?: RequestCallOptions): Promise<SessionInfo> {
    return this.requestJson<SessionInfo>("GET", "/api/v1/session", { callOptions });
  }

  capabilities(callOptions?: RequestCallOptions): Promise<ComputeCapabilitiesResponse> {
    return this.requestJson<ComputeCapabilitiesResponse>("GET", "/api/v1/compute/capabilities", {
      callOptions,
    });
  }

  openapi(callOptions?: RequestCallOptions): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>("GET", "/api/v1/openapi.json", {
      callOptions,
    });
  }

  workers(callOptions?: RequestCallOptions): Promise<ComputeWorkersSnapshot> {
    return this.requestJson<ComputeWorkersSnapshot>("GET", "/api/v1/compute/workers", {
      callOptions,
    });
  }

  probeWorkers(callOptions?: RequestCallOptions): Promise<ComputeWorkersSnapshot> {
    return this.requestJson<ComputeWorkersSnapshot>("POST", "/api/v1/compute/workers/probe", {
      body: {},
      callOptions,
    });
  }

  // ---- Stateless compute jobs ----

  submitJob(
    request: SubmitComputeJobOptions,
    callOptions?: RequestCallOptions,
  ): Promise<ComputeJob> {
    const idempotencyKey = request.idempotencyKey ?? generateIdempotencyKey();
    const body: Record<string, unknown> = {
      capability: request.capability,
      inputs: request.inputs ?? {},
      options: request.options ?? {},
    };
    if (request.labels !== undefined) {
      body.labels = request.labels;
    }
    if (request.preferredWorkerId !== undefined) {
      body.preferredWorkerId = request.preferredWorkerId;
    }
    if (request.inputChecksums !== undefined) {
      body.inputChecksums = request.inputChecksums;
    }
    if (request.webhook !== undefined) {
      body.webhook = request.webhook;
    }

    return this.requestJson<ComputeJob>("POST", "/api/v1/compute/jobs", {
      body,
      headers: { "Idempotency-Key": idempotencyKey },
      callOptions,
    });
  }

  listJobs(
    filters?: ListComputeJobsOptions,
    callOptions?: RequestCallOptions,
  ): Promise<ComputeJobList> {
    const query: Record<string, string | undefined> = {
      limit: String(filters?.limit ?? 50),
      capability: filters?.capability,
      state: filters?.state,
      projectId: filters?.projectId,
    };
    return this.requestJson<ComputeJobList>("GET", "/api/v1/compute/jobs", {
      query,
      callOptions,
    });
  }

  getJob(jobId: string, callOptions?: RequestCallOptions): Promise<ComputeJob> {
    const seg = encodeSafeSegment(jobId, "jobId");
    return this.requestJson<ComputeJob>("GET", `/api/v1/compute/jobs/${seg}`, { callOptions });
  }

  async waitForJob(jobId: string, options?: WaitForJobOptions): Promise<ComputeJob> {
    const pollIntervalMs = Math.max(0, options?.pollIntervalMs ?? 2_000);
    const timeoutMs = Math.max(0, options?.timeoutMs ?? 600_000);
    const deadline = Date.now() + timeoutMs;

    while (true) {
      if (options?.signal?.aborted) {
        throw options.signal.reason ?? new Error("Aborted");
      }
      const job = await this.getJob(jobId, { signal: options?.signal });
      options?.onProgress?.(job);
      if (TERMINAL_JOB_STATES.has(job.state)) {
        return job;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        const err = new Error(
          `Compute job ${JSON.stringify(jobId)} did not reach a terminal state within ${timeoutMs}ms ` +
            `(last state=${JSON.stringify(job.state)}, stage=${JSON.stringify(job.stage)})`,
        );
        err.name = "TimeoutError";
        throw err;
      }
      await sleep(Math.min(pollIntervalMs, remaining), options?.signal);
    }
  }

  async runJob(
    request: RunComputeJobOptions,
    callOptions?: RequestCallOptions,
  ): Promise<ComputeJob> {
    const job = await this.submitJob(request, {
      timeoutMs: callOptions?.timeoutMs,
      signal: callOptions?.signal ?? request.signal,
    });
    if (TERMINAL_JOB_STATES.has(job.state)) {
      request.onProgress?.(job);
      return job;
    }
    return this.waitForJob(job.id, {
      pollIntervalMs: request.pollIntervalMs,
      timeoutMs: request.timeoutMs,
      onProgress: request.onProgress,
      signal: request.signal ?? callOptions?.signal,
    });
  }

  cancelJob(jobId: string, callOptions?: RequestCallOptions): Promise<ComputeJob> {
    const seg = encodeSafeSegment(jobId, "jobId");
    return this.requestJson<ComputeJob>("POST", `/api/v1/compute/jobs/${seg}/cancel`, {
      body: {},
      callOptions,
    });
  }

  // ---- Job artifact downloads ----

  listJobArtifacts(
    jobId: string,
    options?: { includeSha256?: boolean } & RequestCallOptions,
  ): Promise<ComputeArtifactsList> {
    const seg = encodeSafeSegment(jobId, "jobId");
    const includeSha256 = options?.includeSha256 === true ? "true" : "false";
    return this.requestJson<ComputeArtifactsList>(
      "GET",
      `/api/v1/compute/jobs/${seg}/artifacts`,
      {
        query: { includeSha256 },
        callOptions: options,
      },
    );
  }

  downloadJobArtifact(
    jobId: string,
    relPath: string,
    callOptions?: RequestCallOptions,
  ): Promise<Uint8Array> {
    const jobSeg = encodeSafeSegment(jobId, "jobId");
    const relEncoded = validateAndEncodeRelPath(relPath);
    return this.downloadBinary(
      `/api/v1/compute/jobs/${jobSeg}/artifacts/${relEncoded}`,
      callOptions,
    );
  }

  // ---- Immutable release downloads ----

  listReleases(callOptions?: RequestCallOptions): Promise<ReleaseCatalogResponse> {
    return this.requestJson<ReleaseCatalogResponse>("GET", "/api/v1/ops/releases", {
      callOptions,
    });
  }

  listReleaseFiles(
    assetId: string,
    version: string,
    callOptions?: RequestCallOptions,
  ): Promise<ReleaseFilesList> {
    const assetSeg = encodeSafeSegment(assetId, "assetId");
    const verSeg = encodeSafeSegment(version, "version");
    return this.requestJson<ReleaseFilesList>(
      "GET",
      `/api/v1/ops/releases/${assetSeg}/${verSeg}/files`,
      { callOptions },
    );
  }

  downloadReleaseFile(
    assetId: string,
    version: string,
    relPath: string,
    callOptions?: RequestCallOptions,
  ): Promise<Uint8Array> {
    const assetSeg = encodeSafeSegment(assetId, "assetId");
    const verSeg = encodeSafeSegment(version, "version");
    const relEncoded = validateAndEncodeRelPath(relPath);
    return this.downloadBinary(
      `/api/v1/ops/releases/${assetSeg}/${verSeg}/files/${relEncoded}`,
      callOptions,
    );
  }
}
