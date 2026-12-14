<script setup lang="ts">
import { computed } from 'vue';
import {
  IDP_LOGIN_I18N,
  normalizeIdpLocale,
  sanitizeCaptchaImageDataUrl,
  type IdpLoginLocale,
} from '../core.ts';

export interface FyraCaptchaFieldProps {
  modelValue: string;
  imageDataUrl?: string | null;
  loading?: boolean;
  error?: string | null;
  length?: number;
  locale?: IdpLoginLocale;
  disabled?: boolean;
  label?: string;
  placeholder?: string;
  inputId?: string;
}

const props = withDefaults(defineProps<FyraCaptchaFieldProps>(), {
  loading: false,
  disabled: false,
  length: 4,
  locale: 'zh-CN',
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'refresh'): void;
}>();

const resolvedLocale = computed(() => normalizeIdpLocale(props.locale));
const dict = computed(() => IDP_LOGIN_I18N[resolvedLocale.value]);
const safeImageSrc = computed(() => sanitizeCaptchaImageDataUrl(props.imageDataUrl));

function onInput(event: Event) {
  const target = event.target as HTMLInputElement;
  emit('update:modelValue', target.value);
}

function handleRefresh() {
  if (props.loading || props.disabled) return;
  emit('refresh');
}
</script>

<template>
  <div class="fyra-captcha-field" data-fyra-captcha="true">
    <label class="fyra-idp-label" :for="inputId || 'fyra-captcha-input'">
      {{ label || dict.captchaLabel }}
    </label>

    <div class="fyra-captcha-field__row">
      <input
        :id="inputId || 'fyra-captcha-input'"
        type="text"
        class="fyra-idp-input fyra-captcha-field__input"
        autocomplete="off"
        spellcheck="false"
        :maxlength="Math.max(4, length || 6)"
        :value="modelValue"
        :placeholder="placeholder || dict.captchaPlaceholder"
        :disabled="disabled"
        :aria-invalid="error ? 'true' : 'false'"
        @input="onInput"
      />

      <button
        type="button"
        class="fyra-captcha-field__visual"
        :disabled="loading || disabled"
        :aria-label="dict.captchaRefresh"
        :aria-busy="loading ? 'true' : 'false'"
        data-captcha-visual="true"
        @click="handleRefresh"
      >
        <img
          v-if="safeImageSrc && !loading"
          :src="safeImageSrc"
          :alt="dict.captchaLabel"
          class="fyra-captcha-field__img"
        />
        <span v-else-if="loading" style="font-size: 11px; color: var(--fyra-text-muted);">
          {{ dict.captchaLoading }}
        </span>
        <span v-else style="font-size: 11px; color: var(--fyra-status-danger);">
          {{ dict.captchaError }}
        </span>
      </button>
    </div>

    <div class="fyra-captcha-field__meta">
      <span v-if="error" role="alert" style="color: var(--fyra-status-danger);">
        {{ error }}
      </span>
      <span v-else />
      <button
        type="button"
        class="fyra-captcha-field__refresh"
        :disabled="loading || disabled"
        data-captcha-refresh="true"
        @click="handleRefresh"
      >
        {{ dict.captchaRefresh }}
      </button>
    </div>
  </div>
</template>
