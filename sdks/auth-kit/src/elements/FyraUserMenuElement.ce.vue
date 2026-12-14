<script setup lang="ts">
import { computed, ref, useHost, watch } from 'vue';
import {
  normalizeAuthLocale,
  type FyraAuthLocale,
  type FyraAuthPaletteId,
  type FyraAuthTheme,
  type FyraAuthUser,
} from '../core.ts';
import FyraUserMenu from '../vue/FyraUserMenu.vue';

const props = withDefaults(
  defineProps<{
    displayName?: string;
    username?: string;
    email?: string;
    avatarUrl?: string;
    tenantName?: string;
    tenantCode?: string;
    roleLabel?: string;
    roles?: string | string[];
    isAdmin?: boolean | string;
    theme?: string;
    paletteId?: string;
    locale?: string;
    appsOrdersUrl?: string;
    accountSecurityUrl?: string;
    adminConsoleUrl?: string;
    showThemeSwitch?: boolean | string;
    showPalettePicker?: boolean | string;
    showLocaleSwitch?: boolean | string;
    showSwitchAccount?: boolean | string;
    user?: FyraAuthUser | null;
  }>(),
  {
    isAdmin: undefined,
    theme: 'light',
    paletteId: 'indigo',
    locale: 'zh-CN',
    showThemeSwitch: true,
    showPalettePicker: true,
    showLocaleSwitch: true,
    showSwitchAccount: true,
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

const VALID_PALETTES = new Set<FyraAuthPaletteId>(['indigo', 'ocean', 'emerald', 'violet', 'amber']);

const localTheme = ref<FyraAuthTheme>(props.theme === 'dark' ? 'dark' : 'light');
const localPalette = ref<FyraAuthPaletteId>(
  VALID_PALETTES.has(props.paletteId as FyraAuthPaletteId)
    ? (props.paletteId as FyraAuthPaletteId)
    : 'indigo',
);
const localLocale = ref<FyraAuthLocale>(normalizeAuthLocale(props.locale));

watch(
  () => props.theme,
  (val) => {
    localTheme.value = val === 'dark' ? 'dark' : 'light';
  },
);

watch(
  () => props.paletteId,
  (val) => {
    if (VALID_PALETTES.has(val as FyraAuthPaletteId)) {
      localPalette.value = val as FyraAuthPaletteId;
    }
  },
);

watch(
  () => props.locale,
  (val) => {
    localLocale.value = normalizeAuthLocale(val);
  },
);

const parsedRoles = computed<string[] | undefined>(() => {
  if (Array.isArray(props.roles)) return props.roles;
  if (typeof props.roles === 'string' && props.roles.trim()) {
    return props.roles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
});

const explicitAdmin = computed<boolean | undefined>(() => {
  if (props.isAdmin === undefined) return undefined;
  return parseBool(props.isAdmin, false);
});

const resolvedUser = computed<FyraAuthUser>(() => {
  if (props.user && typeof props.user === 'object') {
    return props.user;
  }
  return {
    displayName: props.displayName || props.username || 'User',
    username: props.username,
    email: props.email,
    avatarUrl: props.avatarUrl,
    tenantName: props.tenantName,
    tenantCode: props.tenantCode,
    roleLabel: props.roleLabel,
    roles: parsedRoles.value,
    isAdmin: explicitAdmin.value,
  };
});

function dispatchHostEvent<T>(name: string, detail?: T) {
  host?.dispatchEvent(
    new CustomEvent<T | undefined>(name, {
      detail,
      bubbles: true,
      composed: true,
    }),
  );
}

function onThemeChange(next: FyraAuthTheme) {
  localTheme.value = next;
  dispatchHostEvent('fyra-theme-change', { theme: next });
}

function onPaletteChange(next: FyraAuthPaletteId) {
  localPalette.value = next;
  dispatchHostEvent('fyra-palette-change', { paletteId: next });
}

function onLocaleChange(next: FyraAuthLocale) {
  localLocale.value = next;
  dispatchHostEvent('fyra-locale-change', { locale: next });
}
</script>

<template>
  <FyraUserMenu
    :user="resolvedUser"
    :theme="localTheme"
    :palette-id="localPalette"
    :locale="localLocale"
    :is-admin="explicitAdmin"
    :apps-orders-url="appsOrdersUrl"
    :account-security-url="accountSecurityUrl"
    :admin-console-url="adminConsoleUrl"
    :show-theme-switch="parseBool(showThemeSwitch, true)"
    :show-palette-picker="parseBool(showPalettePicker, true)"
    :show-locale-switch="parseBool(showLocaleSwitch, true)"
    :show-switch-account="parseBool(showSwitchAccount, true)"
    @theme-change="onThemeChange"
    @palette-change="onPaletteChange"
    @locale-change="onLocaleChange"
    @navigate-apps="dispatchHostEvent('fyra-navigate-apps')"
    @navigate-account="dispatchHostEvent('fyra-navigate-account')"
    @navigate-admin="dispatchHostEvent('fyra-navigate-admin')"
    @switch-account="dispatchHostEvent('fyra-switch-account')"
    @logout="dispatchHostEvent('fyra-logout')"
  />
</template>
