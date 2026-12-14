import { defineCustomElement } from 'vue';
import idpLoginCss from './styles/idp-login-ui.css?inline';
import FyraIdpLoginCe from './elements/FyraIdpLoginElement.ce.vue';

export const IDP_LOGIN_TAG_NAME = 'fyra-idp-login' as const;

const sharedStyles: string[] = typeof idpLoginCss === 'string' && idpLoginCss ? [idpLoginCss] : [];

export const FyraIdpLoginElement = defineCustomElement(FyraIdpLoginCe, {
  styles: sharedStyles,
});

/**
 * Registers `<fyra-idp-login>` Shadow DOM custom element idempotently.
 */
export function registerFyraIdpLoginElement(tagName: string = IDP_LOGIN_TAG_NAME): string {
  const safeTag = String(tagName || IDP_LOGIN_TAG_NAME).trim().toLowerCase();
  if (!safeTag.includes('-')) {
    throw new Error(`Custom element tag "${safeTag}" must contain a hyphen.`);
  }
  if (typeof customElements !== 'undefined' && !customElements.get(safeTag)) {
    customElements.define(safeTag, FyraIdpLoginElement);
  }
  return safeTag;
}

declare global {
  interface HTMLElementTagNameMap {
    'fyra-idp-login': InstanceType<typeof FyraIdpLoginElement>;
  }
}
