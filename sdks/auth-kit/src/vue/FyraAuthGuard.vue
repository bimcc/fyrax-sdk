<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  AUTH_KIT_I18N,
  normalizeAuthLocale,
  userHasAccess,
  type FyraAuthKit,
  type FyraAuthLocale,
  type FyraAuthTheme,
  type FyraSignInProvider,
} from '../core.ts';
import { useFyraAuth } from './context.ts';
import FyraSignInCard from './FyraSignInCard.vue';
import FyraSignInButton from './FyraSignInButton.vue';

export interface FyraAuthGuardProps {
  kit?: FyraAuthKit;
  autoInit?: boolean;
  autoRedirect?: boolean;
  provider?: FyraSignInProvider;
  providers?: FyraSignInProvider[];
  loginHint?: string;
  returnTo?: string;
  brandName?: string;
  brandLogoUrl?: string;
  title?: string;
  subtitle?: string;
  locale?: FyraAuthLocale;
  theme?: FyraAuthTheme;
  accentColor?: string;
  requireRoles?: string[];
  requirePermissions?: string[];
}

const props = withDefaults(defineProps<FyraAuthGuardProps>(), {
  autoInit: true,
  autoRedirect: false,
  provider: 'default',
  providers: () => ['default'],
});

const auth = useFyraAuth(props.kit);

const resolvedLocale = computed<FyraAuthLocale>(() =>
  normalizeAuthLocale(props.locale ?? auth.locale.value),
);

const resolvedTheme = computed<FyraAuthTheme>(() => props.theme ?? auth.theme.value);

const dict = computed(() => AUTH_KIT_I18N[resolvedLocale.value]);

const hasAccess = computed(() =>
  auth.authenticated.value &&
  userHasAccess(auth.user.value, props.requireRoles, props.requirePermissions),
);

let redirectTriggered = false;
const switchingAccount = ref(false);

async function handleForbiddenSwitchAccount() {
  if (switchingAccount.value) return;
  switchingAccount.value = true;
  try {
    await auth.signOut();
    await auth.signIn({
      provider: props.provider,
      loginHint: props.loginHint,
      returnTo: props.returnTo,
      prompt: 'login',
    });
  } finally {
    switchingAccount.value = false;
  }
}

async function triggerAutoRedirectIfNeeded() {
  if (!props.autoRedirect || redirectTriggered) return;
  if (auth.status.value === 'unauthenticated' && !auth.authenticated.value) {
    redirectTriggered = true;
    await auth.signIn({
      provider: props.provider,
      loginHint: props.loginHint,
      returnTo: props.returnTo,
    });
  }
}

onMounted(async () => {
  if (props.autoInit && auth.status.value === 'idle') {
    await auth.init();
  }
  await triggerAutoRedirectIfNeeded();
});

watch(
  () => auth.status.value,
  () => {
    void triggerAutoRedirectIfNeeded();
  },
);
</script>

<template>
  <template v-if="auth.status.value === 'idle' || auth.status.value === 'initializing'">
    <slot name="loading">
      <div class="fyra-auth-scope fyra-auth-guard-center" :data-fyra-theme="resolvedTheme">
        <div class="fyra-auth-guard-status" role="status" aria-live="polite">
          <span class="fyra-signin-btn__spinner" style="width: 24px; height: 24px;" aria-hidden="true" />
          <p class="fyra-signin-card__subtitle">{{ dict.loadingSession }}</p>
        </div>
      </div>
    </slot>
  </template>

  <template v-else-if="auth.authenticated.value && hasAccess">
    <slot :user="auth.user.value" :session="auth.session.value" :sign-out="auth.signOut" />
  </template>

  <template v-else-if="auth.authenticated.value && !hasAccess">
    <slot name="forbidden" :user="auth.user.value" :sign-out="auth.signOut">
      <div class="fyra-auth-scope fyra-auth-guard-center" :data-fyra-theme="resolvedTheme">
        <div class="fyra-signin-card" role="alert">
          <h2 class="fyra-signin-card__title">{{ dict.forbiddenTitle }}</h2>
          <p class="fyra-signin-card__subtitle">{{ dict.forbiddenDesc }}</p>
          <FyraSignInButton
            provider="default"
            :locale="resolvedLocale"
            :theme="resolvedTheme"
            :loading="switchingAccount"
            manual
            variant="outline"
            block
            data-action="forbidden-switch-account"
            @click="handleForbiddenSwitchAccount"
          >
            {{ dict.switchAccount }}
          </FyraSignInButton>
        </div>
      </div>
    </slot>
  </template>

  <template v-else-if="auth.status.value === 'error'">
    <slot name="error" :error="auth.error.value" :retry="() => auth.signIn({ provider, loginHint, returnTo })">
      <div class="fyra-auth-scope fyra-auth-guard-center" :data-fyra-theme="resolvedTheme">
        <FyraSignInCard
          :brand-name="brandName"
          :brand-logo-url="brandLogoUrl"
          :title="title || dict.errorTitle"
          :subtitle="subtitle"
          :providers="providers"
          :login-hint="loginHint"
          :return-to="returnTo"
          :locale="resolvedLocale"
          :theme="resolvedTheme"
          :accent-color="accentColor"
          :kit="auth.kit"
          :error="auth.error.value"
        />
      </div>
    </slot>
  </template>

  <template v-else>
    <slot name="unauthenticated" :sign-in="auth.signIn">
      <div class="fyra-auth-scope fyra-auth-guard-center" :data-fyra-theme="resolvedTheme">
        <FyraSignInCard
          :brand-name="brandName"
          :brand-logo-url="brandLogoUrl"
          :title="title"
          :subtitle="subtitle"
          :providers="providers"
          :login-hint="loginHint"
          :return-to="returnTo"
          :locale="resolvedLocale"
          :theme="resolvedTheme"
          :accent-color="accentColor"
          :kit="auth.kit"
        />
      </div>
    </slot>
  </template>
</template>
