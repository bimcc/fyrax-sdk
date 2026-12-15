import './styles/auth-kit.css';

export {
  AUTH_KIT_I18N,
  FYRA_AUTH_PALETTES,
  buildOidcAuthorizeUrl,
  buildOidcEndSessionUrl,
  createFyraAuthKit,
  formatAuthRoleLabel,
  getAvatarMonogram,
  getProviderButtonLabel,
  isFyraAdminUser,
  localizeAuthKitError,
  normalizeAuthLocale,
  pkceStorageKeyForClient,
  resolveEndSessionEndpoint,
  sanitizeAccentHex,
  sanitizeAuthKitDisplayError,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
  userHasAccess,
} from './core.ts';

export type {
  BuildOidcAuthorizeUrlParams,
  BuildOidcEndSessionUrlParams,
  FyraAuthCallbackResult,
  FyraAuthKit,
  FyraAuthKitOptions,
  FyraAuthLocale,
  FyraAuthMode,
  FyraAuthPaletteId,
  FyraAuthSession,
  FyraAuthSignInParams,
  FyraAuthSignInResult,
  FyraAuthSignOutParams,
  FyraAuthState,
  FyraAuthStatus,
  FyraAuthStorageLike,
  FyraAuthTheme,
  FyraAuthUser,
  FyraSignInProvider,
  OidcDiscoveryMetadataLike,
  OidcPromptInput,
  OidcPromptValue,
} from './core.ts';

export {
  FYRA_AUTH_INJECTION_KEY,
  provideFyraAuth,
  useFyraAuth,
} from './vue/context.ts';
export type { UseFyraAuthReturn } from './vue/context.ts';

export { default as FyraAuthGuard } from './vue/FyraAuthGuard.vue';
export { default as FyraSignInButton } from './vue/FyraSignInButton.vue';
export { default as FyraSignInCard } from './vue/FyraSignInCard.vue';
export { default as FyraUserMenu } from './vue/FyraUserMenu.vue';
