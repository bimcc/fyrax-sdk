import type {
  ActiveAppContext,
  AttachmentValidationResult,
  HarnessApplicationDescriptor,
  HarnessApprovalDecisionInput,
  HarnessApprovalDecisionResponse,
  HarnessApprovalOutcome,
  HarnessApprovalRequiredPayload,
  HarnessAttachment,
  HarnessAuthHeadersProvider,
  HarnessCancelResponse,
  HarnessClientToolCall,
  HarnessClientToolDefinition,
  HarnessClientToolExecutionClass,
  HarnessClientToolPolicy,
  HarnessClientToolRequiredEvent,
  HarnessControllerMessage,
  HarnessControllerSendOptions,
  HarnessControllerState,
  HarnessCredentialsMode,
  HarnessDeleteSessionResponse,
  HarnessDeleteToolOptions,
  HarnessDeleteToolResponse,
  HarnessDiscoverMcpToolsInput,
  HarnessDiscoverMcpToolsResponse,
  HarnessDualTrackTelemetry,
  HarnessExecutionMode,
  HarnessFetchLike,
  HarnessForkSessionOptions,
  HarnessForkSessionResult,
  HarnessHealthResponse,
  HarnessListModelsOptions,
  HarnessModelDescriptor,
  HarnessPatchSessionInput,
  HarnessPatchSessionResponse,
  HarnessPortalManifest,
  HarnessPortalManifestInput,
  HarnessPreset,
  HarnessProposal,
  HarnessProposalChange,
  HarnessProposalDecision,
  HarnessQuestionItem,
  HarnessQuestionOption,
  HarnessQuestionRequiredPayload,
  HarnessQuestionResponseInput,
  HarnessQuestionResponseResult,
  HarnessRegisterToolInput,
  HarnessRegisterToolResponse,
  HarnessRenameSessionResponse,
  HarnessRequestOptions,
  HarnessScopeContext,
  HarnessScopeContextProvider,
  HarnessSessionController,
  HarnessSessionControllerOptions,
  HarnessSessionDetail,
  HarnessSessionFilter,
  HarnessSessionMessage,
  HarnessSessionSummary,
  HarnessSseEvent,
  HarnessStatusEventPayload,
  HarnessSubagentEventPayload,
  HarnessSyncPullOptions,
  HarnessSyncPullResult,
  HarnessSyncPushPayload,
  HarnessSyncPushResult,
  HarnessTeamTaskUpdatedPayload,
  HarnessToolDescriptor,
  HarnessToolTrace,
  HarnessWebClient,
  HarnessWebClientOptions,
  SignTrustedBffHeadersInput,
  StreamChatParams,
  StreamResult,
  StreamRunParams,
  SubmitToolOutputsParams,
  TrustedBffCanonicalPayload,
  TrustedBffHeaders,
  TrustedBffSignatureVersion,
} from './types.js'

export type {
  ActiveAppContext,
  AttachmentValidationResult,
  HarnessApplicationDescriptor,
  HarnessApprovalDecisionInput,
  HarnessApprovalDecisionResponse,
  HarnessApprovalOutcome,
  HarnessApprovalRequiredPayload,
  HarnessAttachment,
  HarnessAuthHeadersProvider,
  HarnessCancelResponse,
  HarnessClientToolAttachment,
  HarnessClientToolCall,
  HarnessClientToolDefinition,
  HarnessClientToolExecutionClass,
  HarnessClientToolOutput,
  HarnessClientToolPolicy,
  HarnessClientToolRequiredEvent,
  HarnessContextProvider,
  HarnessControllerMessage,
  HarnessControllerSendOptions,
  HarnessControllerState,
  HarnessCredentialsMode,
  HarnessDeleteSessionResponse,
  HarnessDeleteToolOptions,
  HarnessDeleteToolResponse,
  HarnessDiscoverMcpToolsInput,
  HarnessDiscoverMcpToolsResponse,
  HarnessDualTrackTelemetry,
  HarnessExecutionMode,
  HarnessFetchLike,
  HarnessForkSessionOptions,
  HarnessForkSessionResult,
  HarnessHealthResponse,
  HarnessListModelsOptions,
  HarnessModelDescriptor,
  HarnessPatchSessionInput,
  HarnessPatchSessionResponse,
  HarnessPortalBrand,
  HarnessPortalConfig,
  HarnessPortalDefaultTab,
  HarnessPortalManifest,
  HarnessPortalManifestInput,
  HarnessPortalManifestSchemaVersion,
  HarnessPortalMode,
  HarnessPortalNavigation,
  HarnessPreset,
  HarnessProposal,
  HarnessProposalChange,
  HarnessProposalDecision,
  HarnessQuestionItem,
  HarnessQuestionOption,
  HarnessQuestionRequiredPayload,
  HarnessQuestionResponseInput,
  HarnessQuestionResponseResult,
  HarnessReasoningEffort,
  HarnessRegisterToolInput,
  HarnessRegisterToolResponse,
  HarnessRenameSessionResponse,
  HarnessRequestOptions,
  HarnessScopeContext,
  HarnessScopeContextProvider,
  HarnessSessionController,
  HarnessSessionControllerOptions,
  HarnessSessionDetail,
  HarnessSessionFilter,
  HarnessSessionMessage,
  HarnessSessionSummary,
  HarnessSseEvent,
  HarnessStatusEventPayload,
  HarnessStorageTelemetry,
  HarnessSubagentEventPayload,
  HarnessSyncedSession,
  HarnessSyncEvent,
  HarnessSyncEventRole,
  HarnessSyncPullOptions,
  HarnessSyncPullResult,
  HarnessSyncPushPayload,
  HarnessSyncPushResult,
  HarnessSyncSourceClient,
  HarnessTeamTaskUpdatedPayload,
  HarnessToolDescriptor,
  HarnessToolMode,
  HarnessToolScope,
  HarnessToolTrace,
  HarnessWebClient,
  HarnessWebClientOptions,
  SignTrustedBffHeadersInput,
  StreamChatParams,
  StreamResult,
  StreamRunParams,
  SubmitToolOutputsParams,
  TrustedBffCanonicalPayload,
  TrustedBffHeaders,
  TrustedBffSignatureVersion,
} from './types.js'

/**
 * Raw LLM provider API key header names unconditionally forbidden in ALL browser/SDK channels,
 * including `authHeaders` / `getAuthHeaders()`.
 */
export const FORBIDDEN_PROVIDER_API_KEY_HEADERS: readonly string[] = Object.freeze([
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
])

/**
 * Browser-side header names strictly forbidden in ordinary `headers` requests to FyraHarness Server Mode.
 * For standalone non-FyraBase deployments that pass host BFF/JWT tokens, use `authHeaders` or `getAuthHeaders()`.
 */
export const FORBIDDEN_BROWSER_HEADERS: readonly string[] = Object.freeze([
  'authorization',
  'proxy-authorization',
  ...FORBIDDEN_PROVIDER_API_KEY_HEADERS,
])

const FORBIDDEN_HEADER_SET = new Set<string>(FORBIDDEN_BROWSER_HEADERS)
const FORBIDDEN_PROVIDER_HEADER_SET = new Set<string>(FORBIDDEN_PROVIDER_API_KEY_HEADERS)

const FORBIDDEN_CREDENTIAL_VALUE_RE =
  /(?:\bBearer\s+\S+|\b(?:Basic|Digest)\s+[a-z0-9+/=]{6,}|\bsk-[a-z0-9_-]{6,}\b)/i

const FORBIDDEN_PROVIDER_KEY_VALUE_RE =
  /(?:\b(?:sk|pk|rk|ak|tk)-[a-z0-9_-]{6,}\b|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{12,}\b|\bAKIA[0-9A-Z]{16}\b|\bLTAI[A-Za-z0-9]{12,}\b)/i

const MAX_IMAGE_OR_TEXT_BYTES = 2 * 1024 * 1024
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
const MAX_ATTACHMENT_NAME_LEN = 120

const IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/

const BLOCKED_EXTENSIONS = new Set<string>([
  '.exe',
  '.bat',
  '.ps1',
  '.sh',
  '.cmd',
  '.dll',
  '.msi',
  '.vbs',
  '.com',
  '.scr',
  '.pif',
  '.jar',
])

const ALLOWED_IMAGE_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
])

const ALLOWED_TEXT_MIMES = new Set<string>([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/tab-separated-values',
  'application/json',
  'application/csv',
  'application/yaml',
  'application/x-yaml',
  'application/xml',
  'application/sql',
  'application/x-sql',
])

const ALLOWED_DOCUMENT_MIMES = new Set<string>([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/rtf',
])

const BLOCKED_MIMES = new Set<string>([
  'text/html',
  'text/javascript',
  'text/ecmascript',
  'text/vbscript',
  'application/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-sh',
  'application/x-executable',
])

const DEFAULT_BASE_URL = '/api/dsh/v1'
const DEFAULT_CREDENTIALS: HarnessCredentialsMode = 'include'

const CLIENT_TOOL_MAX_COUNT = 32
const CLIENT_TOOL_MAX_SCHEMA_BYTES = 16 * 1024
const CLIENT_TOOL_MAX_SCHEMA_DEPTH = 8
const CLIENT_TOOL_MAX_ROUNDS = 12
const CLIENT_TOOL_MAX_CALLS_PER_ROUND = 4
const CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS = 5000
const CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS = 120000
const CLIENT_TOOL_MAX_OUTPUT_JSON_BYTES = 256 * 1024
const CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS = 2
const CLIENT_TOOL_MAX_IMAGE_BYTES = 2 * 1024 * 1024
const CLIENT_TOOL_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/
const CLIENT_TOOL_EXECUTION_CLASSES = new Set<HarnessClientToolExecutionClass>([
  'read_only',
  'sandbox_preview',
])
const CLIENT_TOOL_IMAGE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/
const IDEMPOTENCY_KEY_RE = /^[\x21-\x7e]{8,128}$/
const PROTOTYPE_POLLUTION_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype'])
const SAFE_SESSION_REF_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const MAX_REFERENCED_SESSIONS = 4
const EXECUTION_MODES = new Set<HarnessExecutionMode>(['auto', 'fast', 'agent_runtime'])
const ALLOWED_APPROVAL_OUTCOMES = new Set<HarnessApprovalOutcome>([
  'allowed-once',
  'allow_once',
  'rejected',
  'deny',
  'cancelled',
  'cancel',
])

function validateApprovalOutcome(outcome: HarnessApprovalOutcome): HarnessApprovalOutcome {
  if (!ALLOWED_APPROVAL_OUTCOMES.has(outcome)) {
    throw new Error(
      `invalid_approval_outcome: "${String(outcome)}" must be one of "allowed-once", "allow_once", "rejected", "deny", "cancelled", or "cancel".`,
    )
  }
  return outcome
}

function validateAndSerializeReferencedSessions(
  ids?: readonly string[],
): readonly string[] | undefined {
  if (!ids || ids.length === 0) return undefined
  const unique: string[] = []
  const seen = new Set<string>()
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : ''
    if (!id) continue
    if (!SAFE_SESSION_REF_ID_RE.test(id)) {
      throw new Error(`invalid_referenced_session_id: "${id}" does not match safe session ID pattern.`)
    }
    if (seen.has(id)) continue
    seen.add(id)
    unique.push(id)
  }
  if (unique.length === 0) return undefined
  if (unique.length > MAX_REFERENCED_SESSIONS) {
    throw new Error(
      `referenced_sessions_limit_exceeded: at most ${MAX_REFERENCED_SESSIONS} unique referencedSessionIds are allowed (got ${unique.length}).`,
    )
  }
  return unique
}

function validateExecutionMode(mode?: HarnessExecutionMode): HarnessExecutionMode | undefined {
  if (mode === undefined) return undefined
  if (!EXECUTION_MODES.has(mode)) {
    throw new Error(
      `invalid_execution_mode: "${String(mode)}" must be one of "auto", "fast", or "agent_runtime".`,
    )
  }
  return mode
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

function assertNoPrototypePollution(value: unknown, maxDepth?: number, depth = 0): void {
  if (maxDepth !== undefined && depth > maxDepth) {
    throw new Error(`invalid_client_tool_schema: nesting depth exceeds maximum of ${maxDepth}.`)
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoPrototypePollution(item, maxDepth, depth + 1)
    }
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
        throw new Error(`Forbidden prototype pollution key "${key}" detected in client tool payload.`)
      }
      assertNoPrototypePollution((value as Record<string, unknown>)[key], maxDepth, depth + 1)
    }
  }
}

function sanitizePlainValue(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(item => sanitizePlainValue(item, depth + 1))
  }
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(k)) continue
    clean[k] = sanitizePlainValue(v, depth + 1)
  }
  return clean
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function hasValidImageMagicBytes(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'image/png') {
    return (
      bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a
    )
  }
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12
      && bytes[0] === 0x52
      && bytes[1] === 0x49
      && bytes[2] === 0x46
      && bytes[3] === 0x46
      && bytes[8] === 0x57
      && bytes[9] === 0x45
      && bytes[10] === 0x42
      && bytes[11] === 0x50
    )
  }
  return false
}

function generateIdempotencyKey(runId: string, round: number): string {
  const safeRun = runId.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 48) || 'run'
  const rand = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : createLocalId('k').replace(/[^A-Za-z0-9]/g, '').slice(0, 16)
  return `idem-${safeRun}-r${round}-${rand}`
}

function validateAndSerializeClientTools(
  tools?: readonly HarnessClientToolDefinition[],
): readonly Record<string, unknown>[] | undefined {
  if (!tools || tools.length === 0) return undefined
  if (tools.length > CLIENT_TOOL_MAX_COUNT) {
    throw new Error(
      `client_tools_limit_exceeded: clientTools cannot exceed ${CLIENT_TOOL_MAX_COUNT} definitions (got ${tools.length}).`,
    )
  }
  const seenNames = new Set<string>()
  const serialized: Record<string, unknown>[] = []
  for (const tool of tools) {
    if (!tool || typeof tool !== 'object') {
      throw new Error('invalid_client_tool: each client tool definition must be an object.')
    }
    const name = typeof tool.name === 'string' ? tool.name.trim() : ''
    if (!CLIENT_TOOL_NAME_RE.test(name)) {
      throw new Error(`invalid_client_tool_name: "${tool.name}" must match ^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$.`)
    }
    const lowerName = name.toLowerCase()
    if (seenNames.has(lowerName)) {
      throw new Error(`client_tool_name_duplicate: duplicate client tool name "${name}".`)
    }
    seenNames.add(lowerName)

    const description = typeof tool.description === 'string' ? tool.description.trim() : ''
    if (description.length < 1 || description.length > 1024) {
      throw new Error(`invalid_client_tool_description: tool "${name}" description must be 1..1024 characters.`)
    }

    if (!CLIENT_TOOL_EXECUTION_CLASSES.has(tool.execution_class)) {
      throw new Error(
        `invalid_client_tool_execution_class: tool "${name}" execution_class must be "read_only" or "sandbox_preview".`,
      )
    }

    const schema = tool.parameters ?? tool.input_schema
    if (!isRecord(schema) || schema.type !== 'object') {
      throw new Error(
        `invalid_client_tool_schema: tool "${name}" requires a parameters/input_schema object with type: "object".`,
      )
    }
    assertNoPrototypePollution(schema, CLIENT_TOOL_MAX_SCHEMA_DEPTH)
    const schemaJson = JSON.stringify(schema)
    if (utf8ByteLength(schemaJson) > CLIENT_TOOL_MAX_SCHEMA_BYTES) {
      throw new Error(
        `client_tool_schema_too_large: tool "${name}" schema exceeds ${CLIENT_TOOL_MAX_SCHEMA_BYTES} bytes (16 KiB).`,
      )
    }
    serialized.push({
      name,
      description,
      execution_class: tool.execution_class,
      parameters: schema,
    })
  }
  return serialized
}

function validateAndSerializeClientToolPolicy(
  policy?: HarnessClientToolPolicy,
): Record<string, unknown> | undefined {
  if (!policy) return undefined
  const out: Record<string, unknown> = {}
  const maxRounds = policy.max_rounds ?? policy.maxRounds
  if (maxRounds !== undefined) {
    if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > CLIENT_TOOL_MAX_ROUNDS) {
      throw new Error(
        `invalid_client_tool_policy: max_rounds must be an integer between 1 and ${CLIENT_TOOL_MAX_ROUNDS}.`,
      )
    }
    out.max_rounds = maxRounds
  }
  const maxCalls = policy.max_calls_per_round ?? policy.maxCallsPerRound
  if (maxCalls !== undefined) {
    if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > CLIENT_TOOL_MAX_CALLS_PER_ROUND) {
      throw new Error(
        `invalid_client_tool_policy: max_calls_per_round must be an integer between 1 and ${CLIENT_TOOL_MAX_CALLS_PER_ROUND}.`,
      )
    }
    out.max_calls_per_round = maxCalls
  }
  const waitTimeoutMs = policy.wait_timeout_ms ?? policy.waitTimeoutMs
  if (waitTimeoutMs !== undefined) {
    if (
      !Number.isInteger(waitTimeoutMs)
      || waitTimeoutMs < CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS
      || waitTimeoutMs > CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS
    ) {
      throw new Error(
        `invalid_client_tool_policy: wait_timeout_ms must be an integer between ${CLIENT_TOOL_MIN_WAIT_TIMEOUT_MS} and ${CLIENT_TOOL_MAX_WAIT_TIMEOUT_MS}.`,
      )
    }
    out.wait_timeout_ms = waitTimeoutMs
  }
  const allowImages = policy.allow_image_attachments ?? policy.allowImageAttachments
  if (allowImages !== undefined) {
    if (typeof allowImages !== 'boolean') {
      throw new Error('invalid_client_tool_policy: allow_image_attachments must be a boolean.')
    }
    out.allow_image_attachments = allowImages
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function validateAndSerializeToolOutputs(params: SubmitToolOutputsParams): {
  readonly runId: string
  readonly sessionId: string
  readonly round: number
  readonly idempotencyKey: string
  readonly outputs: readonly Record<string, unknown>[]
} {
  const runId = typeof params.runId === 'string' ? params.runId.trim() : ''
  const sessionId = typeof params.sessionId === 'string' ? params.sessionId.trim() : ''
  if (!runId) {
    throw new Error('invalid_request: submitToolOutputs requires a non-empty runId.')
  }
  if (!sessionId) {
    throw new Error('invalid_request: submitToolOutputs requires a non-empty sessionId.')
  }
  if (!Number.isInteger(params.round) || params.round < 1 || params.round > CLIENT_TOOL_MAX_ROUNDS) {
    throw new Error(`invalid_request: round must be an integer between 1 and ${CLIENT_TOOL_MAX_ROUNDS}.`)
  }
  if (!Array.isArray(params.outputs) || params.outputs.length === 0) {
    throw new Error('invalid_tool_call_ids: outputs must be a non-empty array.')
  }

  const idempotencyKey = params.idempotencyKey !== undefined
    ? String(params.idempotencyKey).trim()
    : generateIdempotencyKey(runId, params.round)
  if (!IDEMPOTENCY_KEY_RE.test(idempotencyKey)) {
    throw new Error(
      'missing_idempotency_key: Idempotency-Key must be 8..128 printable ASCII characters.',
    )
  }

  let totalAttachments = 0
  const outputsForBudget: Record<string, unknown>[] = []
  const serializedOutputs: Record<string, unknown>[] = []

  for (const item of params.outputs) {
    if (!item || typeof item !== 'object') {
      throw new Error('invalid_tool_call_ids: each output item must be an object.')
    }
    const callId = typeof item.call_id === 'string' ? item.call_id.trim() : ''
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!callId || !name || typeof item.ok !== 'boolean') {
      throw new Error('invalid_tool_call_ids: each output must include call_id, name, and boolean ok.')
    }
    if (item.output !== undefined) {
      assertNoPrototypePollution(item.output)
    }

    const serializedAttachments: Record<string, unknown>[] = []
    const budgetAttachments: Record<string, unknown>[] = []
    if (item.attachments !== undefined) {
      if (!Array.isArray(item.attachments)) {
        throw new Error('unsupported_attachment_mime: attachments must be an array.')
      }
      for (const att of item.attachments) {
        totalAttachments += 1
        if (totalAttachments > CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS) {
          throw new Error(
            `too_many_attachments: at most ${CLIENT_TOOL_MAX_IMAGE_ATTACHMENTS} image attachments are allowed per round.`,
          )
        }
        const mime = typeof att.mime_type === 'string' ? att.mime_type.trim().toLowerCase() : ''
        if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
          throw new Error(
            `unsupported_attachment_mime: "${att.mime_type}" is not allowed; only image/png, image/jpeg, image/webp are supported.`,
          )
        }
        const dataUrl = typeof att.data_url === 'string' ? att.data_url.trim() : ''
        const match = CLIENT_TOOL_IMAGE_DATA_URL_RE.exec(dataUrl)
        if (!match || match[1].toLowerCase() !== mime) {
          throw new Error(
            `unsupported_attachment_mime: attachment "${att.name}" data_url must be base64 matching ${mime}.`,
          )
        }
        let decoded: Uint8Array
        try {
          decoded = decodeBase64ToBytes(match[2])
        } catch {
          throw new Error(`unsupported_attachment_mime: attachment "${att.name}" contains invalid base64.`)
        }
        if (
          decoded.byteLength > CLIENT_TOOL_MAX_IMAGE_BYTES
          || (typeof att.size_bytes === 'number' && att.size_bytes > CLIENT_TOOL_MAX_IMAGE_BYTES)
        ) {
          throw new Error(
            `attachment_too_large: attachment "${att.name}" exceeds 2 MiB (${CLIENT_TOOL_MAX_IMAGE_BYTES} bytes).`,
          )
        }
        if (!hasValidImageMagicBytes(mime, decoded)) {
          throw new Error(
            `unsupported_attachment_mime: attachment "${att.name}" file header magic bytes do not match ${mime}.`,
          )
        }
        const meta: Record<string, unknown> = {
          name: String(att.name ?? '').trim() || 'viewport.png',
          mime_type: mime,
          size_bytes: typeof att.size_bytes === 'number' && att.size_bytes > 0 ? att.size_bytes : decoded.byteLength,
          ...(typeof att.width === 'number' ? { width: att.width } : {}),
          ...(typeof att.height === 'number' ? { height: att.height } : {}),
        }
        budgetAttachments.push(meta)
        serializedAttachments.push({ ...meta, data_url: dataUrl })
      }
    }

    const baseOut: Record<string, unknown> = {
      call_id: callId,
      name,
      ok: item.ok,
      ...(item.output !== undefined ? { output: item.output } : {}),
      ...(typeof item.error === 'string' && item.error.length > 0 ? { error: item.error } : {}),
      ...(typeof item.duration_ms === 'number' ? { duration_ms: item.duration_ms } : {}),
    }
    outputsForBudget.push(
      budgetAttachments.length > 0 ? { ...baseOut, attachments: budgetAttachments } : baseOut,
    )
    serializedOutputs.push(
      serializedAttachments.length > 0 ? { ...baseOut, attachments: serializedAttachments } : baseOut,
    )
  }

  const structuredBytes = utf8ByteLength(JSON.stringify(outputsForBudget))
  if (structuredBytes > CLIENT_TOOL_MAX_OUTPUT_JSON_BYTES) {
    throw new Error(
      `tool_output_too_large: structured outputs JSON (${structuredBytes} B) exceeds 256 KiB (${CLIENT_TOOL_MAX_OUTPUT_JSON_BYTES} B).`,
    )
  }

  return {
    runId,
    sessionId,
    round: params.round,
    idempotencyKey,
    outputs: serializedOutputs,
  }
}

function normalizeClientToolRequiredEvent(
  data: Record<string, unknown>,
  fallbackRunId?: string,
  fallbackSessionId?: string,
): HarnessClientToolRequiredEvent | undefined {
  const runId = readStringField(data, 'run_id', 'runId') ?? fallbackRunId ?? ''
  const sessionId = readStringField(data, 'session_id', 'sessionId') ?? fallbackSessionId ?? ''
  const round = typeof data.round === 'number' && Number.isInteger(data.round) ? data.round : 1
  const maxRounds = typeof data.max_rounds === 'number'
    ? data.max_rounds
    : (typeof data.maxRounds === 'number' ? data.maxRounds : 6)
  const expiresAt = readStringField(data, 'expires_at', 'expiresAt') ?? ''
  const resumeEndpoint = readStringField(data, 'resume_endpoint', 'resumeEndpoint')
    ?? (runId ? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/tool-outputs` : '')
  if (!runId || !Array.isArray(data.calls)) return undefined

  const calls: HarnessClientToolCall[] = []
  for (const rawCall of data.calls) {
    if (!isRecord(rawCall)) continue
    const callId = readStringField(rawCall, 'call_id', 'callId')
    const name = readStringField(rawCall, 'name', 'tool_name', 'toolName')
    if (!callId || !name) continue
    const rawClass = readStringField(rawCall, 'execution_class', 'executionClass')
    const executionClass: HarnessClientToolExecutionClass = rawClass === 'sandbox_preview'
      ? 'sandbox_preview'
      : 'read_only'
    const sanitizedArgs = isRecord(rawCall.arguments)
      ? (sanitizePlainValue(rawCall.arguments) as Record<string, unknown>)
      : {}
    calls.push({
      call_id: callId,
      name,
      arguments: sanitizedArgs,
      execution_class: executionClass,
    })
  }
  if (calls.length === 0) return undefined

  return {
    run_id: runId,
    session_id: sessionId,
    round,
    max_rounds: maxRounds,
    expires_at: expiresAt,
    resume_endpoint: resumeEndpoint,
    calls,
  }
}

function normalizeApprovalRequiredEvent(
  data: Record<string, unknown>,
  fallbackRunId?: string,
  fallbackSessionId?: string,
): HarnessApprovalRequiredPayload | undefined {
  const runId = readStringField(data, 'run_id', 'runId') ?? fallbackRunId ?? ''
  const approvalId = readStringField(data, 'approval_id', 'approvalId', 'id') ?? ''
  const toolName = readStringField(data, 'tool_name', 'toolName', 'tool') ?? ''
  if (!runId || !approvalId || !toolName) return undefined
  const sessionId = readStringField(data, 'session_id', 'sessionId') ?? fallbackSessionId
  const summary = readStringField(data, 'summary', 'description', 'message')
  const riskLevel = readStringField(data, 'risk_level', 'riskLevel')
  const expiresAt = readStringField(data, 'expires_at', 'expiresAt')
  const respondEndpoint = readStringField(data, 'respond_endpoint', 'respondEndpoint')
    ?? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(approvalId)}`
  const args = isRecord(data.arguments)
    ? (sanitizePlainValue(data.arguments) as Record<string, unknown>)
    : undefined
  return {
    run_id: runId,
    runId,
    ...(sessionId ? { session_id: sessionId, sessionId } : {}),
    approval_id: approvalId,
    approvalId,
    tool_name: toolName,
    toolName,
    ...(summary ? { summary } : {}),
    ...(riskLevel ? { risk_level: riskLevel, riskLevel } : {}),
    ...(args ? { arguments: args } : {}),
    ...(expiresAt ? { expires_at: expiresAt, expiresAt } : {}),
    respond_endpoint: respondEndpoint,
    respondEndpoint,
  }
}

function normalizeQuestionRequiredEvent(
  data: Record<string, unknown>,
  fallbackRunId?: string,
  fallbackSessionId?: string,
): HarnessQuestionRequiredPayload | undefined {
  const runId = readStringField(data, 'run_id', 'runId') ?? fallbackRunId ?? ''
  const requestId = readStringField(data, 'request_id', 'requestId', 'id') ?? ''
  if (!runId || !requestId || !Array.isArray(data.questions)) return undefined
  const sessionId = readStringField(data, 'session_id', 'sessionId') ?? fallbackSessionId
  const title = readStringField(data, 'title')
  const description = readStringField(data, 'description')
  const expiresAt = readStringField(data, 'expires_at', 'expiresAt')
  const respondEndpoint = readStringField(data, 'respond_endpoint', 'respondEndpoint')
    ?? `/api/dsh/v1/runs/${encodeURIComponent(runId)}/questions/${encodeURIComponent(requestId)}`
  const questions: HarnessQuestionItem[] = []
  for (let idx = 0; idx < data.questions.length; idx += 1) {
    const rawQ = data.questions[idx]
    if (!isRecord(rawQ)) continue
    const id = readStringField(rawQ, 'id') ?? `q_${idx + 1}`
    const prompt = readStringField(rawQ, 'prompt', 'question', 'text')
    if (!prompt) continue
    const header = readStringField(rawQ, 'header', 'label')
    const multiSelect = typeof rawQ.multi_select === 'boolean'
      ? rawQ.multi_select
      : (typeof rawQ.multiSelect === 'boolean' ? rawQ.multiSelect : undefined)
    const allowFreeText = typeof rawQ.allow_free_text === 'boolean'
      ? rawQ.allow_free_text
      : (typeof rawQ.allowFreeText === 'boolean' ? rawQ.allowFreeText : undefined)
    let options: HarnessQuestionOption[] | undefined
    if (Array.isArray(rawQ.options)) {
      const parsedOpts: HarnessQuestionOption[] = []
      for (const rawOpt of rawQ.options) {
        if (typeof rawOpt === 'string' && rawOpt.trim().length > 0) {
          parsedOpts.push({ label: rawOpt.trim(), value: rawOpt.trim() })
          continue
        }
        if (!isRecord(rawOpt)) continue
        const label = readStringField(rawOpt, 'label', 'title', 'value', 'id')
        if (!label) continue
        const optId = readStringField(rawOpt, 'id')
        const value = readStringField(rawOpt, 'value')
        const optDesc = readStringField(rawOpt, 'description')
        parsedOpts.push({
          ...(optId ? { id: optId } : {}),
          label,
          ...(value ? { value } : {}),
          ...(optDesc ? { description: optDesc } : {}),
        })
      }
      if (parsedOpts.length > 0) options = parsedOpts
    }
    questions.push({
      id,
      prompt,
      ...(header ? { header } : {}),
      ...(multiSelect !== undefined ? { multi_select: multiSelect, multiSelect } : {}),
      ...(allowFreeText !== undefined ? { allow_free_text: allowFreeText, allowFreeText } : {}),
      ...(options ? { options } : {}),
    })
  }
  if (questions.length === 0) return undefined
  return {
    run_id: runId,
    runId,
    ...(sessionId ? { session_id: sessionId, sessionId } : {}),
    request_id: requestId,
    requestId,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    questions,
    ...(expiresAt ? { expires_at: expiresAt, expiresAt } : {}),
    respond_endpoint: respondEndpoint,
    respondEndpoint,
  }
}

function normalizeSubagentEvent(
  eventType: 'started' | 'finished',
  data: Record<string, unknown>,
  fallbackRunId?: string,
  fallbackSessionId?: string,
): HarnessSubagentEventPayload | undefined {
  const runId = readStringField(data, 'run_id', 'runId') ?? fallbackRunId ?? ''
  const subagentId = readStringField(data, 'subagent_id', 'subagentId', 'id') ?? ''
  if (!runId || !subagentId) return undefined
  const sessionId = readStringField(data, 'session_id', 'sessionId') ?? fallbackSessionId
  const role = readStringField(data, 'role')
  const title = readStringField(data, 'title', 'name')
  const task = readStringField(data, 'task', 'description')
  const parentSubagentId = readStringField(data, 'parent_subagent_id', 'parentSubagentId')
  const rawStatus = readStringField(data, 'status')
  const status: HarnessSubagentEventPayload['status'] = eventType === 'started'
    ? 'running'
    : (rawStatus === 'failed' || rawStatus === 'cancelled' ? rawStatus : 'completed')
  const summary = readStringField(data, 'summary', 'result')
  const error = readStringField(data, 'error')
  const durationRaw = data.duration_ms ?? data.durationMs
  const durationMs = typeof durationRaw === 'number' && Number.isFinite(durationRaw) && durationRaw >= 0
    ? durationRaw
    : undefined
  const startedAt = readStringField(data, 'started_at', 'startedAt')
  const finishedAt = readStringField(data, 'finished_at', 'finishedAt')
  return {
    type: eventType,
    run_id: runId,
    runId,
    ...(sessionId ? { session_id: sessionId, sessionId } : {}),
    subagent_id: subagentId,
    subagentId,
    ...(role ? { role } : {}),
    ...(title ? { title } : {}),
    ...(task ? { task } : {}),
    ...(parentSubagentId ? { parent_subagent_id: parentSubagentId, parentSubagentId } : {}),
    status,
    ...(summary ? { summary } : {}),
    ...(error ? { error } : {}),
    ...(durationMs !== undefined ? { duration_ms: durationMs, durationMs } : {}),
    ...(startedAt ? { started_at: startedAt } : {}),
    ...(finishedAt ? { finished_at: finishedAt } : {}),
  }
}

function normalizeTeamTaskUpdatedEvent(
  data: Record<string, unknown>,
  fallbackRunId?: string,
  fallbackSessionId?: string,
): HarnessTeamTaskUpdatedPayload | undefined {
  const runId = readStringField(data, 'run_id', 'runId') ?? fallbackRunId ?? ''
  const taskId = readStringField(data, 'task_id', 'taskId', 'id') ?? ''
  if (!runId || !taskId) return undefined
  const sessionId = readStringField(data, 'session_id', 'sessionId') ?? fallbackSessionId
  const teamId = readStringField(data, 'team_id', 'teamId')
  const title = readStringField(data, 'title', 'name')
  const assignee = readStringField(data, 'assignee', 'owner')
  const status = readStringField(data, 'status') ?? 'in_progress'
  const summary = readStringField(data, 'summary', 'message')
  const progress = typeof data.progress === 'number' && Number.isFinite(data.progress)
    ? data.progress
    : undefined
  const updatedAt = readStringField(data, 'updated_at', 'updatedAt')
  return {
    run_id: runId,
    runId,
    ...(sessionId ? { session_id: sessionId, sessionId } : {}),
    ...(teamId ? { team_id: teamId, teamId } : {}),
    task_id: taskId,
    taskId,
    ...(title ? { title } : {}),
    ...(assignee ? { assignee } : {}),
    status,
    ...(summary ? { summary } : {}),
    ...(progress !== undefined ? { progress } : {}),
    ...(updatedAt ? { updated_at: updatedAt, updatedAt } : {}),
  }
}

let localIdCounter = 0

function createLocalId(prefix: string): string {
  localIdCounter += 1
  const timePart = Date.now().toString(36)
  const randPart = Math.floor(Math.random() * 0x1_0000_0000).toString(36)
  return `${prefix}-${timePart}-${localIdCounter.toString(36)}-${randPart}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readStringField(record: Record<string, unknown>, ...keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const val = record[key]
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }
  return undefined
}

function normalizeBaseUrl(raw?: string): string {
  const candidate = typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : DEFAULT_BASE_URL
  return candidate.replace(/\/+$/, '') || DEFAULT_BASE_URL
}

/**
 * Reject raw LLM provider API key headers or secret key values in `authHeaders` / `getAuthHeaders()`.
 * Permits host-app BFF/JWT headers such as `Authorization: Bearer <jwt>` or `X-CSRF-Token`.
 */
export function assertSafeAuthHeaders(headers?: Readonly<Record<string, string>> | null): void {
  if (!headers) return
  for (const [rawKey, rawValue] of Object.entries(headers)) {
    const lower = rawKey.trim().toLowerCase()
    if (
      FORBIDDEN_PROVIDER_HEADER_SET.has(lower)
      || lower.includes('api-key')
      || lower.includes('apikey')
      || lower.includes('provider-key')
      || lower.includes('supplier-key')
    ) {
      throw new Error(
        `Forbidden provider API key header "${rawKey}" cannot be sent from browser/SDK code; keep model keys on the server.`,
      )
    }
    if (FORBIDDEN_PROVIDER_KEY_VALUE_RE.test(String(rawValue ?? ''))) {
      throw new Error(
        `Forbidden provider API key value detected in header "${rawKey}"; raw supplier keys must never be sent from browser code.`,
      )
    }
  }
}

/**
 * Reject forbidden credential headers or supplier API keys in ordinary browser/SDK `headers`.
 * Throws immediately when any header name or value carries forbidden credentials.
 */
export function assertSafeBrowserHeaders(headers?: Readonly<Record<string, string>>): void {
  if (!headers) return
  for (const [rawKey, rawValue] of Object.entries(headers)) {
    const lower = rawKey.trim().toLowerCase()
    if (lower === 'cookie') continue
    if (
      FORBIDDEN_HEADER_SET.has(lower)
      || lower.includes('api-key')
      || lower.includes('apikey')
      || lower.includes('secret')
    ) {
      throw new Error(
        `Forbidden credential header "${rawKey}" cannot be sent from browser/SDK code; route through a same-origin BFF or use authHeaders/getAuthHeaders for host JWTs.`,
      )
    }
    if (FORBIDDEN_CREDENTIAL_VALUE_RE.test(rawValue)) {
      throw new Error(
        `Forbidden credential value detected in header "${rawKey}"; supplier keys and bearer tokens must never be sent in ordinary headers.`,
      )
    }
  }
}

const SAFE_TRUSTED_BFF_ROLE_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
const MAX_TRUSTED_BFF_ROLES = 16

/**
 * Normalize role list into deterministic sanitized, deduplicated, capped (<=16),
 * lexicographically sorted comma-joined string for `HARNESS_AUTH_MODE=trusted-bff` v2 signing.
 */
export function normalizeTrustedBffRoles(roles?: readonly string[] | string): string {
  const parts = typeof roles === 'string'
    ? roles.split(',')
    : (Array.isArray(roles) ? roles.flatMap(entry => String(entry ?? '').split(',')) : [])
  const unique: string[] = []
  const seen = new Set<string>()
  for (const raw of parts) {
    if (unique.length >= MAX_TRUSTED_BFF_ROLES) break
    const clean = String(raw ?? '').trim()
    if (clean.length === 0 || !SAFE_TRUSTED_BFF_ROLE_RE.test(clean) || seen.has(clean)) continue
    seen.add(clean)
    unique.push(clean)
  }
  return unique.sort().join(',')
}

/**
 * Build the deterministic canonical string for `HARNESS_AUTH_MODE=trusted-bff`:
 * - v1 (default): `${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}`
 * - v2:           `${timestamp}.${tenant}.${actor}.${normalizedRoles}.${METHOD}.${pathname}`
 */
export function buildTrustedBffCanonicalPayload(
  input: Omit<SignTrustedBffHeadersInput, 'secret'>,
): TrustedBffCanonicalPayload {
  const actor = String(input.actor ?? '').trim()
  if (actor.length === 0) {
    throw new Error('signTrustedBffHeaders requires a non-empty actor.')
  }
  const tenant = String(input.tenant ?? '').trim() || 'default'
  const method = String(input.method ?? 'GET').trim().toUpperCase() || 'GET'
  const rawPath = String(input.pathname ?? '/').trim()
  const pathOnly = rawPath.split('?')[0]?.split('#')[0]?.trim() ?? '/'
  const withLeadingSlash = pathOnly.length === 0
    ? '/'
    : (pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`)
  const pathname = withLeadingSlash.replace(/\/+$/, '') || '/'
  const timestamp =
    input.timestamp !== undefined && String(input.timestamp).trim().length > 0
      ? String(input.timestamp).trim()
      : String(Math.floor(Date.now() / 1000))
  const signatureVersion: TrustedBffSignatureVersion = input.signatureVersion === 'v2' ? 'v2' : 'v1'
  const keyId = typeof input.keyId === 'string' && input.keyId.trim().length > 0
    ? input.keyId.trim()
    : undefined
  const normalizedRoles = normalizeTrustedBffRoles(input.roles)

  const canonical = signatureVersion === 'v2'
    ? `${timestamp}.${tenant}.${actor}.${normalizedRoles}.${method}.${pathname}`
    : `${timestamp}.${tenant}.${actor}.${method}.${pathname}`

  return {
    canonical,
    actor,
    tenant,
    method,
    pathname,
    timestamp,
    signatureVersion,
    ...(signatureVersion === 'v2' || normalizedRoles.length > 0 ? { normalizedRoles } : {}),
    ...(keyId ? { keyId } : {}),
  }
}

/**
 * Sign `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 headers using standard WebCrypto (`crypto.subtle`),
 * compatible with Node.js >= 20, Edge runtimes, and browsers (zero `node:*` imports).
 *
 * Security note: intended strictly for server-side BFF proxies. Never bundle `HARNESS_BFF_HMAC_SECRET`
 * into browser client code.
 */
export async function signTrustedBffHeaders(
  input: SignTrustedBffHeadersInput,
): Promise<TrustedBffHeaders> {
  if (typeof input.secret !== 'string' || input.secret.length === 0) {
    throw new Error('signTrustedBffHeaders requires a non-empty secret.')
  }
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error(
      'WebCrypto SubtleCrypto (globalThis.crypto.subtle) is unavailable in this runtime.',
    )
  }

  const built = buildTrustedBffCanonicalPayload(input)
  const encoder = new TextEncoder()
  const key = await subtle.importKey(
    'raw',
    encoder.encode(input.secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signatureBytes = new Uint8Array(
    await subtle.sign('HMAC', key, encoder.encode(built.canonical)),
  )
  const hex = Array.from(signatureBytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return {
    'X-Fyra-Actor': built.actor,
    'X-Fyra-Tenant': built.tenant,
    'X-Fyra-Timestamp': built.timestamp,
    'X-Fyra-Signature': `sha256=${hex}`,
    ...(built.keyId ? { 'X-Fyra-Key-Id': built.keyId } : {}),
    ...(built.signatureVersion === 'v2' ? { 'X-Fyra-Signature-Version': 'v2' as const } : {}),
    ...(built.normalizedRoles && built.normalizedRoles.length > 0
      ? { 'X-Fyra-Roles': built.normalizedRoles }
      : {}),
  }
}

function extractExtension(filename: string): string {
  const clean = filename.trim().toLowerCase()
  const dotIdx = clean.lastIndexOf('.')
  if (dotIdx <= 0 || dotIdx === clean.length - 1) return ''
  return clean.slice(dotIdx)
}

/**
 * Validate an attachment before sending it to FyraHarness Server Mode.
 * Enforces safe extensions, MIME allowlist, and size limits (2 MiB for images/text, 10 MiB for documents).
 */
export function validateAttachment(attachment: HarnessAttachment): AttachmentValidationResult {
  const name = typeof attachment.name === 'string' ? attachment.name.trim() : ''
  if (name.length === 0 || name.length > MAX_ATTACHMENT_NAME_LEN) {
    return { ok: false, reason: `Attachment name must be 1..${MAX_ATTACHMENT_NAME_LEN} characters.` }
  }
  if (name.includes('\0') || name.includes('..') || name.includes('/') || name.includes('\\')) {
    return { ok: false, reason: 'Attachment name contains unsafe path characters.' }
  }

  const ext = extractExtension(name)
  if (ext.length > 0 && BLOCKED_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `Executable or script file extension "${ext}" is blocked.` }
  }

  const rawMime = attachment.mimeType ?? attachment.mime_type ?? ''
  const mime = rawMime.split(';')[0]?.trim().toLowerCase() ?? ''
  if (mime.length === 0) {
    return { ok: false, reason: 'Attachment MIME type is required.' }
  }
  if (BLOCKED_MIMES.has(mime)) {
    return { ok: false, reason: `MIME type "${mime}" is blocked for security reasons.` }
  }

  const isImage = ALLOWED_IMAGE_MIMES.has(mime)
  const isText = ALLOWED_TEXT_MIMES.has(mime)
  const isDocument = ALLOWED_DOCUMENT_MIMES.has(mime)
  if (!isImage && !isText && !isDocument) {
    return { ok: false, reason: `Unsupported MIME type "${mime}".` }
  }

  const rawSize = attachment.sizeBytes ?? attachment.size_bytes ?? 0
  if (typeof rawSize !== 'number' || !Number.isFinite(rawSize) || rawSize < 0) {
    return { ok: false, reason: 'Attachment sizeBytes must be a non-negative finite number.' }
  }

  const maxBytes = isDocument ? MAX_DOCUMENT_BYTES : MAX_IMAGE_OR_TEXT_BYTES
  if (rawSize > maxBytes) {
    const limitLabel = isDocument ? '10 MiB' : '2 MiB'
    return { ok: false, reason: `Attachment "${name}" exceeds the ${limitLabel} size limit.` }
  }

  const rawDataUrl = attachment.dataUrl ?? attachment.data_url
  if (rawDataUrl !== undefined && rawDataUrl.length > 0) {
    if (!isImage) {
      return { ok: false, reason: 'dataUrl preview is only permitted for allowed image attachments.' }
    }
    if (rawDataUrl.length > MAX_IMAGE_OR_TEXT_BYTES || !IMAGE_DATA_URL_RE.test(rawDataUrl)) {
      return { ok: false, reason: 'Image dataUrl must be a valid base64 PNG/JPEG/WebP/GIF within 2 MiB.' }
    }
  }

  return { ok: true }
}

function serializeAttachmentForWire(attachment: HarnessAttachment): Record<string, unknown> {
  const mime = (attachment.mimeType ?? attachment.mime_type ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  const sizeBytes = attachment.sizeBytes ?? attachment.size_bytes ?? 0
  const textExcerpt = attachment.textExcerpt ?? attachment.text_excerpt
  const dataUrl = attachment.dataUrl ?? attachment.data_url
  const payload: Record<string, unknown> = {
    ...(attachment.id ? { id: attachment.id } : {}),
    name: attachment.name.trim(),
    mime_type: mime,
    size_bytes: Math.floor(sizeBytes),
    ...(attachment.kind ? { kind: attachment.kind } : {}),
    ...(textExcerpt !== undefined && textExcerpt.length > 0 ? { text_excerpt: textExcerpt } : {}),
    ...(dataUrl !== undefined && dataUrl.length > 0 ? { data_url: dataUrl } : {}),
  }
  return payload
}

function serializeActiveAppContext(ctx: ActiveAppContext | null | undefined): Record<string, unknown> | undefined {
  if (!ctx) return undefined
  const appId = ctx.appId ?? ctx.app_id
  if (!appId || appId.trim().length === 0) return undefined
  const routePath = ctx.routePath ?? ctx.route_path
  const aiPresetId = ctx.aiPresetId ?? ctx.ai_preset_id
  return {
    app_id: appId.trim(),
    ...(ctx.title ? { title: ctx.title } : {}),
    ...(ctx.category ? { category: ctx.category } : {}),
    ...(routePath ? { route_path: routePath } : {}),
    ...(aiPresetId ? { ai_preset_id: aiPresetId } : {}),
  }
}

function mergePlainObjects(
  ...objects: ReadonlyArray<Readonly<Record<string, unknown>> | null | undefined>
): Record<string, unknown> | undefined {
  const merged: Record<string, unknown> = {}
  let hasEntries = false
  for (const obj of objects) {
    if (!isRecord(obj)) continue
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        merged[k] = v
        hasEntries = true
      }
    }
  }
  return hasEntries ? merged : undefined
}

function parseRawSseFrame(block: string): HarnessSseEvent | 'DONE' | null {
  const lines = block.split('\n')
  let eventName = 'message'
  const dataLines: string[] = []
  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line.length === 0 || line.startsWith(':')) continue
    if (line.startsWith('event:')) {
      const candidate = line.slice(6).trim()
      if (candidate.length > 0) eventName = candidate
    } else if (line.startsWith('data:')) {
      const value = line.slice(5)
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value)
    }
  }
  if (dataLines.length === 0) return null
  const rawData = dataLines.join('\n')
  if (rawData.trim() === '[DONE]') return 'DONE'
  let parsed: unknown = rawData
  try {
    parsed = JSON.parse(rawData)
  } catch {
    parsed = rawData
  }
  return {
    event: eventName,
    data: parsed,
    rawData,
  }
}

/**
 * Incrementally parse a UTF-8 Server-Sent Events HTTP response stream.
 * Handles chunk splits across UTF-8 code points, `\r\n` and `\n`, multiline `data:`,
 * `event:` headers, `[DONE]` sentinels, and `AbortSignal` cancellation.
 */
export async function parseSseStream(
  response: Response,
  onEvent: (event: HarnessSseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return
  const body = response.body
  if (!body) {
    const text = await response.text()
    const normalized = text.replaceAll('\r\n', '\n')
    for (const block of normalized.split('\n\n')) {
      if (signal?.aborted) return
      const trimmed = block.trim()
      if (trimmed.length === 0) continue
      const parsed = parseRawSseFrame(trimmed)
      if (parsed === 'DONE') return
      if (parsed !== null) onEvent(parsed)
    }
    return
  }

  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let doneSentinel = false

  const onAbort = (): void => {
    void reader.cancel().catch(() => {})
  }
  signal?.addEventListener('abort', onAbort, { once: true })

  const drainBuffer = (): boolean => {
    let sepIdx = buffer.indexOf('\n\n')
    while (sepIdx !== -1 && !signal?.aborted) {
      const rawBlock = buffer.slice(0, sepIdx)
      buffer = buffer.slice(sepIdx + 2)
      const parsed = parseRawSseFrame(rawBlock)
      if (parsed === 'DONE') {
        return true
      }
      if (parsed !== null) {
        onEvent(parsed)
      }
      sepIdx = buffer.indexOf('\n\n')
    }
    return false
  }

  try {
    while (!doneSentinel && !signal?.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll('\r\n', '\n')
      if (drainBuffer()) {
        doneSentinel = true
      }
    }
    if (!doneSentinel && !signal?.aborted) {
      buffer = (buffer + decoder.decode()).replaceAll('\r\n', '\n')
      if (!drainBuffer()) {
        const trailing = buffer.trim()
        if (trailing.length > 0) {
          const parsed = parseRawSseFrame(trailing)
          if (parsed !== null && parsed !== 'DONE') {
            onEvent(parsed)
          }
        }
      }
    }
  } catch (err: unknown) {
    if (signal?.aborted) return
    throw err
  } finally {
    signal?.removeEventListener('abort', onAbort)
    try {
      reader.releaseLock()
    } catch {
      // Ignore already released stream reader locks.
    }
  }
}

function normalizeProposal(raw: unknown): HarnessProposal | undefined {
  if (!isRecord(raw)) return undefined
  const proposalId = readStringField(raw, 'proposalId', 'proposal_id')
  if (!proposalId) return undefined
  const rawBaseRev = raw.baseRevision ?? raw.base_revision
  const baseRevision: string | number =
    typeof rawBaseRev === 'number' || typeof rawBaseRev === 'string' ? rawBaseRev : 1
  const rawOps = Array.isArray(raw.operations) ? raw.operations : []
  const operations = rawOps.filter((op): op is Record<string, unknown> => isRecord(op))
  const rawHighlights = Array.isArray(raw.highlightedNodeIds) ? raw.highlightedNodeIds : []
  const highlightedNodeIds = rawHighlights.filter((id): id is string => typeof id === 'string')
  const rawChanges = Array.isArray(raw.changes) ? raw.changes : undefined
  const changes: HarnessProposalChange[] | undefined = rawChanges
    ? rawChanges
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry, idx) => ({
        id: readStringField(entry, 'id') ?? `chg-${idx + 1}`,
        category: readStringField(entry, 'category') ?? 'component',
        operation: readStringField(entry, 'operation') ?? 'update',
        targetLabel: readStringField(entry, 'targetLabel') ?? 'node',
        detailZh: readStringField(entry, 'detailZh') ?? '',
      }))
    : undefined
  const riskLevel = readStringField(raw, 'riskLevel', 'risk_level')
  const rollbackPlanZh = readStringField(raw, 'rollbackPlanZh', 'rollback_plan_zh')
  const compiler = readStringField(raw, 'compiler')
  const compilerHealed = typeof raw.compilerHealed === 'boolean' ? raw.compilerHealed : undefined

  // Client-side defense in depth: proposals are strictly read-only sandbox previews.
  return {
    proposalId,
    baseRevision,
    canApply: false,
    sandboxOnly: true,
    operationCount: typeof raw.operationCount === 'number' ? raw.operationCount : operations.length,
    highlightedNodeIds,
    operations,
    ...(changes ? { changes } : {}),
    summaryZh: readStringField(raw, 'summaryZh', 'summary') ?? '',
    ...(riskLevel ? { riskLevel } : {}),
    ...(rollbackPlanZh ? { rollbackPlanZh } : {}),
    ...(compiler ? { compiler } : {}),
    ...(compilerHealed !== undefined ? { compilerHealed } : {}),
    status: 'pending',
  }
}

function normalizeSessionDetail(raw: unknown): HarnessSessionDetail | undefined {
  if (!isRecord(raw)) return undefined
  const sessionId = readStringField(raw, 'session_id', 'sessionId')
  if (!sessionId) return undefined
  const rawMessages = Array.isArray(raw.messages) ? raw.messages : []
  const messages: HarnessSessionMessage[] = rawMessages
    .filter((entry): entry is Record<string, unknown> => isRecord(entry))
    .map((entry, idx) => {
      const role = entry.role === 'assistant' ? 'assistant' : 'user'
      const kind = readStringField(entry, 'kind')
      const proposalId = readStringField(entry, 'proposal_id')
      const engine = readStringField(entry, 'engine')
      const operationId = readStringField(entry, 'operation_id')
      const compiler = readStringField(entry, 'compiler')
      const toolCalls = Array.isArray(entry.tool_calls)
        ? entry.tool_calls.filter((t): t is string => typeof t === 'string')
        : undefined
      const attachments = Array.isArray(entry.attachments)
        ? (entry.attachments.filter(isRecord) as unknown as HarnessAttachment[])
        : undefined
      const reasoningContent = typeof entry.reasoning_content === 'string'
        ? entry.reasoning_content
        : (typeof entry.reasoningContent === 'string' ? entry.reasoningContent : undefined)
      return {
        id: readStringField(entry, 'id') ?? `m-${idx + 1}`,
        role,
        content: typeof entry.content === 'string' ? entry.content : '',
        ...(reasoningContent ? { reasoning_content: reasoningContent, reasoningContent } : {}),
        created_at: readStringField(entry, 'created_at') ?? new Date().toISOString(),
        ...(kind ? { kind } : {}),
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
        ...(proposalId ? { proposal_id: proposalId } : {}),
        ...(engine ? { engine } : {}),
        ...(operationId ? { operation_id: operationId } : {}),
        ...(compiler ? { compiler } : {}),
        ...(isRecord(entry.active_app_context) ? { active_app_context: entry.active_app_context } : {}),
        ...(toolCalls && toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      }
    })
  const appId = readStringField(raw, 'app_id', 'appId')
  const agentPresetId = readStringField(raw, 'agent_preset_id', 'agentPresetId')
  const archived = typeof raw.archived === 'boolean' ? raw.archived : undefined
  const pinned = typeof raw.pinned === 'boolean' ? raw.pinned : undefined
  const workspaceId = readStringField(raw, 'workspace_id', 'workspaceId')
  const workspaceName = readStringField(raw, 'workspace_name', 'workspaceName')
  const scopeKey = readStringField(raw, 'scope_key', 'scopeKey')
  const forkedFrom = readStringField(raw, 'forked_from', 'forkedFrom')
  return {
    session_id: sessionId,
    page_id: typeof raw.page_id === 'string' ? raw.page_id : '',
    ...(appId ? { app_id: appId } : {}),
    ...(agentPresetId ? { agent_preset_id: agentPresetId } : {}),
    title: typeof raw.title === 'string' ? raw.title : sessionId,
    ...(archived !== undefined ? { archived } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    ...(workspaceId ? { workspace_id: workspaceId, workspaceId } : {}),
    ...(workspaceName ? { workspace_name: workspaceName, workspaceName } : {}),
    ...(scopeKey ? { scope_key: scopeKey, scopeKey } : {}),
    ...(forkedFrom ? { forked_from: forkedFrom, forkedFrom } : {}),
    messages,
    memory_summary_zh: typeof raw.memory_summary_zh === 'string' ? raw.memory_summary_zh : '',
    turn_count: typeof raw.turn_count === 'number' ? raw.turn_count : 0,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : null,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : null,
    storage: typeof raw.storage === 'string' ? raw.storage : 'jsonl',
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (isRecord(body)) {
      const nestedError = isRecord(body.error) ? body.error : undefined
      const msg = (nestedError ? readStringField(nestedError, 'message', 'error') : undefined)
        ?? readStringField(body, 'message', 'error')
      const code = (nestedError ? readStringField(nestedError, 'code') : undefined)
        ?? readStringField(body, 'code')
      if (msg && code) return `${code}: ${msg}`
      if (msg) return msg
      if (code) return code
    }
  } catch {
    // Fall back to HTTP status text.
  }
  return `FyraHarness Server Mode HTTP ${response.status}`
}

/**
 * Create a zero-dependency isomorphic HTTP/SSE client for FyraHarness Server Mode (`/api/dsh/v1/*`).
 * Supports both same-origin cookie BFFs (`credentials: 'include'`) and standalone non-FyraBase deployments
 * via configurable `credentials`, `authHeaders` / `getAuthHeaders()`, and generic `scopeContext`.
 */
export function createHarnessWebClient(options: HarnessWebClientOptions = {}): HarnessWebClient {
  assertSafeBrowserHeaders(options.headers)
  assertSafeAuthHeaders(options.authHeaders)

  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const defaultCredentials: HarnessCredentialsMode = options.credentials ?? DEFAULT_CREDENTIALS
  const defaultAppId = options.appId?.trim() || undefined
  const defaultAgentPresetId = options.agentPresetId?.trim() || undefined
  const defaultTenantId = options.tenantId?.trim() || undefined
  const defaultUserId = options.userId?.trim() || undefined
  const defaultModel = options.model?.trim() || undefined
  const defaultDeploymentRef = options.deploymentRef?.trim() || undefined
  const defaultReasoningEffort = options.reasoningEffort?.trim() || undefined
  const baseHeaders: Readonly<Record<string, string>> = options.headers ? { ...options.headers } : {}
  const baseAuthHeaders: Readonly<Record<string, string>> = options.authHeaders ? { ...options.authHeaders } : {}
  const getAuthHeaders: HarnessAuthHeadersProvider | undefined = options.getAuthHeaders
  const defaultScopeContext = options.scopeContext
  const scopeContextProvider: HarnessScopeContextProvider | undefined = options.scopeContextProvider
  const defaultWorkspaceContext = options.workspaceContext
  const contextProvider = options.contextProvider

  const resolveFetch = (): HarnessFetchLike => {
    if (options.fetchImpl) return options.fetchImpl
    const globalFetch = globalThis.fetch
    return (input: string, init?: RequestInit) => globalFetch(input, init)
  }

  const buildHeaders = async (
    extraHeaders?: Readonly<Record<string, string>>,
    appIdOverride?: string,
    acceptHeader?: string,
    hasJsonBody?: boolean,
    tenantIdOverride?: string,
    userIdOverride?: string,
  ): Promise<Record<string, string>> => {
    assertSafeBrowserHeaders(extraHeaders)
    const dynamicAuth = getAuthHeaders ? await getAuthHeaders() : undefined
    assertSafeAuthHeaders(dynamicAuth)

    const merged: Record<string, string> = {
      ...baseAuthHeaders,
      ...(dynamicAuth ?? {}),
      ...baseHeaders,
      ...(extraHeaders ?? {}),
    }
    const effectiveAppId = appIdOverride ?? defaultAppId
    if (effectiveAppId) {
      merged['X-Fyra-App-Id'] = effectiveAppId
    }
    const effectiveTenantId = tenantIdOverride ?? defaultTenantId
    if (effectiveTenantId) {
      merged['X-Fyra-Tenant-Id'] = effectiveTenantId
    }
    const effectiveUserId = userIdOverride ?? defaultUserId
    if (effectiveUserId) {
      merged['X-Fyra-User-Id'] = effectiveUserId
    }
    if (acceptHeader) {
      merged.Accept = acceptHeader
    }
    if (hasJsonBody) {
      merged['Content-Type'] = 'application/json'
    }
    assertSafeAuthHeaders(merged)
    return merged
  }

  const requestJson = async <T>(
    path: string,
    init: {
      readonly method?: string
      readonly body?: unknown
      readonly headers?: Readonly<Record<string, string>>
      readonly appId?: string
      readonly tenantId?: string
      readonly userId?: string
      readonly signal?: AbortSignal
    } = {},
  ): Promise<T> => {
    const hasBody = init.body !== undefined
    const fetchFn = resolveFetch()
    const resolvedHeaders = await buildHeaders(
      init.headers,
      init.appId,
      'application/json',
      hasBody,
      init.tenantId,
      init.userId,
    )
    const response = await fetchFn(`${baseUrl}${path}`, {
      method: init.method ?? 'GET',
      credentials: defaultCredentials,
      headers: resolvedHeaders,
      ...(hasBody ? { body: JSON.stringify(init.body) } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
    })
    if (!response.ok) {
      throw new Error(await readErrorMessage(response))
    }
    return (await response.json()) as T
  }

  const resolveContext = async (
    explicitContext: ActiveAppContext | null | undefined,
  ): Promise<ActiveAppContext | null | undefined> => {
    if (explicitContext !== undefined) return explicitContext
    if (!contextProvider) return undefined
    return await contextProvider()
  }

  const resolveScopeContext = async (
    explicitScope: HarnessScopeContext | null | undefined,
  ): Promise<Record<string, unknown> | undefined> => {
    if (explicitScope === null) return undefined
    const provided = scopeContextProvider ? await scopeContextProvider() : undefined
    return mergePlainObjects(defaultScopeContext, provided, explicitScope)
  }

  const resolveWorkspaceContext = (
    explicitWorkspace: Readonly<Record<string, unknown>> | null | undefined,
  ): Record<string, unknown> | undefined => {
    if (explicitWorkspace === null) return undefined
    return mergePlainObjects(defaultWorkspaceContext, explicitWorkspace)
  }

  const validateAttachmentsOrThrow = (attachments?: readonly HarnessAttachment[]): readonly Record<string, unknown>[] | undefined => {
    if (!attachments || attachments.length === 0) return undefined
    const serialized: Record<string, unknown>[] = []
    for (const item of attachments) {
      const verdict = validateAttachment(item)
      if (!verdict.ok) {
        throw new Error(verdict.reason)
      }
      serialized.push(serializeAttachmentForWire(item))
    }
    return serialized
  }

  const executeStreamRequest = async (opts: {
    readonly endpointPath: string
    readonly sessionId: string
    readonly payload: Record<string, unknown>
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
  }): Promise<StreamResult> => {
    const fetchFn = resolveFetch()
    const resolvedHeaders = await buildHeaders(opts.headers, opts.appId, 'text/event-stream', true)
    const response = await fetchFn(`${baseUrl}${opts.endpointPath}`, {
      method: 'POST',
      credentials: defaultCredentials,
      headers: resolvedHeaders,
      body: JSON.stringify(opts.payload),
      ...(opts.signal ? { signal: opts.signal } : {}),
    })

    if (!response.ok) {
      throw new Error(await readErrorMessage(response))
    }

    const events: HarnessSseEvent[] = []
    const traceMap = new Map<string, HarnessToolTrace>()
    let runId: string | undefined
    let operationId: string | undefined
    let resolvedAppId: string | undefined = opts.appId
    let resolvedPresetId: string | undefined = typeof opts.payload.agent_preset_id === 'string'
      ? opts.payload.agent_preset_id
      : undefined
    let engine: string | undefined
    let model: string | undefined = typeof opts.payload.model === 'string'
      ? opts.payload.model
      : undefined
    let accumulatedText = ''
    let doneReplyText = ''
    let accumulatedReasoning = ''
    let doneReasoningText = ''
    let cancelled = Boolean(opts.signal?.aborted)
    let proposal: HarnessProposal | undefined
    let session: HarnessSessionDetail | undefined
    let awaitingClientTools = false
    let pendingClientTools: HarnessClientToolRequiredEvent | undefined
    let clientToolRounds: number | undefined
    let streamError: string | undefined
    const approvalRequests: HarnessApprovalRequiredPayload[] = []
    const questionRequests: HarnessQuestionRequiredPayload[] = []
    const subagentEvents: HarnessSubagentEventPayload[] = []
    const teamTaskEvents: HarnessTeamTaskUpdatedPayload[] = []
    const requestedExecutionMode = typeof opts.payload.execution_mode === 'string'
      ? (opts.payload.execution_mode as HarnessExecutionMode)
      : undefined
    const requestedAgentTeamEnabled = typeof opts.payload.agent_team_enabled === 'boolean'
      ? opts.payload.agent_team_enabled
      : undefined

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    if (!contentType.includes('text/event-stream')) {
      const jsonBody: unknown = await response.json()
      if (isRecord(jsonBody)) {
        operationId = readStringField(jsonBody, 'operation_id')
        resolvedAppId = readStringField(jsonBody, 'app_id') ?? resolvedAppId
        resolvedPresetId = readStringField(jsonBody, 'agent_preset_id') ?? resolvedPresetId
        engine = readStringField(jsonBody, 'engine')
        model = readStringField(jsonBody, 'model') ?? model
        doneReplyText = readStringField(jsonBody, 'reply_zh', 'reply') ?? ''
        doneReasoningText = readStringField(jsonBody, 'reasoning_content', 'reasoningContent') ?? ''
        session = normalizeSessionDetail(jsonBody.session)
      }
      return {
        ok: true,
        sessionId: opts.sessionId,
        ...(runId ? { runId } : {}),
        ...(operationId ? { operationId } : {}),
        ...(resolvedAppId ? { appId: resolvedAppId } : {}),
        ...(resolvedPresetId ? { agentPresetId: resolvedPresetId } : {}),
        ...(engine ? { engine } : {}),
        ...(model ? { model } : {}),
        text: doneReplyText,
        ...(doneReasoningText ? { reasoningText: doneReasoningText } : {}),
        cancelled,
        toolTraces: [],
        ...(session ? { session } : {}),
        events,
      }
    }

    const handleFrame = (frame: HarnessSseEvent): void => {
      events.push(frame)
      opts.onEvent?.(frame)
      const data = isRecord(frame.data) ? frame.data : undefined
      if (!data) return

      const frameRunId = readStringField(data, 'run_id', 'runId')
      if (frameRunId) runId = frameRunId
      const frameOpId = readStringField(data, 'operation_id', 'operationId')
      if (frameOpId) operationId = frameOpId
      const frameAppId = readStringField(data, 'app_id', 'appId')
      if (frameAppId) resolvedAppId = frameAppId
      const framePresetId = readStringField(data, 'agent_preset_id', 'agentPresetId')
      if (framePresetId) resolvedPresetId = framePresetId
      const frameEngine = readStringField(data, 'engine')
      if (frameEngine) engine = frameEngine
      const frameModel = readStringField(data, 'model')
      if (frameModel) model = frameModel

      switch (frame.event) {
        case 'message.delta':
        case 'text.delta':
        case 'delta': {
          const delta = typeof data.delta === 'string'
            ? data.delta
            : (typeof data.content === 'string' ? data.content : '')
          if (delta.length > 0) {
            accumulatedText += delta
            opts.onDelta?.(delta)
          }
          break
        }
        case 'reasoning.delta': {
          const rDelta = typeof data.delta === 'string'
            ? data.delta
            : (typeof data.content === 'string'
              ? data.content
              : (typeof data.text === 'string' ? data.text : ''))
          if (rDelta.length > 0) {
            accumulatedReasoning += rDelta
            opts.onReasoningDelta?.(rDelta)
          }
          break
        }
        case 'status': {
          const phase = readStringField(data, 'phase')
          const statusMsg = readStringField(data, 'message', 'label', 'status')
          if (statusMsg) {
            const payload: HarnessStatusEventPayload = {
              ...(runId ? { run_id: runId, runId } : {}),
              ...(phase ? { phase } : {}),
              message: statusMsg,
              label: statusMsg,
            }
            opts.onStatus?.(payload)
          }
          break
        }
        case 'tool.call': {
          const toolName = readStringField(data, 'tool_name', 'toolName') ?? 'tool'
          const callId = readStringField(data, 'call_id', 'callId') ?? createLocalId('call')
          const trace: HarnessToolTrace = {
            callId,
            toolName,
            status: 'running',
            readOnly: data.read_only !== false,
            data,
          }
          traceMap.set(callId, trace)
          opts.onToolCall?.(trace)
          break
        }
        case 'tool.result': {
          const toolName = readStringField(data, 'tool_name', 'toolName') ?? 'tool'
          const callId = readStringField(data, 'call_id', 'callId') ?? createLocalId('call')
          const existing = traceMap.get(callId)
          const okFlag = data.ok !== false
          const traceSummary = readStringField(data, 'title', 'summary')
          const stripped = data.attachments_stripped === true || data.attachmentsStripped === true
          const trace: HarnessToolTrace = {
            callId,
            toolName: existing?.toolName ?? toolName,
            status: okFlag ? 'completed' : 'failed',
            readOnly: existing?.readOnly ?? true,
            ...(traceSummary ? { summary: traceSummary } : {}),
            ...(stripped ? { attachmentsStripped: true } : {}),
            data,
          }
          traceMap.set(callId, trace)
          opts.onToolResult?.(trace)
          break
        }
        case 'client_tool.required': {
          const parsedRequired = normalizeClientToolRequiredEvent(data, runId, opts.sessionId)
          if (parsedRequired) {
            if (!runId) runId = parsedRequired.run_id
            awaitingClientTools = true
            pendingClientTools = parsedRequired
            opts.onClientToolRequired?.(parsedRequired)
          }
          break
        }
        case 'approval.required': {
          const parsedApproval = normalizeApprovalRequiredEvent(data, runId, opts.sessionId)
          if (parsedApproval) {
            if (!runId) runId = parsedApproval.run_id
            approvalRequests.push(parsedApproval)
            opts.onApprovalRequired?.(parsedApproval)
          }
          break
        }
        case 'question.required': {
          const parsedQuestion = normalizeQuestionRequiredEvent(data, runId, opts.sessionId)
          if (parsedQuestion) {
            if (!runId) runId = parsedQuestion.run_id
            questionRequests.push(parsedQuestion)
            opts.onQuestionRequired?.(parsedQuestion)
          }
          break
        }
        case 'subagent.started': {
          const parsedSub = normalizeSubagentEvent('started', data, runId, opts.sessionId)
          if (parsedSub) {
            if (!runId) runId = parsedSub.run_id
            subagentEvents.push(parsedSub)
            opts.onSubagentStarted?.(parsedSub)
          }
          break
        }
        case 'subagent.finished': {
          const parsedSub = normalizeSubagentEvent('finished', data, runId, opts.sessionId)
          if (parsedSub) {
            if (!runId) runId = parsedSub.run_id
            subagentEvents.push(parsedSub)
            opts.onSubagentFinished?.(parsedSub)
          }
          break
        }
        case 'team.task.updated': {
          const parsedTask = normalizeTeamTaskUpdatedEvent(data, runId, opts.sessionId)
          if (parsedTask) {
            if (!runId) runId = parsedTask.run_id
            teamTaskEvents.push(parsedTask)
            opts.onTeamTaskUpdated?.(parsedTask)
          }
          break
        }
        case 'proposal.ready': {
          const parsedProposal = normalizeProposal(data.proposal ?? data)
          if (parsedProposal) {
            proposal = parsedProposal
            opts.onProposal?.(parsedProposal)
          }
          break
        }
        case 'run.completed':
        case 'message.done':
        case 'completed':
        case 'done': {
          const replyText = readStringField(data, 'reply_zh', 'reply')
          if (replyText) doneReplyText = replyText
          const rText = readStringField(data, 'reasoning_content', 'reasoningContent')
          if (rText) doneReasoningText = rText
          const roundsRaw = data.client_tool_rounds ?? data.clientToolRounds
          if (typeof roundsRaw === 'number' && Number.isInteger(roundsRaw) && roundsRaw >= 0) {
            clientToolRounds = roundsRaw
          }
          const parsedSession = normalizeSessionDetail(data.session)
          if (parsedSession) session = parsedSession
          break
        }
        case 'cancelled': {
          cancelled = true
          break
        }
        case 'error':
        case 'failed': {
          const errMsg = readStringField(data, 'message', 'error') ?? 'FyraHarness SSE stream failed.'
          const errCode = readStringField(data, 'code')
          streamError = errCode ? `${errCode}: ${errMsg}` : errMsg
          break
        }
        default:
          break
      }
    }

    await parseSseStream(response, handleFrame, opts.signal)
    if (opts.signal?.aborted) {
      cancelled = true
    }
    if (streamError && !cancelled) {
      throw new Error(streamError)
    }

    const hasDualTrackTelemetry =
      requestedExecutionMode !== undefined
      || requestedAgentTeamEnabled !== undefined
      || approvalRequests.length > 0
      || questionRequests.length > 0
      || subagentEvents.length > 0
      || teamTaskEvents.length > 0
    const dualTrack: HarnessDualTrackTelemetry | undefined = hasDualTrackTelemetry
      ? {
        ...(requestedExecutionMode !== undefined ? { executionMode: requestedExecutionMode } : {}),
        ...(requestedAgentTeamEnabled !== undefined ? { agentTeamEnabled: requestedAgentTeamEnabled } : {}),
        approvalRequests,
        questionRequests,
        subagents: subagentEvents,
        teamTasks: teamTaskEvents,
      }
      : undefined

    const finalText = accumulatedText.length > 0 ? accumulatedText : doneReplyText
    const finalReasoning = accumulatedReasoning.length > 0 ? accumulatedReasoning : doneReasoningText
    return {
      ok: !cancelled && !streamError,
      sessionId: opts.sessionId,
      ...(runId ? { runId } : {}),
      ...(operationId ? { operationId } : {}),
      ...(resolvedAppId ? { appId: resolvedAppId } : {}),
      ...(resolvedPresetId ? { agentPresetId: resolvedPresetId } : {}),
      ...(engine ? { engine } : {}),
      ...(model ? { model } : {}),
      text: finalText,
      ...(finalReasoning ? { reasoningText: finalReasoning } : {}),
      cancelled,
      ...(awaitingClientTools ? { awaitingClientTools: true } : {}),
      ...(pendingClientTools ? { pendingClientTools } : {}),
      ...(clientToolRounds !== undefined ? { clientToolRounds } : {}),
      toolTraces: [...traceMap.values()],
      ...(proposal ? { proposal } : {}),
      ...(session ? { session } : {}),
      ...(dualTrack ? { dualTrack } : {}),
      events,
    }
  }

  return {
    async healthz(): Promise<HarnessHealthResponse> {
      return await requestJson<HarnessHealthResponse>('/healthz')
    },

    async listApplications(): Promise<readonly HarnessApplicationDescriptor[]> {
      const data = await requestJson<{ readonly applications?: readonly HarnessApplicationDescriptor[] }>('/applications')
      return data.applications ?? []
    },

    async listPresets(appId?: string): Promise<readonly HarnessPreset[]> {
      const effectiveAppId = appId?.trim()
      const query = effectiveAppId ? `?app_id=${encodeURIComponent(effectiveAppId)}` : ''
      const data = await requestJson<{ readonly presets?: readonly HarnessPreset[] }>(`/presets${query}`)
      return data.presets ?? []
    },

    async listTools(appId?: string): Promise<readonly HarnessToolDescriptor[]> {
      const effectiveAppId = appId?.trim()
      const query = effectiveAppId ? `?app_id=${encodeURIComponent(effectiveAppId)}` : ''
      const data = await requestJson<{ readonly tools?: readonly HarnessToolDescriptor[] }>(`/tools${query}`)
      return data.tools ?? []
    },

    async registerTool(input: HarnessRegisterToolInput): Promise<HarnessRegisterToolResponse> {
      assertSafeBrowserHeaders(input.headers)
      const id = String(input.id ?? '').trim()
      const name = String(input.name ?? '').trim()
      const description = String(input.description ?? '').trim()
      if (!id || !name || !description) {
        throw new Error('invalid_tool_descriptor: registerTool requires non-empty id, name, and description.')
      }
      if (input.mode !== 'read_only' && input.mode !== 'governed_proposal') {
        throw new Error('invalid_tool_descriptor: mode must be "read_only" or "governed_proposal".')
      }
      const effectiveAppId = input.appId?.trim() || defaultAppId
      const effectiveScope = input.scope?.trim()
      const body: Record<string, unknown> = {
        id,
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        name,
        description,
        mode: input.mode,
        ...(effectiveScope ? { scope: effectiveScope } : {}),
        ...(input.mcpEndpoint?.trim() ? { mcpEndpoint: input.mcpEndpoint.trim() } : {}),
        ...(input.inputSchema ? { inputSchema: input.inputSchema } : {}),
      }
      return await requestJson<HarnessRegisterToolResponse>('/tools/register', {
        method: 'POST',
        body,
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      })
    },

    async deleteTool(
      toolId: string,
      reqOptions?: HarnessDeleteToolOptions,
    ): Promise<HarnessDeleteToolResponse> {
      assertSafeBrowserHeaders(reqOptions?.headers)
      const cleanId = String(toolId ?? '').trim()
      if (!cleanId) {
        throw new Error('invalid_request: deleteTool requires a non-empty toolId.')
      }
      const effectiveScope = reqOptions?.scope?.trim()
      const qs = effectiveScope ? `?scope=${encodeURIComponent(effectiveScope)}` : ''
      return await requestJson<HarnessDeleteToolResponse>(
        `/tools/${encodeURIComponent(cleanId)}${qs}`,
        {
          method: 'DELETE',
          ...(reqOptions?.headers ? { headers: reqOptions.headers } : {}),
          ...(reqOptions?.signal ? { signal: reqOptions.signal } : {}),
        },
      )
    },

    async discoverMcpTools(
      input: HarnessDiscoverMcpToolsInput,
    ): Promise<HarnessDiscoverMcpToolsResponse> {
      assertSafeBrowserHeaders(input.headers)
      const mcpEndpoint = String(input.mcpEndpoint ?? '').trim()
      if (!mcpEndpoint) {
        throw new Error('invalid_request: discoverMcpTools requires a non-empty mcpEndpoint.')
      }
      const effectiveAppId = input.appId?.trim() || defaultAppId
      const effectiveScope = input.scope?.trim()
      const body: Record<string, unknown> = {
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(effectiveScope ? { scope: effectiveScope } : {}),
        mcpEndpoint,
      }
      const raw = await requestJson<Record<string, unknown>>('/tools/discover-mcp', {
        method: 'POST',
        body,
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      })
      const tools = Array.isArray(raw.tools) ? (raw.tools as readonly HarnessToolDescriptor[]) : []
      const discoveredCount = typeof raw.discovered_count === 'number'
        ? raw.discovered_count
        : (typeof raw.discoveredCount === 'number' ? raw.discoveredCount : tools.length)
      const registeredCount = typeof raw.registered_count === 'number'
        ? raw.registered_count
        : (typeof raw.registeredCount === 'number' ? raw.registeredCount : tools.length)
      return {
        ok: raw.ok !== false,
        ...(readStringField(raw, 'app_id', 'appId') ? { appId: readStringField(raw, 'app_id', 'appId') } : {}),
        ...(readStringField(raw, 'mcp_endpoint', 'mcpEndpoint')
          ? { mcpEndpoint: readStringField(raw, 'mcp_endpoint', 'mcpEndpoint') }
          : { mcpEndpoint }),
        discoveredCount,
        registeredCount,
        tools,
        ...(Array.isArray(raw.skipped) ? { skipped: raw.skipped as readonly Readonly<Record<string, unknown>>[] } : {}),
      }
    },

    async listModels(
      workspaceIdOrOptions?: string | HarnessListModelsOptions,
      reqOptionsArg?: HarnessRequestOptions,
    ): Promise<readonly HarnessModelDescriptor[]> {
      const workspaceId = typeof workspaceIdOrOptions === 'string'
        ? workspaceIdOrOptions.trim()
        : workspaceIdOrOptions?.workspaceId?.trim()
      const reqOptions: HarnessRequestOptions | undefined = typeof workspaceIdOrOptions === 'string'
        ? reqOptionsArg
        : workspaceIdOrOptions
      assertSafeBrowserHeaders(reqOptions?.headers)
      const qs = workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : ''
      const data = await requestJson<unknown>(`/models${qs}`, {
        ...(reqOptions?.headers ? { headers: reqOptions.headers } : {}),
        ...(reqOptions?.signal ? { signal: reqOptions.signal } : {}),
      })
      let catalogSource: string | undefined
      let catalogDefaultModel: string | undefined
      let rawList: unknown[] = []
      if (Array.isArray(data)) {
        rawList = data
      } else if (isRecord(data)) {
        catalogSource = readStringField(data, 'source')
        catalogDefaultModel = readStringField(data, 'default_model', 'defaultModel')
        if (Array.isArray(data.models)) rawList = data.models
        else if (Array.isArray(data.items)) rawList = data.items
        else if (Array.isArray(data.data)) rawList = data.data
      }
      return rawList
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item): HarnessModelDescriptor => {
          const deploymentRef = readStringField(item, 'deploymentRef', 'deployment_ref')
          const providerName = readStringField(item, 'provider_name', 'providerName')
          const label = readStringField(item, 'label', 'displayName', 'display_name')
          const status = readStringField(item, 'status')
          const source = readStringField(item, 'source') ?? catalogSource
          const defaultModel = readStringField(item, 'default_model', 'defaultModel') ?? catalogDefaultModel
          const contextWindow = typeof item.context_window === 'number'
            ? item.context_window
            : (typeof item.contextWindow === 'number' ? item.contextWindow : undefined)
          const maxOutputTokens = typeof item.max_output_tokens === 'number'
            ? item.max_output_tokens
            : (typeof item.maxOutputTokens === 'number' ? item.maxOutputTokens : undefined)
          const supportsTools = typeof item.supports_tools === 'boolean'
            ? item.supports_tools
            : (typeof item.supportsTools === 'boolean' ? item.supportsTools : undefined)
          const supportsVision = typeof item.supports_vision === 'boolean'
            ? item.supports_vision
            : (typeof item.supportsVision === 'boolean' ? item.supportsVision : undefined)
          const supportsReasoning = typeof item.supports_reasoning === 'boolean'
            ? item.supports_reasoning
            : (typeof item.supportsReasoning === 'boolean' ? item.supportsReasoning : undefined)
          const rawEfforts = Array.isArray(item.reasoning_efforts)
            ? item.reasoning_efforts
            : (Array.isArray(item.reasoningEfforts) ? item.reasoningEfforts : undefined)
          const reasoningEfforts = rawEfforts
            ? rawEfforts.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
            : undefined
          const defaultReasoningEffort = readStringField(
            item,
            'default_reasoning_effort',
            'defaultReasoningEffort',
          )
          const sortOrder = typeof item.sort_order === 'number'
            ? item.sort_order
            : (typeof item.sortOrder === 'number' ? item.sortOrder : undefined)
          const isDefault = typeof item.is_default === 'boolean'
            ? item.is_default
            : (typeof item.isDefault === 'boolean' ? item.isDefault : undefined)
          return {
            ...(item as unknown as HarnessModelDescriptor),
            id: readStringField(item, 'id', 'model', 'deployment_ref', 'deploymentRef') ?? '',
            ...(source ? { source } : {}),
            ...(defaultModel ? { default_model: defaultModel, defaultModel } : {}),
            ...(deploymentRef ? { deploymentRef, deployment_ref: deploymentRef } : {}),
            ...(providerName ? { provider_name: providerName, providerName } : {}),
            ...(label ? { label, displayName: readStringField(item, 'displayName', 'display_name') ?? label } : {}),
            ...(status ? { status } : {}),
            ...(isDefault !== undefined ? { isDefault, is_default: isDefault } : {}),
            ...(contextWindow !== undefined ? { context_window: contextWindow, contextWindow } : {}),
            ...(maxOutputTokens !== undefined ? { max_output_tokens: maxOutputTokens, maxOutputTokens } : {}),
            ...(supportsTools !== undefined ? { supports_tools: supportsTools, supportsTools } : {}),
            ...(supportsVision !== undefined ? { supports_vision: supportsVision, supportsVision } : {}),
            ...(supportsReasoning !== undefined ? { supports_reasoning: supportsReasoning, supportsReasoning } : {}),
            ...(reasoningEfforts ? { reasoning_efforts: reasoningEfforts, reasoningEfforts } : {}),
            ...(defaultReasoningEffort
              ? { default_reasoning_effort: defaultReasoningEffort, defaultReasoningEffort }
              : {}),
            ...(sortOrder !== undefined ? { sort_order: sortOrder, sortOrder } : {}),
          }
        })
    },

    async listSessions(filter?: HarnessSessionFilter): Promise<readonly HarnessSessionSummary[]> {
      const params = new URLSearchParams()
      const effectiveAppId = filter?.appId?.trim()
      const effectivePageId = filter?.pageId?.trim()
      const effectiveWorkspaceId = (filter?.workspaceId ?? filter?.workspace_id)?.trim()
      if (effectiveAppId) params.set('app_id', effectiveAppId)
      if (effectivePageId) params.set('page_id', effectivePageId)
      if (effectiveWorkspaceId) params.set('workspace_id', effectiveWorkspaceId)
      if (filter?.includeArchived !== undefined) {
        params.set('include_archived', filter.includeArchived ? 'true' : 'false')
      }
      if (filter?.archived !== undefined) {
        params.set('archived', filter.archived ? 'true' : 'false')
      }
      const qs = params.toString()
      const path = qs.length > 0 ? `/sessions?${qs}` : '/sessions'
      const data = await requestJson<{ readonly sessions?: readonly HarnessSessionSummary[] }>(path)
      return data.sessions ?? []
    },

    async getSession(sessionId: string): Promise<HarnessSessionDetail> {
      const data = await requestJson<{ readonly session?: unknown }>(
        `/sessions/${encodeURIComponent(sessionId)}`,
      )
      const normalized = normalizeSessionDetail(data.session)
      if (!normalized) {
        throw new Error(`Invalid session payload returned for session "${sessionId}".`)
      }
      return normalized
    },

    async patchSession(
      sessionId: string,
      patch: HarnessPatchSessionInput,
      reqOptions?: HarnessRequestOptions,
    ): Promise<HarnessPatchSessionResponse> {
      assertSafeBrowserHeaders(reqOptions?.headers)
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.archived !== undefined) body.archived = patch.archived
      if (patch.pinned !== undefined) body.pinned = patch.pinned
      const workspaceId = patch.workspace_id ?? patch.workspaceId
      const workspaceName = patch.workspace_name ?? patch.workspaceName
      const scopeKey = patch.scope_key ?? patch.scopeKey
      if (workspaceId !== undefined) body.workspace_id = workspaceId
      if (workspaceName !== undefined) body.workspace_name = workspaceName
      if (scopeKey !== undefined) body.scope_key = scopeKey
      if (Object.keys(body).length === 0) {
        throw new Error(
          'patchSession requires at least one of title, archived, pinned, workspace_id, workspace_name, or scope_key.',
        )
      }
      return await requestJson<HarnessPatchSessionResponse>(
        `/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'PATCH',
          body,
          ...(reqOptions?.headers ? { headers: reqOptions.headers } : {}),
          ...(reqOptions?.signal ? { signal: reqOptions.signal } : {}),
        },
      )
    },

    async archiveSession(
      sessionId: string,
      archived = true,
      reqOptions?: HarnessRequestOptions,
    ): Promise<HarnessPatchSessionResponse> {
      return await this.patchSession(sessionId, { archived }, reqOptions)
    },

    async renameSession(sessionId: string, title: string): Promise<HarnessRenameSessionResponse> {
      return await requestJson<HarnessRenameSessionResponse>(
        `/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'PATCH',
          body: { title },
        },
      )
    },

    async forkSession(
      sessionId: string,
      forkOptions: HarnessForkSessionOptions = {},
    ): Promise<HarnessForkSessionResult> {
      assertSafeBrowserHeaders(forkOptions.headers)
      const sid = String(sessionId ?? '').trim()
      if (!sid) {
        throw new Error('invalid_request: forkSession requires a non-empty sessionId.')
      }
      const requestedNewSessionId = forkOptions.new_session_id ?? forkOptions.newSessionId
      const upToMessageCount = forkOptions.up_to_message_count ?? forkOptions.upToMessageCount
      const workspaceId = forkOptions.workspace_id ?? forkOptions.workspaceId
      const workspaceName = forkOptions.workspace_name ?? forkOptions.workspaceName
      const scopeKey = forkOptions.scope_key ?? forkOptions.scopeKey
      const upToMessageId = forkOptions.up_to_message_id ?? forkOptions.upToMessageId
      const copyMemorySummary = forkOptions.copy_memory_summary ?? forkOptions.copyMemorySummary
      const effectiveAppId = forkOptions.appId?.trim() || defaultAppId
      const body: Record<string, unknown> = {
        ...(requestedNewSessionId?.trim() ? { new_session_id: requestedNewSessionId.trim() } : {}),
        ...(forkOptions.title?.trim() ? { title: forkOptions.title.trim() } : {}),
        ...(typeof upToMessageCount === 'number' && Number.isInteger(upToMessageCount) && upToMessageCount > 0
          ? { up_to_message_count: upToMessageCount }
          : {}),
        ...(workspaceId?.trim() ? { workspace_id: workspaceId.trim() } : {}),
        ...(workspaceName?.trim() ? { workspace_name: workspaceName.trim() } : {}),
        ...(scopeKey?.trim() ? { scope_key: scopeKey.trim() } : {}),
        ...(upToMessageId?.trim() ? { up_to_message_id: upToMessageId.trim() } : {}),
        ...(typeof copyMemorySummary === 'boolean' ? { copy_memory_summary: copyMemorySummary } : {}),
        ...(effectiveAppId ? { app_id: effectiveAppId } : {}),
      }
      const raw = await requestJson<Record<string, unknown>>(
        `/sessions/${encodeURIComponent(sid)}/fork`,
        {
          method: 'POST',
          body,
          ...(effectiveAppId ? { appId: effectiveAppId } : {}),
          ...(forkOptions.headers ? { headers: forkOptions.headers } : {}),
          ...(forkOptions.signal ? { signal: forkOptions.signal } : {}),
        },
      )
      const newSessionId = readStringField(raw, 'session_id', 'sessionId') ?? ''
      const sourceSessionId = readStringField(raw, 'source_session_id', 'sourceSessionId', 'forked_from', 'forkedFrom') ?? sid
      const forkedFrom = readStringField(raw, 'forked_from', 'forkedFrom', 'source_session_id', 'sourceSessionId') ?? sid
      const title = readStringField(raw, 'title')
      const forkedMessageCount = typeof raw.forked_message_count === 'number'
        ? raw.forked_message_count
        : (typeof raw.forkedMessageCount === 'number'
          ? raw.forkedMessageCount
          : (typeof raw.copied_messages === 'number'
            ? raw.copied_messages
            : (typeof raw.copiedMessages === 'number' ? raw.copiedMessages : undefined)))
      const rawSummary = isRecord(raw.summary) ? raw.summary : undefined
      const resWorkspaceId = readStringField(raw, 'workspace_id', 'workspaceId')
        ?? (rawSummary ? readStringField(rawSummary, 'workspace_id', 'workspaceId') : undefined)
      const resWorkspaceName = readStringField(raw, 'workspace_name', 'workspaceName')
        ?? (rawSummary ? readStringField(rawSummary, 'workspace_name', 'workspaceName') : undefined)
      const resScopeKey = readStringField(raw, 'scope_key', 'scopeKey')
        ?? (rawSummary ? readStringField(rawSummary, 'scope_key', 'scopeKey') : undefined)
      const storage = readStringField(raw, 'storage')
      const parsedSession = normalizeSessionDetail(raw.session)
      const summary = rawSummary
        ? ({
          ...rawSummary,
          ...(forkedFrom ? { forked_from: forkedFrom, forkedFrom } : {}),
          ...(resWorkspaceId ? { workspace_id: resWorkspaceId, workspaceId: resWorkspaceId } : {}),
          ...(resWorkspaceName ? { workspace_name: resWorkspaceName, workspaceName: resWorkspaceName } : {}),
          ...(resScopeKey ? { scope_key: resScopeKey, scopeKey: resScopeKey } : {}),
        } as unknown as HarnessSessionSummary)
        : undefined
      return {
        ok: raw.ok !== false,
        ...(storage ? { storage } : {}),
        source_session_id: sourceSessionId,
        sourceSessionId,
        session_id: newSessionId,
        sessionId: newSessionId,
        forked_from: forkedFrom,
        forkedFrom,
        ...(forkedMessageCount !== undefined
          ? {
            forked_message_count: forkedMessageCount,
            forkedMessageCount,
            copied_messages: forkedMessageCount,
          }
          : {}),
        ...(title ? { title } : {}),
        ...(resWorkspaceId ? { workspace_id: resWorkspaceId, workspaceId: resWorkspaceId } : {}),
        ...(resWorkspaceName ? { workspace_name: resWorkspaceName, workspaceName: resWorkspaceName } : {}),
        ...(resScopeKey ? { scope_key: resScopeKey, scopeKey: resScopeKey } : {}),
        ...(summary ? { summary } : {}),
        ...(parsedSession ? { session: parsedSession } : {}),
      }
    },

    async deleteSession(sessionId: string): Promise<HarnessDeleteSessionResponse> {
      return await requestJson<HarnessDeleteSessionResponse>(
        `/sessions/${encodeURIComponent(sessionId)}`,
        { method: 'DELETE' },
      )
    },

    async streamChat(params: StreamChatParams): Promise<StreamResult> {
      assertSafeBrowserHeaders(params.headers)
      const wireAttachments = validateAttachmentsOrThrow(params.attachments)
      const wireClientTools = validateAndSerializeClientTools(params.clientTools)
      const wireClientToolPolicy = validateAndSerializeClientToolPolicy(params.clientToolPolicy)
      const wireReferencedSessions = validateAndSerializeReferencedSessions(params.referencedSessionIds)
      const wireExecutionMode = validateExecutionMode(params.executionMode)
      const activeContext = await resolveContext(params.activeAppContext)
      const wireContext = serializeActiveAppContext(activeContext)
      const wireScopeContext = await resolveScopeContext(params.scopeContext)
      const wireWorkspaceContext = resolveWorkspaceContext(params.workspaceContext)
      const effectiveAppId = params.appId?.trim() || defaultAppId
      const effectivePresetId = params.agentPresetId?.trim() || defaultAgentPresetId
      const effectiveModel = params.model?.trim() || defaultModel
      const effectiveDeploymentRef = params.deploymentRef?.trim() || defaultDeploymentRef
      const effectiveReasoningEffort = params.reasoningEffort?.trim() || defaultReasoningEffort

      const payload: Record<string, unknown> = {
        prompt: params.prompt,
        stream: true,
        ...(params.pageId ? { page_id: params.pageId } : {}),
        ...(params.selectedNodeId ? { selected_node_id: params.selectedNodeId } : {}),
        ...(effectiveAppId ? { app_id: effectiveAppId } : {}),
        ...(effectivePresetId ? { agent_preset_id: effectivePresetId } : {}),
        ...(effectiveModel ? { model: effectiveModel } : {}),
        ...(effectiveDeploymentRef
          ? { deployment_ref: effectiveDeploymentRef, deploymentRef: effectiveDeploymentRef }
          : {}),
        ...(effectiveReasoningEffort ? { reasoning_effort: effectiveReasoningEffort } : {}),
        ...(wireContext ? { active_app_context: wireContext } : {}),
        ...(wireScopeContext ? { scope_context: wireScopeContext } : {}),
        ...(wireWorkspaceContext ? { workspace_context: wireWorkspaceContext } : {}),
        ...(wireAttachments ? { attachments: wireAttachments } : {}),
        ...(wireClientTools ? { client_tools: wireClientTools } : {}),
        ...(wireClientToolPolicy ? { client_tool_policy: wireClientToolPolicy } : {}),
        ...(wireReferencedSessions ? { referenced_session_ids: wireReferencedSessions } : {}),
        ...(wireExecutionMode ? { execution_mode: wireExecutionMode } : {}),
        ...(typeof params.agentTeamEnabled === 'boolean'
          ? { agent_team_enabled: params.agentTeamEnabled }
          : {}),
      }

      return await executeStreamRequest({
        endpointPath: `/sessions/${encodeURIComponent(params.sessionId)}/chat`,
        sessionId: params.sessionId,
        payload,
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(params.headers ? { headers: params.headers } : {}),
        ...(params.signal ? { signal: params.signal } : {}),
        ...(params.onEvent ? { onEvent: params.onEvent } : {}),
        ...(params.onDelta ? { onDelta: params.onDelta } : {}),
        ...(params.onReasoningDelta ? { onReasoningDelta: params.onReasoningDelta } : {}),
        ...(params.onStatus ? { onStatus: params.onStatus } : {}),
        ...(params.onToolCall ? { onToolCall: params.onToolCall } : {}),
        ...(params.onToolResult ? { onToolResult: params.onToolResult } : {}),
        ...(params.onProposal ? { onProposal: params.onProposal } : {}),
        ...(params.onClientToolRequired ? { onClientToolRequired: params.onClientToolRequired } : {}),
        ...(params.onApprovalRequired ? { onApprovalRequired: params.onApprovalRequired } : {}),
        ...(params.onQuestionRequired ? { onQuestionRequired: params.onQuestionRequired } : {}),
        ...(params.onSubagentStarted ? { onSubagentStarted: params.onSubagentStarted } : {}),
        ...(params.onSubagentFinished ? { onSubagentFinished: params.onSubagentFinished } : {}),
        ...(params.onTeamTaskUpdated ? { onTeamTaskUpdated: params.onTeamTaskUpdated } : {}),
      })
    },

    async chatStream(params: StreamChatParams): Promise<StreamResult> {
      return await this.streamChat(params)
    },

    async streamRun(params: StreamRunParams): Promise<StreamResult> {
      assertSafeBrowserHeaders(params.headers)
      const wireAttachments = validateAttachmentsOrThrow(params.attachments)
      const wireClientTools = validateAndSerializeClientTools(params.clientTools)
      const wireClientToolPolicy = validateAndSerializeClientToolPolicy(params.clientToolPolicy)
      const wireReferencedSessions = validateAndSerializeReferencedSessions(params.referencedSessionIds)
      const wireExecutionMode = validateExecutionMode(params.executionMode)
      const activeContext = await resolveContext(params.activeAppContext)
      const wireContext = serializeActiveAppContext(activeContext)
      const wireScopeContext = await resolveScopeContext(params.scopeContext)
      const wireWorkspaceContext = resolveWorkspaceContext(params.workspaceContext)
      const effectiveAppId = params.appId?.trim() || defaultAppId
      const effectivePresetId = params.agentPresetId?.trim() || defaultAgentPresetId
      const effectiveModel = params.model?.trim() || defaultModel
      const effectiveDeploymentRef = params.deploymentRef?.trim() || defaultDeploymentRef
      const effectiveReasoningEffort = params.reasoningEffort?.trim() || defaultReasoningEffort

      const payload: Record<string, unknown> = {
        session_id: params.sessionId,
        page_id: params.pageId,
        prompt: params.prompt,
        ...(params.selectedNodeId ? { selected_node_id: params.selectedNodeId } : {}),
        ...(params.baseRevision !== undefined ? { base_revision: params.baseRevision } : {}),
        ...(params.committedRevision !== undefined ? { committed_revision: params.committedRevision } : {}),
        ...(params.document ? { document: params.document } : {}),
        ...(params.appFlow ? { app_flow: params.appFlow } : {}),
        ...(effectiveAppId ? { app_id: effectiveAppId } : {}),
        ...(effectivePresetId ? { agent_preset_id: effectivePresetId } : {}),
        ...(effectiveModel ? { model: effectiveModel } : {}),
        ...(effectiveDeploymentRef
          ? { deployment_ref: effectiveDeploymentRef, deploymentRef: effectiveDeploymentRef }
          : {}),
        ...(effectiveReasoningEffort ? { reasoning_effort: effectiveReasoningEffort } : {}),
        ...(wireContext ? { active_app_context: wireContext } : {}),
        ...(wireScopeContext ? { scope_context: wireScopeContext } : {}),
        ...(wireWorkspaceContext ? { workspace_context: wireWorkspaceContext } : {}),
        ...(wireAttachments ? { attachments: wireAttachments } : {}),
        ...(wireClientTools ? { client_tools: wireClientTools } : {}),
        ...(wireClientToolPolicy ? { client_tool_policy: wireClientToolPolicy } : {}),
        ...(wireReferencedSessions ? { referenced_session_ids: wireReferencedSessions } : {}),
        ...(wireExecutionMode ? { execution_mode: wireExecutionMode } : {}),
        ...(typeof params.agentTeamEnabled === 'boolean'
          ? { agent_team_enabled: params.agentTeamEnabled }
          : {}),
      }

      return await executeStreamRequest({
        endpointPath: '/runs',
        sessionId: params.sessionId,
        payload,
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(params.headers ? { headers: params.headers } : {}),
        ...(params.signal ? { signal: params.signal } : {}),
        ...(params.onEvent ? { onEvent: params.onEvent } : {}),
        ...(params.onDelta ? { onDelta: params.onDelta } : {}),
        ...(params.onReasoningDelta ? { onReasoningDelta: params.onReasoningDelta } : {}),
        ...(params.onStatus ? { onStatus: params.onStatus } : {}),
        ...(params.onToolCall ? { onToolCall: params.onToolCall } : {}),
        ...(params.onToolResult ? { onToolResult: params.onToolResult } : {}),
        ...(params.onProposal ? { onProposal: params.onProposal } : {}),
        ...(params.onClientToolRequired ? { onClientToolRequired: params.onClientToolRequired } : {}),
        ...(params.onApprovalRequired ? { onApprovalRequired: params.onApprovalRequired } : {}),
        ...(params.onQuestionRequired ? { onQuestionRequired: params.onQuestionRequired } : {}),
        ...(params.onSubagentStarted ? { onSubagentStarted: params.onSubagentStarted } : {}),
        ...(params.onSubagentFinished ? { onSubagentFinished: params.onSubagentFinished } : {}),
        ...(params.onTeamTaskUpdated ? { onTeamTaskUpdated: params.onTeamTaskUpdated } : {}),
      })
    },

    async submitToolOutputs(params: SubmitToolOutputsParams): Promise<StreamResult> {
      assertSafeBrowserHeaders(params.headers)
      const validated = validateAndSerializeToolOutputs(params)
      const effectiveAppId = params.appId?.trim() || defaultAppId
      const mergedHeaders: Record<string, string> = {
        ...(params.headers ?? {}),
        'Idempotency-Key': validated.idempotencyKey,
      }
      assertSafeBrowserHeaders(mergedHeaders)

      return await executeStreamRequest({
        endpointPath: `/runs/${encodeURIComponent(validated.runId)}/tool-outputs`,
        sessionId: validated.sessionId,
        payload: {
          session_id: validated.sessionId,
          round: validated.round,
          outputs: validated.outputs,
        },
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        headers: mergedHeaders,
        ...(params.signal ? { signal: params.signal } : {}),
        ...(params.onEvent ? { onEvent: params.onEvent } : {}),
        ...(params.onDelta ? { onDelta: params.onDelta } : {}),
        ...(params.onReasoningDelta ? { onReasoningDelta: params.onReasoningDelta } : {}),
        ...(params.onStatus ? { onStatus: params.onStatus } : {}),
        ...(params.onToolCall ? { onToolCall: params.onToolCall } : {}),
        ...(params.onToolResult ? { onToolResult: params.onToolResult } : {}),
        ...(params.onProposal ? { onProposal: params.onProposal } : {}),
        ...(params.onClientToolRequired ? { onClientToolRequired: params.onClientToolRequired } : {}),
        ...(params.onApprovalRequired ? { onApprovalRequired: params.onApprovalRequired } : {}),
        ...(params.onQuestionRequired ? { onQuestionRequired: params.onQuestionRequired } : {}),
        ...(params.onSubagentStarted ? { onSubagentStarted: params.onSubagentStarted } : {}),
        ...(params.onSubagentFinished ? { onSubagentFinished: params.onSubagentFinished } : {}),
        ...(params.onTeamTaskUpdated ? { onTeamTaskUpdated: params.onTeamTaskUpdated } : {}),
      })
    },

    async respondToApproval(
      runId: string,
      approvalId: string,
      input: HarnessApprovalDecisionInput,
    ): Promise<HarnessApprovalDecisionResponse> {
      assertSafeBrowserHeaders(input.headers)
      const cleanRunId = String(runId ?? '').trim()
      const cleanApprovalId = String(approvalId ?? '').trim()
      if (!cleanRunId || !cleanApprovalId) {
        throw new Error('invalid_request: respondToApproval requires non-empty runId and approvalId.')
      }
      const outcome = validateApprovalOutcome(input.outcome)
      const sessionId = input.session_id ?? input.sessionId
      const body: Record<string, unknown> = {
        outcome,
        ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
        ...(sessionId?.trim() ? { session_id: sessionId.trim() } : {}),
      }
      const raw = await requestJson<Record<string, unknown>>(
        `/runs/${encodeURIComponent(cleanRunId)}/approvals/${encodeURIComponent(cleanApprovalId)}`,
        {
          method: 'POST',
          body,
          ...(input.headers ? { headers: input.headers } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
        },
      )
      return {
        ok: raw.ok !== false,
        run_id: readStringField(raw, 'run_id', 'runId') ?? cleanRunId,
        approval_id: readStringField(raw, 'approval_id', 'approvalId') ?? cleanApprovalId,
        outcome: readStringField(raw, 'outcome') ?? input.outcome,
        ...(readStringField(raw, 'status') ? { status: readStringField(raw, 'status') } : {}),
      }
    },

    async respondToQuestion(
      runId: string,
      requestId: string,
      input: HarnessQuestionResponseInput,
    ): Promise<HarnessQuestionResponseResult> {
      assertSafeBrowserHeaders(input.headers)
      const cleanRunId = String(runId ?? '').trim()
      const cleanRequestId = String(requestId ?? '').trim()
      if (!cleanRunId || !cleanRequestId) {
        throw new Error('invalid_request: respondToQuestion requires non-empty runId and requestId.')
      }
      const sessionId = input.session_id ?? input.sessionId
      const body: Record<string, unknown> = {
        ...(input.answers !== undefined ? { answers: input.answers } : {}),
        ...(typeof input.cancelled === 'boolean' ? { cancelled: input.cancelled } : {}),
        ...(sessionId?.trim() ? { session_id: sessionId.trim() } : {}),
      }
      const raw = await requestJson<Record<string, unknown>>(
        `/runs/${encodeURIComponent(cleanRunId)}/questions/${encodeURIComponent(cleanRequestId)}`,
        {
          method: 'POST',
          body,
          ...(input.headers ? { headers: input.headers } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
        },
      )
      return {
        ok: raw.ok !== false,
        run_id: readStringField(raw, 'run_id', 'runId') ?? cleanRunId,
        request_id: readStringField(raw, 'request_id', 'requestId') ?? cleanRequestId,
        ...(readStringField(raw, 'status') ? { status: readStringField(raw, 'status') } : {}),
      }
    },

    async cancelRun(runId: string, reason?: string): Promise<HarnessCancelResponse> {
      return await requestJson<HarnessCancelResponse>(
        `/runs/${encodeURIComponent(runId)}/cancel`,
        {
          method: 'POST',
          body: reason ? { reason } : {},
        },
      )
    },

    async syncPush(payload: HarnessSyncPushPayload): Promise<HarnessSyncPushResult> {
      assertSafeBrowserHeaders(payload.headers)
      const effectiveTenantId = payload.tenantId?.trim() || defaultTenantId
      const effectiveUserId = payload.userId?.trim() || defaultUserId
      const body: Record<string, unknown> = {
        ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
        ...(effectiveUserId ? { userId: effectiveUserId } : {}),
        sessionId: payload.sessionId,
        ...(payload.appScopeKey !== undefined ? { appScopeKey: payload.appScopeKey } : {}),
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.baseVersion !== undefined ? { baseVersion: payload.baseVersion } : {}),
        ...(payload.lastSeq !== undefined ? { lastSeq: payload.lastSeq } : {}),
        ...(payload.sourceClient !== undefined ? { sourceClient: payload.sourceClient } : {}),
        events: payload.events,
      }
      return await requestJson<HarnessSyncPushResult>('/sync/push', {
        method: 'POST',
        body,
        ...(payload.headers ? { headers: payload.headers } : {}),
        ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
        ...(effectiveUserId ? { userId: effectiveUserId } : {}),
        ...(payload.signal ? { signal: payload.signal } : {}),
      })
    },

    async syncPull(pullOptions: HarnessSyncPullOptions = {}): Promise<HarnessSyncPullResult> {
      assertSafeBrowserHeaders(pullOptions.headers)
      const effectiveTenantId = pullOptions.tenantId?.trim() || defaultTenantId
      const effectiveUserId = pullOptions.userId?.trim() || defaultUserId
      const params = new URLSearchParams()
      if (pullOptions.sinceVersion !== undefined) {
        params.set('sinceVersion', String(pullOptions.sinceVersion))
      }
      const effectiveScopeKey = pullOptions.appScopeKey?.trim()
      if (effectiveScopeKey) {
        params.set('appScopeKey', effectiveScopeKey)
      }
      if (effectiveTenantId) {
        params.set('tenantId', effectiveTenantId)
      }
      if (effectiveUserId) {
        params.set('userId', effectiveUserId)
      }
      const qs = params.toString()
      const endpoint = qs.length > 0 ? `/sync/pull?${qs}` : '/sync/pull'
      return await requestJson<HarnessSyncPullResult>(endpoint, {
        ...(pullOptions.headers ? { headers: pullOptions.headers } : {}),
        ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
        ...(effectiveUserId ? { userId: effectiveUserId } : {}),
        ...(pullOptions.signal ? { signal: pullOptions.signal } : {}),
      })
    },

    async getPortalManifest(
      tenantId?: string,
      reqOptions?: HarnessRequestOptions,
    ): Promise<HarnessPortalManifest> {
      assertSafeBrowserHeaders(reqOptions?.headers)
      const effectiveTenantId = tenantId?.trim() || defaultTenantId
      const qs = effectiveTenantId ? `?tenantId=${encodeURIComponent(effectiveTenantId)}` : ''
      const data = await requestJson<{ readonly manifest?: HarnessPortalManifest }>(
        `/portal-manifest${qs}`,
        {
          ...(reqOptions?.headers ? { headers: reqOptions.headers } : {}),
          ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
          ...(reqOptions?.signal ? { signal: reqOptions.signal } : {}),
        },
      )
      if (!data.manifest) {
        throw new Error('Invalid portal manifest response returned by FyraHarness Server Mode.')
      }
      return data.manifest
    },

    async savePortalManifest(
      manifest: HarnessPortalManifestInput,
      tenantId?: string,
      reqOptions?: HarnessRequestOptions,
    ): Promise<HarnessPortalManifest> {
      assertSafeBrowserHeaders(reqOptions?.headers)
      const effectiveTenantId = tenantId?.trim() || manifest.tenantId?.trim() || defaultTenantId
      const qs = effectiveTenantId ? `?tenantId=${encodeURIComponent(effectiveTenantId)}` : ''
      const body: Record<string, unknown> = {
        ...manifest,
        ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
      }
      const data = await requestJson<{ readonly manifest?: HarnessPortalManifest }>(
        `/portal-manifest${qs}`,
        {
          method: 'PUT',
          body,
          ...(reqOptions?.headers ? { headers: reqOptions.headers } : {}),
          ...(effectiveTenantId ? { tenantId: effectiveTenantId } : {}),
          ...(reqOptions?.signal ? { signal: reqOptions.signal } : {}),
        },
      )
      if (!data.manifest) {
        throw new Error('Invalid portal manifest save response returned by FyraHarness Server Mode.')
      }
      return data.manifest
    },
  }
}

function mapDetailMessages(messages: readonly HarnessSessionMessage[]): HarnessControllerMessage[] {
  return messages.map(msg => {
    const reasoningContent = msg.reasoningContent ?? msg.reasoning_content
    return {
      id: msg.id,
      role: msg.role,
      content: msg.content,
      ...(reasoningContent ? { reasoningContent } : {}),
      createdAt: msg.created_at,
      streaming: false,
      ...(msg.attachments && msg.attachments.length > 0 ? { attachments: msg.attachments } : {}),
      ...(msg.operation_id ? { operationId: msg.operation_id } : {}),
      ...(msg.engine ? { engine: msg.engine } : {}),
    }
  })
}

/**
 * Create a framework-agnostic reactive session controller over `HarnessWebClient`.
 * Manages message streaming, session switching, cancellation, HITL approvals/questions,
 * subagent/team progress, and read-only proposal decisions.
 */
export function createHarnessSessionController(
  options: HarnessSessionControllerOptions = {},
): HarnessSessionController {
  const client = options.client ?? createHarnessWebClient(options)
  const listeners = new Set<(state: HarnessControllerState) => void>()

  let activeAbortController: AbortController | null = null
  let activeAssistantId: string | null = null
  let state: HarnessControllerState = {
    sessionId: options.initialSessionId?.trim() || createLocalId('sess'),
    ...(options.appId ? { appId: options.appId } : {}),
    ...(options.agentPresetId ? { agentPresetId: options.agentPresetId } : {}),
    sessions: [],
    messages: [],
    toolTraces: [],
    proposals: [],
    streaming: false,
    activeRunId: null,
    awaitingClientTools: false,
    pendingClientTools: null,
    pendingApproval: null,
    pendingQuestion: null,
    subagents: [],
    teamTasks: [],
    error: null,
  }

  const publish = (next: HarnessControllerState): void => {
    state = next
    for (const listener of listeners) {
      listener(state)
    }
  }

  const upsertTrace = (traces: readonly HarnessToolTrace[], incoming: HarnessToolTrace): readonly HarnessToolTrace[] => {
    const idx = traces.findIndex(item => item.callId === incoming.callId)
    if (idx === -1) return [...traces, incoming]
    const copy = [...traces]
    copy[idx] = incoming
    return copy
  }

  const upsertSubagent = (
    list: readonly HarnessSubagentEventPayload[],
    incoming: HarnessSubagentEventPayload,
  ): readonly HarnessSubagentEventPayload[] => {
    const idx = list.findIndex(item => item.subagentId === incoming.subagentId)
    if (idx === -1) return [...list, incoming]
    const copy = [...list]
    copy[idx] = incoming
    return copy
  }

  const upsertTeamTask = (
    list: readonly HarnessTeamTaskUpdatedPayload[],
    incoming: HarnessTeamTaskUpdatedPayload,
  ): readonly HarnessTeamTaskUpdatedPayload[] => {
    const idx = list.findIndex(item => item.taskId === incoming.taskId)
    if (idx === -1) return [...list, incoming]
    const copy = [...list]
    copy[idx] = incoming
    return copy
  }

  const updateAssistantMessage = (
    assistantId: string,
    updater: (msg: HarnessControllerMessage) => HarnessControllerMessage,
  ): void => {
    const messages = state.messages.map(msg => (msg.id === assistantId ? updater(msg) : msg))
    publish({ ...state, messages })
  }

  const stop = async (reason?: string): Promise<void> => {
    const runIdToCancel = state.activeRunId ?? state.pendingClientTools?.run_id ?? null
    const wasAwaitingClientTools = Boolean(state.awaitingClientTools)
    if (activeAbortController) {
      activeAbortController.abort()
      activeAbortController = null
    }
    activeAssistantId = null
    publish({
      ...state,
      streaming: false,
      activeRunId: null,
      awaitingClientTools: false,
      pendingClientTools: null,
      pendingApproval: null,
      pendingQuestion: null,
      messages: state.messages.map(msg => (msg.streaming ? { ...msg, streaming: false } : msg)),
    })
    if (runIdToCancel) {
      try {
        const cancelReason = reason ?? (wasAwaitingClientTools ? 'user_stopped' : undefined)
        await client.cancelRun(runIdToCancel, cancelReason)
      } catch {
        // Best-effort remote cancellation after local abort.
      }
    }
  }

  const respondToApprovalImpl = async (
    arg1:
      | string
      | (HarnessApprovalDecisionInput & { readonly runId?: string; readonly approvalId?: string }),
    arg2?: HarnessApprovalDecisionInput,
    arg3?: string,
  ): Promise<HarnessApprovalDecisionResponse> => {
    const isPositional = typeof arg1 === 'string'
    const input = isPositional ? arg2 : arg1
    if (!input) {
      throw new Error('invalid_request: respondToApproval requires a decision input.')
    }
    const approvalId = (isPositional ? arg1 : arg1.approvalId)?.trim() || state.pendingApproval?.approvalId || ''
    const runId = (isPositional ? arg3 : arg1.runId)?.trim()
      || state.pendingApproval?.runId
      || state.activeRunId
      || ''
    if (!runId || !approvalId) {
      throw new Error('invalid_request: respondToApproval requires an active or explicit runId and approvalId.')
    }
    const res = await client.respondToApproval(runId, approvalId, {
      ...input,
      sessionId: input.sessionId ?? input.session_id ?? state.pendingApproval?.sessionId ?? state.sessionId,
    })
    if (state.pendingApproval?.approvalId === approvalId) {
      publish({ ...state, pendingApproval: null })
    }
    return res
  }

  const respondToQuestionImpl = async (
    arg1:
      | string
      | (HarnessQuestionResponseInput & { readonly runId?: string; readonly requestId?: string }),
    arg2?: HarnessQuestionResponseInput,
    arg3?: string,
  ): Promise<HarnessQuestionResponseResult> => {
    const isPositional = typeof arg1 === 'string'
    const input = isPositional ? arg2 : arg1
    if (!input) {
      throw new Error('invalid_request: respondToQuestion requires a response input.')
    }
    const requestId = (isPositional ? arg1 : arg1.requestId)?.trim() || state.pendingQuestion?.requestId || ''
    const runId = (isPositional ? arg3 : arg1.runId)?.trim()
      || state.pendingQuestion?.runId
      || state.activeRunId
      || ''
    if (!runId || !requestId) {
      throw new Error('invalid_request: respondToQuestion requires an active or explicit runId and requestId.')
    }
    const res = await client.respondToQuestion(runId, requestId, {
      ...input,
      sessionId: input.sessionId ?? input.session_id ?? state.pendingQuestion?.sessionId ?? state.sessionId,
    })
    if (state.pendingQuestion?.requestId === requestId) {
      publish({ ...state, pendingQuestion: null })
    }
    return res
  }

  return {
    getState(): HarnessControllerState {
      return state
    },

    subscribe(listener: (current: HarnessControllerState) => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    async loadSessions(filter?: HarnessSessionFilter): Promise<readonly HarnessSessionSummary[]> {
      const effectiveAppId = filter?.appId ?? state.appId
      const effectivePageId = filter?.pageId ?? options.pageId
      const effectiveWorkspaceId = filter?.workspaceId ?? filter?.workspace_id
      const sessions = await client.listSessions({
        ...(effectiveAppId ? { appId: effectiveAppId } : {}),
        ...(effectivePageId ? { pageId: effectivePageId } : {}),
        ...(effectiveWorkspaceId ? { workspaceId: effectiveWorkspaceId } : {}),
        ...(filter?.includeArchived !== undefined ? { includeArchived: filter.includeArchived } : {}),
        ...(filter?.archived !== undefined ? { archived: filter.archived } : {}),
      })
      publish({ ...state, sessions, error: null })
      return sessions
    },

    async switchSession(sessionId: string): Promise<HarnessSessionDetail> {
      if (state.streaming || state.awaitingClientTools) {
        await stop('Switched session')
      }
      const detail = await client.getSession(sessionId)
      const nextAppId = detail.app_id ?? state.appId
      const nextPresetId = detail.agent_preset_id ?? state.agentPresetId
      publish({
        ...state,
        sessionId: detail.session_id,
        ...(nextAppId ? { appId: nextAppId } : {}),
        ...(nextPresetId ? { agentPresetId: nextPresetId } : {}),
        messages: mapDetailMessages(detail.messages),
        toolTraces: [],
        streaming: false,
        activeRunId: null,
        awaitingClientTools: false,
        pendingClientTools: null,
        pendingApproval: null,
        pendingQuestion: null,
        subagents: [],
        teamTasks: [],
        error: null,
      })
      return detail
    },

    async send(message: string, opts: HarnessControllerSendOptions = {}): Promise<StreamResult> {
      const trimmed = message.trim()
      if (trimmed.length === 0 && (!opts.attachments || opts.attachments.length === 0)) {
        throw new Error('Message content or at least one attachment is required.')
      }
      if (state.streaming || state.awaitingClientTools) {
        await stop('Superseded by new turn')
      }

      const nowIso = new Date().toISOString()
      const userMsg: HarnessControllerMessage = {
        id: createLocalId('msg-u'),
        role: 'user',
        content: trimmed,
        createdAt: nowIso,
        streaming: false,
        ...(opts.attachments && opts.attachments.length > 0 ? { attachments: opts.attachments } : {}),
      }
      const assistantId = createLocalId('msg-a')
      const assistantMsg: HarnessControllerMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: nowIso,
        streaming: true,
        toolTraces: [],
      }

      const controller = new AbortController()
      activeAbortController = controller
      activeAssistantId = assistantId

      publish({
        ...state,
        messages: [...state.messages, userMsg, assistantMsg],
        toolTraces: [],
        streaming: true,
        activeRunId: null,
        awaitingClientTools: false,
        pendingClientTools: null,
        pendingApproval: null,
        pendingQuestion: null,
        subagents: [],
        teamTasks: [],
        error: null,
      })

      const onEvent = (event: HarnessSseEvent): void => {
        if (isRecord(event.data)) {
          const runId = readStringField(event.data, 'run_id', 'runId')
          if (runId && state.activeRunId !== runId) {
            publish({ ...state, activeRunId: runId })
          }
        }
      }

      const onDelta = (delta: string): void => {
        updateAssistantMessage(assistantId, msg => ({
          ...msg,
          content: `${msg.content}${delta}`,
        }))
      }

      const onReasoningDelta = (delta: string): void => {
        updateAssistantMessage(assistantId, msg => ({
          ...msg,
          reasoningContent: `${msg.reasoningContent ?? ''}${delta}`,
        }))
        opts.onReasoningDelta?.(delta)
      }

      const onToolUpdate = (trace: HarnessToolTrace): void => {
        const nextTraces = upsertTrace(state.toolTraces, trace)
        const nextMessages = state.messages.map(msg =>
          msg.id === assistantId
            ? { ...msg, toolTraces: upsertTrace(msg.toolTraces ?? [], trace) }
            : msg,
        )
        publish({ ...state, toolTraces: nextTraces, messages: nextMessages })
      }

      const onProposal = (proposal: HarnessProposal): void => {
        const nextProposals = [...state.proposals.filter(p => p.proposalId !== proposal.proposalId), proposal]
        const nextMessages = state.messages.map(msg =>
          msg.id === assistantId ? { ...msg, proposal } : msg,
        )
        publish({ ...state, proposals: nextProposals, messages: nextMessages })
      }

      const onClientToolRequired = (reqEvent: HarnessClientToolRequiredEvent): void => {
        publish({
          ...state,
          activeRunId: reqEvent.run_id,
          awaitingClientTools: true,
          pendingClientTools: reqEvent,
        })
        opts.onClientToolRequired?.(reqEvent)
      }

      const onApprovalRequired = (payload: HarnessApprovalRequiredPayload): void => {
        publish({
          ...state,
          activeRunId: payload.runId || state.activeRunId,
          pendingApproval: payload,
        })
        opts.onApprovalRequired?.(payload)
      }

      const onQuestionRequired = (payload: HarnessQuestionRequiredPayload): void => {
        publish({
          ...state,
          activeRunId: payload.runId || state.activeRunId,
          pendingQuestion: payload,
        })
        opts.onQuestionRequired?.(payload)
      }

      const onSubagentStarted = (payload: HarnessSubagentEventPayload): void => {
        publish({
          ...state,
          subagents: upsertSubagent(state.subagents ?? [], payload),
        })
        opts.onSubagentStarted?.(payload)
      }

      const onSubagentFinished = (payload: HarnessSubagentEventPayload): void => {
        publish({
          ...state,
          subagents: upsertSubagent(state.subagents ?? [], payload),
        })
        opts.onSubagentFinished?.(payload)
      }

      const onTeamTaskUpdated = (payload: HarnessTeamTaskUpdatedPayload): void => {
        publish({
          ...state,
          teamTasks: upsertTeamTask(state.teamTasks ?? [], payload),
        })
        opts.onTeamTaskUpdated?.(payload)
      }

      const effectivePageId = opts.pageId ?? options.pageId
      const effectiveAppId = opts.appId ?? state.appId
      const effectivePresetId = opts.agentPresetId ?? state.agentPresetId

      try {
        const result = opts.mode === 'run'
          ? await client.streamRun({
            sessionId: state.sessionId,
            pageId: effectivePageId ?? 'default-page',
            prompt: trimmed,
            ...(opts.selectedNodeId ? { selectedNodeId: opts.selectedNodeId } : {}),
            ...(opts.baseRevision !== undefined ? { baseRevision: opts.baseRevision } : {}),
            ...(opts.document ? { document: opts.document } : {}),
            ...(effectiveAppId ? { appId: effectiveAppId } : {}),
            ...(effectivePresetId ? { agentPresetId: effectivePresetId } : {}),
            ...(opts.model ? { model: opts.model } : {}),
            ...(opts.deploymentRef ? { deploymentRef: opts.deploymentRef } : {}),
            ...(opts.reasoningEffort ? { reasoningEffort: opts.reasoningEffort } : {}),
            ...(opts.activeAppContext !== undefined ? { activeAppContext: opts.activeAppContext } : {}),
            ...(opts.scopeContext !== undefined ? { scopeContext: opts.scopeContext } : {}),
            ...(opts.workspaceContext !== undefined ? { workspaceContext: opts.workspaceContext } : {}),
            ...(opts.attachments ? { attachments: opts.attachments } : {}),
            ...(opts.clientTools ? { clientTools: opts.clientTools } : {}),
            ...(opts.clientToolPolicy ? { clientToolPolicy: opts.clientToolPolicy } : {}),
            ...(opts.referencedSessionIds ? { referencedSessionIds: opts.referencedSessionIds } : {}),
            ...(opts.executionMode ? { executionMode: opts.executionMode } : {}),
            ...(typeof opts.agentTeamEnabled === 'boolean' ? { agentTeamEnabled: opts.agentTeamEnabled } : {}),
            signal: controller.signal,
            onEvent,
            onDelta,
            onReasoningDelta,
            ...(opts.onStatus ? { onStatus: opts.onStatus } : {}),
            onToolCall: onToolUpdate,
            onToolResult: onToolUpdate,
            onProposal,
            onClientToolRequired,
            onApprovalRequired,
            onQuestionRequired,
            onSubagentStarted,
            onSubagentFinished,
            onTeamTaskUpdated,
          })
          : await client.streamChat({
            sessionId: state.sessionId,
            prompt: trimmed,
            ...(effectivePageId ? { pageId: effectivePageId } : {}),
            ...(opts.selectedNodeId ? { selectedNodeId: opts.selectedNodeId } : {}),
            ...(effectiveAppId ? { appId: effectiveAppId } : {}),
            ...(effectivePresetId ? { agentPresetId: effectivePresetId } : {}),
            ...(opts.model ? { model: opts.model } : {}),
            ...(opts.deploymentRef ? { deploymentRef: opts.deploymentRef } : {}),
            ...(opts.reasoningEffort ? { reasoningEffort: opts.reasoningEffort } : {}),
            ...(opts.activeAppContext !== undefined ? { activeAppContext: opts.activeAppContext } : {}),
            ...(opts.scopeContext !== undefined ? { scopeContext: opts.scopeContext } : {}),
            ...(opts.workspaceContext !== undefined ? { workspaceContext: opts.workspaceContext } : {}),
            ...(opts.attachments ? { attachments: opts.attachments } : {}),
            ...(opts.clientTools ? { clientTools: opts.clientTools } : {}),
            ...(opts.clientToolPolicy ? { clientToolPolicy: opts.clientToolPolicy } : {}),
            ...(opts.referencedSessionIds ? { referencedSessionIds: opts.referencedSessionIds } : {}),
            ...(opts.executionMode ? { executionMode: opts.executionMode } : {}),
            ...(typeof opts.agentTeamEnabled === 'boolean' ? { agentTeamEnabled: opts.agentTeamEnabled } : {}),
            signal: controller.signal,
            onEvent,
            onDelta,
            onReasoningDelta,
            ...(opts.onStatus ? { onStatus: opts.onStatus } : {}),
            onToolCall: onToolUpdate,
            onToolResult: onToolUpdate,
            onProposal,
            onClientToolRequired,
            onApprovalRequired,
            onQuestionRequired,
            onSubagentStarted,
            onSubagentFinished,
            onTeamTaskUpdated,
          })

        if (activeAbortController === controller) {
          activeAbortController = null
        }

        const isAwaiting = Boolean(result.awaitingClientTools && result.pendingClientTools && !result.cancelled)
        if (!isAwaiting && activeAssistantId === assistantId) {
          activeAssistantId = null
        }

        const finalizedMessages = state.messages.map((msg): HarnessControllerMessage => {
          if (msg.id !== assistantId) return msg
          const finalReasoning = msg.reasoningContent || result.reasoningText
          return {
            ...msg,
            content: msg.content.length > 0 ? msg.content : result.text,
            ...(finalReasoning ? { reasoningContent: finalReasoning } : {}),
            streaming: isAwaiting,
            ...(result.operationId ? { operationId: result.operationId } : {}),
            ...(result.engine ? { engine: result.engine } : {}),
            ...(result.proposal ? { proposal: result.proposal } : {}),
          }
        })

        publish({
          ...state,
          messages: finalizedMessages,
          streaming: false,
          activeRunId: isAwaiting ? (result.runId ?? result.pendingClientTools?.run_id ?? null) : null,
          awaitingClientTools: isAwaiting,
          pendingClientTools: isAwaiting ? (result.pendingClientTools ?? null) : null,
          pendingApproval: null,
          pendingQuestion: null,
          error: null,
        })
        return result
      } catch (err: unknown) {
        if (activeAbortController === controller) {
          activeAbortController = null
        }
        if (activeAssistantId === assistantId) {
          activeAssistantId = null
        }
        const errorMessage = err instanceof Error ? err.message : String(err)
        const finalizedMessages = state.messages.map(msg =>
          msg.id === assistantId ? { ...msg, streaming: false } : msg,
        )
        publish({
          ...state,
          messages: finalizedMessages,
          streaming: false,
          activeRunId: null,
          awaitingClientTools: false,
          pendingClientTools: null,
          pendingApproval: null,
          pendingQuestion: null,
          error: controller.signal.aborted ? null : errorMessage,
        })
        throw err
      }
    },

    async submitToolOutputs(
      params: Omit<SubmitToolOutputsParams, 'sessionId'> & { readonly sessionId?: string },
    ): Promise<StreamResult> {
      const controller = new AbortController()
      activeAbortController = controller
      const targetAssistantId = activeAssistantId
        ?? [...state.messages].reverse().find(m => m.role === 'assistant')?.id
        ?? null

      publish({
        ...state,
        streaming: true,
        activeRunId: params.runId,
        awaitingClientTools: false,
        pendingClientTools: null,
        error: null,
      })

      const onDelta = (delta: string): void => {
        if (targetAssistantId) {
          updateAssistantMessage(targetAssistantId, msg => ({
            ...msg,
            content: `${msg.content}${delta}`,
          }))
        }
        params.onDelta?.(delta)
      }

      const onReasoningDelta = (delta: string): void => {
        if (targetAssistantId) {
          updateAssistantMessage(targetAssistantId, msg => ({
            ...msg,
            reasoningContent: `${msg.reasoningContent ?? ''}${delta}`,
          }))
        }
        params.onReasoningDelta?.(delta)
      }

      const onToolUpdate = (trace: HarnessToolTrace): void => {
        const nextTraces = upsertTrace(state.toolTraces, trace)
        const nextMessages = targetAssistantId
          ? state.messages.map(msg =>
            msg.id === targetAssistantId
              ? { ...msg, toolTraces: upsertTrace(msg.toolTraces ?? [], trace) }
              : msg,
          )
          : state.messages
        publish({ ...state, toolTraces: nextTraces, messages: nextMessages })
      }

      const onProposal = (proposal: HarnessProposal): void => {
        const nextProposals = [...state.proposals.filter(p => p.proposalId !== proposal.proposalId), proposal]
        const nextMessages = targetAssistantId
          ? state.messages.map(msg => (msg.id === targetAssistantId ? { ...msg, proposal } : msg))
          : state.messages
        publish({ ...state, proposals: nextProposals, messages: nextMessages })
        params.onProposal?.(proposal)
      }

      const onClientToolRequired = (reqEvent: HarnessClientToolRequiredEvent): void => {
        publish({
          ...state,
          activeRunId: reqEvent.run_id,
          awaitingClientTools: true,
          pendingClientTools: reqEvent,
        })
        params.onClientToolRequired?.(reqEvent)
      }

      try {
        const result = await client.submitToolOutputs({
          ...params,
          sessionId: params.sessionId ?? state.sessionId,
          signal: params.signal ?? controller.signal,
          onDelta,
          onReasoningDelta,
          onToolCall: trace => {
            onToolUpdate(trace)
            params.onToolCall?.(trace)
          },
          onToolResult: trace => {
            onToolUpdate(trace)
            params.onToolResult?.(trace)
          },
          onProposal,
          onClientToolRequired,
          onApprovalRequired: payload => {
            publish({ ...state, pendingApproval: payload })
            params.onApprovalRequired?.(payload)
          },
          onQuestionRequired: payload => {
            publish({ ...state, pendingQuestion: payload })
            params.onQuestionRequired?.(payload)
          },
          onSubagentStarted: payload => {
            publish({ ...state, subagents: upsertSubagent(state.subagents ?? [], payload) })
            params.onSubagentStarted?.(payload)
          },
          onSubagentFinished: payload => {
            publish({ ...state, subagents: upsertSubagent(state.subagents ?? [], payload) })
            params.onSubagentFinished?.(payload)
          },
          onTeamTaskUpdated: payload => {
            publish({ ...state, teamTasks: upsertTeamTask(state.teamTasks ?? [], payload) })
            params.onTeamTaskUpdated?.(payload)
          },
        })
        if (activeAbortController === controller) {
          activeAbortController = null
        }
        const isAwaiting = Boolean(result.awaitingClientTools && result.pendingClientTools && !result.cancelled)
        if (!isAwaiting) {
          activeAssistantId = null
        }
        const finalizedMessages = targetAssistantId
          ? state.messages.map((msg): HarnessControllerMessage => {
            if (msg.id !== targetAssistantId) return msg
            const finalReasoning = msg.reasoningContent || result.reasoningText
            return {
              ...msg,
              content: msg.content.length > 0 ? msg.content : result.text,
              ...(finalReasoning ? { reasoningContent: finalReasoning } : {}),
              streaming: isAwaiting,
              ...(result.proposal ? { proposal: result.proposal } : {}),
            }
          })
          : state.messages
        publish({
          ...state,
          messages: finalizedMessages,
          streaming: false,
          activeRunId: isAwaiting ? (result.runId ?? result.pendingClientTools?.run_id ?? null) : null,
          awaitingClientTools: isAwaiting,
          pendingClientTools: isAwaiting ? (result.pendingClientTools ?? null) : null,
          pendingApproval: null,
          pendingQuestion: null,
          error: null,
        })
        return result
      } catch (err: unknown) {
        if (activeAbortController === controller) {
          activeAbortController = null
        }
        activeAssistantId = null
        const errorMessage = err instanceof Error ? err.message : String(err)
        publish({
          ...state,
          streaming: false,
          activeRunId: null,
          awaitingClientTools: false,
          pendingClientTools: null,
          pendingApproval: null,
          pendingQuestion: null,
          error: controller.signal.aborted ? null : errorMessage,
        })
        throw err
      }
    },

    respondToApproval: respondToApprovalImpl as HarnessSessionController['respondToApproval'],
    respondToQuestion: respondToQuestionImpl as HarnessSessionController['respondToQuestion'],

    async forkSession(
      forkOpts: HarnessForkSessionOptions & { readonly sessionId?: string } = {},
    ): Promise<HarnessForkSessionResult> {
      const sourceSessionId = forkOpts.sessionId?.trim() || state.sessionId
      if (state.streaming || state.awaitingClientTools) {
        await stop('Forked session')
      }
      const { sessionId: _ignored, ...rest } = forkOpts
      const res = await client.forkSession(sourceSessionId, {
        ...(state.appId ? { appId: state.appId } : {}),
        ...rest,
      })
      if (res.session_id) {
        const nextSessions = res.summary
          ? [res.summary, ...state.sessions.filter(s => s.session_id !== res.session_id)]
          : state.sessions
        publish({
          ...state,
          sessionId: res.session_id,
          sessions: nextSessions,
          messages: res.session ? mapDetailMessages(res.session.messages) : state.messages,
          toolTraces: [],
          pendingApproval: null,
          pendingQuestion: null,
          subagents: [],
          teamTasks: [],
          error: null,
        })
      }
      return res
    },

    async archiveSession(
      sessionId?: string,
      archived = true,
    ): Promise<HarnessPatchSessionResponse> {
      const targetId = sessionId?.trim() || state.sessionId
      const res = await client.archiveSession(targetId, archived)
      const nextSessions = archived
        ? state.sessions.filter(s => s.session_id !== targetId)
        : (res.summary
          ? [res.summary, ...state.sessions.filter(s => s.session_id !== targetId)]
          : state.sessions.map(s => (s.session_id === targetId ? { ...s, archived: false } : s)))
      publish({ ...state, sessions: nextSessions })
      return res
    },

    async renameSession(
      titleOrSessionId: string,
      maybeTitle?: string,
    ): Promise<HarnessRenameSessionResponse> {
      const targetId = maybeTitle !== undefined ? titleOrSessionId.trim() : state.sessionId
      const title = maybeTitle !== undefined ? maybeTitle : titleOrSessionId
      const res = await client.renameSession(targetId, title)
      const nextSessions = state.sessions.map(s =>
        s.session_id === targetId ? { ...s, title: res.title || title } : s,
      )
      publish({ ...state, sessions: nextSessions })
      return res
    },

    stop,

    async clear(): Promise<void> {
      if (state.streaming || state.awaitingClientTools) {
        await stop('Session cleared')
      }
      await client.deleteSession(state.sessionId)
      publish({
        ...state,
        sessions: state.sessions.filter(item => item.session_id !== state.sessionId),
        messages: [],
        toolTraces: [],
        proposals: [],
        streaming: false,
        activeRunId: null,
        awaitingClientTools: false,
        pendingClientTools: null,
        pendingApproval: null,
        pendingQuestion: null,
        subagents: [],
        teamTasks: [],
        error: null,
      })
    },

    resolveProposal(proposalId: string, decision: HarnessProposalDecision): HarnessProposal | null {
      const target = state.proposals.find(p => p.proposalId === proposalId)
      if (!target) return null
      const updated: HarnessProposal = {
        ...target,
        canApply: false,
        sandboxOnly: true,
        status: decision,
      }
      const nextProposals = state.proposals.map(p => (p.proposalId === proposalId ? updated : p))
      const nextMessages = state.messages.map(msg =>
        msg.proposal?.proposalId === proposalId ? { ...msg, proposal: updated } : msg,
      )
      publish({
        ...state,
        proposals: nextProposals,
        messages: nextMessages,
      })
      options.onProposalResolved?.(updated, decision)
      return updated
    },
  }
}
