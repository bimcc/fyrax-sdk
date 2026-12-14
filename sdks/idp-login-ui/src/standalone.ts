import {
  buildEnterpriseAuthStartUrl,
  createIdpLoginController,
  evaluateIdpSameOriginGuard,
  FYRA_IDP_PALETTES,
  IDP_LOGIN_I18N,
  resolveEnterpriseReturnTo,
  resolveLoginEntryIntent,
  resolveWeComAutoLaunchAction,
  sanitizeClientBranding,
} from './core.ts';
import {
  FyraIdpLoginElement,
  IDP_LOGIN_TAG_NAME,
  registerFyraIdpLoginElement,
} from './elements.ts';

export interface FyraIdpLoginUIGlobal {
  readonly createIdpLoginController: typeof createIdpLoginController;
  readonly evaluateIdpSameOriginGuard: typeof evaluateIdpSameOriginGuard;
  readonly resolveLoginEntryIntent: typeof resolveLoginEntryIntent;
  readonly resolveWeComAutoLaunchAction: typeof resolveWeComAutoLaunchAction;
  readonly buildEnterpriseAuthStartUrl: typeof buildEnterpriseAuthStartUrl;
  readonly resolveEnterpriseReturnTo: typeof resolveEnterpriseReturnTo;
  readonly sanitizeClientBranding: typeof sanitizeClientBranding;
  readonly registerFyraIdpLoginElement: typeof registerFyraIdpLoginElement;
  readonly FyraIdpLoginElement: typeof FyraIdpLoginElement;
  readonly FYRA_IDP_PALETTES: typeof FYRA_IDP_PALETTES;
  readonly IDP_LOGIN_I18N: typeof IDP_LOGIN_I18N;
  readonly defaultTagName: typeof IDP_LOGIN_TAG_NAME;
}

declare global {
  interface Window {
    FyraIdpLoginUI?: FyraIdpLoginUIGlobal;
  }
}

if (typeof customElements !== 'undefined') {
  registerFyraIdpLoginElement(IDP_LOGIN_TAG_NAME);
}

if (typeof window !== 'undefined') {
  window.FyraIdpLoginUI = Object.freeze({
    createIdpLoginController,
    evaluateIdpSameOriginGuard,
    resolveLoginEntryIntent,
    resolveWeComAutoLaunchAction,
    buildEnterpriseAuthStartUrl,
    resolveEnterpriseReturnTo,
    sanitizeClientBranding,
    registerFyraIdpLoginElement,
    FyraIdpLoginElement,
    FYRA_IDP_PALETTES,
    IDP_LOGIN_I18N,
    defaultTagName: IDP_LOGIN_TAG_NAME,
  });
}

export {
  buildEnterpriseAuthStartUrl,
  createIdpLoginController,
  evaluateIdpSameOriginGuard,
  FYRA_IDP_PALETTES,
  FyraIdpLoginElement,
  IDP_LOGIN_I18N,
  IDP_LOGIN_TAG_NAME,
  registerFyraIdpLoginElement,
  resolveEnterpriseReturnTo,
  resolveLoginEntryIntent,
  resolveWeComAutoLaunchAction,
  sanitizeClientBranding,
};
