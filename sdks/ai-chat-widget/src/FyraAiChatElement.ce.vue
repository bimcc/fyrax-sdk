<template>
  <div
    ref="widgetRootRef"
    class="fyra-widget-root"
    :class="[
      `is-mode-${normalizedMode}`,
      `is-pos-${normalizedPosition}`,
      normalizedTheme === 'dark' ? 'is-dark' : 'is-light',
      isOpen ? 'is-open' : 'is-closed',
    ]"
    data-fyra-ai-chat-widget="true"
    :data-widget-mode="normalizedMode"
    :data-widget-theme="normalizedTheme"
    :data-widget-open="isOpen ? 'true' : 'false'"
    :data-widget-position="normalizedPosition"
  >
    <!-- Optional Floating Trigger Button (Drawer Mode only) -->
    <button
      v-if="normalizedMode === 'drawer' && resolvedShowTrigger && !isOpen"
      type="button"
      class="fyra-widget-fab"
      :class="`is-pos-${normalizedPosition}`"
      data-widget-trigger="true"
      :aria-label="triggerLabel"
      @click="openDrawer"
    >
      <span class="fyra-widget-fab-dot" aria-hidden="true"></span>
      <span class="fyra-widget-fab-label">{{ triggerLabel }}</span>
    </button>

    <!-- Drawer Mode -->
    <template v-if="normalizedMode === 'drawer'">
      <div
        v-show="isOpen"
        class="fyra-widget-backdrop"
        data-widget-backdrop="true"
        @click="closeDrawer"
      />
      <aside
        v-show="isOpen"
        class="fyra-widget-drawer"
        :class="`is-pos-${normalizedPosition}`"
        role="dialog"
        aria-modal="false"
        :aria-label="title"
        data-widget-drawer="true"
      >
        <FyraHarnessChat
          ref="harnessRef"
          :api-base-url="apiBase"
          :app-id="appId"
          :agent-preset-id="agentPreset"
          :model="model"
          :deployment-ref="deploymentRef"
          :reasoning-effort="normalizedReasoningEffort"
          :stream-endpoint="normalizedStreamEndpoint"
          :session-id="sessionId"
          mode="compact"
          :theme="normalizedTheme"
          :title="title"
          :assistant-name="assistantName"
          :brand-icon-url="brandIconUrl"
          :app-icon-urls="parsedAppIconUrls"
          :subtitle="subtitle"
          :placeholder="placeholder"
          :empty-title="emptyTitle"
          :empty-subtitle="emptySubtitle"
          :show-header="true"
          :show-model-pill="resolvedShowModelPill"
          :allow-attachments="resolvedAllowAttachments"
          :allow-archive="resolvedAllowArchive"
          :allow-copy-session-id="resolvedAllowCopySessionId"
          :allow-fork-session="resolvedAllowForkSession"
          :show-header-session-id="resolvedShowHeaderSessionId"
          :show-header-fork="resolvedShowHeaderFork"
          :show-memory-pill="resolvedShowMemoryPill"
          :show-composer-hint="resolvedShowComposerHint"
          :allow-session-references="resolvedAllowSessionReferences"
          :show-runtime-controls="resolvedShowRuntimeControls"
          :execution-mode="normalizedExecutionMode"
          :agent-team-enabled="resolvedAgentTeamEnabled"
          :agent-team-supported="resolvedAgentTeamSupported"
          :context-provider="resolvedContextProvider"
          :credentials="normalizedCredentials"
          :auth-headers="parsedAuthHeaders"
          :get-auth-headers="resolvedGetAuthHeaders"
          :scope-context="parsedScopeContext"
          :transport="resolvedTransport"
          :client-tools="parsedClientTools"
          :client-tool-policy="parsedClientToolPolicy"
          :client-tool-executor="resolvedClientToolExecutor"
          :suggested-prompts="parsedSuggestedPrompts"
          :client="resolvedClient"
          @proposal="handleProposal"
          @tool="handleTool"
          @client-tool-required="handleClientToolRequired"
          @approval-required="handleApprovalRequired"
          @question-required="handleQuestionRequired"
          @subagent-event="handleSubagentEvent"
          @team-task-updated="handleTeamTaskUpdated"
          @error="handleError"
          @session-change="handleSessionChange"
          @copy-session-id="handleCopySessionId"
          @fork-session="handleForkSession"
          @rename-session="handleRenameSession"
          @pin-session="handlePinSession"
          @move-session-project="handleMoveSessionProject"
          @archive-session="handleArchiveSession"
          @restore-session="handleRestoreSession"
          @delete-session="handleDeleteSession"
        >
          <template #header-extra>
            <button
              type="button"
              class="fyra-widget-close-btn"
              data-widget-close="true"
              aria-label="关闭 AI 助手"
              title="关闭"
              @click="closeDrawer"
            >
              ×
            </button>
          </template>
        </FyraHarnessChat>
      </aside>
    </template>

    <!-- Inline / Compact Embedded Mode -->
    <div v-else class="fyra-widget-inline" data-widget-inline="true">
      <FyraHarnessChat
        ref="harnessRef"
        :api-base-url="apiBase"
        :app-id="appId"
        :agent-preset-id="agentPreset"
        :model="model"
        :deployment-ref="deploymentRef"
        :reasoning-effort="normalizedReasoningEffort"
        :stream-endpoint="normalizedStreamEndpoint"
        :session-id="sessionId"
        :mode="normalizedMode === 'compact' ? 'compact' : 'full'"
        :theme="normalizedTheme"
        :title="title"
        :assistant-name="assistantName"
        :brand-icon-url="brandIconUrl"
        :app-icon-urls="parsedAppIconUrls"
        :subtitle="subtitle"
        :placeholder="placeholder"
        :empty-title="emptyTitle"
        :empty-subtitle="emptySubtitle"
        :show-header="true"
        :show-model-pill="resolvedShowModelPill"
        :allow-attachments="resolvedAllowAttachments"
        :allow-archive="resolvedAllowArchive"
        :show-session-sidebar="resolvedShowSessionSidebar"
        :allow-copy-session-id="resolvedAllowCopySessionId"
        :allow-fork-session="resolvedAllowForkSession"
        :show-header-session-id="resolvedShowHeaderSessionId"
        :show-header-fork="resolvedShowHeaderFork"
        :show-memory-pill="resolvedShowMemoryPill"
        :show-composer-hint="resolvedShowComposerHint"
        :allow-session-references="resolvedAllowSessionReferences"
        :show-runtime-controls="resolvedShowRuntimeControls"
        :execution-mode="normalizedExecutionMode"
        :agent-team-enabled="resolvedAgentTeamEnabled"
        :agent-team-supported="resolvedAgentTeamSupported"
        :context-provider="resolvedContextProvider"
        :credentials="normalizedCredentials"
        :auth-headers="parsedAuthHeaders"
        :get-auth-headers="resolvedGetAuthHeaders"
        :scope-context="parsedScopeContext"
        :transport="resolvedTransport"
        :client-tools="parsedClientTools"
        :client-tool-policy="parsedClientToolPolicy"
        :client-tool-executor="resolvedClientToolExecutor"
        :suggested-prompts="parsedSuggestedPrompts"
        :client="resolvedClient"
        @proposal="handleProposal"
        @tool="handleTool"
        @client-tool-required="handleClientToolRequired"
        @approval-required="handleApprovalRequired"
        @question-required="handleQuestionRequired"
        @subagent-event="handleSubagentEvent"
        @team-task-updated="handleTeamTaskUpdated"
        @error="handleError"
        @session-change="handleSessionChange"
        @copy-session-id="handleCopySessionId"
        @fork-session="handleForkSession"
        @rename-session="handleRenameSession"
        @pin-session="handlePinSession"
        @move-session-project="handleMoveSessionProject"
        @archive-session="handleArchiveSession"
        @restore-session="handleRestoreSession"
        @delete-session="handleDeleteSession"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  FyraHarnessChat,
  HARNESS_DEFAULT_BASE_URL,
  type HarnessClient,
} from '@fyraopen/ai-chat-vue';
import type {
  WidgetApprovalDecisionInput,
  WidgetApprovalDecisionResult,
  WidgetApprovalRequiredEvent,
  WidgetAttachment,
  WidgetAuthHeadersProvider,
  WidgetClientLike,
  WidgetClientToolDefinition,
  WidgetClientToolExecutor,
  WidgetClientToolPolicy,
  WidgetClientToolRequiredEvent,
  WidgetContextProvider,
  WidgetCustomTransport,
  WidgetErrorEvent,
  WidgetExecutionMode,
  WidgetForkSessionOptions,
  WidgetForkSessionResult,
  WidgetImperativeApi,
  WidgetProposal,
  WidgetQuestionRequiredEvent,
  WidgetQuestionResponseInput,
  WidgetQuestionResponseResult,
  WidgetReasoningEffort,
  WidgetSubagentEvent,
  WidgetSuggestedPrompt,
  WidgetTeamTaskUpdatedEvent,
  WidgetToolEvent,
} from './types';

const props = withDefaults(
  defineProps<{
    apiBase?: string;
    appId?: string;
    agentPreset?: string;
    model?: string;
    deploymentRef?: string;
    reasoningEffort?: WidgetReasoningEffort | string;
    streamEndpoint?: 'chat' | 'run' | string;
    sessionId?: string;
    theme?: 'light' | 'dark' | string;
    mode?: 'drawer' | 'inline' | 'compact' | string;
    title?: string;
    /** Optional assistant speaker name shown inside assistant message cards (defaults to title). */
    assistantName?: string;
    /** Optional safe official brand icon URL (relative /..., http(s)://, or data:image/svg+xml|png). */
    brandIconUrl?: string;
    /** Optional mapping of appId/iconKind to safe official brand icon URL (JS object or JSON attribute). */
    appIconUrls?: string | Readonly<Record<string, string>> | null;
    subtitle?: string;
    placeholder?: string;
    emptyTitle?: string;
    emptySubtitle?: string;
    position?: 'right' | 'left' | string;
    open?: boolean | string;
    showTrigger?: boolean | string;
    triggerLabel?: string;
    suggestedPrompts?: string | ReadonlyArray<string | WidgetSuggestedPrompt>;
    suggestedPromptsJson?: string;
    showModelPill?: boolean | string;
    allowAttachments?: boolean | string;
    /** Enable archive vs permanent delete session confirmation dialog (default true). */
    allowArchive?: boolean | string;
    /** Enable collapsible left session sidebar in inline mode (default false). */
    showSessionSidebar?: boolean | string;
    /** Enable copy Session ID action in sidebar menu & optional header button (default true). */
    allowCopySessionId?: boolean | string;
    /** Enable fork session branching action (default false). */
    allowForkSession?: boolean | string;
    /** Show Session ID pill in top header bar (default false; ID copy lives in sidebar overflow menu). */
    showHeaderSessionId?: boolean | string;
    /** Show fork button in top header bar when conversation has messages (default true). */
    showHeaderFork?: boolean | string;
    /** Show memory turn count pill in top header bar (default false). */
    showMemoryPill?: boolean | string;
    /** Show keyboard shortcut hint in bottom composer toolbar (default false). */
    showComposerHint?: boolean | string;
    /** Enable cross-session @ reference chips & picker (default true). */
    allowSessionReferences?: boolean | string;
    /** Show dual-track execution mode & agent team controls in composer toolbar (default false). */
    showRuntimeControls?: boolean | string;
    /** Dual-track execution mode: 'auto' | 'fast' | 'agent_runtime'. */
    executionMode?: WidgetExecutionMode | string;
    /** Enable multi-agent team orchestration under agent_runtime mode (default false). */
    agentTeamEnabled?: boolean | string;
    /** Advertise whether agent team orchestration is supported by the backend (default true). */
    agentTeamSupported?: boolean | string;
    /** Optional dynamic page/application context provider callback (JS property). */
    contextProvider?: WidgetContextProvider | null;
    /** Fetch credentials mode: 'include' | 'same-origin' | 'omit'. */
    credentials?: RequestCredentials | string;
    /** Generic business domain context (JSON attribute `scope-context` or JS object property `scopeContext`). */
    scopeContext?: string | Readonly<Record<string, unknown>> | null;
    /** Host-app BFF/JWT auth headers (JS property `authHeaders` or JSON attribute `auth-headers`). */
    authHeaders?: string | Readonly<Record<string, string>> | null;
    /** Dynamic host-app BFF/JWT auth headers getter (JS property `getAuthHeaders`). */
    getAuthHeaders?: WidgetAuthHeadersProvider | null;
    /** Custom AI backend transport for UI-only mode without FyraHarness (JS property `transport`). */
    transport?: WidgetCustomTransport | null;
    /** Optional HANDOFF-004 client-side tool definitions (JS array or JSON attribute). */
    clientTools?: string | ReadonlyArray<WidgetClientToolDefinition> | null;
    /** Optional HANDOFF-004 client-side tool policy (JS object or JSON attribute). */
    clientToolPolicy?: string | WidgetClientToolPolicy | null;
    /** Optional local executor callback for `event: client_tool.required` (JS property). */
    clientToolExecutor?: WidgetClientToolExecutor | null;
    client?: WidgetClientLike | null;
  }>(),
  {
    apiBase: HARNESS_DEFAULT_BASE_URL,
    appId: 'generic',
    agentPreset: '',
    model: '',
    deploymentRef: '',
    reasoningEffort: '',
    streamEndpoint: 'chat',
    sessionId: '',
    theme: 'light',
    mode: 'drawer',
    title: 'FyraX AI 助手',
    assistantName: '',
    brandIconUrl: '',
    appIconUrls: null,
    subtitle: '',
    placeholder: '输入问题或指令，Enter 发送 · Shift+Enter 换行…',
    emptyTitle: '',
    emptySubtitle: '已连接智能助手，支持流式回答、工具追踪与安全提案预览',
    position: 'right',
    open: false,
    showTrigger: false,
    triggerLabel: 'AI 助手',
    suggestedPrompts: '',
    suggestedPromptsJson: '',
    showModelPill: false,
    allowAttachments: true,
    allowArchive: true,
    showSessionSidebar: false,
    allowCopySessionId: true,
    allowForkSession: false,
    showHeaderSessionId: false,
    showHeaderFork: true,
    showMemoryPill: false,
    showComposerHint: false,
    allowSessionReferences: true,
    showRuntimeControls: false,
    executionMode: 'auto',
    agentTeamEnabled: false,
    agentTeamSupported: true,
    contextProvider: null,
    credentials: 'include',
    scopeContext: null,
    authHeaders: null,
    getAuthHeaders: null,
    transport: null,
    clientTools: null,
    clientToolPolicy: null,
    clientToolExecutor: null,
    client: null,
  },
);

function parseBooleanAttr(val: boolean | string | undefined, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === '' || lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  return fallback;
}

function parseJsonObjectAttr(
  val: string | Readonly<Record<string, unknown>> | null | undefined,
): Record<string, unknown> | null {
  if (!val) return null;
  if (typeof val === 'object' && !Array.isArray(val)) {
    return { ...val };
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

const widgetRootRef = ref<HTMLElement | null>(null);
const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
const isOpen = ref<boolean>(parseBooleanAttr(props.open, false));
const pendingContext = ref<Record<string, unknown> | null>(null);

const normalizedTheme = computed<'light' | 'dark'>(() =>
  String(props.theme || '').trim().toLowerCase() === 'dark' ? 'dark' : 'light',
);

const normalizedMode = computed<'drawer' | 'inline' | 'compact'>(() => {
  const m = String(props.mode || '').trim().toLowerCase();
  if (m === 'inline') return 'inline';
  if (m === 'compact') return 'compact';
  return 'drawer';
});

const normalizedPosition = computed<'right' | 'left'>(() =>
  String(props.position || '').trim().toLowerCase() === 'left' ? 'left' : 'right',
);

const normalizedCredentials = computed<RequestCredentials>(() => {
  const c = String(props.credentials || '').trim().toLowerCase();
  if (c === 'same-origin') return 'same-origin';
  if (c === 'omit') return 'omit';
  return 'include';
});

const resolvedShowTrigger = computed(() => parseBooleanAttr(props.showTrigger, false));
const resolvedShowModelPill = computed(() => parseBooleanAttr(props.showModelPill, false));
const resolvedAllowAttachments = computed(() => parseBooleanAttr(props.allowAttachments, true));
const resolvedAllowArchive = computed(() => parseBooleanAttr(props.allowArchive, true));
const resolvedShowSessionSidebar = computed(() => parseBooleanAttr(props.showSessionSidebar, false));
const resolvedAllowCopySessionId = computed(() => parseBooleanAttr(props.allowCopySessionId, true));
const resolvedAllowForkSession = computed(() => parseBooleanAttr(props.allowForkSession, false));
const resolvedShowHeaderSessionId = computed(() =>
  parseBooleanAttr(props.showHeaderSessionId, false),
);
const resolvedShowHeaderFork = computed(() => parseBooleanAttr(props.showHeaderFork, true));
const resolvedShowMemoryPill = computed(() => parseBooleanAttr(props.showMemoryPill, false));
const resolvedShowComposerHint = computed(() => parseBooleanAttr(props.showComposerHint, false));
const resolvedAllowSessionReferences = computed(() =>
  parseBooleanAttr(props.allowSessionReferences, true),
);
const resolvedShowRuntimeControls = computed(() =>
  parseBooleanAttr(props.showRuntimeControls, false),
);
const normalizedExecutionMode = computed<WidgetExecutionMode>(() => {
  const m = String(props.executionMode || '').trim().toLowerCase();
  if (m === 'fast') return 'fast';
  if (m === 'agent_runtime') return 'agent_runtime';
  return 'auto';
});
const resolvedAgentTeamEnabled = computed(() => parseBooleanAttr(props.agentTeamEnabled, false));
const resolvedAgentTeamSupported = computed(() => parseBooleanAttr(props.agentTeamSupported, true));
const normalizedStreamEndpoint = computed<'chat' | 'run'>(() =>
  String(props.streamEndpoint || '').trim().toLowerCase() === 'run' ? 'run' : 'chat',
);
const normalizedReasoningEffort = computed<WidgetReasoningEffort | undefined>(() => {
  const val = String(props.reasoningEffort || '').trim().toLowerCase();
  if (
    val === 'none' ||
    val === 'minimal' ||
    val === 'low' ||
    val === 'medium' ||
    val === 'high' ||
    val === 'xhigh' ||
    val === 'max' ||
    val === 'ultra'
  ) {
    return val;
  }
  return undefined;
});
const resolvedContextProvider = computed<WidgetContextProvider | null>(() =>
  typeof props.contextProvider === 'function' ? props.contextProvider : null,
);

const parsedScopeContext = computed<Record<string, unknown> | null>(() =>
  parseJsonObjectAttr(props.scopeContext),
);

const parsedAuthHeaders = computed<Readonly<Record<string, string>> | undefined>(() => {
  const raw = parseJsonObjectAttr(props.authHeaders);
  if (!raw) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim() && v !== undefined && v !== null) {
      out[k] = String(v);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
});

const parsedAppIconUrls = computed<Readonly<Record<string, string>>>(() => {
  const raw = parseJsonObjectAttr(props.appIconUrls);
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim() && typeof v === 'string' && v.trim()) {
      out[k] = v.trim();
    }
  }
  return out;
});

const resolvedGetAuthHeaders = computed<WidgetAuthHeadersProvider | null>(() =>
  typeof props.getAuthHeaders === 'function' ? props.getAuthHeaders : null,
);

const resolvedTransport = computed<WidgetCustomTransport | null>(() =>
  typeof props.transport === 'function' ? props.transport : null,
);

const parsedClientTools = computed<ReadonlyArray<WidgetClientToolDefinition> | null>(() => {
  if (!props.clientTools) return null;
  if (Array.isArray(props.clientTools)) return [...props.clientTools];
  if (typeof props.clientTools === 'string' && props.clientTools.trim()) {
    try {
      const parsed: unknown = JSON.parse(props.clientTools);
      return Array.isArray(parsed) ? (parsed as WidgetClientToolDefinition[]) : null;
    } catch {
      return null;
    }
  }
  return null;
});

const parsedClientToolPolicy = computed<WidgetClientToolPolicy | null>(() => {
  const raw = parseJsonObjectAttr(
    props.clientToolPolicy as string | Readonly<Record<string, unknown>> | null | undefined,
  );
  return raw ? (raw as WidgetClientToolPolicy) : null;
});

const resolvedClientToolExecutor = computed<WidgetClientToolExecutor | null>(() =>
  typeof props.clientToolExecutor === 'function' ? props.clientToolExecutor : null,
);

const resolvedClient = computed<HarnessClient | null>(
  () => (props.client ? (props.client as unknown as HarnessClient) : null),
);

const parsedSuggestedPrompts = computed<Array<string | WidgetSuggestedPrompt>>(() => {
  const source = props.suggestedPromptsJson || props.suggestedPrompts;
  if (Array.isArray(source)) {
    return [...source];
  }
  if (typeof source === 'string' && source.trim()) {
    try {
      const parsed: unknown = JSON.parse(source);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is string | WidgetSuggestedPrompt =>
            typeof item === 'string' ||
            (typeof item === 'object' && item !== null && 'prompt' in item),
        );
      }
    } catch {
      return [];
    }
  }
  return [];
});

watch(
  () => props.open,
  (nextOpen) => {
    const parsed = parseBooleanAttr(nextOpen, false);
    if (parsed !== isOpen.value) {
      isOpen.value = parsed;
    }
  },
);

function resolveHostElement(): EventTarget | null {
  const rootEl = widgetRootRef.value;
  if (!rootEl || typeof rootEl.getRootNode !== 'function') return rootEl;
  const rootNode = rootEl.getRootNode();
  if (rootNode && 'host' in rootNode) {
    const host = (rootNode as ShadowRoot).host;
    if (host) return host;
  }
  return rootEl;
}

function dispatchWidgetEvent<T>(eventName: string, detail: T): void {
  const target = resolveHostElement();
  if (!target || typeof target.dispatchEvent !== 'function') return;
  target.dispatchEvent(
    new CustomEvent<T>(eventName, {
      detail,
      bubbles: true,
      composed: true,
    }),
  );
}

function setOpenState(nextOpen: boolean): void {
  if (isOpen.value === nextOpen) return;
  isOpen.value = nextOpen;
  dispatchWidgetEvent('fyra-chat:open-change', { open: nextOpen });
}

function openDrawer(): void {
  setOpenState(true);
}

function closeDrawer(): void {
  setOpenState(false);
}

function toggleDrawer(): void {
  setOpenState(!isOpen.value);
}

function setContext(ctx: Record<string, unknown> | null): void {
  pendingContext.value = ctx ? { ...ctx } : null;
  if (harnessRef.value) {
    harnessRef.value.setContext(ctx);
  }
}

async function sendPrompt(text: string, attachments: WidgetAttachment[] = []): Promise<void> {
  if (normalizedMode.value === 'drawer' && !isOpen.value) {
    openDrawer();
  }
  if (harnessRef.value) {
    await harnessRef.value.sendPrompt(text, attachments);
  }
}

function clearSession(): void {
  harnessRef.value?.clear();
}

function stop(): void {
  harnessRef.value?.stop();
}

function getSessionId(): string {
  return harnessRef.value?.getSessionId() ?? props.sessionId ?? '';
}

async function forkSession(
  sourceSessionIdOrOptions?: string | WidgetForkSessionOptions,
  options?: WidgetForkSessionOptions,
): Promise<WidgetForkSessionResult | null> {
  if (!harnessRef.value) return null;
  if (typeof sourceSessionIdOrOptions === 'string') {
    return await harnessRef.value.forkSession(sourceSessionIdOrOptions, options);
  }
  return await harnessRef.value.forkSession(undefined, sourceSessionIdOrOptions);
}

async function respondToApproval(
  approvalId: string,
  input: WidgetApprovalDecisionInput,
  runId?: string,
): Promise<WidgetApprovalDecisionResult | null> {
  if (!harnessRef.value) return null;
  return await harnessRef.value.respondToApproval(approvalId, input, runId);
}

async function respondToQuestion(
  requestId: string,
  input: WidgetQuestionResponseInput,
  runId?: string,
): Promise<WidgetQuestionResponseResult | null> {
  if (!harnessRef.value) return null;
  return await harnessRef.value.respondToQuestion(requestId, input, runId);
}

function handleProposal(proposal: WidgetProposal): void {
  dispatchWidgetEvent('fyra-chat:proposal', proposal);
}

function handleTool(event: WidgetToolEvent): void {
  dispatchWidgetEvent('fyra-chat:tool', event);
}

function handleClientToolRequired(payload: WidgetClientToolRequiredEvent): void {
  dispatchWidgetEvent('fyra-chat:client-tool-required', payload);
}

function handleApprovalRequired(payload: WidgetApprovalRequiredEvent): void {
  dispatchWidgetEvent('fyra-chat:approval-required', payload);
}

function handleQuestionRequired(payload: WidgetQuestionRequiredEvent): void {
  dispatchWidgetEvent('fyra-chat:question-required', payload);
}

function handleSubagentEvent(payload: WidgetSubagentEvent): void {
  dispatchWidgetEvent('fyra-chat:subagent-event', payload);
}

function handleTeamTaskUpdated(payload: WidgetTeamTaskUpdatedEvent): void {
  dispatchWidgetEvent('fyra-chat:team-task-updated', payload);
}

function handleError(error: WidgetErrorEvent): void {
  dispatchWidgetEvent('fyra-chat:error', error);
}

function handleSessionChange(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:session-change', { sessionId });
}

function handleCopySessionId(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:copy-session-id', { sessionId });
}

function handleForkSession(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:fork-session', { sessionId });
}

function handleRenameSession(payload: { id: string; title: string }): void {
  dispatchWidgetEvent('fyra-chat:rename-session', payload);
}

function handlePinSession(payload: { id: string; pinned: boolean }): void {
  dispatchWidgetEvent('fyra-chat:pin-session', payload);
}

function handleMoveSessionProject(payload: {
  id: string;
  projectId: string;
  projectName: string;
}): void {
  dispatchWidgetEvent('fyra-chat:move-session-project', payload);
}

function handleArchiveSession(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:archive-session', { sessionId });
}

function handleRestoreSession(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:restore-session', { sessionId });
}

function handleDeleteSession(sessionId: string): void {
  dispatchWidgetEvent('fyra-chat:delete-session', { sessionId });
}

function handleEscapeKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && normalizedMode.value === 'drawer' && isOpen.value) {
    closeDrawer();
  }
}

onMounted(() => {
  if (pendingContext.value && harnessRef.value) {
    harnessRef.value.setContext(pendingContext.value);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', handleEscapeKey);
  }
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('keydown', handleEscapeKey);
  }
});

const _widgetApi: WidgetImperativeApi = {
  openDrawer,
  closeDrawer,
  toggleDrawer,
  setContext,
  sendPrompt,
  clearSession,
  stop,
  getSessionId,
  forkSession,
  respondToApproval,
  respondToQuestion,
};

defineExpose({
  _widgetApi,
});
</script>

<style>
:host {
  --fyra-primary: #3080ff;
  --fyra-primary-hover: #2563eb;
  --fyra-surface: #ffffff;
  --fyra-surface-elevated: #f8fafc;
  --fyra-border: #e2e8f0;
  --fyra-text: #0f172a;
  --fyra-text-muted: #64748b;
  --fyra-drawer-width: min(440px, 94vw);
  --fyra-drawer-z: 2147483000;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC',
    'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  box-sizing: border-box;
}

.fyra-widget-root {
  box-sizing: border-box;
  font-family: inherit;
  color: var(--fyra-text);
}

.fyra-widget-root *,
.fyra-widget-root *::before,
.fyra-widget-root *::after {
  box-sizing: border-box;
}

.fyra-widget-root.is-dark {
  --fyra-surface: #14161a;
  --fyra-surface-elevated: #1c1f26;
  --fyra-border: #2b303b;
  --fyra-text: #f1f5f9;
  --fyra-text-muted: #94a3b8;
  --wb-surface: #14161a;
  --wb-surface-muted: #1c1f26;
  --wb-border: #2b303b;
  --wb-border-strong: #394050;
  --wb-text: #f1f5f9;
  --wb-text-secondary: #cbd5e1;
  --wb-text-muted: #94a3b8;
  --wb-primary: #3080ff;
  --wb-primary-soft: rgba(48, 128, 255, 0.16);
}

.fyra-widget-root.is-light {
  --wb-surface: #ffffff;
  --wb-surface-muted: #f8fafc;
  --wb-border: #e2e8f0;
  --wb-border-strong: #cbd5e1;
  --wb-text: #0f172a;
  --wb-text-secondary: #475569;
  --wb-text-muted: #64748b;
  --wb-primary: #3080ff;
  --wb-primary-soft: #eff6ff;
}

/* Floating trigger FAB */
.fyra-widget-fab {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: var(--fyra-drawer-z);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid rgba(48, 128, 255, 0.35);
  background: var(--fyra-primary);
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 600;
  box-shadow: 0 10px 26px rgba(48, 128, 255, 0.35), 0 2px 6px rgba(15, 23, 42, 0.14);
  cursor: pointer;
  transition: transform 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
}

.fyra-widget-fab.is-pos-left {
  right: auto;
  left: 24px;
}

.fyra-widget-fab:hover {
  background: var(--fyra-primary-hover);
  transform: translateY(-2px);
  box-shadow: 0 14px 32px rgba(48, 128, 255, 0.42), 0 4px 10px rgba(15, 23, 42, 0.18);
}

.fyra-widget-fab-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.28);
}

/* Slide-over drawer backdrop & panel */
.fyra-widget-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--fyra-drawer-z);
  background: rgba(15, 23, 42, 0.36);
  backdrop-filter: blur(2px);
}

.fyra-widget-drawer {
  position: fixed;
  top: 12px;
  bottom: 12px;
  right: 12px;
  z-index: calc(var(--fyra-drawer-z) + 1);
  width: var(--fyra-drawer-width);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--fyra-surface);
  border: 1px solid var(--fyra-border);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.28), 0 4px 14px rgba(15, 23, 42, 0.12);
  overflow: hidden;
}

.fyra-widget-root.is-dark .fyra-widget-drawer {
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65), 0 4px 16px rgba(0, 0, 0, 0.4);
}

.fyra-widget-drawer.is-pos-left {
  right: auto;
  left: 12px;
}

.fyra-widget-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--fyra-border);
  background: var(--fyra-surface-elevated);
  color: var(--fyra-text-muted);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.fyra-widget-close-btn:hover {
  border-color: var(--fyra-primary);
  color: var(--fyra-primary);
}

/* Inline / compact container */
.fyra-widget-inline {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 360px;
  background: var(--fyra-surface);
  border-radius: 12px;
  overflow: hidden;
}

.fyra-widget-root.is-mode-compact .fyra-widget-inline {
  min-height: 280px;
}
</style>
