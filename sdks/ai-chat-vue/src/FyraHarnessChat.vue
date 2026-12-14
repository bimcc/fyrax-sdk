<template>
  <div
    class="fyra-harness-chat"
    :class="{ 'is-dark': theme === 'dark', 'is-compact': mode === 'compact' }"
    data-fyra-harness-chat="true"
    :data-app-id="appId"
    :data-session-id="activeSessionId"
  >
    <div
      v-if="clientToolProgress"
      class="fyra-hc-client-tool-progress"
      :class="{ 'is-dark': theme === 'dark' }"
      role="status"
      data-harness-client-tool-progress="true"
      :data-client-tool-round="clientToolProgress.round"
      :data-client-tool-max-rounds="clientToolProgress.maxRounds"
    >
      <div class="fyra-hc-ctp-row">
        <span class="fyra-hc-ctp-label">
          正在本地执行客户端工具 · 第 {{ clientToolProgress.round }}/{{ clientToolProgress.maxRounds }} 轮
        </span>
        <button
          type="button"
          class="fyra-hc-ctp-stop"
          data-harness-client-tool-stop="true"
          @click="stop"
        >
          停止
        </button>
      </div>
      <div class="fyra-hc-ctp-track" aria-hidden="true">
        <div
          class="fyra-hc-ctp-bar"
          :style="{ width: `${Math.min(100, Math.round((clientToolProgress.round / Math.max(1, clientToolProgress.maxRounds)) * 100))}%` }"
        />
      </div>
    </div>
    <FyraAiChatBox
      ref="chatBoxRef"
      :messages="messages"
      :loading="loading"
      :streaming="streaming"
      :streaming-status-text="streamingStatusText"
      :error-message="errorMessage"
      :mode="mode"
      :theme="theme"
      :title="title"
      :assistant-name="assistantName"
      :brand-icon-url="brandIconUrl"
      :app-icon-urls="appIconUrls"
      :subtitle="subtitle"
      :memory-turn-count="memoryTurnCount"
      :placeholder="placeholder"
      :starters="normalizedStarters"
      :empty-title="emptyTitle || title"
      :empty-subtitle="emptySubtitle"
      :show-header="showHeader"
      :show-model-pill="showModelPill"
      :model-api-base-url="modelApiBaseUrl"
      :allow-attachments="allowAttachments"
      :allow-screenshot="allowScreenshot"
      :show-session-sidebar="showSessionSidebar"
      :sessions="resolvedSessions"
      :archived-sessions="resolvedArchivedSessions"
      :projects="normalizedProjects"
      :default-group-by="defaultGroupBy"
      :sidebar-prefs-key="sidebarPrefsKey"
      :allow-archive="allowArchive"
      :allow-rename-session="allowRenameSession"
      :allow-pin-session="allowPinSession"
      :allow-move-session-project="allowMoveSessionProject"
      :active-session-id="activeSessionId"
      :sessions-loading="resolvedSessionsLoading"
      :show-cloud-sync="showCloudSync"
      :cloud-sync-loading="resolvedCloudSyncLoading"
      :context-scopes="normalizedContextScopes"
      :selected-scope-id="effectiveSelectedScopeId"
      :scope-picker-placeholder="scopePickerPlaceholder"
      :allow-copy-session-id="allowCopySessionId"
      :allow-fork-session="allowForkSession"
      :show-header-session-id="showHeaderSessionId"
      :show-header-fork="showHeaderFork"
      :show-memory-pill="showMemoryPill"
      :show-composer-hint="showComposerHint"
      :allow-session-references="allowSessionReferences"
      :referenced-session-ids="effectiveReferencedSessionIds"
      :max-referenced-sessions="maxReferencedSessions"
      :show-runtime-controls="showRuntimeControls"
      :execution-mode="effectiveExecutionMode"
      :agent-team-enabled="effectiveAgentTeamEnabled"
      :agent-team-supported="agentTeamSupported"
      :pending-approval="pendingApproval ?? undefined"
      :pending-question="pendingQuestion ?? undefined"
      :subagent-activities="subagentActivities"
      :team-tasks="teamTasks"
      test-id-prefix="harness"
      @send="handleChatBoxSend"
      @stop="stop"
      @clear="clear"
      @regenerate="handleRegenerate"
      @action="handleAction"
      @select-session="handleSelectSession"
      @new-session="handleNewSession"
      @rename-session="handleRenameSession"
      @pin-session="handlePinSession"
      @move-session-project="handleMoveSessionProject"
      @archive-session="handleArchiveSession"
      @restore-session="handleRestoreSession"
      @delete-session="handleDeleteSession"
      @sync-sessions="handleSyncSessions"
      @select-scope="handleSelectScope"
      @copy-session-id="handleCopySessionId"
      @fork-session="handleForkSession"
      @update:referenced-session-ids="handleUpdateReferencedSessionIds"
      @update:execution-mode="handleUpdateExecutionMode"
      @update:agent-team-enabled="handleUpdateAgentTeamEnabled"
      @approval-decision="handleApprovalDecision"
      @question-response="handleQuestionResponse"
    >
      <template #header-extra>
        <slot name="header-extra" />
      </template>

      <template v-if="$slots['composer-left']" #composer-left>
        <slot name="composer-left" />
      </template>

      <template v-if="$slots.empty" #empty="emptySlotProps">
        <slot name="empty" v-bind="emptySlotProps" :send-prompt="sendPrompt" />
      </template>

      <template v-if="$slots['tool-card']" #tool-card="toolSlotProps">
        <slot name="tool-card" v-bind="toolSlotProps" />
      </template>

      <template #message-extra="{ index }">
        <template v-for="msg in [getMessageAt(index)]" :key="msg?.id || 'none'">
          <div
            v-if="msg && msg.proposal"
            class="fyra-hc-proposal-slot"
            data-harness-proposal="true"
            :data-proposal-id="msg.proposal.proposalId"
            data-can-apply="false"
          >
            <slot
              name="proposal-confirm"
              :proposal="msg.proposal"
              :message="msg"
              :dismiss="() => dismissProposal(msg.id)"
            >
              <div class="fyra-hc-proposal-card" :class="{ 'is-dark': theme === 'dark' }">
                <div class="fyra-hc-proposal-head">
                  <div class="fyra-hc-proposal-title-row">
                    <span class="fyra-hc-proposal-badge">沙箱预览 · 不可自动落库</span>
                    <strong class="fyra-hc-proposal-title">{{ msg.proposal.title }}</strong>
                  </div>
                  <button
                    type="button"
                    class="fyra-hc-proposal-dismiss"
                    aria-label="忽略提案"
                    @click="dismissProposal(msg.id)"
                  >
                    ×
                  </button>
                </div>
                <p class="fyra-hc-proposal-summary">{{ msg.proposal.summary }}</p>
                <ul
                  v-if="msg.proposal.diffLines && msg.proposal.diffLines.length > 0"
                  class="fyra-hc-proposal-diffs"
                >
                  <li
                    v-for="(line, dIdx) in msg.proposal.diffLines.slice(0, 6)"
                    :key="`diff-${dIdx}`"
                  >
                    {{ line }}
                  </li>
                </ul>
                <div class="fyra-hc-proposal-foot">
                  <span class="fyra-hc-proposal-meta">
                    ID: {{ msg.proposal.proposalId }}
                    <template v-if="msg.proposal.operations?.length">
                      · {{ msg.proposal.operations.length }} 项变更
                    </template>
                    <template v-if="msg.proposal.riskLevel">
                      · 风险 {{ msg.proposal.riskLevel }}
                    </template>
                  </span>
                </div>
              </div>
            </slot>
          </div>
        </template>
      </template>
    </FyraAiChatBox>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import FyraAiChatBox from './FyraAiChatBox.vue';
import {
  createHarnessClient,
  HARNESS_DEFAULT_BASE_URL,
  HarnessClientError,
  type ChatAttachment,
  type HarnessApprovalDecisionInput,
  type HarnessApprovalDecisionResult,
  type HarnessApprovalOutcome,
  type HarnessApprovalRequiredPayload,
  type HarnessAuthHeadersProvider,
  type HarnessClient,
  type HarnessClientToolCall,
  type HarnessClientToolDefinition,
  type HarnessClientToolOutput,
  type HarnessClientToolPolicy,
  type HarnessExecutionMode,
  type HarnessForkSessionOptions,
  type HarnessForkSessionResult,
  type HarnessProposal,
  type HarnessQuestionRequiredPayload,
  type HarnessQuestionResponseInput,
  type HarnessQuestionResponseResult,
  type HarnessReasoningEffort,
  type HarnessSessionSummary,
  type HarnessSseEvent,
  type HarnessSubagentEventPayload,
  type HarnessSuggestedAction,
  type HarnessTeamTaskUpdatedPayload,
  type HarnessToolSummary,
} from './harnessClient';

export type ChatSessionGroupBy = 'project' | 'time' | 'app' | 'none';
export type ChatSessionSortBy = 'updated' | 'created' | 'title';
export type ChatSessionStatus = 'running' | 'awaiting' | 'completed' | 'error' | 'idle' | 'draft';

export interface ChatSessionProject {
  readonly id: string;
  readonly name: string;
  readonly code?: string;
}

export interface ChatNewSessionPayload {
  readonly projectId?: string;
  readonly projectName?: string;
}

export interface ChatRenameSessionPayload {
  readonly id: string;
  readonly title: string;
}

export interface ChatPinSessionPayload {
  readonly id: string;
  readonly pinned: boolean;
}

export interface ChatMoveSessionProjectPayload {
  readonly id: string;
  readonly projectId: string;
  readonly projectName: string;
}

export interface ChatSessionItem {
  readonly id: string;
  readonly title: string;
  readonly preview?: string;
  readonly updatedAt?: string | null;
  readonly createdAt?: string | null;
  readonly scopeLabel?: string;
  readonly scopeKey?: string;
  readonly appId?: string;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly status?: ChatSessionStatus;
  readonly unread?: boolean;
  readonly hasUnread?: boolean;
  readonly messageCount?: number;
  readonly synced?: boolean;
  readonly pinned?: boolean;
  readonly forkedFrom?: string;
}

export interface ChatContextScope {
  readonly id: string;
  readonly label: string;
  readonly group?: string;
  readonly appId?: string;
  readonly projectKey?: string;
  readonly description?: string;
  readonly badge?: string;
  readonly iconUrl?: string;
  readonly [key: string]: unknown;
}

export interface SuggestedPromptItem {
  readonly id?: string;
  readonly label?: string;
  readonly title?: string;
  readonly desc?: string;
  readonly prompt: string;
}

export interface HarnessChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  content: string;
  reasoningContent?: string;
  reasoning?: string;
  readonly createdAt?: string;
  engine?: string;
  model?: string;
  provider?: string;
  kind?: string;
  streaming?: boolean;
  statusText?: string;
  toolCalls?: HarnessToolSummary[];
  actions?: HarnessSuggestedAction[];
  attachments?: ChatAttachment[];
  proposal?: HarnessProposal | null;
}

export type ChatMessage = HarnessChatMessage;

export interface HarnessToolEventPayload {
  readonly phase: 'call' | 'result' | 'status';
  readonly toolName: string;
  readonly callId?: string;
  readonly ok?: boolean;
  readonly summary?: string;
  readonly label?: string;
  readonly data?: unknown;
}

export interface HarnessErrorEventPayload {
  readonly code: string;
  readonly message: string;
}

export interface HarnessSentEventPayload {
  readonly prompt: string;
  readonly attachments: ChatAttachment[];
  readonly sessionId: string;
  readonly context: Record<string, unknown>;
  readonly referencedSessionIds?: string[];
  readonly executionMode?: HarnessExecutionMode;
  readonly agentTeamEnabled?: boolean;
}

export type HarnessContextProvider = () =>
  | Record<string, unknown>
  | null
  | undefined
  | Promise<Record<string, unknown> | null | undefined>;

export interface HarnessTransportRequest {
  readonly prompt: string;
  readonly sessionId: string;
  readonly attachments: ChatAttachment[];
  readonly appId: string;
  readonly agentPresetId?: string;
  readonly context: Record<string, unknown>;
  readonly scopeContext: Record<string, unknown> | null;
  readonly referencedSessionIds?: readonly string[];
  readonly executionMode?: HarnessExecutionMode;
  readonly agentTeamEnabled?: boolean;
  readonly signal: AbortSignal;
  readonly emitDelta: (delta: string) => void;
  readonly emitStatus: (label: string, phase?: string) => void;
  readonly emitTool: (event: HarnessToolEventPayload) => void;
  readonly emitProposal: (proposal: HarnessProposal) => void;
}

export interface HarnessTransportResult {
  readonly text?: string;
  readonly reply?: string;
  readonly model?: string;
  readonly provider?: string;
  readonly engine?: string;
  readonly actions?: readonly HarnessSuggestedAction[];
  readonly toolCalls?: readonly HarnessToolSummary[];
}

export type HarnessCustomTransport = (
  req: HarnessTransportRequest,
) => Promise<void | HarnessTransportResult> | void | HarnessTransportResult;

export interface HarnessClientToolRequiredPayload {
  readonly runId: string;
  readonly sessionId: string;
  readonly round: number;
  readonly maxRounds: number;
  readonly expiresAt: string;
  readonly resumeEndpoint: string;
  readonly calls: readonly HarnessClientToolCall[];
}

export type HarnessClientToolExecutor = (
  event: HarnessClientToolRequiredPayload,
  signal: AbortSignal,
) => Promise<readonly HarnessClientToolOutput[]> | readonly HarnessClientToolOutput[];

const props = withDefaults(
  defineProps<{
    apiBaseUrl?: string;
    appId?: string;
    agentPresetId?: string;
    model?: string;
    deploymentRef?: string;
    reasoningEffort?: HarnessReasoningEffort;
    sessionId?: string;
    mode?: 'compact' | 'full';
    theme?: 'light' | 'dark';
    title?: string;
    assistantName?: string;
    brandIconUrl?: string;
    appIconUrls?: Readonly<Record<string, string>>;
    subtitle?: string;
    showHeader?: boolean;
    showModelPill?: boolean;
    modelApiBaseUrl?: string;
    allowAttachments?: boolean;
    allowScreenshot?: boolean;
    suggestedPrompts?: ReadonlyArray<string | SuggestedPromptItem>;
    contextProvider?: HarnessContextProvider | null;
    client?: HarnessClient | null;
    /** Fetch credentials mode (`'include' | 'same-origin' | 'omit'`). */
    credentials?: RequestCredentials;
    headers?: Readonly<Record<string, string>>;
    /** Host-app BFF/JWT auth headers for standalone non-FyraBase deployments. */
    authHeaders?: Readonly<Record<string, string>>;
    /** Dynamic provider returning host-app BFF/JWT auth headers per request. */
    getAuthHeaders?: HarnessAuthHeadersProvider | null;
    /** Generic business domain context forwarded as `scope_context` on chat/run payloads. */
    scopeContext?: Readonly<Record<string, unknown>> | null;
    /** Optional custom AI backend transport (enables zero-FyraBase / zero-Harness standalone UI mode). */
    transport?: HarnessCustomTransport | null;
    /** Optional HANDOFF-004 client-side tool definitions (`max 32`, `read_only` | `sandbox_preview`). */
    clientTools?: ReadonlyArray<HarnessClientToolDefinition> | null;
    /** Optional HANDOFF-004 client-side tool loop policy. */
    clientToolPolicy?: HarnessClientToolPolicy | null;
    /** Optional local executor invoked automatically when `event: client_tool.required` arrives. */
    clientToolExecutor?: HarnessClientToolExecutor | null;
    streamEndpoint?: 'chat' | 'run';
    placeholder?: string;
    emptyTitle?: string;
    emptySubtitle?: string;
    showSessionSidebar?: boolean;
    sessions?: ReadonlyArray<ChatSessionItem> | null;
    archivedSessions?: ReadonlyArray<ChatSessionItem> | null;
    projects?: ReadonlyArray<ChatSessionProject>;
    defaultGroupBy?: '' | ChatSessionGroupBy;
    sidebarPrefsKey?: string;
    allowArchive?: boolean;
    allowRenameSession?: boolean;
    allowPinSession?: boolean;
    allowMoveSessionProject?: boolean;
    sessionsLoading?: boolean;
    showCloudSync?: boolean;
    cloudSyncLoading?: boolean;
    contextScopes?: ReadonlyArray<ChatContextScope>;
    selectedScopeId?: string;
    scopePickerPlaceholder?: string;
    allowCopySessionId?: boolean;
    allowForkSession?: boolean;
    showHeaderSessionId?: boolean;
    showHeaderFork?: boolean;
    showMemoryPill?: boolean;
    showComposerHint?: boolean;
    allowSessionReferences?: boolean;
    referencedSessionIds?: ReadonlyArray<string>;
    maxReferencedSessions?: number;
    showRuntimeControls?: boolean;
    executionMode?: HarnessExecutionMode;
    agentTeamEnabled?: boolean;
    agentTeamSupported?: boolean;
  }>(),
  {
    apiBaseUrl: HARNESS_DEFAULT_BASE_URL,
    appId: 'generic',
    agentPresetId: '',
    model: '',
    deploymentRef: '',
    reasoningEffort: undefined,
    sessionId: '',
    mode: 'compact',
    theme: 'light',
    title: 'FyraX AI 助手',
    assistantName: '',
    brandIconUrl: '',
    appIconUrls: () => ({}),
    subtitle: '',
    showHeader: true,
    showModelPill: false,
    modelApiBaseUrl: '/api/v1/ai-models',
    allowAttachments: true,
    allowScreenshot: true,
    suggestedPrompts: () => [],
    contextProvider: null,
    client: null,
    credentials: 'include',
    headers: undefined,
    authHeaders: undefined,
    getAuthHeaders: null,
    scopeContext: null,
    transport: null,
    clientTools: null,
    clientToolPolicy: null,
    clientToolExecutor: null,
    streamEndpoint: 'chat',
    placeholder: '输入问题或指令，Enter 发送 · Shift+Enter 换行…',
    emptyTitle: '',
    emptySubtitle: '已连接智能助手，支持流式回答、工具追踪与安全提案预览',
    showSessionSidebar: false,
    sessions: null,
    archivedSessions: null,
    projects: () => [],
    defaultGroupBy: '',
    sidebarPrefsKey: 'fyra_cb_sidebar_prefs_v1',
    allowArchive: true,
    allowRenameSession: true,
    allowPinSession: true,
    allowMoveSessionProject: true,
    sessionsLoading: false,
    showCloudSync: false,
    cloudSyncLoading: false,
    contextScopes: () => [],
    selectedScopeId: '',
    scopePickerPlaceholder: '选择应用/项目上下文',
    allowCopySessionId: true,
    allowForkSession: false,
    showHeaderSessionId: false,
    showHeaderFork: true,
    showMemoryPill: false,
    showComposerHint: false,
    allowSessionReferences: true,
    referencedSessionIds: undefined,
    maxReferencedSessions: 4,
    showRuntimeControls: false,
    executionMode: 'auto',
    agentTeamEnabled: false,
    agentTeamSupported: true,
  },
);

const emit = defineEmits<{
  (e: 'proposal', proposal: HarnessProposal): void;
  (e: 'tool', event: HarnessToolEventPayload): void;
  (e: 'client-tool-required', payload: HarnessClientToolRequiredPayload): void;
  (e: 'approval-required', payload: HarnessApprovalRequiredPayload): void;
  (e: 'question-required', payload: HarnessQuestionRequiredPayload): void;
  (e: 'subagent-event', payload: HarnessSubagentEventPayload): void;
  (e: 'team-task-updated', payload: HarnessTeamTaskUpdatedPayload): void;
  (e: 'session-change', sessionId: string): void;
  (e: 'copy-session-id', sessionId: string): void;
  (e: 'fork-session', sessionId: string): void;
  (e: 'update:referenced-session-ids', ids: string[]): void;
  (e: 'update:execution-mode', mode: HarnessExecutionMode): void;
  (e: 'update:agent-team-enabled', enabled: boolean): void;
  (e: 'error', error: HarnessErrorEventPayload): void;
  (e: 'sent', payload: HarnessSentEventPayload): void;
  (e: 'action', action: HarnessSuggestedAction): void;
  (e: 'select-session', sessionId: string): void;
  (e: 'new-session', payload?: ChatNewSessionPayload): void;
  (e: 'rename-session', payload: ChatRenameSessionPayload): void;
  (e: 'pin-session', payload: ChatPinSessionPayload): void;
  (e: 'move-session-project', payload: ChatMoveSessionProjectPayload): void;
  (e: 'archive-session', sessionId: string): void;
  (e: 'restore-session', sessionId: string): void;
  (e: 'delete-session', sessionId: string): void;
  (e: 'select-scope', scope: ChatContextScope): void;
  (e: 'sync-sessions'): void;
}>();

let localSeq = 0;

function makeLocalId(prefix: string): string {
  localSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${localSeq}-${Math.random().toString(36).slice(2, 6)}`;
}

function generateSessionId(appId: string): string {
  const safeApp = String(appId || 'generic')
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'generic';
  return makeLocalId(`sess-${safeApp}`);
}

const chatBoxRef = ref<InstanceType<typeof FyraAiChatBox> | null>(null);
const messages = ref<HarnessChatMessage[]>([]);
const loading = ref(false);
const streaming = ref(false);
const streamingStatusText = ref('');
const clientToolProgress = ref<{ readonly round: number; readonly maxRounds: number } | null>(null);
const errorMessage = ref('');
const memoryTurnCount = ref(0);
const activeSessionId = ref<string>(
  props.sessionId?.trim() || generateSessionId(props.appId),
);
const imperativeContext = ref<Record<string, unknown>>({});

const internalSessions = ref<ChatSessionItem[]>([]);
const internalArchivedSessions = ref<ChatSessionItem[]>([]);
const internalSessionsLoading = ref(false);
const internalCloudSyncLoading = ref(false);
const internalSelectedScopeId = ref<string>(String(props.selectedScopeId || '').trim());
const internalReferencedSessionIds = ref<string[]>(
  Array.isArray(props.referencedSessionIds) ? [...props.referencedSessionIds] : [],
);
const internalExecutionMode = ref<HarnessExecutionMode>(props.executionMode);
const internalAgentTeamEnabled = ref<boolean>(Boolean(props.agentTeamEnabled));
const pendingApproval = ref<HarnessApprovalRequiredPayload | null>(null);
const pendingQuestion = ref<HarnessQuestionRequiredPayload | null>(null);
const subagentActivities = ref<HarnessSubagentEventPayload[]>([]);
const teamTasks = ref<HarnessTeamTaskUpdatedPayload[]>([]);
const localSessionMessages = new Map<string, HarnessChatMessage[]>();

let activeAbortController: AbortController | null = null;
let activeRunId: string | null = null;
let runGeneration = 0;
let sessionsLoadGeneration = 0;
let sessionDetailGeneration = 0;
let disposed = false;

const isCustomTransport = computed(() => typeof props.transport === 'function');
const hasExternalSessions = computed(() => Array.isArray(props.sessions));
const hasExternalArchivedSessions = computed(() => Array.isArray(props.archivedSessions));

const resolvedSessions = computed<ChatSessionItem[]>(() =>
  hasExternalSessions.value ? [...(props.sessions || [])] : internalSessions.value,
);

const resolvedArchivedSessions = computed<ChatSessionItem[]>(() =>
  hasExternalArchivedSessions.value
    ? [...(props.archivedSessions || [])]
    : internalArchivedSessions.value,
);

const resolvedSessionsLoading = computed<boolean>(() =>
  hasExternalSessions.value
    ? Boolean(props.sessionsLoading)
    : Boolean(props.sessionsLoading || internalSessionsLoading.value),
);

const resolvedCloudSyncLoading = computed<boolean>(() =>
  Boolean(props.cloudSyncLoading || internalCloudSyncLoading.value),
);

const normalizedContextScopes = computed<ChatContextScope[]>(() =>
  Array.isArray(props.contextScopes) ? [...props.contextScopes] : [],
);

const normalizedProjects = computed<ChatSessionProject[]>(() =>
  Array.isArray(props.projects) ? [...props.projects] : [],
);

const effectiveSelectedScopeId = computed<string>(() => internalSelectedScopeId.value);
const effectiveReferencedSessionIds = computed<string[]>(() => internalReferencedSessionIds.value);
const effectiveExecutionMode = computed<HarnessExecutionMode>(() => internalExecutionMode.value);
const effectiveAgentTeamEnabled = computed<boolean>(() => internalAgentTeamEnabled.value);

const activeSelectedScope = computed<ChatContextScope | null>(() => {
  const id = effectiveSelectedScopeId.value;
  if (!id) return null;
  return normalizedContextScopes.value.find((scope) => scope.id === id) ?? null;
});

watch(
  () => props.selectedScopeId,
  (nextScopeId) => {
    internalSelectedScopeId.value = String(nextScopeId || '').trim();
  },
);

watch(
  () => props.referencedSessionIds,
  (nextRefs) => {
    if (Array.isArray(nextRefs)) {
      internalReferencedSessionIds.value = [...nextRefs];
    }
  },
  { deep: true },
);

watch(
  () => props.executionMode,
  (nextMode) => {
    internalExecutionMode.value = nextMode;
  },
);

watch(
  () => props.agentTeamEnabled,
  (nextEnabled) => {
    internalAgentTeamEnabled.value = Boolean(nextEnabled);
  },
);

watch(
  () => props.sessionId,
  (nextId) => {
    const trimmed = String(nextId || '').trim();
    if (trimmed && trimmed !== activeSessionId.value) {
      activeSessionId.value = trimmed;
      emit('session-change', trimmed);
    }
  },
);

function mapSummaryToSessionItem(summary: HarnessSessionSummary): ChatSessionItem {
  return {
    id: summary.sessionId,
    title: summary.title || '新对话',
    ...(summary.preview ? { preview: summary.preview } : {}),
    updatedAt: summary.updatedAt,
    ...(summary.createdAt !== undefined ? { createdAt: summary.createdAt } : {}),
    ...(summary.scopeLabel || summary.appId
      ? { scopeLabel: summary.scopeLabel || summary.appId }
      : {}),
    ...(summary.scopeKey ? { scopeKey: summary.scopeKey } : {}),
    ...(summary.appId ? { appId: summary.appId } : {}),
    ...(summary.projectId ? { projectId: summary.projectId } : {}),
    ...(summary.projectName ? { projectName: summary.projectName } : {}),
    ...(summary.status ? { status: summary.status } : {}),
    ...(summary.unread !== undefined ? { unread: summary.unread } : {}),
    messageCount: summary.messageCount ?? summary.turnCount,
    ...(summary.synced !== undefined ? { synced: summary.synced } : {}),
    ...(summary.pinned !== undefined ? { pinned: summary.pinned } : {}),
    ...(summary.forkedFrom ? { forkedFrom: summary.forkedFrom } : {}),
  };
}

async function loadSessions(asSync = false): Promise<ChatSessionItem[]> {
  if (hasExternalSessions.value || isCustomTransport.value) {
    return resolvedSessions.value;
  }
  const gen = ++sessionsLoadGeneration;
  internalSessionsLoading.value = true;
  if (asSync) {
    internalCloudSyncLoading.value = true;
  }
  try {
    const client = resolveClient();
    const shouldLoadArchived = Boolean(props.allowArchive && !hasExternalArchivedSessions.value);
    const list = await client.listSessions({
      ...(props.appId ? { appId: props.appId } : {}),
      ...(shouldLoadArchived ? { includeArchived: true } : {}),
    });
    if (disposed || gen !== sessionsLoadGeneration) {
      return internalSessions.value;
    }
    if (shouldLoadArchived) {
      const nextActive: ChatSessionItem[] = [];
      const nextArchived: ChatSessionItem[] = [];
      for (const summary of list) {
        const mapped = mapSummaryToSessionItem(summary);
        if (summary.archived === true) {
          nextArchived.push(mapped);
        } else {
          nextActive.push(mapped);
        }
      }
      internalSessions.value = nextActive;
      internalArchivedSessions.value = nextArchived;
    } else {
      const archivedIds = new Set(internalArchivedSessions.value.map((s) => s.id));
      internalSessions.value = list
        .filter((s) => s.archived !== true)
        .map(mapSummaryToSessionItem)
        .filter((item) => !archivedIds.has(item.id));
    }
    return internalSessions.value;
  } catch (err) {
    if (!disposed && gen === sessionsLoadGeneration && asSync) {
      const code = err instanceof HarnessClientError ? err.code : 'sessions_load_error';
      const message = err instanceof Error ? err.message : '加载会话列表失败';
      emit('error', { code, message });
    }
    return internalSessions.value;
  } finally {
    if (gen === sessionsLoadGeneration) {
      internalSessionsLoading.value = false;
      if (asSync) {
        internalCloudSyncLoading.value = false;
      }
    }
  }
}

async function loadManagedSessionMessages(sessionId: string): Promise<void> {
  if (isCustomTransport.value) {
    const cached = localSessionMessages.get(sessionId);
    messages.value = cached ? cached.map((m) => ({ ...m })) : [];
    memoryTurnCount.value = messages.value.filter((m) => m.role === 'user').length;
    return;
  }
  const gen = ++sessionDetailGeneration;
  try {
    const client = resolveClient();
    const detail = await client.getSession(sessionId);
    if (disposed || gen !== sessionDetailGeneration || activeSessionId.value !== sessionId) {
      return;
    }
    messages.value = detail.messages
      .filter((m): m is typeof m & { role: 'user' | 'assistant' } => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        ...(m.reasoningContent ? { reasoningContent: m.reasoningContent } : {}),
        ...(m.createdAt ? { createdAt: m.createdAt } : {}),
        ...(m.engine ? { engine: m.engine } : {}),
        ...(m.model ? { model: m.model } : {}),
        ...(m.toolCalls ? { toolCalls: [...m.toolCalls] } : {}),
        ...(m.attachments ? { attachments: [...m.attachments] } : {}),
      }));
    memoryTurnCount.value =
      detail.turnCount > 0
        ? detail.turnCount
        : messages.value.filter((m) => m.role === 'user').length;
  } catch (err) {
    if (disposed || gen !== sessionDetailGeneration) return;
    const code = err instanceof HarnessClientError ? err.code : 'session_load_error';
    const message = err instanceof Error ? err.message : '加载会话历史失败';
    errorMessage.value = message;
    emit('error', { code, message });
  }
}

function upsertManagedSessionAfterRun(prompt: string, reply: string): void {
  const sid = activeSessionId.value;
  if (isCustomTransport.value && sid) {
    localSessionMessages.set(
      sid,
      messages.value.map((m) => ({ ...m })),
    );
  }
  if (!props.showSessionSidebar || hasExternalSessions.value) return;
  if (!sid) return;
  const existing = internalSessions.value.find((s) => s.id === sid);
  const titleCandidate = existing?.title || prompt.trim().slice(0, 32) || '新对话';
  const scopeLabel =
    activeSelectedScope.value?.label || existing?.scopeLabel || (props.appId !== 'generic' ? props.appId : '');
  const updated: ChatSessionItem = {
    id: sid,
    title: titleCandidate,
    ...(reply.trim() ? { preview: reply.trim().slice(0, 80) } : existing?.preview ? { preview: existing.preview } : {}),
    updatedAt: new Date().toISOString(),
    ...(scopeLabel ? { scopeLabel } : {}),
    appId: activeSelectedScope.value?.appId || props.appId,
    status: 'completed',
    messageCount: messages.value.length,
    synced: isCustomTransport.value ? false : (existing?.synced ?? true),
  };
  internalSessions.value = [updated, ...internalSessions.value.filter((s) => s.id !== sid)];
}

watch(
  () => [props.showSessionSidebar, hasExternalSessions.value, isCustomTransport.value] as const,
  ([showSidebar, external, customTransport]) => {
    if (showSidebar && !external && !customTransport) {
      void loadSessions();
    }
  },
);

const normalizedStarters = computed(() =>
  (props.suggestedPrompts || [])
    .map((item, idx) => {
      if (typeof item === 'string') {
        const text = item.trim();
        if (!text) return null;
        return {
          id: `prompt-${idx + 1}`,
          title: text,
          desc: '',
          prompt: text,
        };
      }
      if (!item || typeof item !== 'object') return null;
      const prompt = String(item.prompt || item.label || item.title || '').trim();
      if (!prompt) return null;
      const label = String(item.label || item.title || prompt).trim();
      return {
        id: item.id || `prompt-${idx + 1}`,
        title: label,
        desc: String(item.desc || '').trim(),
        prompt,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
);

function resolveClient(): HarnessClient {
  if (props.client) {
    return props.client;
  }
  return createHarnessClient({
    baseUrl: props.apiBaseUrl,
    credentials: props.credentials,
    headers: props.headers,
    authHeaders: props.authHeaders,
    getAuthHeaders: props.getAuthHeaders ?? undefined,
    scopeContext: props.scopeContext,
  });
}

function resolveScopeContextPayload(): Record<string, unknown> | null {
  const base =
    props.scopeContext && typeof props.scopeContext === 'object' && !Array.isArray(props.scopeContext)
      ? { ...props.scopeContext }
      : null;
  const scope = activeSelectedScope.value;
  if (!base && !scope) return null;
  return {
    ...(base ?? {}),
    ...(scope
      ? {
          scopeId: scope.id,
          scopeLabel: scope.label,
          ...(scope.group ? { scopeGroup: scope.group } : {}),
          ...(scope.appId ? { appId: scope.appId } : {}),
          ...(scope.projectKey ? { projectKey: scope.projectKey } : {}),
        }
      : {}),
  };
}

async function resolveActiveContext(): Promise<Record<string, unknown>> {
  let providerCtx: Record<string, unknown> = {};
  if (typeof props.contextProvider === 'function') {
    const raw = await props.contextProvider();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      providerCtx = { ...raw };
    }
  }
  const scope = activeSelectedScope.value;
  const scopeCtx: Record<string, unknown> = scope
    ? {
        selectedScopeId: scope.id,
        selectedScopeLabel: scope.label,
        ...(scope.group ? { selectedScopeGroup: scope.group } : {}),
        ...(scope.appId ? { appId: scope.appId, targetAppId: scope.appId } : {}),
        ...(scope.projectKey ? { projectKey: scope.projectKey } : {}),
        selectedScope: {
          id: scope.id,
          label: scope.label,
          ...(scope.group ? { group: scope.group } : {}),
          ...(scope.appId ? { appId: scope.appId } : {}),
          ...(scope.projectKey ? { projectKey: scope.projectKey } : {}),
          ...(scope.badge ? { badge: scope.badge } : {}),
        },
      }
    : {};
  return {
    appId: props.appId,
    ...(props.agentPresetId ? { agentPresetId: props.agentPresetId } : {}),
    ...scopeCtx,
    ...providerCtx,
    ...imperativeContext.value,
  };
}

function setContext(ctx: Record<string, unknown> | null): void {
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) {
    imperativeContext.value = {};
    return;
  }
  imperativeContext.value = { ...ctx };
}

function getSessionId(): string {
  return activeSessionId.value;
}

function getMessageAt(index: unknown): HarnessChatMessage | null {
  if (typeof index !== 'number' || !Number.isInteger(index)) return null;
  return messages.value[index] ?? null;
}

function focusInput(): void {
  chatBoxRef.value?.focusInput?.();
}

function dismissProposal(messageId: string): void {
  const target = messages.value.find((m) => m.id === messageId);
  if (target) {
    target.proposal = null;
  }
}

function stop(): void {
  runGeneration += 1;
  const runIdToCancel = activeRunId;
  activeRunId = null;

  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // ignore abort errors
    }
    activeAbortController = null;
  }

  loading.value = false;
  streaming.value = false;
  streamingStatusText.value = '';
  clientToolProgress.value = null;
  pendingApproval.value = null;
  pendingQuestion.value = null;

  const last = messages.value[messages.value.length - 1];
  if (last && last.role === 'assistant' && last.streaming) {
    last.streaming = false;
    last.statusText = '';
  }

  if (runIdToCancel && !isCustomTransport.value) {
    try {
      const client = resolveClient();
      void client.cancelRun(runIdToCancel, 'user_stopped').catch(() => {
        // best-effort server cancel
      });
    } catch {
      // ignore if client cannot be constructed
    }
  }
}

function clear(): void {
  stop();
  messages.value = [];
  errorMessage.value = '';
  memoryTurnCount.value = 0;
  subagentActivities.value = [];
  teamTasks.value = [];
  const nextId = generateSessionId(props.appId);
  activeSessionId.value = nextId;
  emit('session-change', nextId);
}

async function sendPrompt(
  text: string,
  attachments: ChatAttachment[] = [],
  referencedSessionIdsOverride?: readonly string[],
): Promise<void> {
  const prompt = String(text ?? '').trim();
  const safeAttachments = Array.isArray(attachments) ? [...attachments] : [];
  if (!prompt && safeAttachments.length === 0) return;

  if (streaming.value || loading.value) {
    stop();
  }

  errorMessage.value = '';
  pendingApproval.value = null;
  pendingQuestion.value = null;
  subagentActivities.value = [];
  teamTasks.value = [];

  let client: HarnessClient | null = null;
  if (!isCustomTransport.value) {
    try {
      client = resolveClient();
    } catch (err) {
      const code = err instanceof HarnessClientError ? err.code : 'client_init_error';
      const message = err instanceof Error ? err.message : '无法初始化 FyraHarness 客户端';
      errorMessage.value = message;
      emit('error', { code, message });
      return;
    }
  }

  let activeContext: Record<string, unknown>;
  try {
    activeContext = await resolveActiveContext();
  } catch (err) {
    const message = err instanceof Error ? err.message : '读取当前页面上下文失败';
    errorMessage.value = message;
    emit('error', { code: 'context_provider_error', message });
    return;
  }

  const resolvedScope = resolveScopeContextPayload();

  const generation = ++runGeneration;
  const controller = new AbortController();
  activeAbortController = controller;
  activeRunId = null;

  const userMsg: HarnessChatMessage = {
    id: makeLocalId('u'),
    role: 'user',
    content: prompt,
    createdAt: new Date().toISOString(),
    ...(safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
  };

  const initialStatus = isCustomTransport.value ? '正在思考…' : '正在连接 FyraHarness…';
  const assistantMsg: HarnessChatMessage = {
    id: makeLocalId('a'),
    role: 'assistant',
    content: '',
    createdAt: new Date().toISOString(),
    streaming: true,
    statusText: initialStatus,
    toolCalls: [],
    actions: [],
    proposal: null,
  };

  messages.value = [...messages.value, userMsg, assistantMsg];
  loading.value = true;
  streaming.value = true;
  streamingStatusText.value = initialStatus;

  const activeReferencedIds = (
    Array.isArray(referencedSessionIdsOverride)
      ? referencedSessionIdsOverride
      : effectiveReferencedSessionIds.value
  )
    .map((id) => String(id || '').trim())
    .filter((id) => id.length > 0 && id !== activeSessionId.value);
  const includeExecutionMode = props.showRuntimeControls || effectiveExecutionMode.value !== 'auto';
  const includeAgentTeam = props.showRuntimeControls || effectiveAgentTeamEnabled.value;

  emit('sent', {
    prompt,
    attachments: safeAttachments,
    sessionId: activeSessionId.value,
    context: activeContext,
    ...(activeReferencedIds.length > 0 ? { referencedSessionIds: activeReferencedIds } : {}),
    ...(includeExecutionMode ? { executionMode: effectiveExecutionMode.value } : {}),
    ...(includeAgentTeam ? { agentTeamEnabled: effectiveAgentTeamEnabled.value } : {}),
  });

  const getAssistant = (): HarnessChatMessage | undefined =>
    messages.value.find((m) => m.id === assistantMsg.id);

  try {
    const effectiveAppId = activeSelectedScope.value?.appId || props.appId;

    if (typeof props.transport === 'function') {
      const result = await props.transport({
        prompt,
        sessionId: activeSessionId.value,
        attachments: safeAttachments,
        appId: effectiveAppId,
        agentPresetId: props.agentPresetId || undefined,
        context: activeContext,
        scopeContext: resolvedScope,
        ...(activeReferencedIds.length > 0 ? { referencedSessionIds: activeReferencedIds } : {}),
        ...(includeExecutionMode ? { executionMode: effectiveExecutionMode.value } : {}),
        ...(includeAgentTeam ? { agentTeamEnabled: effectiveAgentTeamEnabled.value } : {}),
        signal: controller.signal,
        emitDelta(delta: string) {
          if (disposed || generation !== runGeneration) return;
          const target = getAssistant();
          if (!target || !delta) return;
          loading.value = false;
          target.statusText = '';
          streamingStatusText.value = '';
          target.content += delta;
        },
        emitStatus(label: string, phase?: string) {
          if (disposed || generation !== runGeneration) return;
          const target = getAssistant();
          if (!target) return;
          target.statusText = label;
          streamingStatusText.value = label;
          emit('tool', { phase: 'status', toolName: phase || 'status', label });
        },
        emitTool(toolEvt: HarnessToolEventPayload) {
          if (disposed || generation !== runGeneration) return;
          const target = getAssistant();
          if (target) {
            const nextCalls = [...(target.toolCalls || [])];
            if (toolEvt.phase === 'call') {
              nextCalls.push({
                tool: toolEvt.toolName,
                callId: toolEvt.callId,
                summary: toolEvt.summary || '执行中',
              });
            } else if (toolEvt.phase === 'result') {
              const idx = nextCalls.findIndex(
                (tc) =>
                  (toolEvt.callId && tc.callId === toolEvt.callId) ||
                  (!toolEvt.callId && tc.tool === toolEvt.toolName),
              );
              const updated: HarnessToolSummary = {
                tool: toolEvt.toolName,
                callId: toolEvt.callId,
                summary: toolEvt.summary || (toolEvt.ok === false ? '失败' : '已完成'),
                ok: toolEvt.ok !== false,
              };
              if (idx >= 0) nextCalls[idx] = updated;
              else nextCalls.push(updated);
            }
            target.toolCalls = nextCalls;
          }
          emit('tool', toolEvt);
        },
        emitProposal(proposal: HarnessProposal) {
          if (disposed || generation !== runGeneration) return;
          const safeProposal: HarnessProposal = Object.freeze({
            ...proposal,
            canApply: false as const,
            sandboxOnly: true as const,
          });
          const target = getAssistant();
          if (target) {
            target.proposal = safeProposal;
          }
          emit('proposal', safeProposal);
        },
      });

      if (disposed || generation !== runGeneration) return;
      const target = getAssistant();
      if (target) {
        if (result && typeof result === 'object') {
          const finalReply = result.text ?? result.reply;
          if (typeof finalReply === 'string' && finalReply.length > 0 && !target.content) {
            target.content = finalReply;
          }
          if (result.model) target.model = result.model;
          if (result.provider) target.provider = result.provider;
          if (result.engine || result.provider || result.model) {
            target.engine = result.engine || result.provider || result.model;
          }
          if (Array.isArray(result.toolCalls) && result.toolCalls.length > 0 && (!target.toolCalls || target.toolCalls.length === 0)) {
            target.toolCalls = [...result.toolCalls];
          }
          if (Array.isArray(result.actions) && result.actions.length > 0) {
            target.actions = [...result.actions];
          }
        }
        target.streaming = false;
        target.statusText = '';
        memoryTurnCount.value = messages.value.filter((m) => m.role === 'user').length;
        upsertManagedSessionAfterRun(prompt, target.content);
      }
      return;
    }

    const pageIdFromCtx =
      typeof activeContext.pageId === 'string'
        ? activeContext.pageId
        : typeof activeContext.page_id === 'string'
          ? activeContext.page_id
          : undefined;
    const selectedNodeFromCtx =
      typeof activeContext.selectedNodeId === 'string'
        ? activeContext.selectedNodeId
        : typeof activeContext.selected_node_id === 'string'
          ? activeContext.selected_node_id
          : undefined;

    const effectiveClientTools =
      Array.isArray(props.clientTools) && props.clientTools.length > 0
        ? props.clientTools
        : undefined;
    const effectiveClientToolPolicy = props.clientToolPolicy ?? undefined;

    const effectiveModel = props.model?.trim() || undefined;
    const effectiveDeploymentRef = props.deploymentRef?.trim() || undefined;
    const effectiveReasoningEffort = props.reasoningEffort?.trim()
      ? (props.reasoningEffort.trim() as HarnessReasoningEffort)
      : undefined;

    let currentStream: AsyncGenerator<HarnessSseEvent> | null =
      props.streamEndpoint === 'run'
        ? client!.streamRun(
            {
              sessionId: activeSessionId.value,
              prompt,
              appId: effectiveAppId,
              agentPresetId: props.agentPresetId || undefined,
              ...(effectiveModel ? { model: effectiveModel } : {}),
              ...(effectiveDeploymentRef ? { deploymentRef: effectiveDeploymentRef } : {}),
              ...(effectiveReasoningEffort ? { reasoningEffort: effectiveReasoningEffort } : {}),
              pageId: pageIdFromCtx,
              selectedNodeId: selectedNodeFromCtx,
              attachments: safeAttachments,
              activeAppContext: activeContext,
              ...(resolvedScope ? { scopeContext: resolvedScope } : {}),
              ...(effectiveClientTools ? { clientTools: effectiveClientTools } : {}),
              ...(effectiveClientToolPolicy ? { clientToolPolicy: effectiveClientToolPolicy } : {}),
              ...(activeReferencedIds.length > 0
                ? { referencedSessionIds: activeReferencedIds }
                : {}),
              ...(includeExecutionMode ? { executionMode: effectiveExecutionMode.value } : {}),
              ...(includeAgentTeam ? { agentTeamEnabled: effectiveAgentTeamEnabled.value } : {}),
            },
            { signal: controller.signal },
          )
        : client!.streamChat(
            {
              sessionId: activeSessionId.value,
              prompt,
              appId: effectiveAppId,
              agentPresetId: props.agentPresetId || undefined,
              ...(effectiveModel ? { model: effectiveModel } : {}),
              ...(effectiveDeploymentRef ? { deploymentRef: effectiveDeploymentRef } : {}),
              ...(effectiveReasoningEffort ? { reasoningEffort: effectiveReasoningEffort } : {}),
              pageId: pageIdFromCtx,
              selectedNodeId: selectedNodeFromCtx,
              attachments: safeAttachments,
              activeAppContext: activeContext,
              ...(resolvedScope ? { scopeContext: resolvedScope } : {}),
              ...(effectiveClientTools ? { clientTools: effectiveClientTools } : {}),
              ...(effectiveClientToolPolicy ? { clientToolPolicy: effectiveClientToolPolicy } : {}),
              ...(activeReferencedIds.length > 0
                ? { referencedSessionIds: activeReferencedIds }
                : {}),
              ...(includeExecutionMode ? { executionMode: effectiveExecutionMode.value } : {}),
              ...(includeAgentTeam ? { agentTeamEnabled: effectiveAgentTeamEnabled.value } : {}),
            },
            { signal: controller.signal },
          );

    while (currentStream) {
      let pendingClientTool: HarnessClientToolRequiredPayload | null = null;
      for await (const event of currentStream) {
        if (disposed || generation !== runGeneration) break;
        const target = getAssistant();
        if (!target) break;

        switch (event.type) {
          case 'session.meta': {
            if (event.sessionId && event.sessionId !== activeSessionId.value) {
              activeSessionId.value = event.sessionId;
              emit('session-change', event.sessionId);
            }
            break;
          }

          case 'run.started': {
            if (event.runId) activeRunId = event.runId;
            if (event.sessionId && event.sessionId !== activeSessionId.value) {
              activeSessionId.value = event.sessionId;
              emit('session-change', event.sessionId);
            }
            if (event.engine) target.engine = event.engine;
            if (event.model) target.model = event.model;
            target.statusText = 'AI 正在思考并规划工具调用…';
            streamingStatusText.value = target.statusText;
            break;
          }

          case 'status':
          case 'tool.status': {
            target.statusText = event.label;
            streamingStatusText.value = event.label;
            emit('tool', {
              phase: 'status',
              toolName: event.phase || 'status',
              label: event.label,
            });
            break;
          }

          case 'reasoning.delta': {
            loading.value = false;
            clientToolProgress.value = null;
            target.reasoningContent = `${target.reasoningContent || ''}${event.delta}`;
            if (!target.content) {
              target.statusText = '深度思考中…';
              streamingStatusText.value = '深度思考中…';
            }
            break;
          }

          case 'tool.call': {
            target.statusText = `正在调用工具 ${event.toolName}…`;
            streamingStatusText.value = target.statusText;
            const nextCalls = [...(target.toolCalls || [])];
            nextCalls.push({
              tool: event.toolName,
              callId: event.callId,
              summary: event.argsSummary || '执行中',
              readOnly: event.readOnly,
            });
            target.toolCalls = nextCalls;
            emit('tool', {
              phase: 'call',
              toolName: event.toolName,
              callId: event.callId,
              summary: event.argsSummary,
            });
            break;
          }

          case 'tool.result': {
            const nextCalls = [...(target.toolCalls || [])];
            const matchIdx = nextCalls.findIndex(
              (tc) =>
                (event.callId && tc.callId === event.callId) ||
                (!event.callId && tc.tool === event.toolName),
            );
            const updated: HarnessToolSummary = {
              tool: event.toolName,
              callId: event.callId,
              summary: event.summary || (event.ok ? '已完成' : '失败'),
              ok: event.ok,
            };
            if (matchIdx >= 0) {
              nextCalls[matchIdx] = updated;
            } else {
              nextCalls.push(updated);
            }
            target.toolCalls = nextCalls;
            emit('tool', {
              phase: 'result',
              toolName: event.toolName,
              callId: event.callId,
              ok: event.ok,
              summary: event.summary,
              data: event.data,
            });
            break;
          }

          case 'client_tool.required': {
            if (event.runId) activeRunId = event.runId;
            const payload: HarnessClientToolRequiredPayload = {
              runId: event.runId,
              sessionId: event.sessionId || activeSessionId.value,
              round: event.round,
              maxRounds: event.maxRounds,
              expiresAt: event.expiresAt,
              resumeEndpoint: event.resumeEndpoint,
              calls: event.calls,
            };
            pendingClientTool = payload;
            clientToolProgress.value = {
              round: payload.round,
              maxRounds: payload.maxRounds,
            };
            const progressText = `正在本地执行客户端工具 · 第 ${payload.round}/${payload.maxRounds} 轮`;
            target.statusText = progressText;
            streamingStatusText.value = progressText;
            const nextCalls = [...(target.toolCalls || [])];
            for (const call of payload.calls) {
              nextCalls.push({
                tool: call.name,
                callId: call.call_id,
                summary: `本地执行（第 ${payload.round}/${payload.maxRounds} 轮）`,
                readOnly: call.execution_class === 'read_only',
              });
              emit('tool', {
                phase: 'call',
                toolName: call.name,
                callId: call.call_id,
                summary: progressText,
              });
            }
            target.toolCalls = nextCalls;
            emit('client-tool-required', payload);
            break;
          }

          case 'approval.required': {
            const runId = event.runId || activeRunId || '';
            if (runId) activeRunId = runId;
            const payload: HarnessApprovalRequiredPayload = {
              runId,
              sessionId: event.sessionId || activeSessionId.value,
              approvalId: event.approvalId,
              toolName: event.toolName,
              ...(event.summary ? { summary: event.summary } : {}),
              ...(event.riskLevel ? { riskLevel: event.riskLevel } : {}),
              ...(event.arguments ? { arguments: event.arguments } : {}),
              ...(event.expiresAt ? { expiresAt: event.expiresAt } : {}),
              ...(event.respondEndpoint ? { respondEndpoint: event.respondEndpoint } : {}),
            };
            pendingApproval.value = payload;
            target.statusText = `等待人工审批：${event.toolName}`;
            streamingStatusText.value = target.statusText;
            emit('approval-required', payload);
            break;
          }

          case 'question.required': {
            const runId = event.runId || activeRunId || '';
            if (runId) activeRunId = runId;
            const payload: HarnessQuestionRequiredPayload = {
              runId,
              sessionId: event.sessionId || activeSessionId.value,
              requestId: event.requestId,
              ...(event.title ? { title: event.title } : {}),
              ...(event.description ? { description: event.description } : {}),
              questions: event.questions,
              ...(event.expiresAt ? { expiresAt: event.expiresAt } : {}),
              ...(event.respondEndpoint ? { respondEndpoint: event.respondEndpoint } : {}),
            };
            pendingQuestion.value = payload;
            target.statusText = event.title || '等待补充澄清回答…';
            streamingStatusText.value = target.statusText;
            emit('question-required', payload);
            break;
          }

          case 'subagent.started': {
            const runId = event.runId || activeRunId || '';
            if (runId) activeRunId = runId;
            const payload: HarnessSubagentEventPayload = {
              type: 'started',
              runId,
              sessionId: event.sessionId || activeSessionId.value,
              subagentId: event.subagentId,
              ...(event.role ? { role: event.role } : {}),
              ...(event.title ? { title: event.title } : {}),
              ...(event.task ? { task: event.task } : {}),
              ...(event.parentSubagentId ? { parentSubagentId: event.parentSubagentId } : {}),
              status: 'running',
              ...(event.startedAt ? { startedAt: event.startedAt } : {}),
            };
            const idx = subagentActivities.value.findIndex((s) => s.subagentId === payload.subagentId);
            if (idx >= 0) {
              const copy = [...subagentActivities.value];
              copy[idx] = payload;
              subagentActivities.value = copy;
            } else {
              subagentActivities.value = [...subagentActivities.value, payload];
            }
            emit('subagent-event', payload);
            break;
          }

          case 'subagent.finished': {
            const runId = event.runId || activeRunId || '';
            if (runId) activeRunId = runId;
            const existing = subagentActivities.value.find((s) => s.subagentId === event.subagentId);
            const payload: HarnessSubagentEventPayload = {
              type: 'finished',
              runId,
              sessionId: event.sessionId || activeSessionId.value,
              subagentId: event.subagentId,
              ...(event.role || existing?.role ? { role: event.role || existing?.role } : {}),
              ...(existing?.title ? { title: existing.title } : {}),
              ...(existing?.task ? { task: existing.task } : {}),
              status: event.status,
              ...(event.summary ? { summary: event.summary } : {}),
              ...(event.error ? { error: event.error } : {}),
              ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
              ...(existing?.startedAt ? { startedAt: existing.startedAt } : {}),
              ...(event.finishedAt ? { finishedAt: event.finishedAt } : {}),
            };
            const idx = subagentActivities.value.findIndex((s) => s.subagentId === payload.subagentId);
            if (idx >= 0) {
              const copy = [...subagentActivities.value];
              copy[idx] = payload;
              subagentActivities.value = copy;
            } else {
              subagentActivities.value = [...subagentActivities.value, payload];
            }
            emit('subagent-event', payload);
            break;
          }

          case 'team.task.updated': {
            const runId = event.runId || activeRunId || '';
            if (runId) activeRunId = runId;
            const existing = teamTasks.value.find((t) => t.taskId === event.taskId);
            const payload: HarnessTeamTaskUpdatedPayload = {
              runId,
              sessionId: event.sessionId || activeSessionId.value,
              ...(event.teamId || existing?.teamId ? { teamId: event.teamId || existing?.teamId } : {}),
              taskId: event.taskId,
              ...(event.title || existing?.title ? { title: event.title || existing?.title } : {}),
              ...(event.assignee || existing?.assignee
                ? { assignee: event.assignee || existing?.assignee }
                : {}),
              status: event.status,
              ...(event.summary ? { summary: event.summary } : {}),
              ...(event.progress !== undefined ? { progress: event.progress } : {}),
              ...(event.updatedAt ? { updatedAt: event.updatedAt } : {}),
            };
            const idx = teamTasks.value.findIndex((t) => t.taskId === payload.taskId);
            if (idx >= 0) {
              const copy = [...teamTasks.value];
              copy[idx] = payload;
              teamTasks.value = copy;
            } else {
              teamTasks.value = [...teamTasks.value, payload];
            }
            emit('team-task-updated', payload);
            break;
          }

          case 'delta': {
            loading.value = false;
            clientToolProgress.value = null;
            target.statusText = '';
            streamingStatusText.value = '';
            target.content += event.delta;
            break;
          }

          case 'proposal.ready': {
            target.proposal = event.proposal;
            emit('proposal', event.proposal);
            break;
          }

          case 'run.completed': {
            clientToolProgress.value = null;
            pendingApproval.value = null;
            pendingQuestion.value = null;
            if (event.reply && !target.content) {
              target.content = event.reply;
            }
            if (event.engine) target.engine = event.engine;
            if (event.model) target.model = event.model;
            if (event.toolCalls && event.toolCalls.length > 0 && (!target.toolCalls || target.toolCalls.length === 0)) {
              target.toolCalls = [...event.toolCalls];
            }
            if (event.actions && event.actions.length > 0) {
              target.actions = [...event.actions];
            }
            if (typeof event.memoryTurns === 'number') {
              memoryTurnCount.value = event.memoryTurns;
            } else {
              memoryTurnCount.value = messages.value.filter((m) => m.role === 'user').length;
            }
            target.streaming = false;
            target.statusText = '';
            upsertManagedSessionAfterRun(prompt, target.content);
            break;
          }

          case 'cancelled': {
            clientToolProgress.value = null;
            pendingApproval.value = null;
            pendingQuestion.value = null;
            target.streaming = false;
            target.statusText = '';
            break;
          }

          case 'error': {
            clientToolProgress.value = null;
            pendingApproval.value = null;
            pendingQuestion.value = null;
            target.streaming = false;
            target.statusText = '';
            errorMessage.value = event.message;
            emit('error', { code: event.code, message: event.message });
            break;
          }

          default:
            break;
        }
      }

      if (
        !pendingClientTool ||
        disposed ||
        generation !== runGeneration ||
        controller.signal.aborted ||
        typeof props.clientToolExecutor !== 'function'
      ) {
        currentStream = null;
        break;
      }

      const outputs = await props.clientToolExecutor(pendingClientTool, controller.signal);
      if (disposed || generation !== runGeneration || controller.signal.aborted) {
        currentStream = null;
        break;
      }

      currentStream = client!.submitToolOutputs(
        {
          runId: pendingClientTool.runId,
          sessionId: pendingClientTool.sessionId || activeSessionId.value,
          round: pendingClientTool.round,
          outputs,
          appId: effectiveAppId,
        },
        { signal: controller.signal },
      );
    }
  } catch (err) {
    if (disposed || generation !== runGeneration) {
      return;
    }
    const isAbort =
      (err instanceof HarnessClientError && err.code === 'stream_aborted') ||
      (err instanceof Error && err.name === 'AbortError');
    const target = getAssistant();
    if (target) {
      target.streaming = false;
      target.statusText = '';
    }
    if (!isAbort) {
      const code = err instanceof HarnessClientError ? err.code : 'stream_error';
      const message = err instanceof Error ? err.message : '流式请求发生异常';
      errorMessage.value = message;
      emit('error', { code, message });
    }
  } finally {
    if (generation === runGeneration) {
      loading.value = false;
      streaming.value = false;
      streamingStatusText.value = '';
      clientToolProgress.value = null;
      activeAbortController = null;
      activeRunId = null;
      const target = getAssistant();
      if (target) {
        target.streaming = false;
        target.statusText = '';
      }
    }
  }
}

function handleChatBoxSend(payload: {
  prompt?: string;
  attachments?: ChatAttachment[];
  referencedSessionIds?: string[];
}): void {
  void sendPrompt(payload?.prompt ?? '', payload?.attachments ?? [], payload?.referencedSessionIds);
}

function handleCopySessionId(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('copy-session-id', trimmed);
}

function handleUpdateReferencedSessionIds(ids: string[]): void {
  internalReferencedSessionIds.value = Array.isArray(ids) ? [...ids] : [];
  emit('update:referenced-session-ids', [...internalReferencedSessionIds.value]);
}

function handleUpdateExecutionMode(mode: HarnessExecutionMode): void {
  internalExecutionMode.value = mode;
  emit('update:execution-mode', mode);
}

function handleUpdateAgentTeamEnabled(enabled: boolean): void {
  internalAgentTeamEnabled.value = Boolean(enabled);
  emit('update:agent-team-enabled', internalAgentTeamEnabled.value);
}

async function forkSession(
  sourceSessionId?: string,
  options: HarnessForkSessionOptions = {},
): Promise<HarnessForkSessionResult | null> {
  const sid = String(sourceSessionId || activeSessionId.value || '').trim();
  if (!sid || isCustomTransport.value) return null;
  stop();
  try {
    const client = resolveClient();
    const result = await client.forkSession(sid, {
      ...(props.appId ? { appId: props.appId } : {}),
      ...options,
    });
    if (disposed || !result.sessionId) return result;
    activeSessionId.value = result.sessionId;
    emit('session-change', result.sessionId);
    await loadManagedSessionMessages(result.sessionId);
    if (!hasExternalSessions.value) {
      await loadSessions();
      if (!internalSessions.value.some((s) => s.id === result.sessionId)) {
        const forkedItem: ChatSessionItem = result.session
          ? mapSummaryToSessionItem(result.session)
          : {
              id: result.sessionId,
              title: result.title || '分支会话',
              updatedAt: new Date().toISOString(),
              appId: props.appId,
              forkedFrom: result.forkedFrom,
              messageCount: result.copiedMessages ?? messages.value.length,
            };
        internalSessions.value = [forkedItem, ...internalSessions.value];
      }
    }
    return result;
  } catch (err) {
    if (disposed) return null;
    const code = err instanceof HarnessClientError ? err.code : 'session_fork_error';
    const message = err instanceof Error ? err.message : '创建分支会话失败';
    errorMessage.value = message;
    emit('error', { code, message });
    return null;
  }
}

function handleForkSession(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('fork-session', trimmed);
  if (!hasExternalSessions.value && !isCustomTransport.value) {
    void forkSession(trimmed);
  }
}

async function respondToApproval(
  approvalId: string,
  input: HarnessApprovalDecisionInput,
  runIdOverride?: string,
): Promise<HarnessApprovalDecisionResult | null> {
  const current = pendingApproval.value;
  const targetApprovalId = String(approvalId || current?.approvalId || '').trim();
  const runId = String(runIdOverride || current?.runId || activeRunId || '').trim();
  if (current && current.approvalId === targetApprovalId) {
    pendingApproval.value = null;
  }
  if (!runId || !targetApprovalId || isCustomTransport.value) return null;
  try {
    const client = resolveClient();
    return await client.respondToApproval(runId, targetApprovalId, {
      ...input,
      sessionId: input.sessionId || current?.sessionId || activeSessionId.value,
    });
  } catch (err) {
    if (disposed) return null;
    const code = err instanceof HarnessClientError ? err.code : 'approval_response_error';
    const message = err instanceof Error ? err.message : '提交人工审批结果失败';
    errorMessage.value = message;
    emit('error', { code, message });
    return null;
  }
}

async function handleApprovalDecision(payload: {
  approvalId: string;
  outcome: HarnessApprovalOutcome;
}): Promise<void> {
  await respondToApproval(payload?.approvalId || '', { outcome: payload.outcome });
}

async function respondToQuestion(
  requestId: string,
  input: HarnessQuestionResponseInput,
  runIdOverride?: string,
): Promise<HarnessQuestionResponseResult | null> {
  const current = pendingQuestion.value;
  const targetRequestId = String(requestId || current?.requestId || '').trim();
  const runId = String(runIdOverride || current?.runId || activeRunId || '').trim();
  if (current && current.requestId === targetRequestId) {
    pendingQuestion.value = null;
  }
  if (!runId || !targetRequestId || isCustomTransport.value) return null;
  try {
    const client = resolveClient();
    return await client.respondToQuestion(runId, targetRequestId, {
      ...input,
      sessionId: input.sessionId || current?.sessionId || activeSessionId.value,
    });
  } catch (err) {
    if (disposed) return null;
    const code = err instanceof HarnessClientError ? err.code : 'question_response_error';
    const message = err instanceof Error ? err.message : '提交问题回答失败';
    errorMessage.value = message;
    emit('error', { code, message });
    return null;
  }
}

async function handleQuestionResponse(payload: {
  requestId: string;
  answers: Record<string, unknown>;
  cancelled: boolean;
}): Promise<void> {
  await respondToQuestion(payload?.requestId || '', {
    answers: payload.answers,
    cancelled: payload.cancelled,
  });
}

function handleRegenerate(assistantMsg: HarnessChatMessage): void {
  const idx = messages.value.findIndex((m) => m.id === assistantMsg?.id);
  for (let i = (idx >= 0 ? idx - 1 : messages.value.length - 1); i >= 0; i -= 1) {
    const candidate = messages.value[i];
    if (candidate && candidate.role === 'user') {
      void sendPrompt(candidate.content, candidate.attachments ?? []);
      return;
    }
  }
}

function handleAction(action: HarnessSuggestedAction): void {
  emit('action', action);
}

function handleSelectSession(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('select-session', trimmed);
  if (!hasExternalSessions.value) {
    stop();
    if (trimmed !== activeSessionId.value) {
      activeSessionId.value = trimmed;
      emit('session-change', trimmed);
    }
    void loadManagedSessionMessages(trimmed);
  }
}

function handleNewSession(payload?: ChatNewSessionPayload): void {
  emit('new-session', payload);
  if (!hasExternalSessions.value) {
    clear();
  }
}

function handleRenameSession(payload: ChatRenameSessionPayload): void {
  if (!payload?.id || !payload.title) return;
  emit('rename-session', payload);
  if (!hasExternalSessions.value) {
    internalSessions.value = internalSessions.value.map((s) =>
      s.id === payload.id ? { ...s, title: payload.title } : s,
    );
    if (!isCustomTransport.value) {
      try {
        const client = resolveClient();
        void client.patchSession(payload.id, { title: payload.title }).catch(() => {
          // best-effort server persist
        });
      } catch {
        // ignore
      }
    }
  }
}

function handlePinSession(payload: ChatPinSessionPayload): void {
  if (!payload?.id) return;
  emit('pin-session', payload);
  if (!hasExternalSessions.value) {
    internalSessions.value = internalSessions.value.map((s) =>
      s.id === payload.id ? { ...s, pinned: Boolean(payload.pinned) } : s,
    );
    if (!isCustomTransport.value) {
      try {
        const client = resolveClient();
        void client.patchSession(payload.id, { pinned: Boolean(payload.pinned) }).catch(() => {
          // best-effort server persist
        });
      } catch {
        // ignore
      }
    }
  }
}

function handleMoveSessionProject(payload: ChatMoveSessionProjectPayload): void {
  if (!payload?.id) return;
  emit('move-session-project', payload);
  if (!hasExternalSessions.value) {
    internalSessions.value = internalSessions.value.map((s) =>
      s.id === payload.id
        ? {
            ...s,
            projectId: payload.projectId || undefined,
            projectName: payload.projectName || undefined,
          }
        : s,
    );
    if (!isCustomTransport.value) {
      try {
        const client = resolveClient();
        if (typeof client.patchSession === 'function') {
          void client
            .patchSession(payload.id, {
              workspaceId: payload.projectId ?? '',
              workspaceName: payload.projectName ?? '',
            })
            .catch(() => {
              // best-effort server persist
            });
        }
      } catch {
        // ignore
      }
    }
  }
}

function handleArchiveSession(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('archive-session', trimmed);
  if (!hasExternalSessions.value && !hasExternalArchivedSessions.value) {
    const found = internalSessions.value.find((s) => s.id === trimmed);
    if (found) {
      internalSessions.value = internalSessions.value.filter((s) => s.id !== trimmed);
      internalArchivedSessions.value = [
        found,
        ...internalArchivedSessions.value.filter((s) => s.id !== trimmed),
      ];
      if (activeSessionId.value === trimmed) {
        clear();
      }
    }
    if (!isCustomTransport.value) {
      try {
        const client = resolveClient();
        if (typeof client.archiveSession === 'function') {
          void client.archiveSession(trimmed, true).catch(() => {
            // best-effort server persist
          });
        }
      } catch {
        // ignore
      }
    }
  }
}

function handleRestoreSession(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('restore-session', trimmed);
  if (!hasExternalSessions.value && !hasExternalArchivedSessions.value) {
    const found = internalArchivedSessions.value.find((s) => s.id === trimmed);
    if (found) {
      internalArchivedSessions.value = internalArchivedSessions.value.filter((s) => s.id !== trimmed);
      internalSessions.value = [
        found,
        ...internalSessions.value.filter((s) => s.id !== trimmed),
      ];
    }
    if (!isCustomTransport.value) {
      try {
        const client = resolveClient();
        if (typeof client.archiveSession === 'function') {
          void client.archiveSession(trimmed, false).catch(() => {
            // best-effort server persist
          });
        }
      } catch {
        // ignore
      }
    }
  }
}

async function deleteManagedSession(sessionId: string): Promise<void> {
  if (isCustomTransport.value) {
    localSessionMessages.delete(sessionId);
    internalSessions.value = internalSessions.value.filter((s) => s.id !== sessionId);
    internalArchivedSessions.value = internalArchivedSessions.value.filter((s) => s.id !== sessionId);
    if (activeSessionId.value === sessionId) {
      clear();
    }
    return;
  }
  try {
    const client = resolveClient();
    await client.deleteSession(sessionId);
    if (disposed) return;
    internalSessions.value = internalSessions.value.filter((s) => s.id !== sessionId);
    internalArchivedSessions.value = internalArchivedSessions.value.filter((s) => s.id !== sessionId);
    if (activeSessionId.value === sessionId) {
      clear();
    }
  } catch (err) {
    if (disposed) return;
    const code = err instanceof HarnessClientError ? err.code : 'session_delete_error';
    const message = err instanceof Error ? err.message : '删除会话失败';
    errorMessage.value = message;
    emit('error', { code, message });
  }
}

function handleDeleteSession(sessionId: string): void {
  const trimmed = String(sessionId || '').trim();
  if (!trimmed) return;
  emit('delete-session', trimmed);
  if (!hasExternalSessions.value) {
    void deleteManagedSession(trimmed);
  }
}

function handleSyncSessions(): void {
  emit('sync-sessions');
  if (!hasExternalSessions.value && !isCustomTransport.value) {
    void loadSessions(true);
  }
}

function handleSelectScope(scope: ChatContextScope): void {
  if (!scope || typeof scope !== 'object' || !scope.id) return;
  internalSelectedScopeId.value = String(scope.id).trim();
  emit('select-scope', scope);
}

onMounted(() => {
  if (props.showSessionSidebar && !hasExternalSessions.value && !isCustomTransport.value) {
    void loadSessions();
  }
});

onBeforeUnmount(() => {
  disposed = true;
  stop();
});

defineExpose({
  sendPrompt,
  stop,
  clear,
  setContext,
  getSessionId,
  focusInput,
  loadSessions,
  forkSession,
  respondToApproval,
  respondToQuestion,
  messages,
  streaming,
  errorMessage,
  activeSessionId,
  referencedSessionIds: internalReferencedSessionIds,
  executionMode: internalExecutionMode,
  agentTeamEnabled: internalAgentTeamEnabled,
  pendingApproval,
  pendingQuestion,
  subagentActivities,
  teamTasks,
});
</script>

<style scoped>
.fyra-harness-chat {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
}

.fyra-hc-proposal-slot {
  margin-top: 10px;
}

.fyra-hc-proposal-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid rgba(48, 128, 255, 0.32);
  background: #f0f6ff;
  color: #0f172a;
}

.fyra-hc-proposal-card.is-dark {
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(48, 128, 255, 0.12);
  color: #f1f5f9;
}

.fyra-hc-proposal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.fyra-hc-proposal-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.fyra-hc-proposal-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: #3080ff;
  color: #ffffff;
  white-space: nowrap;
}

.fyra-hc-proposal-title {
  font-size: 12.5px;
  font-weight: 700;
}

.fyra-hc-proposal-dismiss {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 3px;
}

.fyra-hc-proposal-dismiss:hover {
  opacity: 1;
}

.fyra-hc-proposal-summary {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.92;
}

.fyra-hc-proposal-diffs {
  margin: 2px 0 0;
  padding-left: 16px;
  font-size: 11.5px;
  line-height: 1.45;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.fyra-hc-proposal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  opacity: 0.75;
}

.fyra-hc-client-tool-progress {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
  background: rgba(37, 99, 235, 0.08);
  border-bottom: 1px solid rgba(37, 99, 235, 0.22);
  color: #1e3a8a;
  font-size: 12px;
}

.fyra-hc-client-tool-progress.is-dark {
  background: rgba(59, 130, 246, 0.14);
  border-bottom-color: rgba(96, 165, 250, 0.28);
  color: #dbeafe;
}

.fyra-hc-ctp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fyra-hc-ctp-label {
  font-weight: 600;
}

.fyra-hc-ctp-stop {
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}

.fyra-hc-ctp-track {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.28);
  overflow: hidden;
}

.fyra-hc-ctp-bar {
  height: 100%;
  border-radius: 999px;
  background: #2563eb;
  transition: width 0.2s ease;
}
</style>
