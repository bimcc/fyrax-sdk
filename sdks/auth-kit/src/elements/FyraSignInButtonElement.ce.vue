<script setup lang="ts">
import { computed, useHost } from 'vue';
import {
  localizeAuthKitError,
  normalizeAuthLocale,
  type FyraAuthLocale,
  type FyraAuthTheme,
  type FyraSignInProvider,
} from '../core.ts';
import FyraSignInButton from '../vue/FyraSignInButton.vue';

const props = withDefaults(
  defineProps<{
    provider?: string;
    loginHint?: string;
    returnTo?: string;
    label?: string;
    size?: string;
    variant?: string;
    block?: boolean | string;
    disabled?: boolean | string;
    loading?: boolean | string;
    locale?: string;
    theme?: string;
    accentColor?: string;
    baseUrl?: string;
    clientId?: string;
    redirectUri?: string;
    scope?: string;
  }>(),
  {
    provider: 'default',
    size: 'md',
    variant: 'primary',
    block: false,
    disabled: false,
    loading: false,
    locale: 'zh-CN',
    theme: 'light',
  },
);

const host = useHost();

const parseBool = (v: boolean | string | undefined): boolean =>
  v === true || v === '' || v === 'true' || v === '1';

const VALID_PROVIDERS = new Set<FyraSignInProvider>([
  'default',
  'wecom',
  'wechat',
  'feishu',
  'sms',
  'password',
  'qr',
]);

const resolvedProvider = computed<FyraSignInProvider>(() => {
  const p = String(props.provider || 'default').trim().toLowerCase() as FyraSignInProvider;
  return VALID_PROVIDERS.has(p) ? p : 'default';
});

const resolvedSize = computed<'sm' | 'md' | 'lg'>(() =>
  props.size === 'sm' || props.size === 'lg' ? props.size : 'md',
);

const resolvedVariant = computed<'primary' | 'outline' | 'subtle'>(() =>
  props.variant === 'outline' || props.variant === 'subtle' ? props.variant : 'primary',
);

const resolvedLocale = computed<FyraAuthLocale>(() => normalizeAuthLocale(props.locale));
const resolvedTheme = computed<FyraAuthTheme>(() => (props.theme === 'dark' ? 'dark' : 'light'));

function dispatchHostEvent<T>(name: string, detail: T) {
  host?.dispatchEvent(
    new CustomEvent<T>(name, {
      detail,
      bubbles: true,
      composed: true,
    }),
  );
}
</script>

<template>
  <FyraSignInButton
    :provider="resolvedProvider"
    :login-hint="loginHint"
    :return-to="returnTo"
    :label="label"
    :size="resolvedSize"
    :variant="resolvedVariant"
    :block="parseBool(block)"
    :disabled="parseBool(disabled)"
    :loading="parseBool(loading)"
    :locale="resolvedLocale"
    :theme="resolvedTheme"
    :accent-color="accentColor"
    :base-url="baseUrl"
    :client-id="clientId"
    :redirect-uri="redirectUri"
    :scope="scope"
    @click="dispatchHostEvent('fyra-sign-in', $event)"
    @sign-in-started="dispatchHostEvent('fyra-sign-in-started', $event)"
    @error="dispatchHostEvent('fyra-auth-error', { message: localizeAuthKitError($event, resolvedLocale) })"
  />
</template>
