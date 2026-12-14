/** Fetch credential mode used for BFF or standalone requests. */
export type HarnessCredentialsMode = 'include' | 'same-origin' | 'omit'

/** Minimal isomorphic fetch signature accepted by the client. */
export type HarnessFetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** Read-only context describing the active embedded or web business application. */
export interface ActiveAppContext {
  readonly appId?: string
  readonly app_id?: string
  readonly title?: string
  readonly category?: string
  readonly routePath?: string
  readonly route_path?: string
  readonly aiPresetId?: string
  readonly ai_preset_id?: string
}

/** Optional callback supplying the active application context on each turn. */
export type HarnessContextProvider = () =>
  ActiveAppContext | null | undefined | Promise<ActiveAppContext | null | undefined>

/** Generic business scope context (for non-FyraBase domains like ERP/tickets/projects). */
export type HarnessScopeContext = Readonly<Record<string, unknown>>

/** Optional callback supplying dynamic business `scope_context` on each turn. */
export type HarnessScopeContextProvider = () =>
  HarnessScopeContext | null | undefined | Promise<HarnessScopeContext | null | undefined>

/** Optional callback returning host-application BFF/JWT auth headers per request. */
export type HarnessAuthHeadersProvider = () =>
  | Readonly<Record<string, string>>
  | null
  | undefined
  | Promise<Readonly<Record<string, string>> | null | undefined>

/** Supported reasoning effort levels for reasoning-capable models (FyraAIx v0.3 / Server Mode). */
export type HarnessReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'ultra'

/** Configuration options for creating a FyraHarness Web SDK client. */
export interface HarnessWebClientOptions {
  readonly baseUrl?: string
  readonly appId?: string
  readonly agentPresetId?: string
  readonly tenantId?: string
  readonly userId?: string
  readonly credentials?: HarnessCredentialsMode
  readonly headers?: Readonly<Record<string, string>>
  /** Host-app BFF/JWT auth headers for standalone deployments (raw provider API keys are still blocked). */
  readonly authHeaders?: Readonly<Record<string, string>>
  /** Async/sync provider for per-request host-app BFF/JWT auth headers (raw provider API keys are still blocked). */
  readonly getAuthHeaders?: HarnessAuthHeadersProvider
  /** Generic business domain context forwarded as `scope_context` on chat/run payloads. */
  readonly scopeContext?: HarnessScopeContext | null
  /** Optional dynamic provider for `scope_context`. */
  readonly scopeContextProvider?: HarnessScopeContextProvider
  /** Workspace context forwarded as `workspace_context` on chat/run payloads. */
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null
  /** Optional default model name forwarded on chat/run payloads when not overridden per call. */
  readonly model?: string
  /** Optional default FyraBase governed deployment reference forwarded on chat/run payloads. */
  readonly deploymentRef?: string
  /** Optional default reasoning effort forwarded as `reasoning_effort` on chat/run payloads. */
  readonly reasoningEffort?: HarnessReasoningEffort
  readonly fetchImpl?: HarnessFetchLike
  readonly contextProvider?: HarnessContextProvider
}

/** Trusted-BFF HMAC signature canonical version. */
export type TrustedBffSignatureVersion = 'v1' | 'v2'

/** Input parameters for signing `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 headers. */
export interface SignTrustedBffHeadersInput {
  readonly secret: string
  readonly actor: string
  readonly tenant?: string
  readonly method: string
  readonly pathname: string
  readonly timestamp?: number | string
  /** Optional key ID sent as `X-Fyra-Key-Id` for zero-downtime key rotation. */
  readonly keyId?: string
  /** Optional signature canonical version (`'v1'` default; `'v2'` binds sorted comma-joined roles). */
  readonly signatureVersion?: TrustedBffSignatureVersion
  /** Optional host-verified roles bound into HMAC when `signatureVersion: 'v2'` and sent as `X-Fyra-Roles`. */
  readonly roles?: readonly string[] | string
}

/** Normalized canonical payload components for Trusted-BFF HMAC-SHA256 signing. */
export interface TrustedBffCanonicalPayload {
  readonly canonical: string
  readonly actor: string
  readonly tenant: string
  readonly method: string
  readonly pathname: string
  readonly timestamp: string
  readonly signatureVersion: TrustedBffSignatureVersion
  readonly normalizedRoles?: string
  readonly keyId?: string
}

/** Signed HTTP headers attached by a host BFF when proxying to FyraHarness Server Mode (`HARNESS_AUTH_MODE=trusted-bff`). */
export interface TrustedBffHeaders {
  readonly 'X-Fyra-Actor': string
  readonly 'X-Fyra-Tenant': string
  readonly 'X-Fyra-Timestamp': string
  readonly 'X-Fyra-Signature': string
  readonly 'X-Fyra-Key-Id'?: string
  readonly 'X-Fyra-Signature-Version'?: TrustedBffSignatureVersion
  readonly 'X-Fyra-Roles'?: string
}

/** Sanitized multimodal attachment metadata sent with a chat or run turn. */
export interface HarnessAttachment {
  readonly id?: string
  readonly name: string
  readonly mimeType?: string
  readonly mime_type?: string
  readonly sizeBytes?: number
  readonly size_bytes?: number
  readonly kind?: 'image' | 'text' | 'file'
  readonly textExcerpt?: string
  readonly text_excerpt?: string
  readonly dataUrl?: string
  readonly data_url?: string
  readonly hasImagePreview?: boolean
  readonly has_image_preview?: boolean
}

/** Validation verdict returned by `validateAttachment`. */
export type AttachmentValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string }

/** Storage telemetry included in Server Mode `/healthz` responses. */
export interface HarnessStorageTelemetry {
  readonly storage: string
  readonly session_count: number
  readonly review_lens_count: number
  readonly wal_mode: boolean
}

/** Health response returned by `GET /api/dsh/v1/healthz`. */
export interface HarnessHealthResponse {
  readonly status: string
  readonly service: string
  readonly protocol: string
  readonly mode: string
  readonly dsh_base_version: string
  readonly session_store: string
  readonly storage_telemetry?: HarnessStorageTelemetry
  readonly review_lenses_supported?: boolean
  readonly multi_turn_memory?: boolean
  readonly multimodal_attachments?: boolean
  readonly catalog_apps?: number
  readonly presets_count?: number
  readonly tools_count?: number
  readonly multi_app_routing?: boolean
  readonly compiler?: string
  readonly governed_service?: string
  readonly active_app_context_supported?: boolean
  /** Capability flag advertising HANDOFF-004 client_tool.required + /runs/:runId/tool-outputs support. */
  readonly client_tool_delegation_supported?: boolean
}

/** Read-only application catalog descriptor returned by `GET /api/dsh/v1/applications`. */
export interface HarnessApplicationDescriptor {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly availability: string
  readonly reason: string
  readonly intendedModes: readonly string[]
  readonly category?: string
  readonly hostMode?: string
  readonly capabilities?: readonly string[]
  readonly aiPresetId?: string
  readonly webOriginHint?: string
}

/** Governed agent preset returned by `GET /api/dsh/v1/presets`. */
export interface HarnessPreset {
  readonly id: string
  readonly appId: string
  readonly title: string
  readonly description: string
  readonly suggestedPrompts: readonly string[]
  readonly allowedToolIds: readonly string[]
  readonly readonlyOnly: true
}

/** Governance mode for a built-in or dynamically registered business/MCP tool. */
export type HarnessToolMode = 'read_only' | 'governed_proposal'

/** Tool registry persistence scope supported by Server Mode. */
export type HarnessToolScope = 'tenant' | 'global'

/** Tool descriptor returned by `GET /api/dsh/v1/tools`. */
export interface HarnessToolDescriptor {
  readonly id: string
  readonly appId: string
  readonly name: string
  readonly description: string
  readonly mode: HarnessToolMode
  readonly canApply: false
  readonly builtin?: boolean
  readonly mcpEndpoint?: string
  readonly endpoint_url?: string
  readonly inputSchema?: Readonly<Record<string, unknown>>
  readonly registeredAt?: string
}

/** Input payload for `POST /api/dsh/v1/tools/register`. */
export interface HarnessRegisterToolInput {
  readonly id: string
  readonly appId?: string
  readonly name: string
  readonly description: string
  readonly mode: HarnessToolMode
  readonly scope?: HarnessToolScope | string
  readonly mcpEndpoint?: string
  readonly inputSchema?: Readonly<Record<string, unknown>>
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Response returned by `POST /api/dsh/v1/tools/register`. */
export interface HarnessRegisterToolResponse {
  readonly ok: boolean
  readonly tool: HarnessToolDescriptor
}

/** Optional parameters for `DELETE /api/dsh/v1/tools/:id`. */
export interface HarnessDeleteToolOptions extends HarnessRequestOptions {
  readonly scope?: HarnessToolScope | string
}

/** Response returned by `DELETE /api/dsh/v1/tools/:id`. */
export interface HarnessDeleteToolResponse {
  readonly ok: boolean
  readonly id: string
  readonly deleted: boolean
}

/** Input payload for `POST /api/dsh/v1/tools/discover-mcp`. */
export interface HarnessDiscoverMcpToolsInput {
  readonly appId?: string
  readonly mcpEndpoint: string
  readonly scope?: HarnessToolScope | string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Response returned by `POST /api/dsh/v1/tools/discover-mcp`. */
export interface HarnessDiscoverMcpToolsResponse {
  readonly ok: boolean
  readonly appId?: string
  readonly mcpEndpoint?: string
  readonly discoveredCount?: number
  readonly registeredCount?: number
  readonly tools: readonly HarnessToolDescriptor[]
  readonly skipped?: readonly Readonly<Record<string, unknown>>[]
}

/** Model / deployment descriptor returned by `GET /api/dsh/v1/models` (FyraAIx v0.3 compatible). */
export interface HarnessModelDescriptor {
  readonly id: string
  readonly model?: string
  readonly source?: string
  readonly default_model?: string
  readonly defaultModel?: string
  readonly deploymentRef?: string
  readonly deployment_ref?: string
  readonly displayName?: string
  readonly display_name?: string
  readonly label?: string
  readonly provider?: string
  readonly provider_name?: string
  readonly providerName?: string
  readonly billingClass?: string
  readonly billing_class?: string
  readonly status?: string
  readonly available?: boolean
  readonly isDefault?: boolean
  readonly is_default?: boolean
  readonly context_window?: number
  readonly contextWindow?: number
  readonly max_output_tokens?: number
  readonly maxOutputTokens?: number
  readonly supports_tools?: boolean
  readonly supportsTools?: boolean
  readonly supports_vision?: boolean
  readonly supportsVision?: boolean
  readonly supports_reasoning?: boolean
  readonly supportsReasoning?: boolean
  readonly reasoning_efforts?: readonly string[]
  readonly reasoningEfforts?: readonly string[]
  readonly default_reasoning_effort?: string
  readonly defaultReasoningEffort?: string
  readonly sort_order?: number
  readonly sortOrder?: number
  readonly capabilities?: readonly string[]
  readonly metadata?: Readonly<Record<string, unknown>>
}

/** Optional parameters for `listModels`. */
export interface HarnessListModelsOptions extends HarnessRequestOptions {
  readonly workspaceId?: string
}

/** Optional filter parameters for listing persisted sessions. */
export interface HarnessSessionFilter {
  readonly appId?: string
  readonly pageId?: string
  readonly workspaceId?: string
  readonly workspace_id?: string
  readonly includeArchived?: boolean
  readonly archived?: boolean
}

/** Persisted session summary returned by `GET /api/dsh/v1/sessions`. */
export interface HarnessSessionSummary {
  readonly session_id: string
  readonly page_id: string
  readonly app_id?: string
  readonly agent_preset_id?: string
  readonly title: string
  readonly archived?: boolean
  readonly pinned?: boolean
  readonly workspace_id?: string
  readonly workspaceId?: string
  readonly workspace_name?: string
  readonly workspaceName?: string
  readonly scope_key?: string
  readonly scopeKey?: string
  readonly forked_from?: string
  readonly forkedFrom?: string
  readonly turn_count: number
  readonly message_count: number
  readonly preview: string
  readonly created_at: string | null
  readonly updated_at: string | null
}

/** Single persisted message entry within a session detail payload. */
export interface HarnessSessionMessage {
  readonly id: string
  readonly role: 'user' | 'assistant'
  readonly content: string
  readonly reasoning_content?: string
  readonly reasoningContent?: string
  readonly created_at: string
  readonly kind?: string
  readonly attachments?: readonly HarnessAttachment[]
  readonly proposal_id?: string
  readonly engine?: string
  readonly operation_id?: string
  readonly compiler?: string
  readonly active_app_context?: ActiveAppContext
  readonly tool_calls?: readonly string[]
}

/** Full session detail payload returned by `GET /api/dsh/v1/sessions/:id`. */
export interface HarnessSessionDetail {
  readonly session_id: string
  readonly page_id: string
  readonly app_id?: string
  readonly agent_preset_id?: string
  readonly title: string
  readonly archived?: boolean
  readonly pinned?: boolean
  readonly workspace_id?: string
  readonly workspaceId?: string
  readonly workspace_name?: string
  readonly workspaceName?: string
  readonly scope_key?: string
  readonly scopeKey?: string
  readonly forked_from?: string
  readonly forkedFrom?: string
  readonly messages: readonly HarnessSessionMessage[]
  readonly memory_summary_zh: string
  readonly turn_count: number
  readonly created_at: string | null
  readonly updated_at: string | null
  readonly storage: string
}

/** Dual-track execution routing mode supported by FyraHarness Server Mode. */
export type HarnessExecutionMode = 'auto' | 'fast' | 'agent_runtime'

/** Options for branching a session via `POST /api/dsh/v1/sessions/:sessionId/fork`. */
export interface HarnessForkSessionOptions {
  readonly newSessionId?: string
  readonly new_session_id?: string
  readonly title?: string
  readonly upToMessageCount?: number
  readonly up_to_message_count?: number
  readonly workspaceId?: string
  readonly workspace_id?: string
  readonly workspaceName?: string
  readonly workspace_name?: string
  readonly scopeKey?: string
  readonly scope_key?: string
  readonly upToMessageId?: string
  readonly up_to_message_id?: string
  readonly copyMemorySummary?: boolean
  readonly copy_memory_summary?: boolean
  readonly appId?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Response returned by `POST /api/dsh/v1/sessions/:sessionId/fork`. */
export interface HarnessForkSessionResult {
  readonly ok: boolean
  readonly storage?: string
  readonly source_session_id: string
  readonly sourceSessionId?: string
  readonly session_id: string
  readonly sessionId?: string
  readonly forked_from: string
  readonly forkedFrom?: string
  readonly forked_message_count?: number
  readonly forkedMessageCount?: number
  readonly title?: string
  readonly copied_messages?: number
  readonly workspace_id?: string
  readonly workspaceId?: string
  readonly workspace_name?: string
  readonly workspaceName?: string
  readonly scope_key?: string
  readonly scopeKey?: string
  readonly summary?: HarnessSessionSummary
  readonly session?: HarnessSessionDetail
}

/** Allowed human-in-the-loop approval outcomes for `POST /runs/:runId/approvals/:approvalId`. */
export type HarnessApprovalOutcome =
  | 'allowed-once'
  | 'allow_once'
  | 'rejected'
  | 'deny'
  | 'cancelled'
  | 'cancel'

/** Payload delivered by SSE `event: approval.required`. */
export interface HarnessApprovalRequiredPayload {
  readonly run_id: string
  readonly runId: string
  readonly session_id?: string
  readonly sessionId?: string
  readonly approval_id: string
  readonly approvalId: string
  readonly tool_name: string
  readonly toolName: string
  readonly summary?: string
  readonly risk_level?: string
  readonly riskLevel?: string
  readonly arguments?: Readonly<Record<string, unknown>>
  readonly expires_at?: string
  readonly expiresAt?: string
  readonly respond_endpoint?: string
  readonly respondEndpoint?: string
}

/** Request payload for `POST /api/dsh/v1/runs/:runId/approvals/:approvalId`. */
export interface HarnessApprovalDecisionInput {
  readonly outcome: HarnessApprovalOutcome
  readonly reason?: string
  readonly sessionId?: string
  readonly session_id?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Response payload returned by `POST /api/dsh/v1/runs/:runId/approvals/:approvalId`. */
export interface HarnessApprovalDecisionResponse {
  readonly ok: boolean
  readonly run_id: string
  readonly approval_id: string
  readonly outcome: HarnessApprovalOutcome | string
  readonly status?: string
}

/** Single selectable option inside an agent clarifying question. */
export interface HarnessQuestionOption {
  readonly id?: string
  readonly label: string
  readonly value?: string
  readonly description?: string
}

/** Single structured question item inside `event: question.required`. */
export interface HarnessQuestionItem {
  readonly id: string
  readonly prompt: string
  readonly header?: string
  readonly multi_select?: boolean
  readonly multiSelect?: boolean
  readonly allow_free_text?: boolean
  readonly allowFreeText?: boolean
  readonly options?: readonly HarnessQuestionOption[]
}

/** Payload delivered by SSE `event: question.required`. */
export interface HarnessQuestionRequiredPayload {
  readonly run_id: string
  readonly runId: string
  readonly session_id?: string
  readonly sessionId?: string
  readonly request_id: string
  readonly requestId: string
  readonly title?: string
  readonly description?: string
  readonly questions: readonly HarnessQuestionItem[]
  readonly expires_at?: string
  readonly expiresAt?: string
  readonly respond_endpoint?: string
  readonly respondEndpoint?: string
}

/** Request payload for `POST /api/dsh/v1/runs/:runId/questions/:requestId`. */
export interface HarnessQuestionResponseInput {
  readonly answers?: Readonly<Record<string, unknown>>
  readonly cancelled?: boolean
  readonly sessionId?: string
  readonly session_id?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Response payload returned by `POST /api/dsh/v1/runs/:runId/questions/:requestId`. */
export interface HarnessQuestionResponseResult {
  readonly ok: boolean
  readonly run_id: string
  readonly request_id: string
  readonly status?: string
}

/** Payload delivered by SSE `event: subagent.started` or `event: subagent.finished`. */
export interface HarnessSubagentEventPayload {
  readonly type: 'started' | 'finished'
  readonly run_id: string
  readonly runId: string
  readonly session_id?: string
  readonly sessionId?: string
  readonly subagent_id: string
  readonly subagentId: string
  readonly role?: string
  readonly title?: string
  readonly task?: string
  readonly parent_subagent_id?: string
  readonly parentSubagentId?: string
  readonly status: 'running' | 'completed' | 'failed' | 'cancelled'
  readonly summary?: string
  readonly error?: string
  readonly duration_ms?: number
  readonly durationMs?: number
  readonly started_at?: string
  readonly finished_at?: string
}

/** Payload delivered by SSE `event: team.task.updated`. */
export interface HarnessTeamTaskUpdatedPayload {
  readonly run_id: string
  readonly runId: string
  readonly session_id?: string
  readonly sessionId?: string
  readonly team_id?: string
  readonly teamId?: string
  readonly task_id: string
  readonly taskId: string
  readonly title?: string
  readonly assignee?: string
  readonly status: 'pending' | 'in_progress' | 'blocked' | 'completed' | 'failed' | 'cancelled' | string
  readonly summary?: string
  readonly progress?: number
  readonly updated_at?: string
  readonly updatedAt?: string
}

/** Aggregated dual-track agent runtime telemetry observed during a stream. */
export interface HarnessDualTrackTelemetry {
  readonly executionMode?: HarnessExecutionMode
  readonly agentTeamEnabled?: boolean
  readonly approvalRequests: readonly HarnessApprovalRequiredPayload[]
  readonly questionRequests: readonly HarnessQuestionRequiredPayload[]
  readonly subagents: readonly HarnessSubagentEventPayload[]
  readonly teamTasks: readonly HarnessTeamTaskUpdatedPayload[]
}

/** Status frame delivered by SSE `event: status`. */
export interface HarnessStatusEventPayload {
  readonly run_id?: string
  readonly runId?: string
  readonly phase?: string
  readonly message: string
  readonly label?: string
}

/** Parsed Server-Sent Event frame emitted by `rafter.dsh.sse.v1` endpoints. */
export interface HarnessSseEvent {
  readonly event: string
  readonly data: unknown
  readonly rawData: string
}

/** Tool execution trace observed over SSE `tool.call` and `tool.result` frames. */
export interface HarnessToolTrace {
  readonly callId: string
  readonly toolName: string
  readonly status: 'running' | 'completed' | 'failed'
  readonly readOnly: boolean
  readonly summary?: string
  readonly attachmentsStripped?: boolean
  readonly data?: Readonly<Record<string, unknown>>
}

/** Strict side-effect classification whitelist for client-side delegated tools. */
export type HarnessClientToolExecutionClass = 'read_only' | 'sandbox_preview'

/** Client-side tool declaration forwarded to FyraHarness Server Mode (`max 32`, `schema <= 16 KiB`). */
export interface HarnessClientToolDefinition {
  readonly name: string
  readonly description: string
  readonly execution_class: HarnessClientToolExecutionClass
  readonly parameters?: Readonly<Record<string, unknown>>
  readonly input_schema?: Readonly<Record<string, unknown>>
}

/** Fail-closed loop policy governing client-side tool delegation. */
export interface HarnessClientToolPolicy {
  readonly max_rounds?: number
  readonly max_calls_per_round?: number
  readonly wait_timeout_ms?: number
  readonly allow_image_attachments?: boolean
  readonly maxRounds?: number
  readonly maxCallsPerRound?: number
  readonly waitTimeoutMs?: number
  readonly allowImageAttachments?: boolean
}

/** Single client tool invocation requested by `event: client_tool.required`. */
export interface HarnessClientToolCall {
  readonly call_id: string
  readonly name: string
  readonly arguments: Readonly<Record<string, unknown>>
  readonly execution_class: HarnessClientToolExecutionClass
}

/** Payload delivered by SSE `event: client_tool.required` before clean EOF pause. */
export interface HarnessClientToolRequiredEvent {
  readonly run_id: string
  readonly session_id: string
  readonly round: number
  readonly max_rounds: number
  readonly expires_at: string
  readonly resume_endpoint: string
  readonly calls: readonly HarnessClientToolCall[]
}

/** Whitelisted raster image attachment returned from a client tool (`<= 2 MiB`, `<= 2/round`). */
export interface HarnessClientToolAttachment {
  readonly name: string
  readonly mime_type: 'image/png' | 'image/jpeg' | 'image/webp' | string
  readonly size_bytes: number
  readonly width?: number
  readonly height?: number
  readonly data_url: string
}

/** Single client tool execution result submitted via `POST /api/dsh/v1/runs/:runId/tool-outputs`. */
export interface HarnessClientToolOutput {
  readonly call_id: string
  readonly name: string
  readonly ok: boolean
  readonly output?: unknown
  readonly error?: string
  readonly attachments?: readonly HarnessClientToolAttachment[]
  readonly duration_ms?: number
}

/** Parameters for resuming a paused run via `POST /api/dsh/v1/runs/:runId/tool-outputs`. */
export interface SubmitToolOutputsParams {
  readonly runId: string
  readonly sessionId: string
  readonly round: number
  readonly outputs: readonly HarnessClientToolOutput[]
  readonly idempotencyKey?: string
  readonly appId?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
  readonly onEvent?: (event: HarnessSseEvent) => void
  readonly onDelta?: (delta: string) => void
  readonly onReasoningDelta?: (delta: string) => void
  readonly onStatus?: (status: HarnessStatusEventPayload) => void
  readonly onToolCall?: (trace: HarnessToolTrace) => void
  readonly onToolResult?: (trace: HarnessToolTrace) => void
  readonly onProposal?: (proposal: HarnessProposal) => void
  readonly onClientToolRequired?: (event: HarnessClientToolRequiredEvent) => void
  readonly onApprovalRequired?: (payload: HarnessApprovalRequiredPayload) => void
  readonly onQuestionRequired?: (payload: HarnessQuestionRequiredPayload) => void
  readonly onSubagentStarted?: (payload: HarnessSubagentEventPayload) => void
  readonly onSubagentFinished?: (payload: HarnessSubagentEventPayload) => void
  readonly onTeamTaskUpdated?: (payload: HarnessTeamTaskUpdatedPayload) => void
}

/** Human-readable change entry inside a read-only proposal. */
export interface HarnessProposalChange {
  readonly id: string
  readonly category: string
  readonly operation: string
  readonly targetLabel: string
  readonly detailZh: string
}

/** Local user decision tracked by the session controller for a read-only proposal. */
export type HarnessProposalDecision = 'accepted' | 'rejected'

/** Read-only governed proposal snapshot; `canApply` is always `false`. */
export interface HarnessProposal {
  readonly proposalId: string
  readonly baseRevision: string | number
  readonly canApply: false
  readonly sandboxOnly: true
  readonly operationCount: number
  readonly highlightedNodeIds: readonly string[]
  readonly operations: readonly Readonly<Record<string, unknown>>[]
  readonly changes?: readonly HarnessProposalChange[]
  readonly summaryZh: string
  readonly riskLevel?: string
  readonly rollbackPlanZh?: string
  readonly compiler?: string
  readonly compilerHealed?: boolean
  readonly status?: 'pending' | HarnessProposalDecision
}

/** Parameters for streaming a multi-turn chat request via `POST /sessions/:id/chat`. */
export interface StreamChatParams {
  readonly sessionId: string
  readonly prompt: string
  readonly pageId?: string
  readonly selectedNodeId?: string
  readonly appId?: string
  readonly agentPresetId?: string
  readonly model?: string
  readonly deploymentRef?: string
  readonly reasoningEffort?: HarnessReasoningEffort
  readonly activeAppContext?: ActiveAppContext | null
  readonly scopeContext?: HarnessScopeContext | null
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null
  readonly attachments?: readonly HarnessAttachment[]
  readonly clientTools?: readonly HarnessClientToolDefinition[]
  readonly clientToolPolicy?: HarnessClientToolPolicy
  readonly referencedSessionIds?: readonly string[]
  readonly executionMode?: HarnessExecutionMode
  readonly agentTeamEnabled?: boolean
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
  readonly onEvent?: (event: HarnessSseEvent) => void
  readonly onDelta?: (delta: string) => void
  readonly onReasoningDelta?: (delta: string) => void
  readonly onStatus?: (status: HarnessStatusEventPayload) => void
  readonly onToolCall?: (trace: HarnessToolTrace) => void
  readonly onToolResult?: (trace: HarnessToolTrace) => void
  readonly onProposal?: (proposal: HarnessProposal) => void
  readonly onClientToolRequired?: (event: HarnessClientToolRequiredEvent) => void
  readonly onApprovalRequired?: (payload: HarnessApprovalRequiredPayload) => void
  readonly onQuestionRequired?: (payload: HarnessQuestionRequiredPayload) => void
  readonly onSubagentStarted?: (payload: HarnessSubagentEventPayload) => void
  readonly onSubagentFinished?: (payload: HarnessSubagentEventPayload) => void
  readonly onTeamTaskUpdated?: (payload: HarnessTeamTaskUpdatedPayload) => void
}

/** Parameters for streaming a proposal run via `POST /runs`. */
export interface StreamRunParams {
  readonly sessionId: string
  readonly pageId: string
  readonly prompt: string
  readonly selectedNodeId?: string
  readonly baseRevision?: number
  readonly committedRevision?: number | string
  readonly document?: Readonly<Record<string, unknown>>
  readonly appFlow?: Readonly<Record<string, unknown>>
  readonly appId?: string
  readonly agentPresetId?: string
  readonly model?: string
  readonly deploymentRef?: string
  readonly reasoningEffort?: HarnessReasoningEffort
  readonly activeAppContext?: ActiveAppContext | null
  readonly scopeContext?: HarnessScopeContext | null
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null
  readonly attachments?: readonly HarnessAttachment[]
  readonly clientTools?: readonly HarnessClientToolDefinition[]
  readonly clientToolPolicy?: HarnessClientToolPolicy
  readonly referencedSessionIds?: readonly string[]
  readonly executionMode?: HarnessExecutionMode
  readonly agentTeamEnabled?: boolean
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
  readonly onEvent?: (event: HarnessSseEvent) => void
  readonly onDelta?: (delta: string) => void
  readonly onReasoningDelta?: (delta: string) => void
  readonly onStatus?: (status: HarnessStatusEventPayload) => void
  readonly onToolCall?: (trace: HarnessToolTrace) => void
  readonly onToolResult?: (trace: HarnessToolTrace) => void
  readonly onProposal?: (proposal: HarnessProposal) => void
  readonly onClientToolRequired?: (event: HarnessClientToolRequiredEvent) => void
  readonly onApprovalRequired?: (payload: HarnessApprovalRequiredPayload) => void
  readonly onQuestionRequired?: (payload: HarnessQuestionRequiredPayload) => void
  readonly onSubagentStarted?: (payload: HarnessSubagentEventPayload) => void
  readonly onSubagentFinished?: (payload: HarnessSubagentEventPayload) => void
  readonly onTeamTaskUpdated?: (payload: HarnessTeamTaskUpdatedPayload) => void
}

/** Aggregated result returned once a chat or proposal stream settles. */
export interface StreamResult {
  readonly ok: boolean
  readonly runId?: string
  readonly sessionId: string
  readonly operationId?: string
  readonly appId?: string
  readonly agentPresetId?: string
  readonly engine?: string
  readonly model?: string
  readonly text: string
  readonly reasoningText?: string
  readonly cancelled: boolean
  readonly awaitingClientTools?: boolean
  readonly pendingClientTools?: HarnessClientToolRequiredEvent
  readonly clientToolRounds?: number
  readonly toolTraces: readonly HarnessToolTrace[]
  readonly proposal?: HarnessProposal
  readonly session?: HarnessSessionDetail
  readonly dualTrack?: HarnessDualTrackTelemetry
  readonly events: readonly HarnessSseEvent[]
}

/** Response returned by `POST /api/dsh/v1/runs/:runId/cancel`. */
export interface HarnessCancelResponse {
  readonly ok: boolean
  readonly run_id: string
  readonly cancelled: boolean
  readonly status?: string
}

/** Patch payload accepted by `PATCH /api/dsh/v1/sessions/:sessionId`. */
export interface HarnessPatchSessionInput {
  readonly title?: string
  readonly archived?: boolean
  readonly pinned?: boolean
  readonly workspaceId?: string
  readonly workspace_id?: string
  readonly workspaceName?: string
  readonly workspace_name?: string
  readonly scopeKey?: string
  readonly scope_key?: string
}

/** Response returned by `PATCH /api/dsh/v1/sessions/:sessionId`. */
export interface HarnessPatchSessionResponse {
  readonly ok: boolean
  readonly storage?: string
  readonly session_id: string
  readonly title?: string
  readonly archived?: boolean
  readonly pinned?: boolean
  readonly workspace_id?: string
  readonly workspaceId?: string
  readonly workspace_name?: string
  readonly workspaceName?: string
  readonly scope_key?: string
  readonly scopeKey?: string
  readonly summary?: HarnessSessionSummary
  readonly session?: HarnessSessionDetail
}

/** Response returned by `PATCH /api/dsh/v1/sessions/:sessionId` when renaming a session. */
export interface HarnessRenameSessionResponse {
  readonly ok: boolean
  readonly storage: string
  readonly session_id: string
  readonly title: string
  readonly archived?: boolean
  readonly pinned?: boolean
  readonly summary: HarnessSessionSummary
  readonly session: HarnessSessionDetail
}

/** Response returned by `DELETE /api/dsh/v1/sessions/:sessionId`. */
export interface HarnessDeleteSessionResponse {
  readonly ok: boolean
  readonly session_id: string
  readonly cleared: boolean
}

/** Client origin identifier recorded on synced cloud session records. */
export type HarnessSyncSourceClient = 'fyrax-desktop' | 'fyrax-web' | 'fyrax-mobile'

/** Message role permitted inside incremental cloud session sync events. */
export type HarnessSyncEventRole = 'user' | 'assistant' | 'system' | 'tool'

/** Single sanitized event entry stored in `/api/dsh/v1/sync/*`. */
export interface HarnessSyncEvent {
  readonly seq: number
  readonly role: HarnessSyncEventRole
  readonly text: string
  readonly timestamp: string
  readonly toolSummary?: string
}

/** Payload submitted to `POST /api/dsh/v1/sync/push`. */
export interface HarnessSyncPushPayload {
  readonly tenantId?: string
  readonly userId?: string
  readonly sessionId: string
  readonly appScopeKey?: string
  readonly title?: string
  readonly baseVersion?: number
  readonly lastSeq?: number
  readonly sourceClient?: HarnessSyncSourceClient
  readonly events: readonly HarnessSyncEvent[]
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Result returned by `POST /api/dsh/v1/sync/push` (normal merge or non-destructive conflict fork). */
export type HarnessSyncPushResult =
  | {
    readonly ok: true
    readonly conflict: false
    readonly sessionId: string
    readonly sessionVersion: number
    readonly syncVersion: number
    readonly lastSeq: number
  }
  | {
    readonly ok: true
    readonly conflict: true
    readonly sessionId: string
    readonly forkSessionId: string
    readonly serverVersion: number
    readonly syncVersion: number
    readonly lastSeq: number
  }

/** Synced session record returned by `GET /api/dsh/v1/sync/pull`. */
export interface HarnessSyncedSession {
  readonly tenantId: string
  readonly userId: string
  readonly sessionId: string
  readonly appScopeKey: string
  readonly title: string
  readonly syncVersion: number
  readonly sessionVersion: number
  readonly lastSeq: number
  readonly sourceClient: HarnessSyncSourceClient
  readonly forkedFrom: string | null
  readonly events: readonly HarnessSyncEvent[]
  readonly updatedAt: string
}

/** Query options for `GET /api/dsh/v1/sync/pull`. */
export interface HarnessSyncPullOptions {
  readonly sinceVersion?: number
  readonly appScopeKey?: string
  readonly tenantId?: string
  readonly userId?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Incremental sync pull response returned by `GET /api/dsh/v1/sync/pull`. */
export interface HarnessSyncPullResult {
  readonly ok?: boolean
  readonly storage?: string
  readonly syncVersion: number
  readonly sessions: readonly HarnessSyncedSession[]
  readonly bindings: Readonly<Record<string, string>>
}

/** Schema version identifier for enterprise portal manifests. */
export type HarnessPortalManifestSchemaVersion = 'fyra.portal-manifest.v1'

/** Supported enterprise portal delivery modes. */
export type HarnessPortalMode =
  | 'standard_plaza'
  | 'single_app'
  | 'external_portal'
  | 'fyraxcode_portal'

/** Supported default navigation tabs in a portal manifest. */
export type HarnessPortalDefaultTab = 'portal' | 'ai_home' | 'chat' | 'filebox' | 'apps'

/** Brand presentation metadata inside a portal manifest. */
export interface HarnessPortalBrand {
  readonly name: string
  readonly tagline: string
  readonly accentColor: string
}

/** Navigation visibility and landing-tab configuration inside a portal manifest. */
export interface HarnessPortalNavigation {
  readonly showAiHome: boolean
  readonly showChat: boolean
  readonly showFileBox: boolean
  readonly showApps: boolean
  readonly defaultTab: HarnessPortalDefaultTab
}

/** Pluggable portal target metadata inside a portal manifest. */
export interface HarnessPortalConfig {
  readonly title: string
  readonly appKey: string
  readonly releaseId: string
  readonly runtimeUrl: string
  readonly externalUrl: string
}

/** Persisted tenant enterprise portal manifest (`fyra.portal-manifest.v1`). */
export interface HarnessPortalManifest {
  readonly schemaVersion: HarnessPortalManifestSchemaVersion
  readonly tenantId: string
  readonly mode: HarnessPortalMode
  readonly brand: HarnessPortalBrand
  readonly navigation: HarnessPortalNavigation
  readonly portal: HarnessPortalConfig
  readonly updatedAt: string
  readonly updatedBy: string
}

/** Input payload accepted by `PUT /api/dsh/v1/portal-manifest`. */
export interface HarnessPortalManifestInput {
  readonly schemaVersion: HarnessPortalManifestSchemaVersion
  readonly tenantId?: string
  readonly mode: HarnessPortalMode
  readonly brand?: Partial<HarnessPortalBrand>
  readonly navigation?: Partial<HarnessPortalNavigation>
  readonly portal?: Partial<HarnessPortalConfig>
  readonly updatedBy?: string
}

/** Optional per-request overrides for portal manifest calls. */
export interface HarnessRequestOptions {
  readonly headers?: Readonly<Record<string, string>>
  readonly signal?: AbortSignal
}

/** Low-level isomorphic HTTP/SSE client for FyraHarness Server Mode. */
export interface HarnessWebClient {
  healthz(): Promise<HarnessHealthResponse>
  listApplications(): Promise<readonly HarnessApplicationDescriptor[]>
  listPresets(appId?: string): Promise<readonly HarnessPreset[]>
  listTools(appId?: string): Promise<readonly HarnessToolDescriptor[]>
  registerTool(input: HarnessRegisterToolInput): Promise<HarnessRegisterToolResponse>
  deleteTool(toolId: string, options?: HarnessDeleteToolOptions): Promise<HarnessDeleteToolResponse>
  discoverMcpTools(input: HarnessDiscoverMcpToolsInput): Promise<HarnessDiscoverMcpToolsResponse>
  listModels(
    workspaceIdOrOptions?: string | HarnessListModelsOptions,
    options?: HarnessRequestOptions,
  ): Promise<readonly HarnessModelDescriptor[]>
  listSessions(filter?: HarnessSessionFilter): Promise<readonly HarnessSessionSummary[]>
  getSession(sessionId: string): Promise<HarnessSessionDetail>
  patchSession(
    sessionId: string,
    patch: HarnessPatchSessionInput,
    options?: HarnessRequestOptions,
  ): Promise<HarnessPatchSessionResponse>
  archiveSession(
    sessionId: string,
    archived?: boolean,
    options?: HarnessRequestOptions,
  ): Promise<HarnessPatchSessionResponse>
  renameSession(sessionId: string, title: string): Promise<HarnessRenameSessionResponse>
  forkSession(sessionId: string, options?: HarnessForkSessionOptions): Promise<HarnessForkSessionResult>
  deleteSession(sessionId: string): Promise<HarnessDeleteSessionResponse>
  streamChat(params: StreamChatParams): Promise<StreamResult>
  /** Alias for `streamChat` matching Wave 99 cross-SDK protocol naming. */
  chatStream(params: StreamChatParams): Promise<StreamResult>
  streamRun(params: StreamRunParams): Promise<StreamResult>
  submitToolOutputs(params: SubmitToolOutputsParams): Promise<StreamResult>
  respondToApproval(
    runId: string,
    approvalId: string,
    input: HarnessApprovalDecisionInput,
  ): Promise<HarnessApprovalDecisionResponse>
  respondToQuestion(
    runId: string,
    requestId: string,
    input: HarnessQuestionResponseInput,
  ): Promise<HarnessQuestionResponseResult>
  cancelRun(runId: string, reason?: string): Promise<HarnessCancelResponse>
  syncPush(payload: HarnessSyncPushPayload): Promise<HarnessSyncPushResult>
  syncPull(options?: HarnessSyncPullOptions): Promise<HarnessSyncPullResult>
  getPortalManifest(tenantId?: string, options?: HarnessRequestOptions): Promise<HarnessPortalManifest>
  savePortalManifest(
    manifest: HarnessPortalManifestInput,
    tenantId?: string,
    options?: HarnessRequestOptions,
  ): Promise<HarnessPortalManifest>
}

/** Message record held inside `HarnessControllerState`. */
export interface HarnessControllerMessage {
  readonly id: string
  readonly role: 'user' | 'assistant'
  readonly content: string
  readonly reasoningContent?: string
  readonly createdAt: string
  readonly streaming?: boolean
  readonly attachments?: readonly HarnessAttachment[]
  readonly toolTraces?: readonly HarnessToolTrace[]
  readonly proposal?: HarnessProposal
  readonly operationId?: string
  readonly engine?: string
}

/** Immutable snapshot published by `HarnessSessionController`. */
export interface HarnessControllerState {
  readonly sessionId: string
  readonly appId?: string
  readonly agentPresetId?: string
  readonly sessions: readonly HarnessSessionSummary[]
  readonly messages: readonly HarnessControllerMessage[]
  readonly toolTraces: readonly HarnessToolTrace[]
  readonly proposals: readonly HarnessProposal[]
  readonly streaming: boolean
  readonly activeRunId: string | null
  readonly awaitingClientTools?: boolean
  readonly pendingClientTools?: HarnessClientToolRequiredEvent | null
  readonly pendingApproval?: HarnessApprovalRequiredPayload | null
  readonly pendingQuestion?: HarnessQuestionRequiredPayload | null
  readonly subagents?: readonly HarnessSubagentEventPayload[]
  readonly teamTasks?: readonly HarnessTeamTaskUpdatedPayload[]
  readonly error: string | null
}

/** Per-send overrides accepted by `HarnessSessionController.send`. */
export interface HarnessControllerSendOptions {
  readonly mode?: 'chat' | 'run'
  readonly pageId?: string
  readonly selectedNodeId?: string
  readonly baseRevision?: number
  readonly document?: Readonly<Record<string, unknown>>
  readonly model?: string
  readonly deploymentRef?: string
  readonly reasoningEffort?: HarnessReasoningEffort
  readonly activeAppContext?: ActiveAppContext | null
  readonly scopeContext?: HarnessScopeContext | null
  readonly workspaceContext?: Readonly<Record<string, unknown>> | null
  readonly attachments?: readonly HarnessAttachment[]
  readonly clientTools?: readonly HarnessClientToolDefinition[]
  readonly clientToolPolicy?: HarnessClientToolPolicy
  readonly referencedSessionIds?: readonly string[]
  readonly executionMode?: HarnessExecutionMode
  readonly agentTeamEnabled?: boolean
  readonly onReasoningDelta?: (delta: string) => void
  readonly onStatus?: (status: HarnessStatusEventPayload) => void
  readonly onClientToolRequired?: (event: HarnessClientToolRequiredEvent) => void
  readonly onApprovalRequired?: (payload: HarnessApprovalRequiredPayload) => void
  readonly onQuestionRequired?: (payload: HarnessQuestionRequiredPayload) => void
  readonly onSubagentStarted?: (payload: HarnessSubagentEventPayload) => void
  readonly onSubagentFinished?: (payload: HarnessSubagentEventPayload) => void
  readonly onTeamTaskUpdated?: (payload: HarnessTeamTaskUpdatedPayload) => void
  readonly appId?: string
  readonly agentPresetId?: string
}

/** Options for creating a framework-agnostic reactive session controller. */
export interface HarnessSessionControllerOptions extends HarnessWebClientOptions {
  readonly client?: HarnessWebClient
  readonly initialSessionId?: string
  readonly pageId?: string
  readonly onProposalResolved?: (proposal: HarnessProposal, decision: HarnessProposalDecision) => void
}

/** Framework-agnostic reactive state machine for embedded AI chat panels and widgets. */
export interface HarnessSessionController {
  getState(): HarnessControllerState
  subscribe(listener: (state: HarnessControllerState) => void): () => void
  loadSessions(filter?: HarnessSessionFilter): Promise<readonly HarnessSessionSummary[]>
  switchSession(sessionId: string): Promise<HarnessSessionDetail>
  send(message: string, opts?: HarnessControllerSendOptions): Promise<StreamResult>
  submitToolOutputs?(
    params: Omit<SubmitToolOutputsParams, 'sessionId'> & { readonly sessionId?: string },
  ): Promise<StreamResult>
  respondToApproval(
    input: HarnessApprovalDecisionInput & { readonly runId?: string; readonly approvalId?: string },
  ): Promise<HarnessApprovalDecisionResponse>
  respondToApproval(
    approvalId: string,
    input: HarnessApprovalDecisionInput,
    runId?: string,
  ): Promise<HarnessApprovalDecisionResponse>
  respondToQuestion(
    input: HarnessQuestionResponseInput & { readonly runId?: string; readonly requestId?: string },
  ): Promise<HarnessQuestionResponseResult>
  respondToQuestion(
    requestId: string,
    input: HarnessQuestionResponseInput,
    runId?: string,
  ): Promise<HarnessQuestionResponseResult>
  forkSession(
    options?: HarnessForkSessionOptions & { readonly sessionId?: string },
  ): Promise<HarnessForkSessionResult>
  archiveSession(
    sessionId?: string,
    archived?: boolean,
  ): Promise<HarnessPatchSessionResponse>
  renameSession(
    titleOrSessionId: string,
    maybeTitle?: string,
  ): Promise<HarnessRenameSessionResponse>
  stop(reason?: string): Promise<void>
  clear(): Promise<void>
  resolveProposal(proposalId: string, decision: HarnessProposalDecision): HarnessProposal | null
}
