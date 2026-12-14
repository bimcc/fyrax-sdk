<script setup lang="ts">
import { computed, useHost } from 'vue';
import {
  localizeIdpError,
  normalizeIdpLocale,
  type IdpAuthSuccessPayload,
  type IdpBrandConfig,
  type IdpLoginLayout,
  type IdpLoginLocale,
  type IdpLoginPaletteId,
  type IdpLoginState,
  type IdpLoginTheme,
} from '../core.ts';
import FyraIdpLogin from '../vue/FyraIdpLogin.vue';

const props = withDefaults(
  defineProps<{
    baseUrl?: string;
    currentOrigin?: string;
    allowedIdpOrigins?: string | string[];
    allowCrossOriginGateway?: boolean | string;
    hostedAuthorizeUrl?: string;
    brandName?: string;
    brandTagline?: string;
    brandLogoUrl?: string;
    brandAccentColor?: string;
    layout?: string;
    theme?: string;
    paletteId?: string;
    locale?: string;
    clientId?: string;
    appKey?: string;
    provider?: string;
    loginHint?: string;
    returnTo?: string;
    inviteToken?: string;
    showThemeControls?: boolean | string;
    enableQrLogin?: boolean | string;
  }>(),
  {
    baseUrl: '',
    allowCrossOriginGateway: false,
    layout: 'card',
    theme: 'light',
    paletteId: 'indigo',
    locale: 'zh-CN',
    showThemeControls: true,
    enableQrLogin: true,
  },
);

const host = useHost();

const parseBool = (v: boolean | string | undefined, fallback: boolean): boolean => {
  if (v === undefined) return fallback;
  if (typeof v === 'boolean') return v;
  const s = v.trim().toLowerCase();
  if (s === '' || s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  return fallback;
};

const VALID_PALETTES = new Set<IdpLoginPaletteId>(['indigo', 'ocean', 'emerald', 'violet', 'amber']);

const resolvedOrigins = computed<string[] | undefined>(() => {
  if (Array.isArray(props.allowedIdpOrigins)) return props.allowedIdpOrigins;
  if (typeof props.allowedIdpOrigins === 'string' && props.allowedIdpOrigins.trim()) {
    return props.allowedIdpOrigins
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
});

const resolvedBrand = computed<IdpBrandConfig | undefined>(() => {
  if (!props.brandName && !props.brandTagline && !props.brandLogoUrl && !props.brandAccentColor) {
    return undefined;
  }
  return {
    name: props.brandName,
    tagline: props.brandTagline,
    logoUrl: props.brandLogoUrl,
    accentColor: props.brandAccentColor,
  };
});

const resolvedLayout = computed<IdpLoginLayout>(() =>
  props.layout === 'split' ? 'split' : 'card',
);
const resolvedTheme = computed<IdpLoginTheme>(() => (props.theme === 'dark' ? 'dark' : 'light'));
const resolvedPalette = computed<IdpLoginPaletteId>(() =>
  VALID_PALETTES.has(props.paletteId as IdpLoginPaletteId)
    ? (props.paletteId as IdpLoginPaletteId)
    : 'indigo',
);
const resolvedLocale = computed<IdpLoginLocale>(() => normalizeIdpLocale(props.locale));

function dispatchHostEvent<T>(name: string, detail: T) {
  host?.dispatchEvent(
    new CustomEvent<T>(name, {
      detail,
      bubbles: true,
      composed: true,
    }),
  );
}

function onSuccess(payload: IdpAuthSuccessPayload) {
  dispatchHostEvent('fyra-idp-success', payload);
}

function onError(err: Error) {
  dispatchHostEvent('fyra-idp-error', { message: localizeIdpError(err, resolvedLocale.value) });
}

function onGuardBlocked(guard: IdpLoginState['guard']) {
  dispatchHostEvent('fyra-idp-guard-blocked', guard);
}
</script>

<template>
  <FyraIdpLogin
    :base-url="baseUrl"
    :current-origin="currentOrigin"
    :allowed-idp-origins="resolvedOrigins"
    :allow-cross-origin-gateway="parseBool(allowCrossOriginGateway, false)"
    :hosted-authorize-url="hostedAuthorizeUrl"
    :brand="resolvedBrand"
    :layout="resolvedLayout"
    :theme="resolvedTheme"
    :palette-id="resolvedPalette"
    :locale="resolvedLocale"
    :client-id="clientId"
    :app-key="appKey"
    :provider="provider"
    :login-hint="loginHint"
    :return-to="returnTo"
    :invite-token="inviteToken"
    :show-theme-controls="parseBool(showThemeControls, true)"
    :enable-qr-login="parseBool(enableQrLogin, true)"
    :sync-document-theme="false"
    @success="onSuccess"
    @error="onError"
    @guard-blocked="onGuardBlocked"
    @theme-change="dispatchHostEvent('fyra-theme-change', { theme: $event })"
    @palette-change="dispatchHostEvent('fyra-palette-change', { paletteId: $event })"
    @locale-change="dispatchHostEvent('fyra-locale-change', { locale: $event })"
  />
</template>
