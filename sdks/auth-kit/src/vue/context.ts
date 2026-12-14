import {
  computed,
  inject,
  onUnmounted,
  provide,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type ShallowRef,
} from 'vue';
import type {
  FyraAuthCallbackResult,
  FyraAuthKit,
  FyraAuthLocale,
  FyraAuthPaletteId,
  FyraAuthSession,
  FyraAuthSignInParams,
  FyraAuthSignInResult,
  FyraAuthState,
  FyraAuthTheme,
  FyraAuthUser,
} from '../core.ts';

export const FYRA_AUTH_INJECTION_KEY: InjectionKey<FyraAuthKit> = Symbol('fyra-auth-kit');

export function provideFyraAuth(kit: FyraAuthKit): FyraAuthKit {
  provide(FYRA_AUTH_INJECTION_KEY, kit);
  return kit;
}

export interface UseFyraAuthReturn {
  kit: FyraAuthKit;
  state: ShallowRef<FyraAuthState>;
  status: ComputedRef<FyraAuthState['status']>;
  mode: ComputedRef<FyraAuthState['mode']>;
  isEmbedded: ComputedRef<boolean>;
  authenticated: ComputedRef<boolean>;
  user: ComputedRef<FyraAuthUser | null>;
  session: ComputedRef<FyraAuthSession | null>;
  theme: ComputedRef<FyraAuthTheme>;
  paletteId: ComputedRef<FyraAuthPaletteId>;
  accentColor: ComputedRef<string>;
  locale: ComputedRef<FyraAuthLocale>;
  hostChrome: ComputedRef<boolean>;
  error: ComputedRef<string | null>;
  init: () => Promise<FyraAuthState>;
  signIn: (params?: FyraAuthSignInParams) => Promise<FyraAuthSignInResult>;
  handleCallback: (callbackUrl?: string) => Promise<FyraAuthCallbackResult>;
  refreshSession: () => Promise<FyraAuthSession | null>;
  signOut: () => Promise<void>;
  setTheme: (theme: FyraAuthTheme) => void;
  setPalette: (paletteId: FyraAuthPaletteId) => void;
  setLocale: (locale: FyraAuthLocale) => void;
}

export function useOptionalKitState(
  kitRef: ComputedRef<FyraAuthKit | undefined>,
): ShallowRef<FyraAuthState | null> {
  const state = shallowRef<FyraAuthState | null>(kitRef.value ? kitRef.value.getState() : null);

  watch(
    kitRef,
    (nextKit, _prevKit, onCleanup) => {
      if (!nextKit) {
        state.value = null;
        return;
      }
      state.value = nextKit.getState();
      const unsubscribe = nextKit.subscribe((next) => {
        state.value = next;
      });
      onCleanup(() => {
        unsubscribe();
      });
    },
    { immediate: true },
  );

  return state;
}

export function useFyraAuth(explicitKit?: FyraAuthKit): UseFyraAuthReturn {
  const kit = explicitKit ?? inject(FYRA_AUTH_INJECTION_KEY, undefined);
  if (!kit) {
    throw new Error(
      'useFyraAuth() requires a FyraAuthKit instance provided via provideFyraAuth(kit) or passed directly.',
    );
  }

  const state = shallowRef<FyraAuthState>(kit.getState());
  const unsubscribe = kit.subscribe((next) => {
    state.value = next;
  });

  onUnmounted(() => {
    unsubscribe();
  });

  return {
    kit,
    state,
    status: computed(() => state.value.status),
    mode: computed(() => state.value.mode),
    isEmbedded: computed(() => state.value.isEmbedded),
    authenticated: computed(() => state.value.authenticated),
    user: computed(() => state.value.user),
    session: computed(() => state.value.session),
    theme: computed(() => state.value.theme),
    paletteId: computed(() => state.value.paletteId),
    accentColor: computed(() => state.value.accentColor),
    locale: computed(() => state.value.locale),
    hostChrome: computed(() => state.value.hostChrome),
    error: computed(() => state.value.error),
    init: () => kit.init(),
    signIn: (params) => kit.signIn(params),
    handleCallback: (url) => kit.handleCallback(url),
    refreshSession: () => kit.refreshSession(),
    signOut: () => kit.signOut(),
    setTheme: (theme) => kit.setTheme(theme),
    setPalette: (paletteId) => kit.setPalette(paletteId),
    setLocale: (locale) => kit.setLocale(locale),
  };
}
