import './styles/auth-kit.css';

export {
  AUTH_KIT_I18N,
  FYRA_AUTH_PALETTES,
  createFyraAuthKit,
  formatAuthRoleLabel,
  getAvatarMonogram,
  getProviderButtonLabel,
  isFyraAdminUser,
  localizeAuthKitError,
  normalizeAuthLocale,
  pkceStorageKeyForClient,
  sanitizeAccentHex,
  sanitizeAuthKitDisplayError,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
  userHasAccess,
} from './core.ts';

export type {
  FyraAuthCallbackResult,
  FyraAuthKit,
  FyraAuthKitOptions,
  FyraAuthLocale,
  FyraAuthMode,
  FyraAuthPaletteId,
  FyraAuthSession,
  FyraAuthSignInParams,
  FyraAuthSignInResult,
  FyraAuthState,
  FyraAuthStatus,
  FyraAuthStorageLike,
  FyraAuthTheme,
  FyraAuthUser,
  FyraSignInProvider,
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
