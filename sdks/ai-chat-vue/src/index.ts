export { default as FyraAiChatBox } from './FyraAiChatBox.vue';
export { default as FyraHarnessChat } from './FyraHarnessChat.vue';
export { default as FyraActiveModelPill } from './FyraActiveModelPill.vue';
export { default as FyraMarkdownContent } from './FyraMarkdownContent.vue';

export {
  MAX_MARKDOWN_CHARS,
  isSafeHttpUrl,
  parseInlineMarkdown,
  parseSafeMarkdown,
} from './safeMarkdownParser.js';

export {
  DSH_SSE_PROTOCOL,
  FORBIDDEN_CREDENTIAL_HEADERS,
  FORBIDDEN_PROVIDER_API_KEY_HEADERS,
  HARNESS_DEFAULT_BASE_URL,
  HARNESS_SSE_MAX_FRAME_BYTES,
  HarnessClientError,
  assertNoForbiddenCredentialHeaders,
  assertNoProviderApiKeyHeaders,
  createHarnessClient,
  parseHarnessSseStream,
} from './harnessClient';

export type {
  ChatAttachment,
  HarnessAuthHeadersProvider,
  HarnessChatRequest,
  HarnessClient,
  HarnessClientErrorCode,
  HarnessClientOptions,
  HarnessClientToolAttachment,
  HarnessClientToolCall,
  HarnessClientToolDefinition,
  HarnessClientToolExecutionClass,
  HarnessClientToolOutput,
  HarnessClientToolPolicy,
  HarnessModelDescriptor,
  HarnessPreset,
  HarnessProposal,
  HarnessRequestOptions,
  HarnessRunRequest,
  HarnessSessionDetail,
  HarnessSessionListFilter,
  HarnessSessionMessage,
  HarnessSessionPatch,
  HarnessSessionPatchResult,
  HarnessSessionSummary,
  HarnessSseEvent,
  HarnessStreamOptions,
  HarnessSubmitToolOutputsRequest,
  HarnessSuggestedAction,
  HarnessToolSummary,
  HarnessUsage,
} from './harnessClient';

export type {
  ChatContextScope,
  ChatSessionItem,
  HarnessChatMessage,
  HarnessClientToolExecutor,
  HarnessClientToolRequiredPayload,
  HarnessContextProvider,
  HarnessCustomTransport,
  HarnessErrorEventPayload,
  HarnessSentEventPayload,
  HarnessToolEventPayload,
  HarnessTransportRequest,
  HarnessTransportResult,
  SuggestedPromptItem,
} from './FyraHarnessChat.vue';
