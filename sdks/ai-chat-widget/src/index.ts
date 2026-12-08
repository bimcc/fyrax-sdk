import { defineCustomElement } from 'vue';
import aiChatVueCss from '@fyraopen/ai-chat-vue/style.css?inline';
import FyraAiChatElement from './FyraAiChatElement.ce.vue';
import type {
  WidgetApprovalRequiredEvent,
  WidgetAttachment,
  WidgetAuthHeadersProvider,
  WidgetClientLike,
  WidgetClientToolDefinition,
  WidgetClientToolExecutor,
  WidgetClientToolOutput,
  WidgetClientToolPolicy,
  WidgetClientToolRequiredEvent,
  WidgetCustomTransport,
  WidgetErrorEvent,
  WidgetExecutionMode,
  WidgetImperativeApi,
  WidgetProposal,
  WidgetQuestionRequiredEvent,
  WidgetSubagentEvent,
  WidgetSuggestedPrompt,
  WidgetTeamTaskUpdatedEvent,
  WidgetToolEvent,
} from './types';

export const DEFAULT_WIDGET_TAG_NAME = 'fyra-ai-chat' as const;

type CeComponentWithStyles = typeof FyraAiChatElement & {
  styles?: string[];
};

const widgetStyles: string[] = [
  typeof aiChatVueCss === 'string' ? aiChatVueCss : '',
  ...((FyraAiChatElement as CeComponentWithStyles).styles ?? []),
].filter(Boolean);

const BaseFyraAiChatElement = defineCustomElement(FyraAiChatElement, {
  styles: widgetStyles,
});

interface VueElementWithExposed extends HTMLElement {
  _instance?: {
    exposed?: {
      _widgetApi?: WidgetImperativeApi;
    };
  } | null;
}

export class FyraAiChatCustomElement extends BaseFyraAiChatElement {
  private _queuedContext: Record<string, unknown> | null = null;
  private _hasQueuedContext = false;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this._hasQueuedContext) {
      const api = this._resolveApi();
      if (api) {
        api.setContext(this._queuedContext);
        this._hasQueuedContext = false;
      }
    }
  }

  private _resolveApi(): WidgetImperativeApi | null {
    const inst = (this as unknown as VueElementWithExposed)._instance;
    return inst?.exposed?._widgetApi ?? null;
  }

  openDrawer(): void {
    const api = this._resolveApi();
    if (api) {
      api.openDrawer();
      return;
    }
    this.setAttribute('open', 'true');
  }

  closeDrawer(): void {
    const api = this._resolveApi();
    if (api) {
      api.closeDrawer();
      return;
    }
    this.setAttribute('open', 'false');
  }

  toggleDrawer(): void {
    const api = this._resolveApi();
    if (api) {
      api.toggleDrawer();
      return;
    }
    const isCurrentlyOpen = this.getAttribute('open') === 'true';
    this.setAttribute('open', isCurrentlyOpen ? 'false' : 'true');
  }

  setContext(ctx: Record<string, unknown> | null): void {
    const api = this._resolveApi();
    if (api) {
      api.setContext(ctx);
      return;
    }
    this._queuedContext = ctx ? { ...ctx } : null;
    this._hasQueuedContext = true;
  }

  async sendPrompt(text: string, attachments: WidgetAttachment[] = []): Promise<void> {
    const api = this._resolveApi();
    if (api) {
      await api.sendPrompt(text, attachments);
    }
  }

  clearSession(): void {
    const api = this._resolveApi();
    api?.clearSession();
  }

  stop(): void {
    const api = this._resolveApi();
    api?.stop();
  }

  getSessionId(): string {
    const api = this._resolveApi();
    return api?.getSessionId() ?? this.getAttribute('session-id') ?? '';
  }
}

/**
 * Registers the `<fyra-ai-chat>` Shadow DOM custom element (idempotent).
 */
export function registerFyraAiChatElement(tagName: string = DEFAULT_WIDGET_TAG_NAME): string {
  const safeTag = String(tagName || DEFAULT_WIDGET_TAG_NAME).trim().toLowerCase();
  if (!safeTag || !safeTag.includes('-')) {
    throw new Error(`Custom element tagName "${tagName}" must contain a hyphen (e.g. "fyra-ai-chat").`);
  }
  if (typeof customElements !== 'undefined' && !customElements.get(safeTag)) {
    customElements.define(safeTag, FyraAiChatCustomElement);
  }
  return safeTag;
}

/**
 * Convenience helper to register `<fyra-ai-chat>` safely when running in a browser DOM.
 */
export function autoRegister(tagName: string = DEFAULT_WIDGET_TAG_NAME): string {
  return registerFyraAiChatElement(tagName);
}

export type {
  WidgetApprovalRequiredEvent,
  WidgetAttachment,
  WidgetAuthHeadersProvider,
  WidgetClientLike,
  WidgetClientToolDefinition,
  WidgetClientToolExecutor,
  WidgetClientToolOutput,
  WidgetClientToolPolicy,
  WidgetClientToolRequiredEvent,
  WidgetCustomTransport,
  WidgetErrorEvent,
  WidgetExecutionMode,
  WidgetImperativeApi,
  WidgetProposal,
  WidgetQuestionRequiredEvent,
  WidgetSubagentEvent,
  WidgetSuggestedPrompt,
  WidgetTeamTaskUpdatedEvent,
  WidgetToolEvent,
};

declare global {
  interface HTMLElementTagNameMap {
    'fyra-ai-chat': FyraAiChatCustomElement;
  }
}
