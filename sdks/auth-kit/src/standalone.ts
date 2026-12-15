import {
  buildOidcAuthorizeUrl,
  buildOidcEndSessionUrl,
  createFyraAuthKit,
  formatAuthRoleLabel,
  FYRA_AUTH_PALETTES,
  getAvatarMonogram,
  isFyraAdminUser,
  localizeAuthKitError,
  resolveEndSessionEndpoint,
  sanitizeAuthKitDisplayError,
} from './core.ts';
import {
  FyraSignInButtonElement,
  FyraUserMenuElement,
  registerFyraAuthElements,
  SIGN_IN_BUTTON_TAG_NAME,
  USER_MENU_TAG_NAME,
} from './elements.ts';

export interface FyraAuthKitGlobal {
  readonly createFyraAuthKit: typeof createFyraAuthKit;
  readonly buildOidcAuthorizeUrl: typeof buildOidcAuthorizeUrl;
  readonly buildOidcEndSessionUrl: typeof buildOidcEndSessionUrl;
  readonly resolveEndSessionEndpoint: typeof resolveEndSessionEndpoint;
  readonly registerFyraAuthElements: typeof registerFyraAuthElements;
  readonly FyraSignInButtonElement: typeof FyraSignInButtonElement;
  readonly FyraUserMenuElement: typeof FyraUserMenuElement;
  readonly FYRA_AUTH_PALETTES: typeof FYRA_AUTH_PALETTES;
  readonly getAvatarMonogram: typeof getAvatarMonogram;
  readonly isFyraAdminUser: typeof isFyraAdminUser;
  readonly localizeAuthKitError: typeof localizeAuthKitError;
  readonly sanitizeAuthKitDisplayError: typeof sanitizeAuthKitDisplayError;
  readonly formatAuthRoleLabel: typeof formatAuthRoleLabel;
  readonly tags: Readonly<{
    signInButton: typeof SIGN_IN_BUTTON_TAG_NAME;
    userMenu: typeof USER_MENU_TAG_NAME;
  }>;
}

declare global {
  interface Window {
    FyraAuthKit?: FyraAuthKitGlobal;
  }
}

if (typeof customElements !== 'undefined') {
  registerFyraAuthElements();
}

if (typeof window !== 'undefined') {
  window.FyraAuthKit = Object.freeze({
    createFyraAuthKit,
    buildOidcAuthorizeUrl,
    buildOidcEndSessionUrl,
    resolveEndSessionEndpoint,
    registerFyraAuthElements,
    FyraSignInButtonElement,
    FyraUserMenuElement,
    FYRA_AUTH_PALETTES,
    getAvatarMonogram,
    isFyraAdminUser,
    localizeAuthKitError,
    sanitizeAuthKitDisplayError,
    formatAuthRoleLabel,
    tags: Object.freeze({
      signInButton: SIGN_IN_BUTTON_TAG_NAME,
      userMenu: USER_MENU_TAG_NAME,
    }),
  });
}

export {
  buildOidcAuthorizeUrl,
  buildOidcEndSessionUrl,
  createFyraAuthKit,
  FYRA_AUTH_PALETTES,
  FyraSignInButtonElement,
  FyraUserMenuElement,
  getAvatarMonogram,
  isFyraAdminUser,
  localizeAuthKitError,
  resolveEndSessionEndpoint,
  sanitizeAuthKitDisplayError,
  formatAuthRoleLabel,
  registerFyraAuthElements,
};
