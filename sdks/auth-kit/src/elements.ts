import { defineCustomElement } from 'vue';
import authKitCss from './styles/auth-kit.css?inline';
import FyraSignInButtonCe from './elements/FyraSignInButtonElement.ce.vue';
import FyraUserMenuCe from './elements/FyraUserMenuElement.ce.vue';

export const SIGN_IN_BUTTON_TAG_NAME = 'fyra-sign-in-button' as const;
export const USER_MENU_TAG_NAME = 'fyra-user-menu' as const;

const sharedStyles: string[] = typeof authKitCss === 'string' && authKitCss ? [authKitCss] : [];

export const FyraSignInButtonElement = defineCustomElement(FyraSignInButtonCe, {
  styles: sharedStyles,
});

export const FyraUserMenuElement = defineCustomElement(FyraUserMenuCe, {
  styles: sharedStyles,
});

/**
 * Registers `<fyra-sign-in-button>` and `<fyra-user-menu>` Shadow DOM Web Components idempotently.
 */
export function registerFyraAuthElements(options?: {
  signInButtonTag?: string;
  userMenuTag?: string;
}): { signInButtonTag: string; userMenuTag: string } {
  const signInButtonTag = String(options?.signInButtonTag || SIGN_IN_BUTTON_TAG_NAME)
    .trim()
    .toLowerCase();
  const userMenuTag = String(options?.userMenuTag || USER_MENU_TAG_NAME)
    .trim()
    .toLowerCase();

  if (!signInButtonTag.includes('-')) {
    throw new Error(`Custom element tag "${signInButtonTag}" must contain a hyphen.`);
  }
  if (!userMenuTag.includes('-')) {
    throw new Error(`Custom element tag "${userMenuTag}" must contain a hyphen.`);
  }

  if (typeof customElements !== 'undefined') {
    if (!customElements.get(signInButtonTag)) {
      customElements.define(signInButtonTag, FyraSignInButtonElement);
    }
    if (!customElements.get(userMenuTag)) {
      customElements.define(userMenuTag, FyraUserMenuElement);
    }
  }

  return { signInButtonTag, userMenuTag };
}

declare global {
  interface HTMLElementTagNameMap {
    'fyra-sign-in-button': InstanceType<typeof FyraSignInButtonElement>;
    'fyra-user-menu': InstanceType<typeof FyraUserMenuElement>;
  }
}
