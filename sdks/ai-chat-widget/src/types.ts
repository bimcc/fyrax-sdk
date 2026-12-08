import type {
  HarnessApprovalRequiredPayload,
  HarnessAuthHeadersProvider,
  HarnessClientToolDefinition,
  HarnessClientToolExecutor,
  HarnessClientToolOutput,
  HarnessClientToolPolicy,
  HarnessClientToolRequiredPayload,
  HarnessCustomTransport,
  HarnessExecutionMode,
  HarnessQuestionRequiredPayload,
  HarnessSubagentEventPayload,
  HarnessTeamTaskUpdatedPayload,
} from '@fyraopen/ai-chat-vue';

export interface WidgetAttachment {
  readonly id?: string;
  readonly name: string;
  readonly mime_type?: string;
  readonly size_bytes?: number;
  readonly kind: 'image' | 'text' | 'file';
  readonly data_url?: string;
  readonly text_excerpt?: string;
}

export interface WidgetSuggestedPrompt {
  readonly id?: string;
  readonly label?: string;
  readonly title?: string;
  readonly desc?: string;
  readonly prompt: string;
}

export interface WidgetProposal {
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

export interface WidgetToolEvent {
  readonly phase: 'call' | 'result' | 'status';
  readonly toolName: string;
  readonly callId?: string;
  readonly ok?: boolean;
  readonly summary?: string;
  readonly label?: string;
  readonly data?: unknown;
}

export interface WidgetErrorEvent {
  readonly code: string;
  readonly message: string;
}

export interface WidgetClientLike {
  readonly baseUrl: string;
  streamChat(request: Record<string, unknown>, options?: Record<string, unknown>): AsyncGenerator<unknown>;
  streamRun(request: Record<string, unknown>, options?: Record<string, unknown>): AsyncGenerator<unknown>;
  submitToolOutputs?(
    request: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): AsyncGenerator<unknown>;
  forkSession?(
    id: string,
    options?: Record<string, unknown>,
    requestOptions?: Record<string, unknown>,
  ): Promise<unknown>;
  respondToApproval?(
    runId: string,
    approvalId: string,
    input: Record<string, unknown>,
    requestOptions?: Record<string, unknown>,
  ): Promise<unknown>;
  respondToQuestion?(
    runId: string,
    requestId: string,
    input: Record<string, unknown>,
    requestOptions?: Record<string, unknown>,
  ): Promise<unknown>;
  cancelRun(runId: string, reason?: string, options?: Record<string, unknown>): Promise<unknown>;
}

export type WidgetAuthHeadersProvider = HarnessAuthHeadersProvider;
export type WidgetCustomTransport = HarnessCustomTransport;
export type WidgetClientToolDefinition = HarnessClientToolDefinition;
export type WidgetClientToolPolicy = HarnessClientToolPolicy;
export type WidgetClientToolExecutor = HarnessClientToolExecutor;
export type WidgetClientToolOutput = HarnessClientToolOutput;
export type WidgetClientToolRequiredEvent = HarnessClientToolRequiredPayload;
export type WidgetExecutionMode = HarnessExecutionMode;
export type WidgetApprovalRequiredEvent = HarnessApprovalRequiredPayload;
export type WidgetQuestionRequiredEvent = HarnessQuestionRequiredPayload;
export type WidgetSubagentEvent = HarnessSubagentEventPayload;
export type WidgetTeamTaskUpdatedEvent = HarnessTeamTaskUpdatedPayload;

export interface WidgetImperativeApi {
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  setContext: (ctx: Record<string, unknown> | null) => void;
  sendPrompt: (text: string, attachments?: WidgetAttachment[]) => Promise<void>;
  clearSession: () => void;
  stop: () => void;
  getSessionId: () => string;
}
