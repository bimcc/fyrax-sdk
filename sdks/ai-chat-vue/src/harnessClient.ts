/**
 * Zero-dependency browser-safe TypeScript client for FyraHarness Server Mode
 * (`rafter.dsh.sse.v1` / `/api/dsh/v1/*`) — supports both Fyra Suite and standalone
 * non-FyraBase deployments.
 *
 * Security invariants:
 * - Zero `node:*` imports, zero `eval` / `new Function`, zero browser-held LLM API keys.
 * - Strictly rejects `Authorization`, `x-api-key`, `x-openai-api-key`,
 *   `x-anthropic-api-key`, `x-deepseek-api-key`, or `sk-...` in ordinary `headers`.
 * - Explicit `authHeaders` / `getAuthHeaders()` allow host-app BFF/JWT auth headers
 *   while STILL unconditionally rejecting raw LLM provider API keys (`x-deepseek-api-key`, `sk-...`, etc.).
 * - Every `proposal.ready` event is normalized with `canApply: false` and `sandboxOnly: true`.
 */

export const HARNESS_DEFAULT_BASE_URL = '/api/dsh/v1' as const;
export const DSH_SSE_PROTOCOL = 'rafter.dsh.sse.v1' as const;
export const HARNESS_SSE_MAX_FRAME_BYTES = 262_144 as const; // 256 KiB

export const FORBIDDEN_PROVIDER_API_KEY_HEADERS = Object.freeze([
  'x-api-key',
  'api-key',
  'x-openai-api-key',
  'openai-api-key',
  'x-anthropic-api-key',
  'anthropic-api-key',
  'x-deepseek-api-key',
  'deepseek-api-key',
  'x-supplier-key',
  'x-llm-api-key',
] as const);

export const FORBIDDEN_CREDENTIAL_HEADERS = Object.freeze([
  'authorization',
  'proxy-authorization',
  ...FORBIDDEN_PROVIDER_API_KEY_HEADERS,
] as const);

const FORBIDDEN_HEADER_SET = new Set<string>(FORBIDDEN_CREDENTIAL_HEADERS);
const FORBIDDEN_PROVIDER_HEADER_SET = new Set<string>(FORBIDDEN_PROVIDER_API_KEY_HEADERS);
const SAFE_IDENTIFIER_RE = /^(?!.*__)(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const CREDENTIAL_VALUE_RE =
  /(?:\bBearer\s+[A-Za-z0-9._~+/=-]{6,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b|\b(?:sk|pk|rk|ak|tk)-[A-Za-z0-9_-]{6,}\b|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{12,}\b|\bAKIA[0-9A-Z]{16}\b)/i;
const PROVIDER_API_KEY_VALUE_RE =
  /(?:\b(?:sk|pk|rk|ak|tk)-[A-Za-z0-9_-]{6,}\b|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{12,}\b|\bAKIA[0-9A-Z]{16}\b|\bLTAI[A-Za-z0-9]{12,}\b)/i;

export type HarnessClientErrorCode =
  | 'forbidden_credential_header'
  | 'invalid_base_url'
  | 'invalid_request_payload'
  | 'http_error'
  | 'sse_frame_too_large'
  | 'stream_aborted'
  | 'stream_truncated_eof'
  | 'missing_fetch';

export class HarnessClientError extends Error {
  readonly code: HarnessClientErrorCode;
  readonly status?: number;
  readonly details?: unknown;

  constructor(
    code: HarnessClientErrorCode,
    message: string,
    status?: number,
    details?: unknown,
  ) {
    super(message);
    this.name = 'HarnessClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ChatAttachment {
  readonly id?: string;
  readonly name: string;
  readonly mime_type?: string;
  readonly size_bytes?: number;
  readonly kind: 'image' | 'text' | 'file';
  readonly data_url?: string;
  readonly text_excerpt?: string;
}

export interface HarnessToolSummary {
  readonly tool: string;
  readonly callId?: string;
  readonly summary?: string;
  readonly ok?: boolean;
  readonly readOnly?: boolean;
}

export interface HarnessSuggestedAction {
  readonly label: string;
  readonly type: string;
  readonly target?: string;
  readonly payload?: Record<string, unknown>;
}

export interface HarnessProposal {
  readonly proposalId: string;
  readonly title: string;
  readonly summary: string;
  readonly canApply: false;
  readonly sandboxOnly: true;
  readonly riskLevel?: string;
  readonly uiDiffDigest?: string;
  readonly operations?: readonly Record<string, unknown>[];
  readonly diffLines?: readonly string[];
  readonly raw: Readonly<Record<string, unknown>>;
}

export interface HarnessPreset {
  readonly id: string;
  readonly name: string;
  readonly appId?: string;
  readonly description?: string;
  readonly model?: string;
  readonly tools?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export type HarnessReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'ultra';

export interface HarnessModelDescriptor {
  readonly id: string;
  readonly model: string;
  readonly source?: string;
  readonly defaultModel?: string;
  readonly deploymentRef?: string;
  readonly displayName?: string;
  readonly label?: string;
  readonly provider?: string;
  readonly providerName?: string;
  readonly billingClass?: string;
  readonly status?: string;
  readonly available?: boolean;
  readonly isDefault?: boolean;
  readonly contextWindow?: number;
  readonly maxOutputTokens?: number;
  readonly supportsTools?: boolean;
  readonly supportsVision?: boolean;
  readonly supportsReasoning?: boolean;
  readonly reasoningEfforts?: readonly string[];
  readonly defaultReasoningEffort?: string;
  readonly sortOrder?: number;
  readonly capabilities?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface HarnessSessionPatch {
  readonly title?: string;
  readonly archived?: boolean;
  readonly pinned?: boolean;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  readonly scopeKey?: string;
}

export interface HarnessSessionPatchResult {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly title?: string;
  readonly archived?: boolean;
  readonly pinned?: boolean;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  readonly scopeKey?: string;
  readonly session?: HarnessSessionSummary;
}

export type HarnessSessionStatus = 'running' | 'awaiting' | 'completed' | 'error' | 'idle' | 'draft';

export interface HarnessSessionSummary {
  readonly sessionId: string;
  readonly appId?: string;
  readonly pageId?: string;
  readonly title: string;
  readonly preview?: string;
  readonly scopeLabel?: string;
  readonly scopeKey?: string;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly status?: HarnessSessionStatus;
  readonly unread?: boolean;
  readonly archived?: boolean;
  readonly pinned?: boolean;
  readonly forkedFrom?: string;
  readonly turnCount: number;
  readonly messageCount?: number;
  readonly updatedAt: string | null;
  readonly createdAt?: string | null;
  readonly synced?: boolean;
}

export type HarnessExecutionMode = 'auto' | 'fast' | 'agent_runtime';

export interface HarnessForkSessionOptions {
  readonly newSessionId?: string;
  readonly title?: string;
  readonly upToMessageCount?: number;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  readonly scopeKey?: string;
  readonly upToMessageId?: string;
  readonly copyMemorySummary?: boolean;
  readonly appId?: string;
}

export interface HarnessForkSessionResult {
  readonly ok: boolean;
  readonly sourceSessionId: string;
  readonly sessionId: string;
  readonly forkedFrom: string;
  readonly forkedMessageCount?: number;
  readonly title?: string;
  readonly copiedMessages?: number;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  readonly scopeKey?: string;
  readonly session?: HarnessSessionSummary;
}

export type HarnessApprovalOutcome =
  | 'allowed-once'
  | 'allow_once'
  | 'rejected'
  | 'deny'
  | 'cancelled'
  | 'cancel';

export interface HarnessApprovalRequiredPayload {
  readonly runId: string;
  readonly sessionId?: string;
  readonly approvalId: string;
  readonly toolName: string;
  readonly summary?: string;
  readonly riskLevel?: string;
  readonly arguments?: Readonly<Record<string, unknown>>;
  readonly expiresAt?: string;
  readonly respondEndpoint?: string;
}

export interface HarnessApprovalDecisionInput {
  readonly outcome: HarnessApprovalOutcome;
  readonly reason?: string;
  readonly sessionId?: string;
}

export interface HarnessApprovalDecisionResult {
  readonly ok: boolean;
  readonly runId: string;
  readonly approvalId: string;
  readonly outcome: HarnessApprovalOutcome | string;
  readonly status?: string;
}

export interface HarnessQuestionOption {
  readonly id?: string;
  readonly label: string;
  readonly value?: string;
  readonly description?: string;
}

export interface HarnessQuestionItem {
  readonly id: string;
  readonly prompt: string;
  readonly header?: string;
  readonly multiSelect?: boolean;
  readonly allowFreeText?: boolean;
  readonly options?: readonly HarnessQuestionOption[];
}

export interface HarnessQuestionRequiredPayload {
  readonly runId: string;
  readonly sessionId?: string;
  readonly requestId: string;
  readonly title?: string;
  readonly description?: string;
  readonly questions: readonly HarnessQuestionItem[];
  readonly expiresAt?: string;
  readonly respondEndpoint?: string;
}

export interface HarnessQuestionResponseInput {
  readonly answers?: Readonly<Record<string, unknown>>;
  readonly cancelled?: boolean;
  readonly sessionId?: string;
}

export interface HarnessQuestionResponseResult {
  readonly ok: boolean;
  readonly runId: string;
  readonly requestId: string;
  readonly status?: string;
}

export interface HarnessSubagentEventPayload {
  readonly type: 'started' | 'finished';
  readonly runId: string;
  readonly sessionId?: string;
  readonly subagentId: string;
  readonly role?: string;
  readonly title?: string;
  readonly task?: string;
  readonly parentSubagentId?: string;
  readonly status: 'running' | 'completed' | 'failed' | 'cancelled';
  readonly summary?: string;
  readonly error?: string;
  readonly durationMs?: number;
  readonly startedAt?: string;
  readonly finishedAt?: string;
}

export interface HarnessTeamTaskUpdatedPayload {
  readonly runId: string;
  readonly sessionId?: string;
  readonly teamId?: string;
  readonly taskId: string;
  readonly title?: string;
  readonly assignee?: string;
  readonly status: 'pending' | 'in_progress' | 'blocked' | 'completed' | 'failed' | 'cancelled' | string;
  readonly summary?: string;
  readonly progress?: number;
  readonly updatedAt?: string;
}

export interface HarnessSessionMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
  readonly reasoningContent?: string;
  readonly createdAt?: string;
  readonly engine?: string;
  readonly model?: string;
  readonly toolCalls?: readonly HarnessToolSummary[];
  readonly attachments?: readonly ChatAttachment[];
}

export interface HarnessSessionDetail extends HarnessSessionSummary {
  readonly messages: readonly HarnessSessionMessage[];
  readonly memorySummaryZh?: string;
}

export interface HarnessSessionListFilter {
  readonly appId?: string;
  readonly pageId?: string;
  readonly workspaceId?: string;
  readonly includeArchived?: boolean;
  readonly archived?: boolean;
  readonly limit?: number;
  readonly cursor?: string;
}

export type HarnessClientToolExecutionClass = 'read_only' | 'sandbox_preview';

export interface HarnessClientToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly execution_class: HarnessClientToolExecutionClass;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly input_schema?: Readonly<Record<string, unknown>>;
}

export interface HarnessClientToolPolicy {
  readonly max_rounds?: number;
  readonly max_calls_per_round?: number;
  readonly wait_timeout_ms?: number;
  readonly allow_image_attachments?: boolean;
  readonly maxRounds?: number;
  readonly maxCallsPerRound?: number;
  readonly waitTimeoutMs?: number;
  readonly allowImageAttachments?: boolean;
}

export interface HarnessClientToolCall {
  readonly call_id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly execution_class: HarnessClientToolExecutionClass;
}

export interface HarnessClientToolAttachment {
  readonly name: string;
  readonly mime_type: 'image/png' | 'image/jpeg' | 'image/webp' | string;
  readonly size_bytes: number;
  readonly width?: number;
  readonly height?: number;
  readonly data_url: string;
}

export interface HarnessClientToolOutput {
  readonly call_id: string;
  readonly name: string;
  readonly ok: boolean;
  readonly output?: unknown;
  readonly error?: string;
  readonly attachments?: readonly HarnessClientToolAttachment[];
  readonly duration_ms?: number;
}

export interface HarnessSubmitToolOutputsRequest {
  readonly runId: string;
  readonly sessionId: string;
  readonly round: number;
  readonly outputs: readonly HarnessClientToolOutput[];
  readonly idempotencyKey?: string;
  readonly appId?: string;
}

export interface HarnessChatRequest {
  readonly sessionId: string;
  readonly prompt: string;
  readonly appId?: string;
  readonly agentPresetId?: string;
  readonly model?: string;
  readonly deploymentRef?: string;
  readonly reasoningEffort?: HarnessReasoningEffort;
  readonly pageId?: string;
  readonly selectedNodeId?: string | null;
  readonly attachments?: readonly ChatAttachment[];
  readonly activeAppContext?: Readonly<Record<string, unknown>> | null;
  /** Generic business domain context forwarded as `scope_context` (e.g. ERP/ticket/project scope). */
  readonly scopeContext?: Readonly<Record<string, unknown>> | null;
  /** Optional workspace context forwarded as `workspace_context`. */
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null;
  readonly clientTools?: readonly HarnessClientToolDefinition[];
  readonly clientToolPolicy?: HarnessClientToolPolicy;
  readonly referencedSessionIds?: readonly string[];
  readonly executionMode?: HarnessExecutionMode;
  readonly agentTeamEnabled?: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface HarnessRunRequest {
  readonly sessionId: string;
  readonly prompt: string;
  readonly appId?: string;
  readonly agentPresetId?: string;
  readonly model?: string;
  readonly deploymentRef?: string;
  readonly reasoningEffort?: HarnessReasoningEffort;
  readonly pageId?: string;
  readonly baseRevision?: number;
  readonly selectedNodeId?: string | null;
  readonly mode?: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly activeAppContext?: Readonly<Record<string, unknown>> | null;
  /** Generic business domain context forwarded as `scope_context`. */
  readonly scopeContext?: Readonly<Record<string, unknown>> | null;
  /** Optional workspace context forwarded as `workspace_context`. */
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null;
  readonly clientTools?: readonly HarnessClientToolDefinition[];
  readonly clientToolPolicy?: HarnessClientToolPolicy;
  readonly referencedSessionIds?: readonly string[];
  readonly executionMode?: HarnessExecutionMode;
  readonly agentTeamEnabled?: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface HarnessRequestOptions {
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface HarnessStreamOptions extends HarnessRequestOptions {
  readonly maxFrameBytes?: number;
}

export interface HarnessUsage {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}

export type HarnessSseEvent =
  | { readonly type: 'keepalive'; readonly comment: string }
  | {
      readonly type: 'session.meta';
      readonly sessionId: string;
      readonly title?: string;
      readonly pageId?: string;
      readonly appId?: string;
    }
  | {
      readonly type: 'run.started';
      readonly runId: string;
      readonly sessionId: string;
      readonly appId?: string;
      readonly presetId?: string;
      readonly engine?: string;
      readonly model?: string;
    }
  | { readonly type: 'delta'; readonly delta: string; readonly confirmed: false }
  | { readonly type: 'reasoning.delta'; readonly delta: string; readonly runId?: string }
  | {
      readonly type: 'status';
      readonly phase?: string;
      readonly message: string;
      readonly label: string;
      readonly runId?: string;
    }
  | { readonly type: 'tool.status'; readonly phase?: string; readonly label: string }
  | {
      readonly type: 'tool.call';
      readonly toolName: string;
      readonly callId: string;
      readonly argsSummary?: string;
      readonly readOnly: boolean;
    }
  | {
      readonly type: 'tool.result';
      readonly toolName: string;
      readonly callId: string;
      readonly ok: boolean;
      readonly summary?: string;
      readonly attachmentsStripped?: boolean;
      readonly data?: unknown;
    }
  | {
      readonly type: 'client_tool.required';
      readonly runId: string;
      readonly sessionId: string;
      readonly round: number;
      readonly maxRounds: number;
      readonly expiresAt: string;
      readonly resumeEndpoint: string;
      readonly calls: readonly HarnessClientToolCall[];
    }
  | {
      readonly type: 'approval.required';
      readonly runId: string;
      readonly sessionId?: string;
      readonly approvalId: string;
      readonly toolName: string;
      readonly summary?: string;
      readonly riskLevel?: string;
      readonly arguments?: Readonly<Record<string, unknown>>;
      readonly expiresAt?: string;
      readonly respondEndpoint?: string;
    }
  | {
      readonly type: 'question.required';
      readonly runId: string;
      readonly sessionId?: string;
      readonly requestId: string;
      readonly title?: string;
      readonly description?: string;
      readonly questions: readonly HarnessQuestionItem[];
      readonly expiresAt?: string;
      readonly respondEndpoint?: string;
    }
  | {
      readonly type: 'subagent.started';
      readonly runId: string;
      readonly sessionId?: string;
      readonly subagentId: string;
      readonly role?: string;
      readonly title?: string;
      readonly task?: string;
      readonly parentSubagentId?: string;
      readonly startedAt?: string;
    }
  | {
      readonly type: 'subagent.finished';
      readonly runId: string;
      readonly sessionId?: string;
      readonly subagentId: string;
      readonly role?: string;
      readonly status: 'completed' | 'failed' | 'cancelled';
      readonly summary?: string;
      readonly error?: string;
      readonly durationMs?: number;
      readonly finishedAt?: string;
    }
  | {
      readonly type: 'team.task.updated';
      readonly runId: string;
      readonly sessionId?: string;
      readonly teamId?: string;
      readonly taskId: string;
      readonly title?: string;
      readonly assignee?: string;
      readonly status: string;
      readonly summary?: string;
      readonly progress?: number;
      readonly updatedAt?: string;
    }
  | {
      readonly type: 'proposal.ready';
      readonly proposal: HarnessProposal;
      readonly canApply: false;
    }
  | {
      readonly type: 'run.completed';
      readonly runId?: string;
      readonly sessionId?: string;
      readonly reply?: string;
      readonly engine?: string;
      readonly model?: string;
      readonly toolCalls?: readonly HarnessToolSummary[];
      readonly actions?: readonly HarnessSuggestedAction[];
      readonly memoryTurns?: number;
      readonly clientToolRounds?: number;
      readonly usage?: HarnessUsage;
      readonly confirmed: true;
    }
  | { readonly type: 'cancelled'; readonly runId?: string; readonly reason?: string }
  | {
      readonly type: 'error';
      readonly code: string;
      readonly message: string;
      readonly recoverable: boolean;
    };

export type HarnessAuthHeadersProvider = () =>
  | Readonly<Record<string, string>>
  | null
  | undefined
  | Promise<Readonly<Record<string, string>> | null | undefined>;

export interface HarnessClientOptions {
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  /** Fetch credential mode (defaults to `'include'`; set `'same-origin'` or `'omit'` for standalone apps). */
  readonly credentials?: RequestCredentials;
  readonly headers?: Readonly<Record<string, string>>;
  /** Host-app BFF/JWT headers for non-FyraBase deployments (raw LLM provider API keys remain blocked). */
  readonly authHeaders?: Readonly<Record<string, string>>;
  /** Async/sync provider returning host-app BFF/JWT headers per request (raw LLM provider API keys remain blocked). */
  readonly getAuthHeaders?: HarnessAuthHeadersProvider;
  /** Default business domain context forwarded as `scope_context` on chat/run payloads. */
  readonly scopeContext?: Readonly<Record<string, unknown>> | null;
}

export interface HarnessClient {
  readonly baseUrl: string;
  listPresets(appId?: string, options?: HarnessRequestOptions): Promise<HarnessPreset[]>;
  listModels(
    workspaceIdOrOptions?: string | (HarnessRequestOptions & { readonly workspaceId?: string }),
    options?: HarnessRequestOptions,
  ): Promise<HarnessModelDescriptor[]>;
  listSessions(
    filter?: HarnessSessionListFilter,
    options?: HarnessRequestOptions,
  ): Promise<HarnessSessionSummary[]>;
  getSession(id: string, options?: HarnessRequestOptions): Promise<HarnessSessionDetail>;
  patchSession(
    id: string,
    patch: HarnessSessionPatch,
    options?: HarnessRequestOptions,
  ): Promise<HarnessSessionPatchResult>;
  archiveSession(
    id: string,
    archived?: boolean,
    options?: HarnessRequestOptions,
  ): Promise<HarnessSessionPatchResult>;
  forkSession(
    id: string,
    options?: HarnessForkSessionOptions,
    requestOptions?: HarnessRequestOptions,
  ): Promise<HarnessForkSessionResult>;
  deleteSession(
    id: string,
    options?: HarnessRequestOptions,
  ): Promise<{ readonly ok: boolean; readonly sessionId: string; readonly cleared: boolean }>;
  streamChat(
    request: HarnessChatRequest,
    options?: HarnessStreamOptions,
  ): AsyncGenerator<HarnessSseEvent>;
  /** Alias for `streamChat` matching Wave 99 cross-SDK protocol naming. */
  chatStream(
    request: HarnessChatRequest,
    options?: HarnessStreamOptions,
  ): AsyncGenerator<HarnessSseEvent>;
  streamRun(
    request: HarnessRunRequest,
    options?: HarnessStreamOptions,
  ): AsyncGenerator<HarnessSseEvent>;
  submitToolOutputs(
    request: HarnessSubmitToolOutputsRequest,
    options?: HarnessStreamOptions,
  ): AsyncGenerator<HarnessSseEvent>;
  respondToApproval(
    runId: string,
    approvalId: string,
    input: HarnessApprovalDecisionInput,
    options?: HarnessRequestOptions,
  ): Promise<HarnessApprovalDecisionResult>;
  respondToQuestion(
    runId: string,
    requestId: string,
    input: HarnessQuestionResponseInput,
    options?: HarnessRequestOptions,
  ): Promise<HarnessQuestionResponseResult>;
  cancelRun(
    runId: string,
    reason?: string,
    options?: HarnessRequestOptions,
  ): Promise<{ readonly ok: boolean; readonly runId: string; readonly status?: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function readRawString(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      return val;
    }
  }
  return '';
}

function mergePlainRecords(
  ...items: ReadonlyArray<Readonly<Record<string, unknown>> | null | undefined>
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  let hasKeys = false;
  for (const item of items) {
    if (!isRecord(item)) continue;
    for (const [k, v] of Object.entries(item)) {
      if (v !== undefined) {
        out[k] = v;
        hasKeys = true;
      }
    }
  }
  return hasKeys ? out : undefined;
}

/**
 * Security guard for `authHeaders` / `getAuthHeaders()`: allows host-app BFF/JWT headers
 * (such as `Authorization: Bearer <host-jwt>` or `X-CSRF-Token`) while strictly rejecting
 * raw LLM provider API keys (`x-deepseek-api-key`, `x-openai-api-key`, `x-api-key`, `sk-...`, etc.).
 */
export function assertNoProviderApiKeyHeaders(
  headers?: Readonly<Record<string, string>> | null,
): Readonly<Record<string, string>> {
  if (!headers) return Object.freeze({});
  const sanitized: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = rawKey.trim();
    if (!key) continue;
    const lowerKey = key.toLowerCase();
    const value = String(rawVal ?? '');

    if (
      FORBIDDEN_PROVIDER_HEADER_SET.has(lowerKey) ||
      lowerKey.includes('api-key') ||
      lowerKey.includes('apikey') ||
      lowerKey.includes('provider-key') ||
      lowerKey.includes('supplier-key')
    ) {
      throw new HarnessClientError(
        'forbidden_credential_header',
        `Provider API key header "${key}" is forbidden in browser requests. Keep LLM keys on the server/BFF.`,
      );
    }

    if (PROVIDER_API_KEY_VALUE_RE.test(value)) {
      throw new HarnessClientError(
        'forbidden_credential_header',
        `Header "${key}" contains a raw supplier API key (e.g. sk-...) which is forbidden in browser requests.`,
      );
    }

    sanitized[key] = value;
  }
  return Object.freeze(sanitized);
}

/**
 * Browser security guard: rejects any custom header that carries or resembles
 * an LLM provider key, Bearer token, or credential header.
 */
export function assertNoForbiddenCredentialHeaders(
  headers?: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  if (!headers) return Object.freeze({});
  const sanitized: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = rawKey.trim();
    const lowerKey = key.toLowerCase();
    const value = String(rawVal ?? '');

    if (
      FORBIDDEN_HEADER_SET.has(lowerKey) ||
      lowerKey.includes('api-key') ||
      lowerKey.includes('apikey') ||
      lowerKey.includes('secret')
    ) {
      throw new HarnessClientError(
        'forbidden_credential_header',
        `Header "${key}" is forbidden in browser requests. Authenticate via same-origin HttpOnly Cookie BFF or pass host JWTs via authHeaders/getAuthHeaders.`,
      );
    }

    if (CREDENTIAL_VALUE_RE.test(value)) {
      throw new HarnessClientError(
        'forbidden_credential_header',
        `Header "${key}" contains a credential-like secret token (e.g. sk-... or Bearer) which is forbidden in ordinary browser headers.`,
      );
    }

    sanitized[key] = value;
  }
  return Object.freeze(sanitized);
}

function normalizeBaseUrl(rawBaseUrl?: string): string {
  const value = String(rawBaseUrl ?? HARNESS_DEFAULT_BASE_URL).trim();
  if (!value) {
    return HARNESS_DEFAULT_BASE_URL;
  }
  if (/[?#]/.test(value)) {
    throw new HarnessClientError(
      'invalid_base_url',
      `Invalid harness apiBaseUrl "${value}": query strings and hash fragments are not allowed.`,
    );
  }
  if (/^(?:javascript|data|vbscript|file):/i.test(value) || value.startsWith('//')) {
    throw new HarnessClientError(
      'invalid_base_url',
      `Invalid harness apiBaseUrl "${value}": unsupported URL scheme.`,
    );
  }
  if (!value.startsWith('/') && !/^https?:\/\/[^/\s]+/i.test(value)) {
    throw new HarnessClientError(
      'invalid_base_url',
      `Invalid harness apiBaseUrl "${value}": must be a relative path (e.g. "/api/dsh/v1") or http(s) origin path.`,
    );
  }
  const normalized = value.replace(/\/+$/, '');
  return normalized || '/';
}

function assertSafeIdentifier(value: string, fieldName: string): string {
  const trimmed = String(value ?? '').trim();
  if (!SAFE_IDENTIFIER_RE.test(trimmed)) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `${fieldName} "${trimmed}" does not match safe identifier grammar.`,
    );
  }
  return trimmed;
}

function normalizeToolSummaries(raw: unknown): HarnessToolSummary[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HarnessToolSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const tool = readString(item, 'tool', 'tool_name', 'toolName', 'name');
    if (!tool) continue;
    const summary = readString(item, 'summary', 'label', 'message');
    const callId = readString(item, 'call_id', 'callId', 'id');
    out.push(
      Object.freeze({
        tool,
        ...(callId ? { callId } : {}),
        ...(summary ? { summary } : {}),
        ...(typeof item.ok === 'boolean' ? { ok: item.ok } : {}),
        ...(typeof item.read_only === 'boolean'
          ? { readOnly: item.read_only }
          : typeof item.readOnly === 'boolean'
            ? { readOnly: item.readOnly }
            : {}),
      }),
    );
  }
  return out.length > 0 ? out : undefined;
}

function normalizeActions(raw: unknown): HarnessSuggestedAction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: HarnessSuggestedAction[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const label = readString(item, 'label', 'title');
    const type = readString(item, 'type', 'action');
    if (!label || !type) continue;
    const target = readString(item, 'target', 'href', 'route');
    out.push(
      Object.freeze({
        label,
        type,
        ...(target ? { target } : {}),
        ...(isRecord(item.payload) ? { payload: { ...item.payload } } : {}),
      }),
    );
  }
  return out.length > 0 ? out : undefined;
}

function normalizeProposal(payload: Record<string, unknown>): HarnessProposal {
  const candidate = isRecord(payload.proposal)
    ? payload.proposal
    : isRecord(payload.preview)
      ? payload.preview
      : payload;

  const proposalId =
    readString(candidate, 'proposalId', 'proposal_id', 'id') ||
    `proposal-${Date.now().toString(36)}`;
  const title =
    readString(candidate, 'title', 'name', 'label') || 'AI 变更提案（沙箱预览）';
  const summary =
    readString(candidate, 'summary', 'summary_zh', 'description', 'humanSummary', 'message') ||
    '请人工核对变更内容后确认执行。';
  const riskLevel = readString(candidate, 'riskLevel', 'risk_level', 'risk');
  const uiDiffDigest = readString(candidate, 'uiDiffDigest', 'ui_diff_digest', 'digest');

  const rawOps = Array.isArray(candidate.operations)
    ? candidate.operations
    : Array.isArray(candidate.patch)
      ? candidate.patch
      : Array.isArray(candidate.changes)
        ? candidate.changes
        : undefined;
  const operations = rawOps
    ? rawOps.filter((op): op is Record<string, unknown> => isRecord(op))
    : undefined;

  const rawDiff = Array.isArray(candidate.diffLines)
    ? candidate.diffLines
    : Array.isArray(candidate.diff_lines)
      ? candidate.diff_lines
      : Array.isArray(candidate.humanDiff)
        ? candidate.humanDiff
        : undefined;
  const diffLines = rawDiff
    ? rawDiff.map((line) => String(line)).filter((line) => line.length > 0)
    : undefined;

  return Object.freeze({
    proposalId,
    title,
    summary,
    canApply: false as const,
    sandboxOnly: true as const,
    ...(riskLevel ? { riskLevel } : {}),
    ...(uiDiffDigest ? { uiDiffDigest } : {}),
    ...(operations ? { operations: Object.freeze(operations) } : {}),
    ...(diffLines ? { diffLines: Object.freeze(diffLines) } : {}),
    raw: Object.freeze({ ...candidate, canApply: false, sandboxOnly: true }),
  });
}

const CLIENT_TOOL_MAX_COUNT = 32;
const CLIENT_TOOL_MAX_SCHEMA_BYTES = 16 * 1024;
const CLIENT_TOOL_MAX_SCHEMA_DEPTH = 8;
const CLIENT_TOOL_MAX_ROUNDS = 12;
const CLIENT_TOOL_MAX_CALLS_PER_ROUND = 4;
const CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS = 5000;
const CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS = 120000;
const CLIENT_TOOL_MAX_OUTPUT_JSON_BYTES = 256 * 1024;
const CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS = 2;
const CLIENT_TOOL_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const CLIENT_TOOL_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/;
const CLIENT_TOOL_IMAGE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const IDEMPOTENCY_KEY_RE = /^[\x21-\x7e]{8,128}$/;
const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_REFERENCED_SESSIONS = 4;
const EXECUTION_MODE_SET = new Set<HarnessExecutionMode>(['auto', 'fast', 'agent_runtime']);
const ALLOWED_APPROVAL_OUTCOMES = new Set<HarnessApprovalOutcome>([
  'allowed-once',
  'allow_once',
  'rejected',
  'deny',
  'cancelled',
  'cancel',
]);

function validateApprovalOutcomeOrThrow(outcome: HarnessApprovalOutcome): HarnessApprovalOutcome {
  if (!ALLOWED_APPROVAL_OUTCOMES.has(outcome)) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `invalid_approval_outcome: "${String(outcome)}" must be one of "allowed-once", "allow_once", "rejected", "deny", "cancelled", or "cancel".`,
    );
  }
  return outcome;
}

function serializeReferencedSessionIdsOrThrow(
  ids?: readonly string[],
): readonly string[] | undefined {
  if (!ids || ids.length === 0) return undefined;
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    assertSafeIdentifier(trimmed, 'referencedSessionId');
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  if (unique.length === 0) return undefined;
  if (unique.length > MAX_REFERENCED_SESSIONS) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `referenced_sessions_limit_exceeded: max ${MAX_REFERENCED_SESSIONS} unique referencedSessionIds allowed.`,
    );
  }
  return unique;
}

function validateExecutionModeOrThrow(
  mode?: HarnessExecutionMode,
): HarnessExecutionMode | undefined {
  if (mode === undefined) return undefined;
  if (!EXECUTION_MODE_SET.has(mode)) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `invalid_execution_mode: "${String(mode)}" must be "auto", "fast", or "agent_runtime".`,
    );
  }
  return mode;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function assertCleanClientToolValue(value: unknown, maxDepth?: number, depth = 0): void {
  if (maxDepth !== undefined && depth > maxDepth) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `invalid_client_tool_schema: nesting depth exceeds ${maxDepth}.`,
    );
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertCleanClientToolValue(item, maxDepth, depth + 1);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (PROTO_POLLUTION_KEYS.has(key)) {
        throw new HarnessClientError(
          'invalid_request_payload',
          `Forbidden key "${key}" detected in client tool payload.`,
        );
      }
      assertCleanClientToolValue((value as Record<string, unknown>)[key], maxDepth, depth + 1);
    }
  }
}

function sanitizeClientToolArgs(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeClientToolArgs(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (PROTO_POLLUTION_KEYS.has(k)) continue;
    clean[k] = sanitizeClientToolArgs(v, depth + 1);
  }
  return clean;
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function checkImageMagicBytes(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

function serializeClientToolsOrThrow(
  tools?: readonly HarnessClientToolDefinition[],
): readonly Record<string, unknown>[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  if (tools.length > CLIENT_TOOL_MAX_COUNT) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `client_tools_limit_exceeded: max ${CLIENT_TOOL_MAX_COUNT} client tools allowed.`,
    );
  }
  const seen = new Set<string>();
  const out: Record<string, unknown>[] = [];
  for (const tool of tools) {
    const name = typeof tool?.name === 'string' ? tool.name.trim() : '';
    if (!CLIENT_TOOL_NAME_RE.test(name)) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_name: "${tool?.name ?? ''}" is invalid.`,
      );
    }
    const lower = name.toLowerCase();
    if (seen.has(lower)) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `client_tool_name_duplicate: duplicate tool "${name}".`,
      );
    }
    seen.add(lower);
    const description = typeof tool.description === 'string' ? tool.description.trim() : '';
    if (description.length < 1 || description.length > 1024) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_description: tool "${name}" description must be 1..1024 chars.`,
      );
    }
    if (tool.execution_class !== 'read_only' && tool.execution_class !== 'sandbox_preview') {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_execution_class: "${String(tool.execution_class)}" is forbidden.`,
      );
    }
    const schema = tool.parameters ?? tool.input_schema;
    if (!isRecord(schema) || schema.type !== 'object') {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_schema: tool "${name}" requires parameters/input_schema with type "object".`,
      );
    }
    assertCleanClientToolValue(schema, CLIENT_TOOL_MAX_SCHEMA_DEPTH);
    if (utf8Bytes(JSON.stringify(schema)) > CLIENT_TOOL_MAX_SCHEMA_BYTES) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `client_tool_schema_too_large: tool "${name}" schema exceeds 16 KiB.`,
      );
    }
    out.push({
      name,
      description,
      execution_class: tool.execution_class,
      parameters: schema,
    });
  }
  return out;
}

function serializeClientToolPolicyOrThrow(
  policy?: HarnessClientToolPolicy,
): Record<string, unknown> | undefined {
  if (!policy) return undefined;
  const out: Record<string, unknown> = {};
  const maxRounds = policy.max_rounds ?? policy.maxRounds;
  if (maxRounds !== undefined) {
    if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > CLIENT_TOOL_MAX_ROUNDS) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_policy: max_rounds must be 1..${CLIENT_TOOL_MAX_ROUNDS}.`,
      );
    }
    out.max_rounds = maxRounds;
  }
  const maxCalls = policy.max_calls_per_round ?? policy.maxCallsPerRound;
  if (maxCalls !== undefined) {
    if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > CLIENT_TOOL_MAX_CALLS_PER_ROUND) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_policy: max_calls_per_round must be 1..${CLIENT_TOOL_MAX_CALLS_PER_ROUND}.`,
      );
    }
    out.max_calls_per_round = maxCalls;
  }
  const waitTimeoutMs = policy.wait_timeout_ms ?? policy.waitTimeoutMs;
  if (waitTimeoutMs !== undefined) {
    if (
      !Number.isInteger(waitTimeoutMs) ||
      waitTimeoutMs < CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS ||
      waitTimeoutMs > CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS
    ) {
      throw new HarnessClientError(
        'invalid_request_payload',
        `invalid_client_tool_policy: wait_timeout_ms must be ${CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS}..${CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS}.`,
      );
    }
    out.wait_timeout_ms = waitTimeoutMs;
  }
  const allowImages = policy.allow_image_attachments ?? policy.allowImageAttachments;
  if (allowImages !== undefined) {
    if (typeof allowImages !== 'boolean') {
      throw new HarnessClientError(
        'invalid_request_payload',
        'invalid_client_tool_policy: allow_image_attachments must be a boolean.',
      );
    }
    out.allow_image_attachments = allowImages;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function makeDefaultIdempotencyKey(runId: string, round: number): string {
  const safeRun = runId.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 48) || 'run';
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `idem-${safeRun}-r${round}-${rand}`;
}

function validateAndSerializeSubmitOutputs(request: HarnessSubmitToolOutputsRequest): {
  readonly runId: string;
  readonly sessionId: string;
  readonly round: number;
  readonly idempotencyKey: string;
  readonly outputs: readonly Record<string, unknown>[];
} {
  const runId = assertSafeIdentifier(request.runId, 'runId');
  const sessionId = assertSafeIdentifier(request.sessionId, 'sessionId');
  if (!Number.isInteger(request.round) || request.round < 1 || request.round > CLIENT_TOOL_MAX_ROUNDS) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `round must be an integer between 1 and ${CLIENT_TOOL_MAX_ROUNDS}.`,
    );
  }
  if (!Array.isArray(request.outputs) || request.outputs.length === 0) {
    throw new HarnessClientError(
      'invalid_request_payload',
      'invalid_tool_call_ids: outputs must be a non-empty array.',
    );
  }
  const idempotencyKey =
    request.idempotencyKey !== undefined
      ? String(request.idempotencyKey).trim()
      : makeDefaultIdempotencyKey(runId, request.round);
  if (!IDEMPOTENCY_KEY_RE.test(idempotencyKey)) {
    throw new HarnessClientError(
      'invalid_request_payload',
      'missing_idempotency_key: Idempotency-Key must be 8..128 printable ASCII chars.',
    );
  }

  let totalAttachments = 0;
  const budgetList: Record<string, unknown>[] = [];
  const wireList: Record<string, unknown>[] = [];
  for (const item of request.outputs) {
    const callId = typeof item?.call_id === 'string' ? item.call_id.trim() : '';
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!callId || !name || typeof item?.ok !== 'boolean') {
      throw new HarnessClientError(
        'invalid_request_payload',
        'invalid_tool_call_ids: each output requires call_id, name, and boolean ok.',
      );
    }
    if (item.output !== undefined) {
      assertCleanClientToolValue(item.output);
    }
    const wireAtts: Record<string, unknown>[] = [];
    const budgetAtts: Record<string, unknown>[] = [];
    if (item.attachments !== undefined) {
      if (!Array.isArray(item.attachments)) {
        throw new HarnessClientError(
          'invalid_request_payload',
          'unsupported_attachment_mime: attachments must be an array.',
        );
      }
      for (const att of item.attachments) {
        totalAttachments += 1;
        if (totalAttachments > CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS) {
          throw new HarnessClientError(
            'invalid_request_payload',
            `too_many_attachments: max ${CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS} image attachments per round.`,
          );
        }
        const mime = typeof att?.mime_type === 'string' ? att.mime_type.trim().toLowerCase() : '';
        if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
          throw new HarnessClientError(
            'invalid_request_payload',
            `unsupported_attachment_mime: "${att?.mime_type ?? ''}" is not allowed.`,
          );
        }
        const dataUrl = typeof att.data_url === 'string' ? att.data_url.trim() : '';
        const match = CLIENT_TOOL_IMAGE_DATA_URL_RE.exec(dataUrl);
        if (!match || match[1].toLowerCase() !== mime) {
          throw new HarnessClientError(
            'invalid_request_payload',
            `unsupported_attachment_mime: attachment "${att.name}" data_url does not match ${mime}.`,
          );
        }
        let decoded: Uint8Array;
        try {
          decoded = decodeBase64Bytes(match[2]);
        } catch {
          throw new HarnessClientError(
            'invalid_request_payload',
            `unsupported_attachment_mime: invalid base64 in attachment "${att.name}".`,
          );
        }
        if (
          decoded.byteLength > CLIENT_TOOL_MAX_IMAGE_BYTES ||
          (typeof att.size_bytes === 'number' && att.size_bytes > CLIENT_TOOL_MAX_IMAGE_BYTES)
        ) {
          throw new HarnessClientError(
            'invalid_request_payload',
            `attachment_too_large: attachment "${att.name}" exceeds 2 MiB.`,
          );
        }
        if (!checkImageMagicBytes(mime, decoded)) {
          throw new HarnessClientError(
            'invalid_request_payload',
            `unsupported_attachment_mime: attachment "${att.name}" magic bytes mismatch ${mime}.`,
          );
        }
        const meta: Record<string, unknown> = {
          name: String(att.name ?? '').trim() || 'viewport.png',
          mime_type: mime,
          size_bytes:
            typeof att.size_bytes === 'number' && att.size_bytes > 0
              ? att.size_bytes
              : decoded.byteLength,
          ...(typeof att.width === 'number' ? { width: att.width } : {}),
          ...(typeof att.height === 'number' ? { height: att.height } : {}),
        };
        budgetAtts.push(meta);
        wireAtts.push({ ...meta, data_url: dataUrl });
      }
    }
    const baseOut: Record<string, unknown> = {
      call_id: callId,
      name,
      ok: item.ok,
      ...(item.output !== undefined ? { output: item.output } : {}),
      ...(typeof item.error === 'string' && item.error.length > 0 ? { error: item.error } : {}),
      ...(typeof item.duration_ms === 'number' ? { duration_ms: item.duration_ms } : {}),
    };
    budgetList.push(budgetAtts.length > 0 ? { ...baseOut, attachments: budgetAtts } : baseOut);
    wireList.push(wireAtts.length > 0 ? { ...baseOut, attachments: wireAtts } : baseOut);
  }

  if (utf8Bytes(JSON.stringify(budgetList)) > CLIENT_TOOL_MAX_OUTPUT_JSON_BYTES) {
    throw new HarnessClientError(
      'invalid_request_payload',
      `tool_output_too_large: structured outputs exceed 256 KiB.`,
    );
  }
  return { runId, sessionId, round: request.round, idempotencyKey, outputs: wireList };
}

function normalizeUsage(raw: unknown): HarnessUsage | undefined {
  if (!isRecord(raw)) return undefined;
  const inputTokens =
    typeof raw.input_tokens === 'number'
      ? raw.input_tokens
      : typeof raw.inputTokens === 'number'
        ? raw.inputTokens
        : undefined;
  const outputTokens =
    typeof raw.output_tokens === 'number'
      ? raw.output_tokens
      : typeof raw.outputTokens === 'number'
        ? raw.outputTokens
        : undefined;
  if (inputTokens === undefined && outputTokens === undefined) return undefined;
  return Object.freeze({
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
  });
}

function parseSseFrameBlock(block: string): HarnessSseEvent | null {
  const lines = block.split('\n');
  let eventName = 'message';
  const dataLines: string[] = [];
  const commentLines: string[] = [];

  for (const line of lines) {
    if (line.length === 0) continue;
    if (line.startsWith(':')) {
      commentLines.push(line.slice(1).trim());
      continue;
    }
    const colonIdx = line.indexOf(':');
    const field = colonIdx >= 0 ? line.slice(0, colonIdx) : line;
    const rawVal = colonIdx >= 0 ? line.slice(colonIdx + 1) : '';
    const value = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal;
    if (field === 'event') {
      eventName = value.trim() || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    if (commentLines.length > 0) {
      return Object.freeze({
        type: 'keepalive' as const,
        comment: commentLines.join(' '),
      });
    }
    return null;
  }

  const rawData = dataLines.join('\n').trim();
  if (!rawData) return null;
  if (rawData === '[DONE]') {
    return Object.freeze({
      type: 'run.completed' as const,
      confirmed: true as const,
    });
  }

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (!isRecord(parsed)) {
      return Object.freeze({
        type: 'error' as const,
        code: 'invalid_sse_json',
        message: `SSE event "${eventName}" payload must be a JSON object.`,
        recoverable: false,
      });
    }
    payload = parsed;
  } catch {
    return Object.freeze({
      type: 'error' as const,
      code: 'invalid_sse_json',
      message: `SSE event "${eventName}" contained malformed JSON.`,
      recoverable: false,
    });
  }

  const kind =
    eventName === 'message' && typeof payload.type === 'string'
      ? payload.type.trim()
      : eventName;

  switch (kind) {
    case 'session.meta':
      return Object.freeze({
        type: 'session.meta' as const,
        sessionId: readString(payload, 'session_id', 'sessionId'),
        ...(readString(payload, 'title') ? { title: readString(payload, 'title') } : {}),
        ...(readString(payload, 'page_id', 'pageId')
          ? { pageId: readString(payload, 'page_id', 'pageId') }
          : {}),
        ...(readString(payload, 'app_id', 'appId')
          ? { appId: readString(payload, 'app_id', 'appId') }
          : {}),
      });

    case 'run.started':
    case 'accepted':
      return Object.freeze({
        type: 'run.started' as const,
        runId: readString(payload, 'run_id', 'runId'),
        sessionId: readString(payload, 'session_id', 'sessionId'),
        ...(readString(payload, 'app_id', 'appId')
          ? { appId: readString(payload, 'app_id', 'appId') }
          : {}),
        ...(readString(payload, 'agent_preset_id', 'preset_id', 'presetId')
          ? { presetId: readString(payload, 'agent_preset_id', 'preset_id', 'presetId') }
          : {}),
        ...(readString(payload, 'engine') ? { engine: readString(payload, 'engine') } : {}),
        ...(readString(payload, 'model') ? { model: readString(payload, 'model') } : {}),
      });

    case 'delta':
    case 'message.delta':
    case 'text.delta':
      return Object.freeze({
        type: 'delta' as const,
        delta: readRawString(payload, 'delta', 'text', 'content'),
        confirmed: false as const,
      });

    case 'reasoning.delta': {
      const runId = readString(payload, 'run_id', 'runId');
      return Object.freeze({
        type: 'reasoning.delta' as const,
        delta: readRawString(payload, 'delta', 'text', 'content'),
        ...(runId ? { runId } : {}),
      });
    }

    case 'status': {
      const runId = readString(payload, 'run_id', 'runId');
      const phase = readString(payload, 'phase');
      const label = readString(payload, 'message', 'label', 'status') || '处理中…';
      return Object.freeze({
        type: 'status' as const,
        ...(runId ? { runId } : {}),
        ...(phase ? { phase } : {}),
        message: label,
        label,
      });
    }

    case 'tool.status':
      return Object.freeze({
        type: 'tool.status' as const,
        ...(readString(payload, 'phase') ? { phase: readString(payload, 'phase') } : {}),
        label: readString(payload, 'label', 'message', 'status') || '正在执行工具…',
      });

    case 'tool.call':
      return Object.freeze({
        type: 'tool.call' as const,
        toolName: readString(payload, 'tool_name', 'toolName', 'tool', 'name') || 'unknown_tool',
        callId: readString(payload, 'call_id', 'callId', 'id'),
        ...(readString(payload, 'summary', 'args_summary', 'argsSummary')
          ? { argsSummary: readString(payload, 'summary', 'args_summary', 'argsSummary') }
          : {}),
        readOnly: payload.read_only !== false && payload.readOnly !== false,
      });

    case 'tool.result':
      return Object.freeze({
        type: 'tool.result' as const,
        toolName: readString(payload, 'tool_name', 'toolName', 'tool', 'name') || 'unknown_tool',
        callId: readString(payload, 'call_id', 'callId', 'id'),
        ok: payload.ok !== false,
        ...(readString(payload, 'summary', 'message')
          ? { summary: readString(payload, 'summary', 'message') }
          : {}),
        ...(payload.attachments_stripped === true || payload.attachmentsStripped === true
          ? { attachmentsStripped: true }
          : {}),
        ...('data' in payload ? { data: payload.data } : {}),
      });

    case 'client_tool.required': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const round = typeof payload.round === 'number' && Number.isInteger(payload.round) ? payload.round : 1;
      const maxRounds =
        typeof payload.max_rounds === 'number'
          ? payload.max_rounds
          : typeof payload.maxRounds === 'number'
            ? payload.maxRounds
            : 6;
      const expiresAt = readString(payload, 'expires_at', 'expiresAt');
      const resumeEndpoint =
        readString(payload, 'resume_endpoint', 'resumeEndpoint') ||
        (runId ? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/tool-outputs` : '');
      const rawCalls = Array.isArray(payload.calls) ? payload.calls : [];
      const calls: HarnessClientToolCall[] = [];
      for (const item of rawCalls) {
        if (!isRecord(item)) continue;
        const callId = readString(item, 'call_id', 'callId');
        const name = readString(item, 'name', 'tool_name', 'toolName');
        if (!callId || !name) continue;
        const rawClass = readString(item, 'execution_class', 'executionClass');
        const executionClass: HarnessClientToolExecutionClass =
          rawClass === 'sandbox_preview' ? 'sandbox_preview' : 'read_only';
        const args = isRecord(item.arguments)
          ? (sanitizeClientToolArgs(item.arguments) as Record<string, unknown>)
          : {};
        calls.push(
          Object.freeze({
            call_id: callId,
            name,
            arguments: Object.freeze(args),
            execution_class: executionClass,
          }),
        );
      }
      return Object.freeze({
        type: 'client_tool.required' as const,
        runId,
        sessionId,
        round,
        maxRounds,
        expiresAt,
        resumeEndpoint,
        calls: Object.freeze(calls),
      });
    }

    case 'approval.required': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const approvalId = readString(payload, 'approval_id', 'approvalId', 'id');
      const toolName = readString(payload, 'tool_name', 'toolName', 'tool');
      if (!approvalId || !toolName) return null;
      const summary = readString(payload, 'summary', 'description', 'message');
      const riskLevel = readString(payload, 'risk_level', 'riskLevel');
      const expiresAt = readString(payload, 'expires_at', 'expiresAt');
      const respondEndpoint =
        readString(payload, 'respond_endpoint', 'respondEndpoint') ||
        (runId
          ? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(approvalId)}`
          : '');
      const args = isRecord(payload.arguments)
        ? Object.freeze(sanitizeClientToolArgs(payload.arguments) as Record<string, unknown>)
        : undefined;
      return Object.freeze({
        type: 'approval.required' as const,
        runId,
        ...(sessionId ? { sessionId } : {}),
        approvalId,
        toolName,
        ...(summary ? { summary } : {}),
        ...(riskLevel ? { riskLevel } : {}),
        ...(args ? { arguments: args } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        ...(respondEndpoint ? { respondEndpoint } : {}),
      });
    }

    case 'question.required': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const requestId = readString(payload, 'request_id', 'requestId', 'id');
      if (!requestId || !Array.isArray(payload.questions)) return null;
      const title = readString(payload, 'title');
      const description = readString(payload, 'description');
      const expiresAt = readString(payload, 'expires_at', 'expiresAt');
      const respondEndpoint =
        readString(payload, 'respond_endpoint', 'respondEndpoint') ||
        (runId
          ? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/questions/${encodeURIComponent(requestId)}`
          : '');
      const questions: HarnessQuestionItem[] = [];
      for (let idx = 0; idx < payload.questions.length; idx += 1) {
        const rawQ = payload.questions[idx];
        if (!isRecord(rawQ)) continue;
        const id = readString(rawQ, 'id') || `q_${idx + 1}`;
        const prompt = readString(rawQ, 'prompt', 'question', 'text');
        if (!prompt) continue;
        const header = readString(rawQ, 'header', 'label');
        const multiSelect =
          typeof rawQ.multi_select === 'boolean'
            ? rawQ.multi_select
            : typeof rawQ.multiSelect === 'boolean'
              ? rawQ.multiSelect
              : undefined;
        const allowFreeText =
          typeof rawQ.allow_free_text === 'boolean'
            ? rawQ.allow_free_text
            : typeof rawQ.allowFreeText === 'boolean'
              ? rawQ.allowFreeText
              : undefined;
        const options: HarnessQuestionOption[] = [];
        if (Array.isArray(rawQ.options)) {
          for (const rawOpt of rawQ.options) {
            if (typeof rawOpt === 'string' && rawOpt.trim()) {
              options.push(Object.freeze({ label: rawOpt.trim(), value: rawOpt.trim() }));
              continue;
            }
            if (!isRecord(rawOpt)) continue;
            const label = readString(rawOpt, 'label', 'title', 'value', 'id');
            if (!label) continue;
            const optId = readString(rawOpt, 'id');
            const value = readString(rawOpt, 'value');
            const optDesc = readString(rawOpt, 'description');
            options.push(
              Object.freeze({
                ...(optId ? { id: optId } : {}),
                label,
                ...(value ? { value } : {}),
                ...(optDesc ? { description: optDesc } : {}),
              }),
            );
          }
        }
        questions.push(
          Object.freeze({
            id,
            prompt,
            ...(header ? { header } : {}),
            ...(multiSelect !== undefined ? { multiSelect } : {}),
            ...(allowFreeText !== undefined ? { allowFreeText } : {}),
            ...(options.length > 0 ? { options: Object.freeze(options) } : {}),
          }),
        );
      }
      if (questions.length === 0) return null;
      return Object.freeze({
        type: 'question.required' as const,
        runId,
        ...(sessionId ? { sessionId } : {}),
        requestId,
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        questions: Object.freeze(questions),
        ...(expiresAt ? { expiresAt } : {}),
        ...(respondEndpoint ? { respondEndpoint } : {}),
      });
    }

    case 'subagent.started': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const subagentId = readString(payload, 'subagent_id', 'subagentId', 'id');
      if (!subagentId) return null;
      const role = readString(payload, 'role');
      const title = readString(payload, 'title', 'name');
      const task = readString(payload, 'task', 'description');
      const parentSubagentId = readString(payload, 'parent_subagent_id', 'parentSubagentId');
      const startedAt = readString(payload, 'started_at', 'startedAt');
      return Object.freeze({
        type: 'subagent.started' as const,
        runId,
        ...(sessionId ? { sessionId } : {}),
        subagentId,
        ...(role ? { role } : {}),
        ...(title ? { title } : {}),
        ...(task ? { task } : {}),
        ...(parentSubagentId ? { parentSubagentId } : {}),
        ...(startedAt ? { startedAt } : {}),
      });
    }

    case 'subagent.finished': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const subagentId = readString(payload, 'subagent_id', 'subagentId', 'id');
      if (!subagentId) return null;
      const role = readString(payload, 'role');
      const rawStatus = readString(payload, 'status');
      const status: 'completed' | 'failed' | 'cancelled' =
        rawStatus === 'failed' || rawStatus === 'cancelled' ? rawStatus : 'completed';
      const summary = readString(payload, 'summary', 'result');
      const error = readString(payload, 'error');
      const durationRaw = payload.duration_ms ?? payload.durationMs;
      const durationMs =
        typeof durationRaw === 'number' && Number.isFinite(durationRaw) && durationRaw >= 0
          ? durationRaw
          : undefined;
      const finishedAt = readString(payload, 'finished_at', 'finishedAt');
      return Object.freeze({
        type: 'subagent.finished' as const,
        runId,
        ...(sessionId ? { sessionId } : {}),
        subagentId,
        ...(role ? { role } : {}),
        status,
        ...(summary ? { summary } : {}),
        ...(error ? { error } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
        ...(finishedAt ? { finishedAt } : {}),
      });
    }

    case 'team.task.updated': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const teamId = readString(payload, 'team_id', 'teamId');
      const taskId = readString(payload, 'task_id', 'taskId', 'id');
      if (!taskId) return null;
      const title = readString(payload, 'title', 'name');
      const assignee = readString(payload, 'assignee', 'owner');
      const status = readString(payload, 'status') || 'in_progress';
      const summary = readString(payload, 'summary', 'message');
      const progress =
        typeof payload.progress === 'number' && Number.isFinite(payload.progress)
          ? payload.progress
          : undefined;
      const updatedAt = readString(payload, 'updated_at', 'updatedAt');
      return Object.freeze({
        type: 'team.task.updated' as const,
        runId,
        ...(sessionId ? { sessionId } : {}),
        ...(teamId ? { teamId } : {}),
        taskId,
        ...(title ? { title } : {}),
        ...(assignee ? { assignee } : {}),
        status,
        ...(summary ? { summary } : {}),
        ...(progress !== undefined ? { progress } : {}),
        ...(updatedAt ? { updatedAt } : {}),
      });
    }

    case 'proposal.ready': {
      const proposal = normalizeProposal(payload);
      return Object.freeze({
        type: 'proposal.ready' as const,
        proposal,
        canApply: false as const,
      });
    }

    case 'run.completed':
    case 'message.done':
    case 'completed':
    case 'done': {
      const runId = readString(payload, 'run_id', 'runId');
      const sessionId = readString(payload, 'session_id', 'sessionId');
      const reply = readRawString(payload, 'reply', 'reply_zh', 'content', 'text');
      const engine = readString(payload, 'engine');
      const model = readString(payload, 'model');
      const toolCalls = normalizeToolSummaries(payload.tool_calls ?? payload.toolCalls);
      const actions = normalizeActions(payload.suggested_actions ?? payload.actions);
      const memoryTurns =
        typeof payload.memory_turns === 'number'
          ? payload.memory_turns
          : typeof payload.memoryTurns === 'number'
            ? payload.memoryTurns
            : undefined;
      const clientToolRounds =
        typeof payload.client_tool_rounds === 'number'
          ? payload.client_tool_rounds
          : typeof payload.clientToolRounds === 'number'
            ? payload.clientToolRounds
            : undefined;
      const usage = normalizeUsage(payload.usage);
      return Object.freeze({
        type: 'run.completed' as const,
        ...(runId ? { runId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(reply ? { reply } : {}),
        ...(engine ? { engine } : {}),
        ...(model ? { model } : {}),
        ...(toolCalls ? { toolCalls } : {}),
        ...(actions ? { actions } : {}),
        ...(memoryTurns !== undefined ? { memoryTurns } : {}),
        ...(clientToolRounds !== undefined ? { clientToolRounds } : {}),
        ...(usage ? { usage } : {}),
        confirmed: true as const,
      });
    }

    case 'cancelled':
      return Object.freeze({
        type: 'cancelled' as const,
        ...(readString(payload, 'run_id', 'runId')
          ? { runId: readString(payload, 'run_id', 'runId') }
          : {}),
        ...(readString(payload, 'reason', 'message')
          ? { reason: readString(payload, 'reason', 'message') }
          : {}),
      });

    case 'error':
    case 'failed':
      return Object.freeze({
        type: 'error' as const,
        code: readString(payload, 'code') || 'harness_stream_error',
        message: readString(payload, 'message', 'error') || 'DSH SSE stream reported an error.',
        recoverable: payload.recoverable === true,
      });

    default:
      return null;
  }
}

/**
 * Incremental RFC 8895 SSE parser for FyraHarness `rafter.dsh.sse.v1` streams.
 * Supports chunk-split multi-byte UTF-8, CRLF/LF/CR delimiters, AbortSignal,
 * keepalive comments, and bounded frame memory.
 */
export async function* parseHarnessSseStream(
  stream: ReadableStream<Uint8Array>,
  options: HarnessStreamOptions = {},
): AsyncGenerator<HarnessSseEvent> {
  const maxFrameBytes = Math.max(
    1024,
    Math.min(options.maxFrameBytes ?? HARNESS_SSE_MAX_FRAME_BYTES, 1_048_576),
  );
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const readNext = async (): Promise<ReadableStreamReadResult<Uint8Array>> => {
    if (options.signal?.aborted) {
      throw new HarnessClientError('stream_aborted', 'SSE stream aborted by caller.');
    }
    if (!options.signal) {
      return reader.read();
    }
    let onAbort: (() => void) | undefined;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          onAbort = () => {
            reject(new HarnessClientError('stream_aborted', 'SSE stream aborted by caller.'));
          };
          options.signal!.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
    } finally {
      if (onAbort) {
        options.signal.removeEventListener('abort', onAbort);
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await readNext();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n').replace(/\r(?!$)/g, '\n');

        if (buffer.length > maxFrameBytes * 2) {
          throw new HarnessClientError(
            'sse_frame_too_large',
            `SSE frame buffer exceeded maximum ${maxFrameBytes} bytes.`,
          );
        }

        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx >= 0) {
          const block = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          if (block.length > maxFrameBytes) {
            throw new HarnessClientError(
              'sse_frame_too_large',
              `SSE frame exceeded maximum ${maxFrameBytes} bytes.`,
            );
          }
          const parsed = parseSseFrameBlock(block);
          if (parsed) {
            yield parsed;
          }
          sepIdx = buffer.indexOf('\n\n');
        }
      }
    }

    const tail = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (tail.length > 0) {
      const parsed = parseSseFrameBlock(tail);
      if (parsed) {
        yield parsed;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore reader cleanup error
    }
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `HTTP ${response.status}`;
    try {
      const parsed: unknown = JSON.parse(text);
      if (isRecord(parsed)) {
        const nestedError = isRecord(parsed.error) ? parsed.error : undefined;
        const msg =
          (nestedError ? readString(nestedError, 'message', 'error') : '') ||
          readString(parsed, 'message', 'error');
        const code =
          (nestedError ? readString(nestedError, 'code') : '') ||
          readString(parsed, 'code');
        if (msg && code) return `${code}: ${msg}`;
        if (msg) return msg;
        if (code) return code;
      }
    } catch {
      // plain text fallback
    }
    return text.slice(0, 240);
  } catch {
    return `HTTP ${response.status}`;
  }
}

function normalizePreset(raw: unknown): HarnessPreset | null {
  if (!isRecord(raw)) return null;
  const id = readString(raw, 'id', 'preset_id', 'presetId');
  const name = readString(raw, 'name', 'title', 'label', 'display_name') || id;
  if (!id) return null;
  const appId = readString(raw, 'app_id', 'appId');
  const description = readString(raw, 'description', 'summary');
  const model = readString(raw, 'model');
  const tools = Array.isArray(raw.tools)
    ? raw.tools.map((t) => String(t)).filter(Boolean)
    : undefined;
  return Object.freeze({
    id,
    name,
    ...(appId ? { appId } : {}),
    ...(description ? { description } : {}),
    ...(model ? { model } : {}),
    ...(tools ? { tools: Object.freeze(tools) } : {}),
    ...(isRecord(raw.metadata) ? { metadata: Object.freeze({ ...raw.metadata }) } : {}),
  });
}

function normalizeModelDescriptor(
  raw: unknown,
  catalogMeta?: { readonly source?: string; readonly defaultModel?: string },
): HarnessModelDescriptor | null {
  if (!isRecord(raw)) return null;
  const id = readString(raw, 'id', 'model', 'deployment_ref', 'deploymentRef');
  const model = readString(raw, 'model', 'id', 'deployment_ref', 'deploymentRef');
  if (!id && !model) return null;
  const deploymentRef = readString(raw, 'deployment_ref', 'deploymentRef');
  const label = readString(raw, 'label', 'display_name', 'displayName', 'name');
  const displayName = readString(raw, 'display_name', 'displayName', 'label', 'name');
  const provider = readString(raw, 'provider', 'vendor');
  const providerName = readString(raw, 'provider_name', 'providerName');
  const billingClass = readString(raw, 'billing_class', 'billingClass');
  const status = readString(raw, 'status');
  const source = readString(raw, 'source') || catalogMeta?.source || '';
  const defaultModel = readString(raw, 'default_model', 'defaultModel') || catalogMeta?.defaultModel || '';
  const available = typeof raw.available === 'boolean' ? raw.available : undefined;
  const isDefault =
    typeof raw.is_default === 'boolean'
      ? raw.is_default
      : typeof raw.isDefault === 'boolean'
        ? raw.isDefault
        : undefined;
  const contextWindow =
    typeof raw.context_window === 'number'
      ? raw.context_window
      : typeof raw.contextWindow === 'number'
        ? raw.contextWindow
        : undefined;
  const maxOutputTokens =
    typeof raw.max_output_tokens === 'number'
      ? raw.max_output_tokens
      : typeof raw.maxOutputTokens === 'number'
        ? raw.maxOutputTokens
        : undefined;
  const supportsTools =
    typeof raw.supports_tools === 'boolean'
      ? raw.supports_tools
      : typeof raw.supportsTools === 'boolean'
        ? raw.supportsTools
        : undefined;
  const supportsVision =
    typeof raw.supports_vision === 'boolean'
      ? raw.supports_vision
      : typeof raw.supportsVision === 'boolean'
        ? raw.supportsVision
        : undefined;
  const supportsReasoning =
    typeof raw.supports_reasoning === 'boolean'
      ? raw.supports_reasoning
      : typeof raw.supportsReasoning === 'boolean'
        ? raw.supportsReasoning
        : undefined;
  const rawEfforts = Array.isArray(raw.reasoning_efforts)
    ? raw.reasoning_efforts
    : Array.isArray(raw.reasoningEfforts)
      ? raw.reasoningEfforts
      : undefined;
  const reasoningEfforts = rawEfforts
    ? rawEfforts.map((e) => String(e).trim()).filter(Boolean)
    : undefined;
  const defaultReasoningEffort = readString(raw, 'default_reasoning_effort', 'defaultReasoningEffort');
  const sortOrder =
    typeof raw.sort_order === 'number'
      ? raw.sort_order
      : typeof raw.sortOrder === 'number'
        ? raw.sortOrder
        : undefined;
  const capabilities = Array.isArray(raw.capabilities)
    ? raw.capabilities.map((c) => String(c)).filter(Boolean)
    : undefined;
  return Object.freeze({
    id: id || model,
    model: model || id,
    ...(source ? { source } : {}),
    ...(defaultModel ? { defaultModel } : {}),
    ...(deploymentRef ? { deploymentRef } : {}),
    ...(displayName ? { displayName } : {}),
    ...(label ? { label } : {}),
    ...(provider ? { provider } : {}),
    ...(providerName ? { providerName } : {}),
    ...(billingClass ? { billingClass } : {}),
    ...(status ? { status } : {}),
    ...(available !== undefined ? { available } : {}),
    ...(isDefault !== undefined ? { isDefault } : {}),
    ...(contextWindow !== undefined ? { contextWindow } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    ...(supportsTools !== undefined ? { supportsTools } : {}),
    ...(supportsVision !== undefined ? { supportsVision } : {}),
    ...(supportsReasoning !== undefined ? { supportsReasoning } : {}),
    ...(reasoningEfforts ? { reasoningEfforts: Object.freeze(reasoningEfforts) } : {}),
    ...(defaultReasoningEffort ? { defaultReasoningEffort } : {}),
    ...(sortOrder !== undefined ? { sortOrder } : {}),
    ...(capabilities ? { capabilities: Object.freeze(capabilities) } : {}),
    ...(isRecord(raw.metadata) ? { metadata: Object.freeze({ ...raw.metadata }) } : {}),
  });
}

function normalizeSessionSummary(raw: unknown): HarnessSessionSummary | null {
  if (!isRecord(raw)) return null;
  const sessionId = readString(raw, 'session_id', 'sessionId', 'id');
  if (!sessionId) return null;
  const appId = readString(raw, 'app_id', 'appId');
  const pageId = readString(raw, 'page_id', 'pageId');
  const title = readString(raw, 'title') || '新对话';
  const preview = readString(raw, 'preview', 'last_message', 'lastMessage', 'summary');
  const scopeLabel = readString(raw, 'scope_label', 'scopeLabel');
  const scopeKey = readString(raw, 'scope_key', 'scopeKey', 'app_scope_key', 'appScopeKey');
  const projectId = readString(raw, 'project_id', 'projectId', 'workspace_id', 'workspaceId');
  const projectName = readString(raw, 'project_name', 'projectName', 'workspace_name', 'workspaceName');
  const rawStatus = readString(raw, 'status').toLowerCase();
  const status: HarnessSessionStatus | undefined =
    rawStatus === 'running' ||
    rawStatus === 'awaiting' ||
    rawStatus === 'completed' ||
    rawStatus === 'error' ||
    rawStatus === 'idle' ||
    rawStatus === 'draft'
      ? rawStatus
      : undefined;
  const unread =
    typeof raw.unread === 'boolean'
      ? raw.unread
      : typeof raw.has_unread === 'boolean'
        ? raw.has_unread
        : typeof raw.hasUnread === 'boolean'
          ? raw.hasUnread
          : undefined;
  const archived = typeof raw.archived === 'boolean' ? raw.archived : undefined;
  const pinned = typeof raw.pinned === 'boolean' ? raw.pinned : undefined;
  const forkedFrom = readString(raw, 'forked_from', 'forkedFrom');
  const turnCount =
    typeof raw.turn_count === 'number'
      ? raw.turn_count
      : typeof raw.turnCount === 'number'
        ? raw.turnCount
        : 0;
  const messageCount =
    typeof raw.message_count === 'number'
      ? raw.message_count
      : typeof raw.messageCount === 'number'
        ? raw.messageCount
        : undefined;
  const updatedAt = readString(raw, 'updated_at', 'updatedAt') || null;
  const createdAt = readString(raw, 'created_at', 'createdAt') || null;
  const synced =
    typeof raw.synced === 'boolean'
      ? raw.synced
      : typeof raw.cloud_synced === 'boolean'
        ? raw.cloud_synced
        : typeof raw.cloudSynced === 'boolean'
          ? raw.cloudSynced
          : undefined;
  return Object.freeze({
    sessionId,
    ...(appId ? { appId } : {}),
    ...(pageId ? { pageId } : {}),
    title,
    ...(preview ? { preview } : {}),
    ...(scopeLabel ? { scopeLabel } : {}),
    ...(scopeKey ? { scopeKey } : {}),
    ...(projectId ? { projectId } : {}),
    ...(projectName ? { projectName } : {}),
    ...(status ? { status } : {}),
    ...(unread !== undefined ? { unread } : {}),
    ...(archived !== undefined ? { archived } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    ...(forkedFrom ? { forkedFrom } : {}),
    turnCount,
    ...(messageCount !== undefined ? { messageCount } : {}),
    updatedAt,
    ...(createdAt ? { createdAt } : {}),
    ...(synced !== undefined ? { synced } : {}),
  });
}

function normalizeSessionMessage(raw: unknown, idx: number): HarnessSessionMessage | null {
  if (!isRecord(raw)) return null;
  const roleRaw = readString(raw, 'role').toLowerCase();
  const role: 'user' | 'assistant' | 'system' =
    roleRaw === 'user' ? 'user' : roleRaw === 'system' ? 'system' : 'assistant';
  const content = readRawString(raw, 'content', 'text');
  const reasoningContent = readRawString(raw, 'reasoning_content', 'reasoningContent', 'reasoning');
  const id = readString(raw, 'id') || `msg-${idx}`;
  const createdAt = readString(raw, 'created_at', 'createdAt');
  const engine = readString(raw, 'engine');
  const model = readString(raw, 'model');
  const toolCalls = normalizeToolSummaries(raw.tool_calls ?? raw.toolCalls);
  const attachments = Array.isArray(raw.attachments)
    ? (raw.attachments.filter((item): item is ChatAttachment => isRecord(item)) as ChatAttachment[])
    : undefined;
  return Object.freeze({
    id,
    role,
    content,
    ...(reasoningContent ? { reasoningContent } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(engine ? { engine } : {}),
    ...(model ? { model } : {}),
    ...(toolCalls ? { toolCalls } : {}),
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
  });
}

/**
 * Create a browser-safe, zero-dependency client for FyraHarness Server Mode (`/api/dsh/v1/*`).
 * Supports standalone non-FyraBase deployments via `credentials`, `authHeaders`, `getAuthHeaders`,
 * and generic `scopeContext` (`scope_context`).
 */
export function createHarnessClient(options: HarnessClientOptions = {}): HarnessClient {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const baseHeaders = assertNoForbiddenCredentialHeaders(options.headers);
  const baseAuthHeaders = assertNoProviderApiKeyHeaders(options.authHeaders);
  const getAuthHeaders = options.getAuthHeaders;
  const defaultScopeContext = options.scopeContext;
  const credentials: RequestCredentials = options.credentials ?? 'include';

  const getFetch = (): typeof fetch => {
    const fn = options.fetchImpl ?? globalThis.fetch;
    if (typeof fn !== 'function') {
      throw new HarnessClientError(
        'missing_fetch',
        'No fetch implementation available in this runtime environment.',
      );
    }
    return fn;
  };

  const resolveHeaders = async (
    extra?: Readonly<Record<string, string>>,
    defaults: Record<string, string> = {},
  ): Promise<Record<string, string>> => {
    const checkedExtra = assertNoForbiddenCredentialHeaders(extra);
    const dynamicAuthRaw = typeof getAuthHeaders === 'function' ? await getAuthHeaders() : undefined;
    const checkedDynamicAuth = assertNoProviderApiKeyHeaders(dynamicAuthRaw);
    const merged: Record<string, string> = {
      ...defaults,
      ...baseAuthHeaders,
      ...checkedDynamicAuth,
      ...baseHeaders,
      ...checkedExtra,
    };
    assertNoProviderApiKeyHeaders(merged);
    return merged;
  };

  return Object.freeze({
    baseUrl,

    async listPresets(
      appId?: string,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessPreset[]> {
      const fetchFn = getFetch();
      const headers = await resolveHeaders(requestOptions.headers, { Accept: 'application/json' });
      const query = appId ? `?app_id=${encodeURIComponent(appId.trim())}` : '';
      const response = await fetchFn(`${baseUrl}/presets${query}`, {
        method: 'GET',
        credentials,
        signal: requestOptions.signal,
        headers,
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `listPresets failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json();
      const rawList = Array.isArray(payload)
        ? payload
        : isRecord(payload)
          ? Array.isArray(payload.presets)
            ? payload.presets
            : Array.isArray(payload.items)
              ? payload.items
              : Array.isArray(payload.data)
                ? payload.data
                : []
          : [];
      return rawList
        .map(normalizePreset)
        .filter((item): item is HarnessPreset => item !== null);
    },

    async listModels(
      workspaceIdOrOptions:
        | string
        | (HarnessRequestOptions & { readonly workspaceId?: string }) = {},
      optionsArg?: HarnessRequestOptions,
    ): Promise<HarnessModelDescriptor[]> {
      const workspaceId =
        typeof workspaceIdOrOptions === 'string'
          ? workspaceIdOrOptions.trim()
          : (workspaceIdOrOptions.workspaceId?.trim() ?? '');
      const requestOptions: HarnessRequestOptions =
        typeof workspaceIdOrOptions === 'string' ? (optionsArg ?? {}) : workspaceIdOrOptions;
      const fetchFn = getFetch();
      const headers = await resolveHeaders(requestOptions.headers, { Accept: 'application/json' });
      const qs = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : '';
      const response = await fetchFn(`${baseUrl}/models${qs}`, {
        method: 'GET',
        credentials,
        signal: requestOptions.signal,
        headers,
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `listModels failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json();
      const catalogMeta = isRecord(payload)
        ? {
            source: readString(payload, 'source') || undefined,
            defaultModel: readString(payload, 'default_model', 'defaultModel') || undefined,
          }
        : undefined;
      const rawList = Array.isArray(payload)
        ? payload
        : isRecord(payload)
          ? Array.isArray(payload.models)
            ? payload.models
            : Array.isArray(payload.items)
              ? payload.items
              : Array.isArray(payload.data)
                ? payload.data
                : []
          : [];
      return rawList
        .map((item) => normalizeModelDescriptor(item, catalogMeta))
        .filter((item): item is HarnessModelDescriptor => item !== null);
    },

    async listSessions(
      filter: HarnessSessionListFilter = {},
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessSessionSummary[]> {
      const fetchFn = getFetch();
      const headers = await resolveHeaders(requestOptions.headers, { Accept: 'application/json' });
      const params = new URLSearchParams();
      if (filter.appId) params.set('app_id', filter.appId.trim());
      if (filter.pageId) params.set('page_id', filter.pageId.trim());
      if (filter.workspaceId) params.set('workspace_id', filter.workspaceId.trim());
      if (filter.includeArchived !== undefined) {
        params.set('include_archived', filter.includeArchived ? 'true' : 'false');
      }
      if (filter.archived !== undefined) {
        params.set('archived', filter.archived ? 'true' : 'false');
      }
      if (typeof filter.limit === 'number' && Number.isFinite(filter.limit)) {
        params.set('limit', String(Math.max(1, Math.floor(filter.limit))));
      }
      if (filter.cursor) params.set('cursor', filter.cursor.trim());
      const qs = params.toString();
      const response = await fetchFn(`${baseUrl}/sessions${qs ? `?${qs}` : ''}`, {
        method: 'GET',
        credentials,
        signal: requestOptions.signal,
        headers,
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `listSessions failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json();
      const rawList = Array.isArray(payload)
        ? payload
        : isRecord(payload)
          ? Array.isArray(payload.sessions)
            ? payload.sessions
            : Array.isArray(payload.items)
              ? payload.items
              : Array.isArray(payload.data)
                ? payload.data
                : []
          : [];
      return rawList
        .map(normalizeSessionSummary)
        .filter((item): item is HarnessSessionSummary => item !== null);
    },

    async getSession(
      id: string,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessSessionDetail> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(id, 'sessionId');
      const headers = await resolveHeaders(requestOptions.headers, { Accept: 'application/json' });
      const response = await fetchFn(`${baseUrl}/sessions/${encodeURIComponent(sid)}`, {
        method: 'GET',
        credentials,
        signal: requestOptions.signal,
        headers,
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `getSession failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json();
      const rec =
        isRecord(payload) && isRecord(payload.session)
          ? payload.session
          : isRecord(payload)
            ? payload
            : {};
      const summary = normalizeSessionSummary({ ...rec, session_id: rec.session_id ?? sid }) ?? {
        sessionId: sid,
        title: '新对话',
        turnCount: 0,
        updatedAt: null,
      };
      const messages = Array.isArray(rec.messages)
        ? rec.messages
            .map((m, i) => normalizeSessionMessage(m, i))
            .filter((m): m is HarnessSessionMessage => m !== null)
        : [];
      const memorySummaryZh = readString(rec, 'memory_summary_zh', 'memorySummaryZh');
      return Object.freeze({
        ...summary,
        messages,
        ...(memorySummaryZh ? { memorySummaryZh } : {}),
      });
    },

    async patchSession(
      id: string,
      patch: HarnessSessionPatch,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessSessionPatchResult> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(id, 'sessionId');
      const body: Record<string, unknown> = {};
      if (patch.title !== undefined) body.title = patch.title;
      if (patch.archived !== undefined) body.archived = patch.archived;
      if (patch.pinned !== undefined) body.pinned = patch.pinned;
      if (patch.workspaceId !== undefined) body.workspace_id = patch.workspaceId;
      if (patch.workspaceName !== undefined) body.workspace_name = patch.workspaceName;
      if (patch.scopeKey !== undefined) body.scope_key = patch.scopeKey;
      if (Object.keys(body).length === 0) {
        throw new HarnessClientError(
          'invalid_request_payload',
          'patchSession requires at least one of title, archived, pinned, workspaceId, workspaceName, or scopeKey.',
        );
      }
      const headers = await resolveHeaders(requestOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      });
      const response = await fetchFn(`${baseUrl}/sessions/${encodeURIComponent(sid)}`, {
        method: 'PATCH',
        credentials,
        signal: requestOptions.signal,
        headers,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `patchSession failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json().catch(() => ({}));
      const rec = isRecord(payload) ? payload : {};
      const summary = normalizeSessionSummary(rec.summary ?? rec.session);
      const title =
        readString(rec, 'title') || (typeof patch.title === 'string' ? patch.title : undefined);
      const archived =
        typeof rec.archived === 'boolean'
          ? rec.archived
          : typeof patch.archived === 'boolean'
            ? patch.archived
            : undefined;
      const pinned =
        typeof rec.pinned === 'boolean'
          ? rec.pinned
          : typeof patch.pinned === 'boolean'
            ? patch.pinned
            : undefined;
      const workspaceId =
        readString(rec, 'workspace_id', 'workspaceId') ||
        (typeof patch.workspaceId === 'string' ? patch.workspaceId : undefined);
      const workspaceName =
        readString(rec, 'workspace_name', 'workspaceName') ||
        (typeof patch.workspaceName === 'string' ? patch.workspaceName : undefined);
      const scopeKey =
        readString(rec, 'scope_key', 'scopeKey') ||
        (typeof patch.scopeKey === 'string' ? patch.scopeKey : undefined);
      return Object.freeze({
        ok: rec.ok !== false,
        sessionId: readString(rec, 'session_id', 'sessionId') || sid,
        ...(title !== undefined ? { title } : {}),
        ...(archived !== undefined ? { archived } : {}),
        ...(pinned !== undefined ? { pinned } : {}),
        ...(workspaceId !== undefined ? { workspaceId } : {}),
        ...(workspaceName !== undefined ? { workspaceName } : {}),
        ...(scopeKey !== undefined ? { scopeKey } : {}),
        ...(summary ? { session: summary } : {}),
      });
    },

    async archiveSession(
      id: string,
      archived = true,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessSessionPatchResult> {
      return await this.patchSession(id, { archived }, requestOptions);
    },

    async forkSession(
      id: string,
      forkOptions: HarnessForkSessionOptions = {},
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessForkSessionResult> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(id, 'sessionId');
      const headers = await resolveHeaders(requestOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(forkOptions.appId?.trim() ? { 'X-Fyra-App-Id': forkOptions.appId.trim() } : {}),
      });
      const body: Record<string, unknown> = {
        ...(forkOptions.newSessionId?.trim()
          ? { new_session_id: forkOptions.newSessionId.trim() }
          : {}),
        ...(forkOptions.title?.trim() ? { title: forkOptions.title.trim() } : {}),
        ...(typeof forkOptions.upToMessageCount === 'number' &&
        Number.isInteger(forkOptions.upToMessageCount) &&
        forkOptions.upToMessageCount > 0
          ? { up_to_message_count: forkOptions.upToMessageCount }
          : {}),
        ...(forkOptions.workspaceId?.trim()
          ? { workspace_id: forkOptions.workspaceId.trim() }
          : {}),
        ...(forkOptions.workspaceName?.trim()
          ? { workspace_name: forkOptions.workspaceName.trim() }
          : {}),
        ...(forkOptions.scopeKey?.trim() ? { scope_key: forkOptions.scopeKey.trim() } : {}),
        ...(forkOptions.upToMessageId?.trim()
          ? { up_to_message_id: forkOptions.upToMessageId.trim() }
          : {}),
        ...(typeof forkOptions.copyMemorySummary === 'boolean'
          ? { copy_memory_summary: forkOptions.copyMemorySummary }
          : {}),
        ...(forkOptions.appId?.trim() ? { app_id: forkOptions.appId.trim() } : {}),
      };
      const response = await fetchFn(`${baseUrl}/sessions/${encodeURIComponent(sid)}/fork`, {
        method: 'POST',
        credentials,
        signal: requestOptions.signal,
        headers,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `forkSession failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json().catch(() => ({}));
      const rec = isRecord(payload) ? payload : {};
      const sessionId = readString(rec, 'session_id', 'sessionId');
      const sourceSessionId =
        readString(rec, 'source_session_id', 'sourceSessionId', 'forked_from', 'forkedFrom') || sid;
      const forkedFrom =
        readString(rec, 'forked_from', 'forkedFrom', 'source_session_id', 'sourceSessionId') || sid;
      const title = readString(rec, 'title');
      const forkedMessageCount =
        typeof rec.forked_message_count === 'number'
          ? rec.forked_message_count
          : typeof rec.forkedMessageCount === 'number'
            ? rec.forkedMessageCount
            : typeof rec.copied_messages === 'number'
              ? rec.copied_messages
              : typeof rec.copiedMessages === 'number'
                ? rec.copiedMessages
                : undefined;
      const summary = normalizeSessionSummary(rec.summary ?? rec.session);
      const workspaceId =
        readString(rec, 'workspace_id', 'workspaceId') || summary?.projectId || '';
      const workspaceName =
        readString(rec, 'workspace_name', 'workspaceName') || summary?.projectName || '';
      const scopeKey = readString(rec, 'scope_key', 'scopeKey') || summary?.scopeKey || '';
      return Object.freeze({
        ok: rec.ok !== false,
        sourceSessionId,
        sessionId,
        forkedFrom,
        ...(title ? { title } : {}),
        ...(forkedMessageCount !== undefined
          ? { forkedMessageCount, copiedMessages: forkedMessageCount }
          : {}),
        ...(workspaceId ? { workspaceId } : {}),
        ...(workspaceName ? { workspaceName } : {}),
        ...(scopeKey ? { scopeKey } : {}),
        ...(summary ? { session: summary } : {}),
      });
    },

    async deleteSession(
      id: string,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<{ readonly ok: boolean; readonly sessionId: string; readonly cleared: boolean }> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(id, 'sessionId');
      const headers = await resolveHeaders(requestOptions.headers, { Accept: 'application/json' });
      const response = await fetchFn(`${baseUrl}/sessions/${encodeURIComponent(sid)}`, {
        method: 'DELETE',
        credentials,
        signal: requestOptions.signal,
        headers,
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `deleteSession failed: ${msg}`, response.status);
      }
      return Object.freeze({ ok: true, sessionId: sid, cleared: true });
    },

    async *streamChat(
      request: HarnessChatRequest,
      streamOptions: HarnessStreamOptions = {},
    ): AsyncGenerator<HarnessSseEvent> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(request.sessionId, 'sessionId');
      const prompt = String(request.prompt ?? '').trim();
      const hasAttachments = Array.isArray(request.attachments) && request.attachments.length > 0;
      if (!prompt && !hasAttachments) {
        throw new HarnessClientError(
          'invalid_request_payload',
          'Prompt or at least one attachment is required.',
        );
      }

      const headers = await resolveHeaders(streamOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      });
      const mergedScope =
        request.scopeContext === null
          ? undefined
          : mergePlainRecords(defaultScopeContext, request.scopeContext);
      const wireClientTools = serializeClientToolsOrThrow(request.clientTools);
      const wireClientToolPolicy = serializeClientToolPolicyOrThrow(request.clientToolPolicy);
      const wireReferencedSessions = serializeReferencedSessionIdsOrThrow(request.referencedSessionIds);
      const wireExecutionMode = validateExecutionModeOrThrow(request.executionMode);

      const body: Record<string, unknown> = {
        prompt,
        stream: true,
        ...(request.appId ? { app_id: request.appId } : {}),
        ...(request.agentPresetId ? { agent_preset_id: request.agentPresetId } : {}),
        ...(request.model?.trim() ? { model: request.model.trim() } : {}),
        ...(request.deploymentRef?.trim()
          ? {
              deployment_ref: request.deploymentRef.trim(),
              deploymentRef: request.deploymentRef.trim(),
            }
          : {}),
        ...(request.reasoningEffort?.trim()
          ? { reasoning_effort: request.reasoningEffort.trim() }
          : {}),
        ...(request.pageId ? { page_id: request.pageId } : {}),
        ...(request.selectedNodeId ? { selected_node_id: request.selectedNodeId } : {}),
        ...(hasAttachments ? { attachments: request.attachments } : {}),
        ...(request.activeAppContext ? { active_app_context: request.activeAppContext } : {}),
        ...(mergedScope ? { scope_context: mergedScope } : {}),
        ...(request.workspaceContext ? { workspace_context: request.workspaceContext } : {}),
        ...(wireClientTools ? { client_tools: wireClientTools } : {}),
        ...(wireClientToolPolicy ? { client_tool_policy: wireClientToolPolicy } : {}),
        ...(wireReferencedSessions ? { referenced_session_ids: wireReferencedSessions } : {}),
        ...(wireExecutionMode ? { execution_mode: wireExecutionMode } : {}),
        ...(typeof request.agentTeamEnabled === 'boolean'
          ? { agent_team_enabled: request.agentTeamEnabled }
          : {}),
        ...(request.metadata ? { metadata: request.metadata } : {}),
      };

      const response = await fetchFn(`${baseUrl}/sessions/${encodeURIComponent(sid)}/chat`, {
        method: 'POST',
        credentials,
        signal: streamOptions.signal,
        headers,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `streamChat failed: ${msg}`, response.status);
      }

      const contentType = String(response.headers?.get?.('content-type') ?? '').toLowerCase();
      if (contentType.includes('application/json')) {
        const payload: unknown = await response.json();
        if (isRecord(payload)) {
          const reply = readRawString(payload, 'reply_zh', 'reply', 'content', 'text');
          if (reply) {
            yield Object.freeze({ type: 'delta' as const, delta: reply, confirmed: false as const });
          }
          const toolCalls = normalizeToolSummaries(payload.tool_calls ?? payload.toolCalls);
          const actions = normalizeActions(payload.suggested_actions ?? payload.actions);
          yield Object.freeze({
            type: 'run.completed' as const,
            sessionId: sid,
            ...(reply ? { reply } : {}),
            ...(readString(payload, 'engine') ? { engine: readString(payload, 'engine') } : {}),
            ...(readString(payload, 'model') ? { model: readString(payload, 'model') } : {}),
            ...(toolCalls ? { toolCalls } : {}),
            ...(actions ? { actions } : {}),
            confirmed: true as const,
          });
          return;
        }
      }

      if (!response.body) {
        throw new HarnessClientError(
          'stream_truncated_eof',
          'Harness SSE response did not include a readable body stream.',
        );
      }

      yield* parseHarnessSseStream(response.body, streamOptions);
    },

    chatStream(
      request: HarnessChatRequest,
      streamOptions: HarnessStreamOptions = {},
    ): AsyncGenerator<HarnessSseEvent> {
      return this.streamChat(request, streamOptions);
    },

    async *streamRun(
      request: HarnessRunRequest,
      streamOptions: HarnessStreamOptions = {},
    ): AsyncGenerator<HarnessSseEvent> {
      const fetchFn = getFetch();
      const sid = assertSafeIdentifier(request.sessionId, 'sessionId');
      const prompt = String(request.prompt ?? '').trim();
      const hasAttachments = Array.isArray(request.attachments) && request.attachments.length > 0;
      if (!prompt && !hasAttachments) {
        throw new HarnessClientError(
          'invalid_request_payload',
          'Prompt or at least one attachment is required.',
        );
      }

      const headers = await resolveHeaders(streamOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      });
      const mergedScope =
        request.scopeContext === null
          ? undefined
          : mergePlainRecords(defaultScopeContext, request.scopeContext);
      const wireClientTools = serializeClientToolsOrThrow(request.clientTools);
      const wireClientToolPolicy = serializeClientToolPolicyOrThrow(request.clientToolPolicy);
      const wireReferencedSessions = serializeReferencedSessionIdsOrThrow(request.referencedSessionIds);
      const wireExecutionMode = validateExecutionModeOrThrow(request.executionMode);

      const body: Record<string, unknown> = {
        session_id: sid,
        prompt,
        ...(request.appId ? { app_id: request.appId } : {}),
        ...(request.agentPresetId ? { agent_preset_id: request.agentPresetId } : {}),
        ...(request.model?.trim() ? { model: request.model.trim() } : {}),
        ...(request.deploymentRef?.trim()
          ? {
              deployment_ref: request.deploymentRef.trim(),
              deploymentRef: request.deploymentRef.trim(),
            }
          : {}),
        ...(request.reasoningEffort?.trim()
          ? { reasoning_effort: request.reasoningEffort.trim() }
          : {}),
        ...(request.pageId ? { page_id: request.pageId } : {}),
        ...(typeof request.baseRevision === 'number' ? { base_revision: request.baseRevision } : {}),
        ...(request.selectedNodeId ? { selected_node_id: request.selectedNodeId } : {}),
        ...(request.mode ? { mode: request.mode } : {}),
        ...(hasAttachments ? { attachments: request.attachments } : {}),
        ...(request.activeAppContext ? { active_app_context: request.activeAppContext } : {}),
        ...(mergedScope ? { scope_context: mergedScope } : {}),
        ...(request.workspaceContext ? { workspace_context: request.workspaceContext } : {}),
        ...(wireClientTools ? { client_tools: wireClientTools } : {}),
        ...(wireClientToolPolicy ? { client_tool_policy: wireClientToolPolicy } : {}),
        ...(wireReferencedSessions ? { referenced_session_ids: wireReferencedSessions } : {}),
        ...(wireExecutionMode ? { execution_mode: wireExecutionMode } : {}),
        ...(typeof request.agentTeamEnabled === 'boolean'
          ? { agent_team_enabled: request.agentTeamEnabled }
          : {}),
        ...(request.metadata ? { metadata: request.metadata } : {}),
      };

      const response = await fetchFn(`${baseUrl}/runs`, {
        method: 'POST',
        credentials,
        signal: streamOptions.signal,
        headers,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `streamRun failed: ${msg}`, response.status);
      }

      if (!response.body) {
        throw new HarnessClientError(
          'stream_truncated_eof',
          'Harness run response did not include a readable SSE stream.',
        );
      }

      yield* parseHarnessSseStream(response.body, streamOptions);
    },

    async *submitToolOutputs(
      request: HarnessSubmitToolOutputsRequest,
      streamOptions: HarnessStreamOptions = {},
    ): AsyncGenerator<HarnessSseEvent> {
      const fetchFn = getFetch();
      const validated = validateAndSerializeSubmitOutputs(request);
      const headers = await resolveHeaders(streamOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'Idempotency-Key': validated.idempotencyKey,
        ...(request.appId ? { 'X-Fyra-App-Id': request.appId } : {}),
      });

      const response = await fetchFn(
        `${baseUrl}/runs/${encodeURIComponent(validated.runId)}/tool-outputs`,
        {
          method: 'POST',
          credentials,
          signal: streamOptions.signal,
          headers,
          body: JSON.stringify({
            session_id: validated.sessionId,
            round: validated.round,
            outputs: validated.outputs,
          }),
        },
      );

      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError(
          'http_error',
          `submitToolOutputs failed: ${msg}`,
          response.status,
        );
      }

      if (!response.body) {
        throw new HarnessClientError(
          'stream_truncated_eof',
          'Harness tool-outputs response did not include a readable SSE stream.',
        );
      }

      yield* parseHarnessSseStream(response.body, streamOptions);
    },

    async respondToApproval(
      runId: string,
      approvalId: string,
      input: HarnessApprovalDecisionInput,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessApprovalDecisionResult> {
      const fetchFn = getFetch();
      const safeRunId = assertSafeIdentifier(runId, 'runId');
      const safeApprovalId = assertSafeIdentifier(approvalId, 'approvalId');
      const headers = await resolveHeaders(requestOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      });
      const outcome = validateApprovalOutcomeOrThrow(input.outcome);
      const body: Record<string, unknown> = {
        outcome,
        ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
        ...(input.sessionId?.trim() ? { session_id: input.sessionId.trim() } : {}),
      };
      const response = await fetchFn(
        `${baseUrl}/runs/${encodeURIComponent(safeRunId)}/approvals/${encodeURIComponent(safeApprovalId)}`,
        {
          method: 'POST',
          credentials,
          signal: requestOptions.signal,
          headers,
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `respondToApproval failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json().catch(() => ({}));
      const rec = isRecord(payload) ? payload : {};
      const status = readString(rec, 'status');
      return Object.freeze({
        ok: rec.ok !== false,
        runId: readString(rec, 'run_id', 'runId') || safeRunId,
        approvalId: readString(rec, 'approval_id', 'approvalId') || safeApprovalId,
        outcome: readString(rec, 'outcome') || input.outcome,
        ...(status ? { status } : {}),
      });
    },

    async respondToQuestion(
      runId: string,
      requestId: string,
      input: HarnessQuestionResponseInput,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<HarnessQuestionResponseResult> {
      const fetchFn = getFetch();
      const safeRunId = assertSafeIdentifier(runId, 'runId');
      const safeRequestId = assertSafeIdentifier(requestId, 'requestId');
      const headers = await resolveHeaders(requestOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      });
      const body: Record<string, unknown> = {
        ...(input.answers !== undefined ? { answers: input.answers } : {}),
        ...(typeof input.cancelled === 'boolean' ? { cancelled: input.cancelled } : {}),
        ...(input.sessionId?.trim() ? { session_id: input.sessionId.trim() } : {}),
      };
      const response = await fetchFn(
        `${baseUrl}/runs/${encodeURIComponent(safeRunId)}/questions/${encodeURIComponent(safeRequestId)}`,
        {
          method: 'POST',
          credentials,
          signal: requestOptions.signal,
          headers,
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `respondToQuestion failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json().catch(() => ({}));
      const rec = isRecord(payload) ? payload : {};
      const status = readString(rec, 'status');
      return Object.freeze({
        ok: rec.ok !== false,
        runId: readString(rec, 'run_id', 'runId') || safeRunId,
        requestId: readString(rec, 'request_id', 'requestId') || safeRequestId,
        ...(status ? { status } : {}),
      });
    },

    async cancelRun(
      runId: string,
      reason?: string,
      requestOptions: HarnessRequestOptions = {},
    ): Promise<{ readonly ok: boolean; readonly runId: string; readonly status?: string }> {
      const fetchFn = getFetch();
      const safeRunId = assertSafeIdentifier(runId, 'runId');
      const headers = await resolveHeaders(requestOptions.headers, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      });
      const response = await fetchFn(`${baseUrl}/runs/${encodeURIComponent(safeRunId)}/cancel`, {
        method: 'POST',
        credentials,
        signal: requestOptions.signal,
        headers,
        body: JSON.stringify({
          run_id: safeRunId,
          ...(reason ? { reason } : {}),
        }),
      });
      if (!response.ok) {
        const msg = await parseErrorMessage(response);
        throw new HarnessClientError('http_error', `cancelRun failed: ${msg}`, response.status);
      }
      const payload: unknown = await response.json().catch(() => null);
      const status = isRecord(payload) ? readString(payload, 'status') : '';
      return Object.freeze({
        ok: true,
        runId: safeRunId,
        ...(status ? { status } : {}),
      });
    },
  });
}
