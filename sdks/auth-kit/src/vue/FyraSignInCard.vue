<script setup lang="ts">
import { computed, inject } from 'vue';
import {
  AUTH_KIT_I18N,
  getAvatarMonogram,
  normalizeAuthLocale,
  sanitizeAccentHex,
  sanitizeAuthKitDisplayError,
  sanitizeSafeImageUrl,
  type FyraAuthKit,
  type FyraAuthLocale,
  type FyraAuthTheme,
  type FyraSignInProvider,
} from '../core.ts';
import { FYRA_AUTH_INJECTION_KEY, useOptionalKitState } from './context.ts';
import FyraSignInButton from './FyraSignInButton.vue';

export interface FyraSignInCardProps {
  brandName?: string;
  brandLogoUrl?: string;
  title?: string;
  subtitle?: string;
  providers?: FyraSignInProvider[];
  loginHint?: string;
  returnTo?: string;
  locale?: FyraAuthLocale;
  theme?: FyraAuthTheme;
  accentColor?: string;
  kit?: FyraAuthKit;
  baseUrl?: string;
  clientId?: string;
  redirectUri?: string;
  scope?: string;
  loading?: boolean;
  error?: string | null;
}

const props = withDefaults(defineProps<FyraSignInCardProps>(), {
  providers: () => ['default'],
  loading: false,
});

const emit = defineEmits<{
  (e: 'sign-in-click', payload: { provider: FyraSignInProvider; loginHint?: string; returnTo?: string }): void;
  (e: 'sign-in-started', payload: { provider: FyraSignInProvider; authorizeUrl?: string }): void;
  (e: 'error', error: Error): void;
}>();

const injectedKit = inject(FYRA_AUTH_INJECTION_KEY, undefined);
const activeKit = computed(() => props.kit ?? injectedKit);
const kitState = useOptionalKitState(activeKit);

const resolvedLocale = computed<FyraAuthLocale>(() =>
  normalizeAuthLocale(props.locale ?? kitState.value?.locale ?? 'zh-CN'),
);

const resolvedTheme = computed<FyraAuthTheme>(() =>
  props.theme ?? kitState.value?.theme ?? 'light',
);

const dict = computed(() => AUTH_KIT_I18N[resolvedLocale.value]);

const safeLogoUrl = computed(() => sanitizeSafeImageUrl(props.brandLogoUrl));

const customStyle = computed(() => {
  const safeAccent = sanitizeAccentHex(props.accentColor);
  return safeAccent ? { '--fyra-accent': safeAccent } : undefined;
});

const primaryProvider = computed<FyraSignInProvider>(() =>
  props.providers.length > 0 ? props.providers[0] : 'default',
);

const secondaryProviders = computed<FyraSignInProvider[]>(() =>
  props.providers.length > 1 ? props.providers.slice(1) : [],
);

const cardTitle = computed(() => {
  if (props.title && props.title.trim()) return props.title.trim();
  if (props.brandName && props.brandName.trim()) return props.brandName.trim();
  return dict.value.cardTitle;
});

const brandInitials = computed(() => getAvatarMonogram(props.brandName || cardTitle.value, 'F'));
const displayError = computed(() => sanitizeAuthKitDisplayError(props.error, resolvedLocale.value));
</script>

<template>
  <section
    class="fyra-auth-scope fyra-signin-card"
    :data-fyra-theme="resolvedTheme"
    :style="customStyle"
    :aria-label="dict.signInCardAriaLabel"
  >
    <header class="fyra-signin-card__header">
      <img
        v-if="safeLogoUrl"
        :src="safeLogoUrl"
        :alt="brandName || cardTitle"
        class="fyra-signin-card__logo"
      />
      <div v-else class="fyra-signin-card__logo-badge" aria-hidden="true">
        {{ brandInitials }}
      </div>
      <h2 class="fyra-signin-card__title">{{ cardTitle }}</h2>
      <p class="fyra-signin-card__subtitle">{{ subtitle || dict.cardSubtitle }}</p>
    </header>

    <div v-if="displayError" class="fyra-signin-card__error" role="alert">
      {{ displayError }}
    </div>

    <div class="fyra-signin-card__actions">
      <FyraSignInButton
        :provider="primaryProvider"
        :login-hint="loginHint"
        :return-to="returnTo"
        :locale="resolvedLocale"
        :theme="resolvedTheme"
        :accent-color="accentColor"
        :kit="activeKit"
        :base-url="baseUrl"
        :client-id="clientId"
        :redirect-uri="redirectUri"
        :scope="scope"
        :loading="loading"
        size="lg"
        variant="primary"
        block
        @click="emit('sign-in-click', $event)"
        @sign-in-started="emit('sign-in-started', $event)"
        @error="emit('error', $event)"
      />

      <template v-if="secondaryProviders.length > 0">
        <div class="fyra-signin-card__divider">
          <span>{{ dict.orContinueWith }}</span>
        </div>
        <div class="fyra-signin-card__secondary">
          <FyraSignInButton
            v-for="prov in secondaryProviders"
            :key="prov"
            :provider="prov"
            :login-hint="loginHint"
            :return-to="returnTo"
            :locale="resolvedLocale"
            :theme="resolvedTheme"
            :accent-color="accentColor"
            :kit="activeKit"
            :base-url="baseUrl"
            :client-id="clientId"
            :redirect-uri="redirectUri"
            :scope="scope"
            :loading="loading"
            size="md"
            variant="outline"
            block
            @click="emit('sign-in-click', $event)"
            @sign-in-started="emit('sign-in-started', $event)"
            @error="emit('error', $event)"
          />
        </div>
      </template>
    </div>

    <slot name="footer">
      <p class="fyra-signin-card__footer">{{ dict.cardFooter }}</p>
    </slot>
  </section>
</template>
