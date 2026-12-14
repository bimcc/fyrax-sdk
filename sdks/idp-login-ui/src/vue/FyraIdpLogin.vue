<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import type { FetchLike, FyraxbaseClient } from '@fyraopen/fyrax-sdk';
import {
  createIdpLoginController,
  formatIdpLoginMethodLabel,
  FYRA_IDP_PALETTES,
  IDP_LOGIN_I18N,
  normalizeIdpLocale,
  sanitizeBrandImageUrl,
  sanitizeHexColor,
  type IdpAuthSuccessPayload,
  type IdpBrandConfig,
  type IdpLoginLayout,
  type IdpLoginLocale,
  type IdpLoginPaletteId,
  type IdpLoginState,
  type IdpLoginTheme,
} from '../core.ts';
import FyraCaptchaField from './FyraCaptchaField.vue';

export interface FyraIdpLoginProps {
  baseUrl: string;
  currentOrigin?: string;
  allowedIdpOrigins?: string[];
  allowCrossOriginGateway?: boolean;
  hostedAuthorizeUrl?: string;
  brand?: IdpBrandConfig;
  layout?: IdpLoginLayout;
  theme?: IdpLoginTheme;
  paletteId?: IdpLoginPaletteId;
  locale?: IdpLoginLocale;
  clientId?: string;
  appKey?: string;
  provider?: string;
  loginHint?: string;
  returnTo?: string;
  inviteToken?: string;
  search?: string;
  scope?: string;
  qrClientId?: string;
  qrDeviceName?: string;
  showThemeControls?: boolean;
  enableQrLogin?: boolean;
  syncDocumentTheme?: boolean;
  credentials?: RequestCredentials;
  client?: FyraxbaseClient;
  fetch?: FetchLike;
  navigate?: (url: string) => void;
}

const props = withDefaults(defineProps<FyraIdpLoginProps>(), {
  layout: 'split',
  allowCrossOriginGateway: false,
  showThemeControls: true,
  enableQrLogin: true,
  syncDocumentTheme: false,
});

const emit = defineEmits<{
  (e: 'success', payload: IdpAuthSuccessPayload): void;
  (e: 'error', error: Error): void;
  (e: 'theme-change', theme: IdpLoginTheme): void;
  (e: 'palette-change', paletteId: IdpLoginPaletteId): void;
  (e: 'locale-change', locale: IdpLoginLocale): void;
  (e: 'guard-blocked', detail: IdpLoginState['guard']): void;
}>();

const controller = createIdpLoginController({
  baseUrl: props.baseUrl,
  currentOrigin: props.currentOrigin,
  allowedIdpOrigins: props.allowedIdpOrigins,
  allowCrossOriginGateway: props.allowCrossOriginGateway,
  hostedAuthorizeUrl: props.hostedAuthorizeUrl,
  clientId: props.clientId,
  appKey: props.appKey,
  provider: props.provider,
  loginHint: props.loginHint,
  returnTo: props.returnTo,
  inviteToken: props.inviteToken,
  search: props.search,
  scope: props.scope,
  qrClientId: props.qrClientId,
  qrDeviceName: props.qrDeviceName,
  initialTheme: props.theme,
  initialPaletteId: props.paletteId,
  initialLocale: props.locale,
  syncDocumentTheme: props.syncDocumentTheme,
  credentials: props.credentials,
  client: props.client,
  fetch: props.fetch,
  navigate: props.navigate,
  onSuccess: (payload) => emit('success', payload),
  onError: (error) => emit('error', error),
});

const state = shallowRef<IdpLoginState>(controller.getState());
const unsubscribe = controller.subscribe((next) => {
  state.value = next;
});

// Form fields
const username = ref(state.value.loginHint || '');
const password = ref('');
const smsPhone = ref(
  /^\+?\d{7,15}$/.test(state.value.loginHint || '') ? state.value.loginHint : '',
);
const smsCode = ref('');
const totpCode = ref('');

// Registration fields
const regEmail = ref(
  (state.value.loginHint || '').includes('@') ? state.value.loginHint : '',
);
const regCode = ref('');
const regDisplayName = ref('');
const regPassword = ref('');

// Reset fields
const resetPhone = ref('');
const resetSmsCode = ref('');
const resetSmsNewPassword = ref('');
const resetUsername = ref(state.value.loginHint || '');
const resetEmail = ref('');
const resetEmailCode = ref('');
const resetEmailNewPassword = ref('');

watch(
  () => props.theme,
  (val) => {
    if (val === 'dark' || val === 'light') controller.setTheme(val);
  },
);
watch(
  () => props.paletteId,
  (val) => {
    if (val) controller.setPalette(val);
  },
);
watch(
  () => props.locale,
  (val) => {
    if (val) controller.setLocale(normalizeIdpLocale(val));
  },
);

onMounted(async () => {
  if (state.value.guard.guardBlocked) {
    emit('guard-blocked', state.value.guard);
    return;
  }
  await controller.init();
});

onUnmounted(() => {
  unsubscribe();
  controller.destroy();
});

const dict = computed(() => IDP_LOGIN_I18N[state.value.locale]);
const authOpts = computed(() => state.value.authOptions);

const passwordEnabled = computed(() => authOpts.value?.passwordLoginEnabled !== false);
const smsLoginEnabled = computed(() => Boolean(authOpts.value?.smsAuth?.loginEnabled));
const smsResetEnabled = computed(() => Boolean(authOpts.value?.smsAuth?.passwordResetEnabled));
const emailResetEnabled = computed(() => Boolean(authOpts.value?.emailPasswordResetEnabled));
const canResetPassword = computed(() => smsResetEnabled.value || emailResetEnabled.value);
const canRegister = computed(() => Boolean(authOpts.value?.registration?.enabled));
const wecomEnabled = computed(
  () => Boolean(authOpts.value?.enterpriseAuth?.wecom?.enabled && authOpts.value?.enterpriseAuth?.wecom?.allowLogin),
);
const feishuEnabled = computed(
  () => Boolean(authOpts.value?.enterpriseAuth?.feishu?.enabled && authOpts.value?.enterpriseAuth?.feishu?.allowLogin),
);
const socialMethods = computed(() =>
  (authOpts.value?.loginMethods ?? []).filter(
    (m) => m.id !== 'wecom' && m.id !== 'feishu',
  ),
);
const hasExternalProviders = computed(
  () => wecomEnabled.value || feishuEnabled.value || socialMethods.value.length > 0,
);

const brandName = computed(() => props.brand?.name?.trim() || dict.value.defaultBrandName);
const brandTagline = computed(() => props.brand?.tagline?.trim() || dict.value.defaultTagline);
const brandLogo = computed(() => sanitizeBrandImageUrl(props.brand?.logoUrl));
const heroTitle = computed(() => props.brand?.heroTitle?.trim() || dict.value.defaultHeroTitle);
const heroHighlights = computed(() =>
  props.brand?.heroHighlights && props.brand.heroHighlights.length > 0
    ? props.brand.heroHighlights
    : dict.value.defaultHeroHighlights,
);

const rootStyle = computed(() => {
  const accent =
    sanitizeHexColor(props.brand?.accentColor) ||
    state.value.accentColor;
  return accent ? { '--fyra-accent': accent } : undefined;
});

const clientBadgeStyle = computed(() => {
  const accent = state.value.clientBranding?.accentColor;
  return accent ? { '--fyra-client-accent': accent } : undefined;
});

const guardOriginText = computed(() =>
  dict.value.guardOriginDetail
    .replace('{current}', state.value.guard.currentOrigin || dict.value.guardUnknownOrigin)
    .replace('{idp}', state.value.guard.idpOrigin || dict.value.guardInvalidOrigin),
);

function toggleTheme() {
  const next: IdpLoginTheme = state.value.theme === 'dark' ? 'light' : 'dark';
  controller.setTheme(next);
  emit('theme-change', next);
}

function selectPalette(id: IdpLoginPaletteId) {
  controller.setPalette(id);
  emit('palette-change', id);
}

function toggleLocale() {
  const next: IdpLoginLocale = state.value.locale === 'zh-CN' ? 'en-US' : 'zh-CN';
  controller.setLocale(next);
  emit('locale-change', next);
}

async function onSubmitPassword() {
  try {
    await controller.submitPasswordLogin({
      username: username.value,
      password: password.value,
    });
  } catch {
    // Error handled in controller state
  }
}

async function onSendSmsLogin() {
  try {
    await controller.sendSmsLoginCode(smsPhone.value);
  } catch {
    // Error handled in controller state
  }
}

async function onSubmitSmsLogin() {
  try {
    await controller.submitSmsLogin({
      phone: smsPhone.value,
      code: smsCode.value,
    });
  } catch {
    // Error handled in controller state
  }
}

async function onSubmitTotp() {
  try {
    await controller.verifyTotpCode(totpCode.value);
    totpCode.value = '';
  } catch {
    // Error handled in controller state
  }
}

async function onSendRegisterCode() {
  try {
    await controller.sendRegisterEmailCode(regEmail.value);
  } catch {
    // Error handled in controller state
  }
}

async function onSubmitRegister() {
  try {
    await controller.submitRegister({
      email: regEmail.value,
      code: regCode.value,
      displayName: regDisplayName.value,
      password: regPassword.value,
    });
  } catch {
    // Error handled in controller state
  }
}

async function onSendSmsReset() {
  try {
    await controller.sendSmsResetCode({ phone: resetPhone.value });
  } catch {
    // Error handled in controller state
  }
}

async function onConfirmSmsReset() {
  try {
    await controller.confirmSmsReset({
      phone: resetPhone.value,
      code: resetSmsCode.value,
      newPassword: resetSmsNewPassword.value,
    });
  } catch {
    // Error handled in controller state
  }
}

async function onSendEmailReset() {
  try {
    await controller.sendEmailResetCode({
      username: resetUsername.value,
      email: resetEmail.value,
    });
  } catch {
    // Error handled in controller state
  }
}

async function onConfirmEmailReset() {
  try {
    await controller.confirmEmailReset({
      username: resetUsername.value,
      email: resetEmail.value,
      code: resetEmailCode.value,
      newPassword: resetEmailNewPassword.value,
    });
  } catch {
    // Error handled in controller state
  }
}

function qrStatusLabel(status: IdpLoginState['qr']['status']): string {
  switch (status) {
    case 'creating':
      return dict.value.qrCreating;
    case 'scanned':
      return dict.value.qrScanned;
    case 'approved':
    case 'exchanging':
      return dict.value.qrApproved;
    case 'authenticated':
      return dict.value.qrAuthenticated;
    case 'expired':
      return dict.value.qrExpired;
    case 'rejected':
      return dict.value.qrRejected;
    case 'consumed':
      return dict.value.qrConsumed;
    default:
      return dict.value.qrPending;
  }
}
</script>

<template>
  <div
    class="fyra-idp-root"
    :data-fyra-theme="state.theme"
    :data-layout="layout"
    :style="rootStyle"
  >
    <!-- ADR-011 Same-Origin Guardrail Blocked State (ZERO password inputs rendered!) -->
    <div
      v-if="state.guard.guardBlocked"
      class="fyra-idp-shell"
      data-guard-blocked="true"
    >
      <section class="fyra-idp-card fyra-idp-guard" role="alert">
        <div class="fyra-idp-header">
          <h2 class="fyra-idp-header__title">{{ dict.guardTitle }}</h2>
          <p class="fyra-idp-header__subtitle">{{ dict.guardBody }}</p>
        </div>
        <div class="fyra-idp-guard__meta">{{ guardOriginText }}</div>
        <a
          :href="state.guard.hostedLoginUrl"
          class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
          data-guard-hosted-link="true"
        >
          {{ dict.guardAction }}
        </a>
      </section>
    </div>

    <!-- Allowed First-Party / Same-Origin IdP Login UI -->
    <div
      v-else
      class="fyra-idp-shell"
      :class="{ 'fyra-idp-shell--split': layout === 'split' }"
    >
      <!-- Optional Split Hero Pane -->
      <aside v-if="layout === 'split'" class="fyra-idp-hero">
        <div>
          <div class="fyra-idp-hero__brand">
            <img
              v-if="brandLogo"
              :src="brandLogo"
              :alt="brandName"
              class="fyra-idp-hero__logo"
            />
            <strong style="font-size: 16px;">{{ brandName }}</strong>
          </div>
          <h1 class="fyra-idp-hero__title" style="margin-top: 28px;">{{ heroTitle }}</h1>
          <p class="fyra-idp-hero__tagline">{{ brandTagline }}</p>
          <ul class="fyra-idp-hero__list">
            <li v-for="(item, idx) in heroHighlights" :key="idx">
              <span aria-hidden="true">✓</span>
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>
        <div v-if="brand?.footerText" style="font-size: 12px; opacity: 0.78;">
          {{ brand.footerText }}
        </div>
      </aside>

      <!-- Main Auth Card -->
      <main class="fyra-idp-card">
        <!-- Theme / Palette / Locale Controls -->
        <div v-if="showThemeControls" class="fyra-idp-topbar">
          <div class="fyra-idp-swatches" role="group" :aria-label="dict.paletteAriaLabel">
            <button
              v-for="pal in FYRA_IDP_PALETTES"
              :key="pal.id"
              type="button"
              class="fyra-idp-swatch"
              :class="{ 'fyra-idp-swatch--active': state.paletteId === pal.id }"
              :style="{ backgroundColor: state.theme === 'dark' ? pal.dark : pal.light }"
              :aria-label="state.locale === 'en-US' ? pal.labelEn : pal.labelZh"
              :data-idp-palette="pal.id"
              @click="selectPalette(pal.id)"
            />
          </div>
          <div class="fyra-idp-controls">
            <button
              type="button"
              class="fyra-idp-icon-btn"
              data-idp-theme-toggle="true"
              @click="toggleTheme"
            >
              {{ state.theme === 'dark' ? dict.themeLight : dict.themeDark }}
            </button>
            <button
              type="button"
              class="fyra-idp-icon-btn"
              data-idp-locale-toggle="true"
              @click="toggleLocale"
            >
              {{ state.locale === 'zh-CN' ? 'EN' : '中文' }}
            </button>
          </div>
        </div>

        <!-- OIDC Client Branding Badge -->
        <div
          v-if="state.clientBranding"
          class="fyra-idp-client-badge"
          :style="clientBadgeStyle"
          data-client-branding="true"
        >
          <img
            v-if="state.clientBranding.logoUrl"
            :src="state.clientBranding.logoUrl"
            :alt="state.clientBranding.displayName"
            class="fyra-idp-client-badge__logo"
          />
          <div class="fyra-idp-client-badge__meta">
            <span class="fyra-idp-client-badge__kicker">{{ dict.signingInForClient }}</span>
            <span class="fyra-idp-client-badge__name">{{ state.clientBranding.displayName }}</span>
          </div>
        </div>

        <!-- Global Error / Notice Alerts -->
        <div v-if="state.error" class="fyra-idp-alert fyra-idp-alert--error" role="alert">
          {{ state.error }}
        </div>
        <div v-if="state.notice" class="fyra-idp-alert fyra-idp-alert--success" role="status">
          {{ state.notice }}
        </div>

        <!-- ==================== VIEW 1: LOGIN ==================== -->
        <template v-if="state.activeView === 'login'">
          <header class="fyra-idp-header">
            <h2 class="fyra-idp-header__title">{{ brandName }}</h2>
          </header>

          <!-- Login Method Tabs -->
          <div class="fyra-idp-tabs" role="tablist">
            <button
              v-if="passwordEnabled"
              type="button"
              role="tab"
              class="fyra-idp-tab"
              :class="{ 'fyra-idp-tab--active': state.loginTab === 'password' }"
              :aria-selected="state.loginTab === 'password' ? 'true' : 'false'"
              data-login-tab="password"
              @click="controller.setLoginTab('password')"
            >
              {{ dict.tabPassword }}
            </button>
            <button
              v-if="smsLoginEnabled"
              type="button"
              role="tab"
              class="fyra-idp-tab"
              :class="{ 'fyra-idp-tab--active': state.loginTab === 'sms' }"
              :aria-selected="state.loginTab === 'sms' ? 'true' : 'false'"
              data-login-tab="sms"
              @click="controller.setLoginTab('sms')"
            >
              {{ dict.tabSms }}
            </button>
            <button
              v-if="enableQrLogin"
              type="button"
              role="tab"
              class="fyra-idp-tab"
              :class="{ 'fyra-idp-tab--active': state.loginTab === 'qr' }"
              :aria-selected="state.loginTab === 'qr' ? 'true' : 'false'"
              data-login-tab="qr"
              @click="controller.setLoginTab('qr')"
            >
              {{ dict.tabQr }}
            </button>
          </div>

          <!-- 1A. Password Login Form -->
          <form
            v-if="state.loginTab === 'password' && passwordEnabled"
            class="fyra-idp-form"
            data-form="password-login"
            @submit.prevent="onSubmitPassword"
          >
            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-idp-username">{{ dict.usernameLabel }}</label>
              <input
                id="fyra-idp-username"
                v-model="username"
                type="text"
                class="fyra-idp-input"
                autocomplete="username"
                :placeholder="dict.usernamePlaceholder"
                required
              />
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-idp-password">{{ dict.passwordLabel }}</label>
              <input
                id="fyra-idp-password"
                v-model="password"
                type="password"
                class="fyra-idp-input"
                autocomplete="current-password"
                :placeholder="dict.passwordPlaceholder"
                required
              />
            </div>

            <FyraCaptchaField
              v-if="state.captchas.login.visible"
              :model-value="state.captchas.login.answer"
              :image-data-url="state.captchas.login.safeImageDataUrl"
              :loading="state.captchas.login.loading"
              :error="state.captchas.login.error"
              :length="state.captchas.login.challenge?.length || 4"
              :locale="state.locale"
              input-id="fyra-idp-login-captcha"
              @update:model-value="controller.setCaptchaAnswer('login', $event)"
              @refresh="controller.refreshCaptcha('login')"
            />

            <button
              type="submit"
              class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
              :disabled="state.submitting"
              data-submit="password-login"
            >
              {{ state.submitting ? dict.loggingIn : dict.loginSubmit }}
            </button>

            <div v-if="canResetPassword || canRegister" class="fyra-idp-links-row">
              <button
                v-if="canResetPassword"
                type="button"
                class="fyra-idp-link"
                data-action="open-reset"
                @click="controller.setActiveView('reset')"
              >
                {{ dict.forgotPassword }}
              </button>
              <button
                v-if="canRegister"
                type="button"
                class="fyra-idp-link"
                data-action="open-register"
                @click="controller.setActiveView('register')"
              >
                {{ dict.goRegister }}
              </button>
            </div>
          </form>

          <!-- 1B. Native SMS Login Form -->
          <form
            v-else-if="state.loginTab === 'sms' && smsLoginEnabled"
            class="fyra-idp-form"
            data-form="sms-login"
            @submit.prevent="onSubmitSmsLogin"
          >
            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-idp-phone">{{ dict.phoneLabel }}</label>
              <input
                id="fyra-idp-phone"
                v-model="smsPhone"
                type="tel"
                class="fyra-idp-input"
                autocomplete="tel"
                :placeholder="dict.phonePlaceholder"
                required
              />
            </div>

            <FyraCaptchaField
              v-if="state.captchas.sms_send.visible"
              :model-value="state.captchas.sms_send.answer"
              :image-data-url="state.captchas.sms_send.safeImageDataUrl"
              :loading="state.captchas.sms_send.loading"
              :error="state.captchas.sms_send.error"
              :length="state.captchas.sms_send.challenge?.length || 4"
              :locale="state.locale"
              input-id="fyra-idp-sms-captcha"
              @update:model-value="controller.setCaptchaAnswer('sms_send', $event)"
              @refresh="controller.refreshCaptcha('sms_send')"
            />

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-idp-sms-code">{{ dict.smsCodeLabel }}</label>
              <div class="fyra-idp-inline-group">
                <input
                  id="fyra-idp-sms-code"
                  v-model="smsCode"
                  type="text"
                  class="fyra-idp-input"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  :placeholder="dict.smsCodePlaceholder"
                  required
                />
                <button
                  type="button"
                  class="fyra-idp-btn fyra-idp-btn--secondary"
                  :disabled="!smsPhone.trim() || state.smsLoginCooldown > 0"
                  data-action="send-sms-code"
                  @click="onSendSmsLogin"
                >
                  {{
                    state.smsLoginCooldown > 0
                      ? dict.resendAfter.replace('{s}', String(state.smsLoginCooldown))
                      : dict.sendCode
                  }}
                </button>
              </div>
            </div>

            <div v-if="state.phoneNotRegistered" class="fyra-idp-recovery" data-recovery="phone-not-registered">
              <span>{{ dict.phoneNotRegisteredHint }}</span>
              <div class="fyra-idp-recovery__actions">
                <button
                  v-if="passwordEnabled"
                  type="button"
                  class="fyra-idp-link"
                  data-recovery-action="password"
                  @click="controller.setLoginTab('password')"
                >
                  {{ dict.tryPasswordLogin }}
                </button>
                <button
                  v-if="canRegister"
                  type="button"
                  class="fyra-idp-link"
                  data-recovery-action="register"
                  @click="controller.setActiveView('register')"
                >
                  {{ dict.goRegisterAccount }}
                </button>
              </div>
            </div>

            <button
              type="submit"
              class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
              :disabled="state.submitting"
              data-submit="sms-login"
            >
              {{ state.submitting ? dict.loggingIn : dict.loginSubmit }}
            </button>
          </form>

          <!-- 1C. Mobile QR / 8-Char Pairing Code -->
          <div v-else-if="state.loginTab === 'qr' && enableQrLogin" class="fyra-idp-qr-box" data-panel="qr-login">
            <div class="fyra-idp-qr-stage">
              <div v-if="state.qr.challenge" class="fyra-idp-qr-code" data-qr-user-code="true">
                {{ state.qr.challenge.user_code }}
              </div>
              <button
                type="button"
                class="fyra-idp-link fyra-idp-qr-corner-refresh"
                data-action="refresh-qr"
                @click="controller.startQrSession()"
              >
                {{ dict.qrRefresh }}
              </button>
            </div>
            <span class="fyra-idp-qr-subtitle">{{ dict.qrSubtitle }}</span>
            <div v-if="state.qr.challenge" class="fyra-idp-qr-uri" data-qr-uri="true">
              {{ state.qr.challenge.qr_uri }}
            </div>
            <div v-if="state.qr.confirmCode" style="font-size: 13px; font-weight: 600;">
              {{ dict.qrConfirmCode }}: {{ state.qr.confirmCode }}
            </div>
            <div style="font-size: 12px; color: var(--fyra-text-secondary);" data-qr-status="true">
              {{ state.qr.error || qrStatusLabel(state.qr.status) }}
            </div>
          </div>

          <!-- Enterprise & Social Login Providers -->
          <template v-if="hasExternalProviders">
            <div class="fyra-idp-divider">
              <span>{{ dict.otherMethods }}</span>
            </div>
            <div class="fyra-idp-providers">
              <button
                v-if="wecomEnabled"
                type="button"
                class="fyra-idp-btn fyra-idp-btn--secondary"
                data-provider-btn="wecom"
                @click="controller.launchWeCom()"
              >
                {{ dict.wecomLogin }}
              </button>
              <button
                v-if="feishuEnabled"
                type="button"
                class="fyra-idp-btn fyra-idp-btn--secondary"
                data-provider-btn="feishu"
                @click="controller.launchFeishu()"
              >
                {{ dict.feishuLogin }}
              </button>
              <button
                v-for="method in socialMethods"
                :key="method.id"
                type="button"
                class="fyra-idp-btn fyra-idp-btn--secondary"
                :data-provider-btn="method.id"
                @click="controller.launchLoginMethod(method.id)"
              >
                {{ formatIdpLoginMethodLabel(method, state.locale) }}
              </button>
            </div>
          </template>
        </template>

        <!-- ==================== VIEW 2: REGISTER ==================== -->
        <template v-else-if="state.activeView === 'register'">
          <header class="fyra-idp-header">
            <h2 class="fyra-idp-header__title">{{ dict.registerTitle }}</h2>
          </header>

          <div
            v-if="state.pendingApprovalRequestId"
            class="fyra-idp-alert fyra-idp-alert--warning"
            data-register-pending="true"
            role="status"
          >
            <strong>{{ dict.pendingApprovalTitle }}</strong>
            <div style="margin-top: 4px;">
              {{ dict.pendingApprovalDesc }}{{ state.pendingApprovalRequestId }}
            </div>
          </div>

          <form v-else class="fyra-idp-form" data-form="register" @submit.prevent="onSubmitRegister">
            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reg-email">{{ dict.emailLabel }}</label>
              <input
                id="fyra-reg-email"
                v-model="regEmail"
                type="email"
                class="fyra-idp-input"
                :placeholder="dict.emailPlaceholder"
                required
              />
            </div>

            <FyraCaptchaField
              v-if="state.captchas.register.visible"
              :model-value="state.captchas.register.answer"
              :image-data-url="state.captchas.register.safeImageDataUrl"
              :loading="state.captchas.register.loading"
              :error="state.captchas.register.error"
              :length="state.captchas.register.challenge?.length || 4"
              :locale="state.locale"
              input-id="fyra-idp-reg-captcha"
              @update:model-value="controller.setCaptchaAnswer('register', $event)"
              @refresh="controller.refreshCaptcha('register')"
            />

            <div v-if="authOpts?.registration?.requireEmailVerification !== false" class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reg-code">{{ dict.emailCodeLabel }}</label>
              <div class="fyra-idp-inline-group">
                <input
                  id="fyra-reg-code"
                  v-model="regCode"
                  type="text"
                  class="fyra-idp-input"
                  :placeholder="dict.emailCodePlaceholder"
                  required
                />
                <button
                  type="button"
                  class="fyra-idp-btn fyra-idp-btn--secondary"
                  :disabled="!regEmail.trim() || state.registerCodeCooldown > 0"
                  data-action="send-register-code"
                  @click="onSendRegisterCode"
                >
                  {{
                    state.registerCodeCooldown > 0
                      ? dict.resendAfter.replace('{s}', String(state.registerCodeCooldown))
                      : dict.sendCode
                  }}
                </button>
              </div>
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reg-name">{{ dict.displayNameLabel }}</label>
              <input
                id="fyra-reg-name"
                v-model="regDisplayName"
                type="text"
                class="fyra-idp-input"
                :placeholder="dict.displayNamePlaceholder"
              />
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reg-password">{{ dict.newPasswordLabel }}</label>
              <input
                id="fyra-reg-password"
                v-model="regPassword"
                type="password"
                class="fyra-idp-input"
                autocomplete="new-password"
                :placeholder="dict.newPasswordPlaceholder"
                required
              />
            </div>

            <button
              type="submit"
              class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
              :disabled="state.submitting"
              data-submit="register"
            >
              {{ dict.registerSubmit }}
            </button>
          </form>

          <button
            type="button"
            class="fyra-idp-link"
            data-action="back-to-login"
            @click="controller.setActiveView('login')"
          >
            ← {{ dict.backToLogin }}
          </button>
        </template>

        <!-- ==================== VIEW 3: PASSWORD RESET ==================== -->
        <template v-else-if="state.activeView === 'reset'">
          <header class="fyra-idp-header">
            <h2 class="fyra-idp-header__title">{{ dict.resetTitle }}</h2>
          </header>

          <div v-if="smsResetEnabled && emailResetEnabled" class="fyra-idp-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              class="fyra-idp-tab"
              :class="{ 'fyra-idp-tab--active': state.resetTab === 'sms' }"
              data-reset-tab="sms"
              @click="controller.setResetTab('sms')"
            >
              {{ dict.resetTabSms }}
            </button>
            <button
              type="button"
              role="tab"
              class="fyra-idp-tab"
              :class="{ 'fyra-idp-tab--active': state.resetTab === 'email' }"
              data-reset-tab="email"
              @click="controller.setResetTab('email')"
            >
              {{ dict.resetTabEmail }}
            </button>
          </div>

          <FyraCaptchaField
            v-if="state.captchas.password_reset.visible"
            :model-value="state.captchas.password_reset.answer"
            :image-data-url="state.captchas.password_reset.safeImageDataUrl"
            :loading="state.captchas.password_reset.loading"
            :error="state.captchas.password_reset.error"
            :length="state.captchas.password_reset.challenge?.length || 4"
            :locale="state.locale"
            input-id="fyra-idp-reset-captcha"
            @update:model-value="controller.setCaptchaAnswer('password_reset', $event)"
            @refresh="controller.refreshCaptcha('password_reset')"
          />

          <!-- 3A. SMS Reset Form -->
          <form
            v-if="state.resetTab === 'sms' && smsResetEnabled"
            class="fyra-idp-form"
            data-form="reset-sms"
            @submit.prevent="onConfirmSmsReset"
          >
            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-phone">{{ dict.phoneLabel }}</label>
              <input
                id="fyra-reset-phone"
                v-model="resetPhone"
                type="tel"
                class="fyra-idp-input"
                :placeholder="dict.phonePlaceholder"
                required
              />
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-sms-code">{{ dict.smsCodeLabel }}</label>
              <div class="fyra-idp-inline-group">
                <input
                  id="fyra-reset-sms-code"
                  v-model="resetSmsCode"
                  type="text"
                  class="fyra-idp-input"
                  :placeholder="dict.smsCodePlaceholder"
                  required
                />
                <button
                  type="button"
                  class="fyra-idp-btn fyra-idp-btn--secondary"
                  :disabled="!resetPhone.trim() || state.smsResetCooldown > 0"
                  data-action="send-sms-reset"
                  @click="onSendSmsReset"
                >
                  {{
                    state.smsResetCooldown > 0
                      ? dict.resendAfter.replace('{s}', String(state.smsResetCooldown))
                      : dict.sendCode
                  }}
                </button>
              </div>
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-sms-pw">{{ dict.newPasswordLabel }}</label>
              <input
                id="fyra-reset-sms-pw"
                v-model="resetSmsNewPassword"
                type="password"
                class="fyra-idp-input"
                autocomplete="new-password"
                :placeholder="dict.newPasswordPlaceholder"
                required
              />
            </div>

            <button
              type="submit"
              class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
              :disabled="state.submitting"
              data-submit="reset-sms"
            >
              {{ dict.resetSubmit }}
            </button>
          </form>

          <!-- 3B. Email Reset Form -->
          <form
            v-else-if="emailResetEnabled"
            class="fyra-idp-form"
            data-form="reset-email"
            @submit.prevent="onConfirmEmailReset"
          >
            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-user">{{ dict.resetUsernameLabel }}</label>
              <input
                id="fyra-reset-user"
                v-model="resetUsername"
                type="text"
                class="fyra-idp-input"
                :placeholder="dict.resetUsernamePlaceholder"
                required
              />
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-email">{{ dict.emailLabel }}</label>
              <input
                id="fyra-reset-email"
                v-model="resetEmail"
                type="email"
                class="fyra-idp-input"
                :placeholder="dict.emailPlaceholder"
                required
              />
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-email-code">{{ dict.emailCodeLabel }}</label>
              <div class="fyra-idp-inline-group">
                <input
                  id="fyra-reset-email-code"
                  v-model="resetEmailCode"
                  type="text"
                  class="fyra-idp-input"
                  :placeholder="dict.emailCodePlaceholder"
                  required
                />
                <button
                  type="button"
                  class="fyra-idp-btn fyra-idp-btn--secondary"
                  :disabled="!resetEmail.trim() || !resetUsername.trim() || state.emailResetCooldown > 0"
                  data-action="send-email-reset"
                  @click="onSendEmailReset"
                >
                  {{
                    state.emailResetCooldown > 0
                      ? dict.resendAfter.replace('{s}', String(state.emailResetCooldown))
                      : dict.sendCode
                  }}
                </button>
              </div>
            </div>

            <div class="fyra-idp-field">
              <label class="fyra-idp-label" for="fyra-reset-email-pw">{{ dict.newPasswordLabel }}</label>
              <input
                id="fyra-reset-email-pw"
                v-model="resetEmailNewPassword"
                type="password"
                class="fyra-idp-input"
                autocomplete="new-password"
                :placeholder="dict.newPasswordPlaceholder"
                required
              />
            </div>

            <button
              type="submit"
              class="fyra-idp-btn fyra-idp-btn--primary fyra-idp-btn--block"
              :disabled="state.submitting"
              data-submit="reset-email"
            >
              {{ dict.resetSubmit }}
            </button>
          </form>

          <button
            type="button"
            class="fyra-idp-link"
            data-action="back-to-login"
            @click="controller.setActiveView('login')"
          >
            ← {{ dict.backToLogin }}
          </button>
        </template>
      </main>
    </div>

    <!-- TOTP 2FA Modal -->
    <div
      v-if="state.mfa.open"
      class="fyra-idp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-modal="totp-mfa"
    >
      <form class="fyra-idp-modal" @submit.prevent="onSubmitTotp">
        <h3 class="fyra-idp-modal__title">{{ dict.mfaTitle }}</h3>
        <p class="fyra-idp-modal__desc">{{ dict.mfaSubtitle }}</p>
        <div v-if="state.mfa.error" class="fyra-idp-alert fyra-idp-alert--error" role="alert">
          {{ state.mfa.error }}
        </div>
        <input
          v-model="totpCode"
          type="text"
          class="fyra-idp-input"
          inputmode="numeric"
          autocomplete="one-time-code"
          :placeholder="dict.mfaCodePlaceholder"
          data-input="totp-code"
          required
        />
        <div style="display: flex; gap: 8px; justify-content: flex-end;">
          <button
            type="button"
            class="fyra-idp-btn fyra-idp-btn--secondary"
            @click="controller.closeMfaModal()"
          >
            {{ dict.cancel }}
          </button>
          <button
            type="submit"
            class="fyra-idp-btn fyra-idp-btn--primary"
            :disabled="state.mfa.verifying"
            data-submit="totp-verify"
          >
            {{ dict.mfaSubmit }}
          </button>
        </div>
      </form>
    </div>

    <!-- WeCom Multi-Org Picker Modal -->
    <div
      v-if="state.wecomPicker.open"
      class="fyra-idp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      data-modal="wecom-org-picker"
    >
      <div class="fyra-idp-modal">
        <h3 class="fyra-idp-modal__title">{{ dict.wecomOrgTitle }}</h3>
        <p class="fyra-idp-modal__desc">{{ dict.wecomOrgSubtitle }}</p>
        <div class="fyra-idp-org-list">
          <button
            v-for="org in state.wecomPicker.orgs"
            :key="org.orgId"
            type="button"
            class="fyra-idp-btn fyra-idp-btn--secondary fyra-idp-btn--block"
            :data-wecom-org-id="org.orgId"
            @click="controller.launchWeCom(org.orgId)"
          >
            {{ org.displayName }}
          </button>
        </div>
        <button
          type="button"
          class="fyra-idp-btn fyra-idp-btn--secondary"
          @click="controller.closeWeComPicker()"
        >
          {{ dict.cancel }}
        </button>
      </div>
    </div>
  </div>
</template>
