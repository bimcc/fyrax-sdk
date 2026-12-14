import './styles/idp-login-ui.css';

export {
  FYRA_IDP_PALETTES,
  IDP_LOGIN_I18N,
  buildEnterpriseAuthStartUrl,
  createIdpLoginController,
  evaluateIdpSameOriginGuard,
  extractCaptchaRequirement,
  formatIdpLoginMethodLabel,
  localizeIdpError,
  normalizeIdpLocale,
  resolveEnterpriseReturnTo,
  resolveLoginEntryIntent,
  resolveWeComAutoLaunchAction,
  sanitizeBrandImageUrl,
  sanitizeCaptchaImageDataUrl,
  sanitizeClientBranding,
  sanitizeHexColor,
} from './core.ts';

export type {
  IdpActiveView,
  IdpAuthSuccessPayload,
  IdpBrandConfig,
  IdpCaptchaFieldState,
  IdpErrorScene,
  IdpLoginController,
  IdpLoginControllerOptions,
  IdpLoginLayout,
  IdpLoginLocale,
  IdpLoginPaletteId,
  IdpLoginState,
  IdpLoginTab,
  IdpLoginTheme,
  IdpMfaState,
  IdpQrState,
  IdpResetTab,
  IdpSameOriginGuardInput,
  IdpSameOriginGuardResult,
  IdpWeComPickerState,
  LoginEntryIntent,
  LoginEntryIntentInput,
  SanitizedClientBranding,
  WeComAutoLaunchAction,
  WeComAutoLaunchInput,
} from './core.ts';

export { default as FyraCaptchaField } from './vue/FyraCaptchaField.vue';
export { default as FyraIdpLogin } from './vue/FyraIdpLogin.vue';
