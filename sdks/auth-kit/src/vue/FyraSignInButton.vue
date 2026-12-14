<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import {
  createFyraAuthKit,
  getProviderButtonLabel,
  normalizeAuthLocale,
  sanitizeAccentHex,
  type FyraAuthKit,
  type FyraAuthLocale,
  type FyraAuthTheme,
  type FyraSignInProvider,
} from '../core.ts';
import { FYRA_AUTH_INJECTION_KEY, useOptionalKitState } from './context.ts';

export interface FyraSignInButtonProps {
  provider?: FyraSignInProvider;
  loginHint?: string;
  returnTo?: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'outline' | 'subtle';
  block?: boolean;
  disabled?: boolean;
  loading?: boolean;
  /** When true, clicking emits `click` without automatically invoking `kit.signIn()`. */
  manual?: boolean;
  locale?: FyraAuthLocale;
  theme?: FyraAuthTheme;
  accentColor?: string;
  kit?: FyraAuthKit;
  baseUrl?: string;
  clientId?: string;
  redirectUri?: string;
  scope?: string;
}

const props = withDefaults(defineProps<FyraSignInButtonProps>(), {
  provider: 'default',
  size: 'md',
  variant: 'primary',
  block: false,
  disabled: false,
  loading: false,
  manual: false,
});

const emit = defineEmits<{
  (e: 'click', payload: { provider: FyraSignInProvider; loginHint?: string; returnTo?: string }): void;
  (e: 'sign-in-started', payload: { provider: FyraSignInProvider; authorizeUrl?: string }): void;
  (e: 'error', error: Error): void;
}>();

const injectedKit = inject(FYRA_AUTH_INJECTION_KEY, undefined);
const activeKit = computed(() => props.kit ?? injectedKit);
const kitState = useOptionalKitState(activeKit);
const internalLoading = ref(false);

const resolvedLocale = computed<FyraAuthLocale>(() =>
  normalizeAuthLocale(props.locale ?? kitState.value?.locale ?? 'zh-CN'),
);

const resolvedTheme = computed<FyraAuthTheme>(() =>
  props.theme ?? kitState.value?.theme ?? 'light',
);

const resolvedLabel = computed(() => {
  if (props.label && props.label.trim()) return props.label.trim();
  return getProviderButtonLabel(props.provider, resolvedLocale.value);
});

const customStyle = computed(() => {
  const safeAccent = sanitizeAccentHex(props.accentColor);
  return safeAccent ? { '--fyra-accent': safeAccent } : undefined;
});

const isBusy = computed(() => props.loading || internalLoading.value);

async function handleClick() {
  if (props.disabled || isBusy.value) return;
  emit('click', {
    provider: props.provider,
    ...(props.loginHint ? { loginHint: props.loginHint } : {}),
    ...(props.returnTo ? { returnTo: props.returnTo } : {}),
  });

  if (props.manual) return;

  const targetKit =
    activeKit.value ??
    (props.baseUrl && props.clientId
      ? createFyraAuthKit({
          baseUrl: props.baseUrl,
          clientId: props.clientId,
          redirectUri: props.redirectUri,
          scope: props.scope,
          forceMode: 'standalone',
          syncDocumentTheme: false,
        })
      : undefined);

  if (!targetKit) return;

  internalLoading.value = true;
  try {
    const res = await targetKit.signIn({
      provider: props.provider,
      loginHint: props.loginHint,
      returnTo: props.returnTo,
      redirectUri: props.redirectUri,
      scope: props.scope,
    });
    emit('sign-in-started', {
      provider: props.provider,
      ...(res.authorizeUrl ? { authorizeUrl: res.authorizeUrl } : {}),
    });
  } catch (err) {
    emit('error', err instanceof Error ? err : new Error(String(err)));
  } finally {
    internalLoading.value = false;
  }
}
</script>

<template>
  <button
    type="button"
    class="fyra-auth-scope fyra-signin-btn"
    :class="[
      `fyra-signin-btn--${size}`,
      `fyra-signin-btn--${variant}`,
      { 'fyra-signin-btn--block': block },
    ]"
    :data-fyra-theme="resolvedTheme"
    :data-provider="provider"
    :style="customStyle"
    :disabled="disabled || isBusy"
    :aria-busy="isBusy ? 'true' : 'false'"
    @click="handleClick"
  >
    <span v-if="isBusy" class="fyra-signin-btn__spinner" aria-hidden="true" />
    <span v-else class="fyra-signin-btn__icon" aria-hidden="true">
      <!-- WeCom -->
      <svg v-if="provider === 'wecom'" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
        <path d="M9.5 4C5.4 4 2 6.8 2 10.3c0 2 1.1 3.7 2.8 4.9l-.7 2.2 2.4-1.2c.9.3 2 .4 3 .4 4.1 0 7.5-2.8 7.5-6.3S13.6 4 9.5 4zm7.4 6.6c-.2 3.2-3.2 5.7-7.1 5.9 1.1 1.3 2.9 2.1 4.9 2.1.8 0 1.6-.1 2.4-.4l1.9 1-.5-1.8c1.4-1 2.3-2.4 2.3-4.1 0-2.1-1.6-3.9-3.9-4.6v1.9z" />
      </svg>
      <!-- WeChat -->
      <svg v-else-if="provider === 'wechat'" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
        <path d="M8.7 4.2C4.9 4.2 1.8 6.8 1.8 10c0 1.9 1.1 3.6 2.8 4.6l-.7 2.1 2.4-1.2c.8.2 1.6.3 2.4.3.3 0 .6 0 .9-.1-.2-.6-.3-1.2-.3-1.8 0-3.1 2.9-5.6 6.5-5.6.3 0 .6 0 .9.1C15.9 5.9 12.6 4.2 8.7 4.2zm7.1 5.4c-3.1 0-5.6 2.1-5.6 4.7s2.5 4.7 5.6 4.7c.7 0 1.3-.1 1.9-.3l1.9 1-.5-1.7c1.4-.9 2.3-2.2 2.3-3.7 0-2.6-2.5-4.7-5.6-4.7z" />
      </svg>
      <!-- Feishu -->
      <svg v-else-if="provider === 'feishu'" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
        <path d="M4.2 5.4L13 10.6l6.8-4.5c.3-.2.7.1.6.5l-2.3 8.1c-.4 1.5-1.4 2.7-2.8 3.4l-6.1 2.9c-.4.2-.8-.2-.7-.6l1.3-5.2-5.9-8.8c-.3-.4.1-1.1.3-1z" />
      </svg>
      <!-- SMS -->
      <svg v-else-if="provider === 'sms'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
        <line x1="11" y1="18" x2="13" y2="18" />
      </svg>
      <!-- Password -->
      <svg v-else-if="provider === 'password'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <!-- QR -->
      <svg v-else-if="provider === 'qr'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <path d="M14 14h3v3h-3zM20 14v3M14 20h6" />
      </svg>
      <!-- Default Fyra Shield -->
      <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 2.5l7.5 3.2v5.8c0 4.8-3.1 8.8-7.5 10-4.4-1.2-7.5-5.2-7.5-10V5.7L12 2.5z" />
        <path d="M9.2 12.2l1.9 1.9 3.8-4.1" />
      </svg>
    </span>
    <span class="fyra-signin-btn__label">
      <slot>{{ resolvedLabel }}</slot>
    </span>
  </button>
</template>
