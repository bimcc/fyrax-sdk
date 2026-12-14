<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import {
  AUTH_KIT_I18N,
  formatAuthRoleLabel,
  FYRA_AUTH_PALETTES,
  getAvatarMonogram,
  isFyraAdminUser,
  normalizeAuthLocale,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
  type FyraAuthKit,
  type FyraAuthLocale,
  type FyraAuthPaletteId,
  type FyraAuthTheme,
  type FyraAuthUser,
} from '../core.ts';
import { FYRA_AUTH_INJECTION_KEY, useOptionalKitState } from './context.ts';

export interface FyraUserMenuProps {
  user?: FyraAuthUser | null;
  theme?: FyraAuthTheme;
  paletteId?: FyraAuthPaletteId;
  locale?: FyraAuthLocale;
  appsOrdersUrl?: string;
  accountSecurityUrl?: string;
  adminConsoleUrl?: string;
  isAdmin?: boolean;
  showThemeSwitch?: boolean;
  showPalettePicker?: boolean;
  showLocaleSwitch?: boolean;
  showSwitchAccount?: boolean;
  kit?: FyraAuthKit;
}

const props = withDefaults(defineProps<FyraUserMenuProps>(), {
  showThemeSwitch: true,
  showPalettePicker: true,
  showLocaleSwitch: true,
  showSwitchAccount: true,
  isAdmin: undefined,
});

const emit = defineEmits<{
  (e: 'update:theme', theme: FyraAuthTheme): void;
  (e: 'theme-change', theme: FyraAuthTheme): void;
  (e: 'update:paletteId', paletteId: FyraAuthPaletteId): void;
  (e: 'palette-change', paletteId: FyraAuthPaletteId): void;
  (e: 'update:locale', locale: FyraAuthLocale): void;
  (e: 'locale-change', locale: FyraAuthLocale): void;
  (e: 'navigate-apps'): void;
  (e: 'navigate-account'): void;
  (e: 'navigate-admin'): void;
  (e: 'switch-account'): void;
  (e: 'logout'): void;
}>();

const injectedKit = inject(FYRA_AUTH_INJECTION_KEY, undefined);
const activeKit = computed(() => props.kit ?? injectedKit);
const kitState = useOptionalKitState(activeKit);

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const triggerRef = ref<HTMLButtonElement | null>(null);

const resolvedUser = computed<FyraAuthUser | null>(
  () => props.user ?? kitState.value?.user ?? null,
);

const resolvedTheme = computed<FyraAuthTheme>(
  () => props.theme ?? kitState.value?.theme ?? 'light',
);

const resolvedPalette = computed<FyraAuthPaletteId>(
  () => props.paletteId ?? kitState.value?.paletteId ?? 'indigo',
);

const resolvedLocale = computed<FyraAuthLocale>(() =>
  normalizeAuthLocale(props.locale ?? kitState.value?.locale ?? 'zh-CN'),
);

const dict = computed(() => AUTH_KIT_I18N[resolvedLocale.value]);

const displayName = computed(
  () => resolvedUser.value?.displayName || resolvedUser.value?.username || 'User',
);

const monogram = computed(() =>
  getAvatarMonogram(resolvedUser.value?.displayName, resolvedUser.value?.username),
);

const safeAvatarUrl = computed(() => sanitizeSafeImageUrl(resolvedUser.value?.avatarUrl));

const headerSubtitle = computed(() => {
  const u = resolvedUser.value;
  if (!u) return '';
  const tenantPart = u.tenantName || u.tenantCode || '';
  const rolePart =
    u.roleLabel ||
    (u.roles && u.roles.length > 0 ? formatAuthRoleLabel(u.roles[0], resolvedLocale.value) : '');
  if (tenantPart && rolePart) return `${tenantPart} · ${rolePart}`;
  if (tenantPart) return tenantPart;
  if (rolePart) return rolePart;
  return u.email || u.username || dict.value.memberFallback;
});

const showAdminConsole = computed(() => isFyraAdminUser(resolvedUser.value, props.isAdmin));

const safeAppsUrl = computed(() => sanitizeSafeLinkUrl(props.appsOrdersUrl));
const safeAccountUrl = computed(() => sanitizeSafeLinkUrl(props.accountSecurityUrl));
const safeAdminUrl = computed(() => sanitizeSafeLinkUrl(props.adminConsoleUrl));

function toggleMenu() {
  open.value = !open.value;
}

function closeMenu(returnFocus = false) {
  if (!open.value) return;
  open.value = false;
  if (returnFocus) {
    triggerRef.value?.focus();
  }
}

function handleDocumentPointerDown(event: Event) {
  if (!open.value || !rootRef.value) return;
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  if (path.includes(rootRef.value)) return;
  const target = event.target as Node | null;
  if (target && rootRef.value.contains(target)) return;
  closeMenu(false);
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    closeMenu(true);
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown);
  document.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown);
  document.removeEventListener('keydown', handleKeydown);
});

function selectTheme(next: FyraAuthTheme) {
  activeKit.value?.setTheme(next);
  emit('update:theme', next);
  emit('theme-change', next);
}

function selectPalette(next: FyraAuthPaletteId) {
  activeKit.value?.setPalette(next);
  emit('update:paletteId', next);
  emit('palette-change', next);
}

function selectLocale(next: FyraAuthLocale) {
  activeKit.value?.setLocale(next);
  emit('update:locale', next);
  emit('locale-change', next);
}

function handleNavigateApps() {
  emit('navigate-apps');
  closeMenu(false);
}

function handleNavigateAccount() {
  emit('navigate-account');
  closeMenu(false);
}

function handleNavigateAdmin() {
  emit('navigate-admin');
  closeMenu(false);
}

function handleSwitchAccount() {
  emit('switch-account');
  closeMenu(false);
}

async function handleLogout() {
  closeMenu(false);
  emit('logout');
  if (activeKit.value) {
    await activeKit.value.signOut();
  }
}
</script>

<template>
  <div
    ref="rootRef"
    class="fyra-auth-scope fyra-user-menu"
    :data-fyra-theme="resolvedTheme"
  >
    <button
      ref="triggerRef"
      type="button"
      class="fyra-user-menu__trigger"
      aria-haspopup="menu"
      :aria-expanded="open ? 'true' : 'false'"
      @click="toggleMenu"
    >
      <img
        v-if="safeAvatarUrl"
        :src="safeAvatarUrl"
        :alt="displayName"
        class="fyra-user-menu__avatar"
      />
      <span v-else class="fyra-user-menu__avatar" aria-hidden="true">
        {{ monogram }}
      </span>
      <span class="fyra-user-menu__name">{{ displayName }}</span>
      <svg
        class="fyra-user-menu__caret"
        :class="{ 'fyra-user-menu__caret--open': open }"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 6l4 4 4-4" />
      </svg>
    </button>

    <div
      v-if="open"
      class="fyra-user-menu__popover"
      role="menu"
      :aria-label="displayName"
    >
      <div class="fyra-user-menu__header">
        <div class="fyra-user-menu__header-name">{{ displayName }}</div>
        <div v-if="headerSubtitle" class="fyra-user-menu__header-meta">{{ headerSubtitle }}</div>
      </div>

      <div class="fyra-user-menu__divider" role="separator" />

      <a
        v-if="safeAppsUrl"
        :href="safeAppsUrl"
        class="fyra-user-menu__item"
        role="menuitem"
        data-action="apps-orders"
        @click="handleNavigateApps"
      >
        <span>{{ dict.myAppsAndOrders }}</span>
      </a>
      <button
        v-else
        type="button"
        class="fyra-user-menu__item"
        role="menuitem"
        data-action="apps-orders"
        @click="handleNavigateApps"
      >
        <span>{{ dict.myAppsAndOrders }}</span>
      </button>

      <a
        v-if="safeAccountUrl"
        :href="safeAccountUrl"
        class="fyra-user-menu__item"
        role="menuitem"
        data-action="account-security"
        @click="handleNavigateAccount"
      >
        <span>{{ dict.accountAndSecurity }}</span>
      </a>
      <button
        v-else
        type="button"
        class="fyra-user-menu__item"
        role="menuitem"
        data-action="account-security"
        @click="handleNavigateAccount"
      >
        <span>{{ dict.accountAndSecurity }}</span>
      </button>

      <template v-if="showThemeSwitch || showPalettePicker || showLocaleSwitch">
        <div class="fyra-user-menu__divider" role="separator" />

        <div v-if="showThemeSwitch" class="fyra-user-menu__row">
          <span>{{ dict.appearance }}</span>
          <div class="fyra-user-menu__segment" role="group" :aria-label="dict.appearance">
            <button
              type="button"
              class="fyra-user-menu__seg-btn"
              :class="{ 'fyra-user-menu__seg-btn--active': resolvedTheme === 'light' }"
              :aria-pressed="resolvedTheme === 'light' ? 'true' : 'false'"
              data-theme-choice="light"
              @click="selectTheme('light')"
            >
              {{ dict.light }}
            </button>
            <button
              type="button"
              class="fyra-user-menu__seg-btn"
              :class="{ 'fyra-user-menu__seg-btn--active': resolvedTheme === 'dark' }"
              :aria-pressed="resolvedTheme === 'dark' ? 'true' : 'false'"
              data-theme-choice="dark"
              @click="selectTheme('dark')"
            >
              {{ dict.dark }}
            </button>
          </div>
        </div>

        <div v-if="showPalettePicker" class="fyra-user-menu__row">
          <span>{{ dict.accentColor }}</span>
          <div class="fyra-user-menu__swatches" role="group" :aria-label="dict.accentColor">
            <button
              v-for="pal in FYRA_AUTH_PALETTES"
              :key="pal.id"
              type="button"
              class="fyra-user-menu__swatch"
              :class="{ 'fyra-user-menu__swatch--active': resolvedPalette === pal.id }"
              :style="{ backgroundColor: resolvedTheme === 'dark' ? pal.dark : pal.light }"
              :title="resolvedLocale === 'en-US' ? pal.labelEn : pal.labelZh"
              :aria-label="resolvedLocale === 'en-US' ? pal.labelEn : pal.labelZh"
              :aria-pressed="resolvedPalette === pal.id ? 'true' : 'false'"
              :data-palette-id="pal.id"
              @click="selectPalette(pal.id)"
            >
              <svg
                v-if="resolvedPalette === pal.id"
                viewBox="0 0 12 12"
                width="10"
                height="10"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 6.2l2.2 2.2 4.8-4.8" />
              </svg>
            </button>
          </div>
        </div>

        <div v-if="showLocaleSwitch" class="fyra-user-menu__row">
          <span>{{ dict.language }}</span>
          <div class="fyra-user-menu__segment" role="group" :aria-label="dict.language">
            <button
              type="button"
              class="fyra-user-menu__seg-btn"
              :class="{ 'fyra-user-menu__seg-btn--active': resolvedLocale === 'zh-CN' }"
              :aria-pressed="resolvedLocale === 'zh-CN' ? 'true' : 'false'"
              data-locale-choice="zh-CN"
              @click="selectLocale('zh-CN')"
            >
              中文
            </button>
            <button
              type="button"
              class="fyra-user-menu__seg-btn"
              :class="{ 'fyra-user-menu__seg-btn--active': resolvedLocale === 'en-US' }"
              :aria-pressed="resolvedLocale === 'en-US' ? 'true' : 'false'"
              data-locale-choice="en-US"
              @click="selectLocale('en-US')"
            >
              EN
            </button>
          </div>
        </div>
      </template>

      <template v-if="showAdminConsole">
        <div class="fyra-user-menu__divider" role="separator" />
        <a
          v-if="safeAdminUrl"
          :href="safeAdminUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="fyra-user-menu__item fyra-user-menu__item--admin"
          role="menuitem"
          data-action="admin-console"
          @click="handleNavigateAdmin"
        >
          <span>{{ dict.adminConsole }}</span>
        </a>
        <button
          v-else
          type="button"
          class="fyra-user-menu__item fyra-user-menu__item--admin"
          role="menuitem"
          data-action="admin-console"
          @click="handleNavigateAdmin"
        >
          <span>{{ dict.adminConsole }}</span>
        </button>
      </template>

      <div class="fyra-user-menu__divider" role="separator" />

      <button
        v-if="showSwitchAccount"
        type="button"
        class="fyra-user-menu__item"
        role="menuitem"
        data-action="switch-account"
        @click="handleSwitchAccount"
      >
        <span>{{ dict.switchAccount }}</span>
      </button>

      <button
        type="button"
        class="fyra-user-menu__item fyra-user-menu__item--danger"
        role="menuitem"
        data-action="logout"
        @click="handleLogout"
      >
        <span>{{ dict.signOut }}</span>
      </button>
    </div>
  </div>
</template>
