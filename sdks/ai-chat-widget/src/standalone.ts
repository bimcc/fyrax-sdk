import {
  DEFAULT_WIDGET_TAG_NAME,
  FyraAiChatCustomElement,
  registerFyraAiChatElement,
} from './index';

export interface FyraAiChatWidgetGlobal {
  readonly register: typeof registerFyraAiChatElement;
  readonly FyraAiChatCustomElement: typeof FyraAiChatCustomElement;
  readonly defaultTagName: typeof DEFAULT_WIDGET_TAG_NAME;
}

declare global {
  interface Window {
    FyraAiChatWidget?: FyraAiChatWidgetGlobal;
  }
}

if (typeof customElements !== 'undefined') {
  registerFyraAiChatElement(DEFAULT_WIDGET_TAG_NAME);
}

if (typeof window !== 'undefined') {
  window.FyraAiChatWidget = Object.freeze({
    register: registerFyraAiChatElement,
    FyraAiChatCustomElement,
    defaultTagName: DEFAULT_WIDGET_TAG_NAME,
  });
}

export {
  DEFAULT_WIDGET_TAG_NAME,
  FyraAiChatCustomElement,
  registerFyraAiChatElement,
};
