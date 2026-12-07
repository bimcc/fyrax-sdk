<template>
  <div
    v-if="isVisible"
    ref="rootRef"
    class="fyra-amp"
    :class="{
      'is-dark': normalizedTheme === 'dark',
      'is-light': normalizedTheme !== 'dark',
      'is-compact': compact,
      'is-open': menuOpen
    }"
    :data-theme="normalizedTheme"
    @keydown.esc.stop="closeMenu"
  >
    <button
      ref="pillBtnRef"
      type="button"
      class="fyra-amp-pill"
      :class="billingModifierClass(activeBillingClass)"
      data-testid="fyra-active-model-pill"
      :data-billing-class="activeBillingClass"
      :data-active-mode="activeMode"
      :aria-expanded="menuOpen ? 'true' : 'false'"
      aria-haspopup="menu"
      :title="pillTooltip"
      :disabled="switching"
      @click.stop="toggleMenu"
    >
      <span
        class="fyra-amp-dot"
        :class="billingModifierClass(activeBillingClass)"
        aria-hidden="true"
      ></span>
      <span class="fyra-amp-label">{{ activeShortLabel }}</span>
      <span
        class="fyra-amp-badge"
        :class="billingModifierClass(activeBillingClass)"
        :data-billing-class="activeBillingClass"
      >
        {{ activeBillingBadgeText }}
      </span>
      <span class="fyra-amp-caret" aria-hidden="true">{{ menuOpen ? '▴' : '▾' }}</span>
    </button>

    <div
      v-if="menuOpen"
      class="fyra-amp-popover"
      :class="{
        'is-dark': normalizedTheme === 'dark',
        'is-compact': compact
      }"
      :style="popoverStyle"
      data-testid="fyra-model-quick-menu"
      role="menu"
      aria-label="快捷切换当前 AI 模型"
      @click.stop
    >
      <div class="fyra-amp-popover-head">
        <span class="fyra-amp-popover-title">切换当前 AI 模型</span>
        <span v-if="switching" class="fyra-amp-popover-status">切换中…</span>
      </div>

      <div v-if="switchError" class="fyra-amp-error" role="alert" data-testid="quick-model-error">
        {{ switchError }}
      </div>

      <div class="fyra-amp-popover-body">
        <!-- Tier 1: Fyraxbase 平台托管（platform_billable） -->
        <div
          v-if="platformModels.length > 0"
          class="fyra-amp-group"
          data-testid="quick-model-group-platform"
        >
          <div class="fyra-amp-group-head">
            <span class="fyra-amp-group-title">Fyraxbase 平台托管</span>
            <span class="fyra-amp-group-tag is-platform">平台</span>
          </div>
          <button
            v-for="item in platformModels"
            :key="`platform:${item.id || item.model}`"
            type="button"
            role="menuitem"
            class="fyra-amp-option"
            :class="{
              'is-active': isPlatformOptionActive(item),
              'is-disabled': item.available === false
            }"
            data-testid="quick-model-option"
            data-model-mode="platform"
            :data-billing-class="item.billing_class || 'platform_billable'"
            :data-model-id="item.id || item.model"
            :data-model-name="item.model"
            :disabled="switching || item.available === false"
            @click="handleSelectOption('platform', item)"
          >
            <span class="fyra-amp-dot is-platform" aria-hidden="true"></span>
            <span class="fyra-amp-option-main">
              <span class="fyra-amp-option-name">{{ item.display_name || item.model }}</span>
              <span v-if="item.model && item.display_name && item.display_name !== item.model" class="fyra-amp-option-sub">
                {{ item.model }}
              </span>
            </span>
            <span v-if="isPlatformOptionActive(item)" class="fyra-amp-check" aria-hidden="true">✓</span>
          </button>
        </div>

        <!-- Tier 2: 租户自带渠道（byoc_tenant） -->
        <div
          v-if="tenantModels.length > 0"
          class="fyra-amp-group"
          data-testid="quick-model-group-tenant"
        >
          <div class="fyra-amp-group-head">
            <span class="fyra-amp-group-title">租户自带渠道</span>
            <span class="fyra-amp-group-tag is-tenant">租户 BYOC</span>
          </div>
          <button
            v-for="item in tenantModels"
            :key="`tenant:${item.id}`"
            type="button"
            role="menuitem"
            class="fyra-amp-option"
            :class="{
              'is-active': isTenantOptionActive(item),
              'is-disabled': isTenantOptionDisabled(item)
            }"
            data-testid="quick-model-option"
            data-model-mode="tenant"
            :data-billing-class="item.billing_class || 'byoc_tenant'"
            :data-provider-id="item.id"
            :data-model-name="item.model"
            :disabled="switching || isTenantOptionDisabled(item)"
            @click="handleSelectOption('tenant', item)"
          >
            <span class="fyra-amp-dot is-tenant" aria-hidden="true"></span>
            <span class="fyra-amp-option-main">
              <span class="fyra-amp-option-name">{{ item.display_name || item.model }}</span>
              <span class="fyra-amp-option-sub">
                {{ item.model }}<template v-if="item.provider_name && item.provider_name !== item.display_name"> · {{ item.provider_name }}</template>
              </span>
            </span>
            <span v-if="isTenantOptionActive(item)" class="fyra-amp-check" aria-hidden="true">✓</span>
          </button>
        </div>

        <!-- Tier 3: 我的个人模型（personal_byok） -->
        <div
          v-if="isPersonalByokAllowed && personalProviders.length > 0"
          class="fyra-amp-group"
          data-testid="quick-model-group-personal"
        >
          <div class="fyra-amp-group-head">
            <span class="fyra-amp-group-title">我的个人模型</span>
            <span class="fyra-amp-group-tag is-personal">个人 BYOK</span>
          </div>
          <button
            v-for="provider in personalProviders"
            :key="`personal:${provider.id}`"
            type="button"
            role="menuitem"
            class="fyra-amp-option"
            :class="{
              'is-active': isPersonalOptionActive(provider),
              'is-disabled': provider.enabled === false
            }"
            data-testid="quick-model-option"
            data-model-mode="personal"
            :data-billing-class="provider.billing_class || 'personal_byok'"
            :data-provider-id="provider.id"
            :data-model-name="provider.model"
            :disabled="switching || provider.enabled === false"
            @click="handleSelectOption('personal', provider)"
          >
            <span class="fyra-amp-dot is-personal" aria-hidden="true"></span>
            <span class="fyra-amp-option-main">
              <span class="fyra-amp-option-name">{{ provider.display_name || provider.model }}</span>
              <span v-if="provider.model" class="fyra-amp-option-sub">{{ provider.model }}</span>
            </span>
            <span v-if="isPersonalOptionActive(provider)" class="fyra-amp-check" aria-hidden="true">✓</span>
          </button>
        </div>

        <!-- Policy lock notice when personal BYOK is disabled by tenant governance -->
        <div
          v-if="!isPersonalByokAllowed"
          class="fyra-amp-lock-note"
          role="status"
          data-testid="quick-model-policy-lock"
        >
          <span class="fyra-amp-lock-icon" aria-hidden="true">🔒</span>
          <span>企业策略已锁定仅使用企业供给</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const SELECTION_SYNC_EVENT = 'fyra:ai-model-selection-changed';
const SECRET_SCRUB_PATTERNS = [
  /\b(?:sk|pk|rk|ak|tk)-(?:(?:live|test|proj|ant)[-_][A-Za-z0-9_-]{6,}|[A-Za-z0-9_-]{12,})\b/gi,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{6,}\b/gi,
  /\bAKIA[0-9A-Z]{16}\b/g
];

const props = defineProps({
  apiBaseUrl: { type: String, default: '/api/v1/ai-models' },
  theme: { type: String, default: 'light' },
  compact: { type: Boolean, default: false },
  fetchImpl: { type: Function, default: null },
  autoLoad: { type: Boolean, default: null }
});

const emit = defineEmits(['selection-change']);

const rootRef = ref(null);
const pillBtnRef = ref(null);

const loading = ref(false);
const hydrated = ref(false);
const menuOpen = ref(false);
const switching = ref(false);
const switchError = ref('');
const popoverStyle = ref({});

const platformModels = ref([]);
const tenantModels = ref([]);
const personalProviders = ref([]);
const policy = ref({
  supply_policy_mode: 'platform_or_tenant',
  allow_personal_byok: true
});
const activeSelection = ref(null);

let loadSeq = 0;
let disposed = false;
let menuListenersAttached = false;

function scrubText(raw, fallback = '') {
  if (raw === null || raw === undefined) return fallback;
  let text = String(raw).trim();
  if (!text) return fallback;
  for (const pattern of SECRET_SCRUB_PATTERNS) {
    text = text.replace(pattern, '[redacted]');
  }
  text = text.replace(/[A-Za-z]:\\[^\s"'`]+/g, '[path-redacted]');
  return text;
}

const normalizedTheme = computed(() =>
  String(props.theme || '').trim().toLowerCase() === 'dark' ? 'dark' : 'light'
);

const normalizedApiBase = computed(() => {
  const raw = String(props.apiBaseUrl || '/api/v1/ai-models').trim().replace(/\/+$/, '');
  return raw || '/api/v1/ai-models';
});

const shouldAutoLoad = computed(() => {
  if (typeof props.autoLoad === 'boolean') return props.autoLoad;
  if (typeof props.fetchImpl === 'function') return true;
  return typeof window !== 'undefined' && typeof window.fetch === 'function';
});

const isPersonalByokAllowed = computed(() => policy.value?.allow_personal_byok !== false);

const isVisible = computed(() => {
  if (!hydrated.value || !activeSelection.value) return false;
  const hasAnyOption =
    platformModels.value.length > 0
    || tenantModels.value.length > 0
    || (isPersonalByokAllowed.value && personalProviders.value.length > 0);
  return hasAnyOption || Boolean(activeSelection.value.model || activeSelection.value.label);
});

const activeMode = computed(() => {
  const raw = String(activeSelection.value?.mode || '').trim().toLowerCase();
  if (raw === 'personal' || raw === 'personal_byok' || raw === 'byok') return 'personal';
  if (raw === 'tenant' || raw === 'byoc_tenant' || raw === 'tenant_byoc' || raw === 'byoc') return 'tenant';
  return 'platform';
});

const activeBillingClass = computed(() => {
  const raw = String(activeSelection.value?.billing_class || '').trim().toLowerCase();
  if (raw === 'platform_billable' || raw === 'byoc_tenant' || raw === 'personal_byok') {
    return raw;
  }
  if (activeMode.value === 'personal') return 'personal_byok';
  if (activeMode.value === 'tenant') return 'byoc_tenant';
  return 'platform_billable';
});

const activeBillingBadgeText = computed(() => {
  if (activeBillingClass.value === 'byoc_tenant') return '租户 BYOC';
  if (activeBillingClass.value === 'personal_byok') return '个人 BYOK';
  return '平台';
});

const activeShortLabel = computed(() => {
  const sel = activeSelection.value || {};
  if (activeMode.value === 'personal') {
    const matched = personalProviders.value.find(
      (p) => String(p.id || '') === String(sel.provider_id || '')
    );
    return scrubText(matched?.display_name || matched?.model || sel.model || sel.label, '个人模型');
  }
  if (activeMode.value === 'tenant') {
    const matched = tenantModels.value.find(
      (t) => String(t.id || '') === String(sel.provider_id || '')
    );
    return scrubText(matched?.display_name || matched?.model || sel.model || sel.label, '租户模型');
  }
  const matchedPlatform = platformModels.value.find(
    (m) =>
      (sel.provider_id && String(m.id || '') === String(sel.provider_id))
      || (sel.model && String(m.model || '') === String(sel.model))
  );
  return scrubText(sel.model || matchedPlatform?.model || matchedPlatform?.display_name || sel.label, 'deepseek-chat');
});

const pillTooltip = computed(() => {
  const sel = activeSelection.value || {};
  const source = scrubText(sel.source_label, activeBillingBadgeText.value);
  const model = scrubText(sel.model || activeShortLabel.value, '');
  return model ? `当前模型：${model}（${source}）· 点击快捷切换` : '点击快捷切换当前 AI 模型';
});

function billingModifierClass(billingClass) {
  const normalized = String(billingClass || '').trim().toLowerCase();
  if (normalized === 'byoc_tenant') return 'is-tenant';
  if (normalized === 'personal_byok') return 'is-personal';
  return 'is-platform';
}

function resolveFetcher() {
  if (typeof props.fetchImpl === 'function') return props.fetchImpl;
  if (typeof globalThis.fetch === 'function') return globalThis.fetch;
  return null;
}

function normalizePlatformModel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const model = scrubText(raw.model || raw.model_id, '');
  const id = scrubText(raw.id || model, '');
  if (!id && !model) return null;
  return {
    id: id || model,
    model: model || id,
    display_name: scrubText(raw.display_name || raw.label || model, id || model),
    provider_name: scrubText(raw.provider_name || raw.provider_label, 'Fyraxbase'),
    available: raw.available !== false && raw.enabled !== false,
    owner_scope: scrubText(raw.owner_scope, 'platform'),
    billing_class: scrubText(raw.billing_class, 'platform_billable')
  };
}

function normalizeTenantModel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = scrubText(raw.id || raw.provider_id || raw.deployment_id, '');
  const model = scrubText(raw.model || raw.model_id || raw.deployment_name, '');
  if (!id && !model) return null;
  return {
    id: id || model,
    model: model || id,
    display_name: scrubText(raw.display_name || raw.label || model, id || model),
    provider_name: scrubText(raw.provider_name || raw.display_name, '租户自带渠道'),
    enabled: raw.enabled !== false,
    available: raw.available !== false && raw.enabled !== false,
    owner_scope: scrubText(raw.owner_scope, 'tenant'),
    billing_class: scrubText(raw.billing_class, 'byoc_tenant')
  };
}

function normalizePersonalProvider(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = scrubText(raw.id || raw.provider_id, '');
  const model = scrubText(raw.model || raw.model_id, '');
  if (!id) return null;
  return {
    id,
    model,
    display_name: scrubText(raw.display_name || raw.label || model, id),
    preset: scrubText(raw.preset, 'custom').toLowerCase(),
    enabled: raw.enabled !== false,
    owner_scope: scrubText(raw.owner_scope, 'user'),
    billing_class: scrubText(raw.billing_class, 'personal_byok')
  };
}

function normalizePolicy(raw) {
  const validModes = new Set(['platform_provided', 'platform_or_tenant', 'tenant']);
  const rawMode = typeof raw?.supply_policy_mode === 'string'
    ? raw.supply_policy_mode.trim().toLowerCase()
    : '';
  return {
    supply_policy_mode: validModes.has(rawMode) ? rawMode : 'platform_or_tenant',
    allow_personal_byok: raw && typeof raw.allow_personal_byok === 'boolean'
      ? raw.allow_personal_byok
      : true
  };
}

function normalizeModeValue(rawMode, rawBilling = '') {
  const m = String(rawMode || '').trim().toLowerCase();
  if (m === 'personal' || m === 'personal_byok' || m === 'byok') return 'personal';
  if (m === 'tenant' || m === 'byoc_tenant' || m === 'tenant_byoc' || m === 'byoc') return 'tenant';
  if (m === 'platform' || m === 'platform_billable') return 'platform';
  const b = String(rawBilling || '').trim().toLowerCase();
  if (b === 'personal_byok') return 'personal';
  if (b === 'byoc_tenant') return 'tenant';
  return 'platform';
}

function normalizeActiveSelection(raw, fallbackPlatforms = [], fallbackTenants = []) {
  if (raw && typeof raw === 'object') {
    const mode = normalizeModeValue(raw.mode, raw.billing_class);
    const defaultBilling = mode === 'personal'
      ? 'personal_byok'
      : (mode === 'tenant' ? 'byoc_tenant' : 'platform_billable');
    const rawBilling = String(raw.billing_class || '').trim().toLowerCase();
    const billingClass = (rawBilling === 'platform_billable' || rawBilling === 'byoc_tenant' || rawBilling === 'personal_byok')
      ? rawBilling
      : defaultBilling;
    const defaultScope = mode === 'personal' ? 'user' : (mode === 'tenant' ? 'tenant' : 'platform');
    const defaultSource = mode === 'personal'
      ? '我的个人模型'
      : (mode === 'tenant' ? '租户自带渠道' : 'Fyraxbase 平台托管');
    return {
      mode,
      provider_id: scrubText(raw.provider_id, ''),
      model: scrubText(raw.model, ''),
      label: scrubText(raw.label, ''),
      source_label: scrubText(raw.source_label, defaultSource),
      billing_class: billingClass,
      owner_scope: scrubText(raw.owner_scope, defaultScope)
    };
  }
  const firstPlatform = fallbackPlatforms[0] || null;
  if (firstPlatform) {
    return {
      mode: 'platform',
      provider_id: firstPlatform.id || '',
      model: firstPlatform.model,
      label: firstPlatform.display_name || firstPlatform.model,
      source_label: 'Fyraxbase 平台托管',
      billing_class: 'platform_billable',
      owner_scope: 'platform'
    };
  }
  const firstTenant = fallbackTenants[0] || null;
  if (firstTenant) {
    return {
      mode: 'tenant',
      provider_id: firstTenant.id,
      model: firstTenant.model,
      label: firstTenant.display_name || firstTenant.model,
      source_label: '租户自带渠道',
      billing_class: 'byoc_tenant',
      owner_scope: 'tenant'
    };
  }
  return null;
}

function isPlatformOptionActive(item) {
  if (!item || activeMode.value !== 'platform') return false;
  const sel = activeSelection.value || {};
  if (sel.provider_id && item.id) {
    return String(sel.provider_id) === String(item.id);
  }
  if (sel.model && item.model) {
    return String(sel.model) === String(item.model);
  }
  return platformModels.value.length === 1;
}

function isTenantOptionActive(item) {
  if (!item || activeMode.value !== 'tenant') return false;
  const sel = activeSelection.value || {};
  if (sel.provider_id && item.id) {
    return String(sel.provider_id) === String(item.id);
  }
  return Boolean(sel.model && item.model && String(sel.model) === String(item.model));
}

function isTenantOptionDisabled(item) {
  if (!item) return true;
  if (item.available === false || item.enabled === false) return true;
  return policy.value?.supply_policy_mode === 'platform_provided';
}

function isPersonalOptionActive(provider) {
  if (!provider || activeMode.value !== 'personal') return false;
  return String(activeSelection.value?.provider_id || '') === String(provider.id || '');
}

function computePopoverPosition() {
  if (
    typeof window === 'undefined'
    || !pillBtnRef.value
    || typeof pillBtnRef.value.getBoundingClientRect !== 'function'
  ) {
    popoverStyle.value = {};
    return;
  }
  try {
    const rect = pillBtnRef.value.getBoundingClientRect();
    const vw = Number(window.innerWidth) || 1280;
    const vh = Number(window.innerHeight) || 720;
    const width = Math.min(props.compact ? 268 : 296, Math.max(220, vw - 16));
    const left = Math.max(8, Math.min(rect.right - width, vw - width - 8));
    const maxHeight = Math.max(160, Math.min(340, vh - rect.bottom - 16));
    const top = Math.min(rect.bottom + 6, Math.max(8, vh - 180));
    popoverStyle.value = {
      position: 'fixed',
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      right: 'auto',
      width: `${Math.round(width)}px`,
      maxHeight: `${Math.round(maxHeight)}px`
    };
  } catch {
    popoverStyle.value = {};
  }
}

function handleOutsidePointerDown(event) {
  if (!menuOpen.value) return;
  const root = rootRef.value;
  if (root && typeof root.contains === 'function' && event?.target && root.contains(event.target)) {
    return;
  }
  closeMenu();
}

function handleDocumentKeyDown(event) {
  if (!menuOpen.value) return;
  if (event?.key === 'Escape') {
    closeMenu();
    if (pillBtnRef.value && typeof pillBtnRef.value.focus === 'function') {
      try {
        pillBtnRef.value.focus();
      } catch {
        // ignore focus error
      }
    }
  }
}

function attachMenuListeners() {
  if (menuListenersAttached) return;
  menuListenersAttached = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', computePopoverPosition);
    window.addEventListener('scroll', computePopoverPosition, true);
  }
}

function detachMenuListeners() {
  if (!menuListenersAttached) return;
  menuListenersAttached = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('mousedown', handleOutsidePointerDown);
    document.removeEventListener('keydown', handleDocumentKeyDown);
  }
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('resize', computePopoverPosition);
    window.removeEventListener('scroll', computePopoverPosition, true);
  }
}

function openMenu() {
  if (!isVisible.value || switching.value) return;
  switchError.value = '';
  menuOpen.value = true;
  computePopoverPosition();
  attachMenuListeners();
}

function closeMenu() {
  menuOpen.value = false;
  switchError.value = '';
  detachMenuListeners();
}

function toggleMenu() {
  if (menuOpen.value) {
    closeMenu();
  } else {
    openMenu();
  }
}

function broadcastSelectionChange(nextSel) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    const detail = { ...nextSel };
    if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(SELECTION_SYNC_EVENT, { detail }));
    } else if (typeof Event === 'function') {
      const evt = new Event(SELECTION_SYNC_EVENT);
      evt.detail = detail;
      window.dispatchEvent(evt);
    }
  } catch {
    // Graceful no-op in non-browser contexts
  }
}

function handleExternalSelectionChanged(event) {
  const incoming = event?.detail;
  if (!incoming || typeof incoming !== 'object') return;
  const normalized = normalizeActiveSelection(incoming, platformModels.value, tenantModels.value);
  if (!normalized) return;
  const cur = activeSelection.value;
  if (
    cur
    && cur.mode === normalized.mode
    && cur.provider_id === normalized.provider_id
    && cur.model === normalized.model
    && cur.billing_class === normalized.billing_class
    && cur.label === normalized.label
  ) {
    return;
  }
  activeSelection.value = normalized;
  if (!hydrated.value) {
    hydrated.value = true;
  }
}

async function loadUnifiedModels() {
  const fetcher = resolveFetcher();
  if (typeof fetcher !== 'function') {
    hydrated.value = false;
    activeSelection.value = null;
    return null;
  }

  const seq = ++loadSeq;
  loading.value = true;

  try {
    const response = await fetcher(`${normalizedApiBase.value}/unified`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json'
      }
    });

    if (disposed || seq !== loadSeq) return null;

    if (!response || !response.ok) {
      hydrated.value = false;
      activeSelection.value = null;
      closeMenu();
      return null;
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      hydrated.value = false;
      activeSelection.value = null;
      return null;
    }

    if (disposed || seq !== loadSeq) return null;

    if (!payload || typeof payload !== 'object' || payload.ok === false) {
      hydrated.value = false;
      activeSelection.value = null;
      return null;
    }

    const rawTenantList = Array.isArray(payload.tenant_models)
      ? payload.tenant_models
      : Array.isArray(payload.tenant_deployments)
        ? payload.tenant_deployments
        : Array.isArray(payload.tenant_byoc)
          ? payload.tenant_byoc
          : [];

    const nextPlatforms = Array.isArray(payload.platform_models)
      ? payload.platform_models.map(normalizePlatformModel).filter(Boolean)
      : [];
    const nextTenants = rawTenantList.map(normalizeTenantModel).filter(Boolean);
    const nextPersonals = Array.isArray(payload.personal_providers)
      ? payload.personal_providers.map(normalizePersonalProvider).filter(Boolean)
      : [];
    const nextPolicy = normalizePolicy(payload.policy);
    const nextSelection = normalizeActiveSelection(
      payload.active_selection,
      nextPlatforms,
      nextTenants
    );

    const hasAnyData =
      nextPlatforms.length > 0
      || nextTenants.length > 0
      || nextPersonals.length > 0
      || Boolean(nextSelection);

    if (!hasAnyData) {
      platformModels.value = [];
      tenantModels.value = [];
      personalProviders.value = [];
      policy.value = nextPolicy;
      activeSelection.value = null;
      hydrated.value = false;
      return null;
    }

    platformModels.value = nextPlatforms;
    tenantModels.value = nextTenants;
    personalProviders.value = nextPersonals;
    policy.value = nextPolicy;
    activeSelection.value = nextSelection;
    hydrated.value = true;
    return payload;
  } catch {
    if (!disposed && seq === loadSeq) {
      hydrated.value = false;
      activeSelection.value = null;
      closeMenu();
    }
    return null;
  } finally {
    if (!disposed && seq === loadSeq) {
      loading.value = false;
    }
  }
}

async function handleSelectOption(mode, item) {
  if (!item || switching.value) return null;

  if (mode === 'platform' && isPlatformOptionActive(item)) {
    closeMenu();
    return activeSelection.value;
  }
  if (mode === 'tenant') {
    if (isTenantOptionDisabled(item)) return null;
    if (isTenantOptionActive(item)) {
      closeMenu();
      return activeSelection.value;
    }
  }
  if (mode === 'personal') {
    if (!isPersonalByokAllowed.value || item.enabled === false) return null;
    if (isPersonalOptionActive(item)) {
      closeMenu();
      return activeSelection.value;
    }
  }

  const fetcher = resolveFetcher();
  if (typeof fetcher !== 'function') return null;

  const requestBody = mode === 'platform'
    ? { mode: 'platform', model: item.model }
    : { mode, provider_id: item.id };

  switching.value = true;
  switchError.value = '';

  try {
    const response = await fetcher(`${normalizedApiBase.value}/selection`, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(requestBody)
    });

    if (disposed) return null;

    if (!response || !response.ok) {
      let msg = '';
      try {
        const errPayload = await response.json();
        msg = scrubText(
          errPayload?.error?.message
          || errPayload?.message
          || (typeof errPayload?.error === 'string' ? errPayload.error : ''),
          ''
        );
      } catch {
        msg = '';
      }
      switchError.value = msg || '切换模型失败，请稍后重试';
      return null;
    }

    const payload = await response.json().catch(() => null);
    if (disposed) return null;

    const fallbackSel = mode === 'platform'
      ? {
          mode: 'platform',
          provider_id: item.id || '',
          model: item.model,
          label: item.display_name || item.model,
          source_label: 'Fyraxbase 平台托管',
          billing_class: 'platform_billable',
          owner_scope: 'platform'
        }
      : mode === 'tenant'
        ? {
            mode: 'tenant',
            provider_id: item.id,
            model: item.model,
            label: item.display_name || item.model,
            source_label: `租户自带渠道（${item.provider_name || item.display_name || item.model}）`,
            billing_class: 'byoc_tenant',
            owner_scope: 'tenant'
          }
        : {
            mode: 'personal',
            provider_id: item.id,
            model: item.model,
            label: item.display_name || item.model,
            source_label: '我的个人模型',
            billing_class: 'personal_byok',
            owner_scope: 'user'
          };

    const nextSel = normalizeActiveSelection(
      payload?.active_selection || fallbackSel,
      platformModels.value,
      tenantModels.value
    );
    if (nextSel) {
      activeSelection.value = nextSel;
      closeMenu();
      emit('selection-change', nextSel);
      broadcastSelectionChange(nextSel);
    }
    return nextSel;
  } catch {
    if (!disposed) {
      switchError.value = '网络异常，切换模型失败';
    }
    return null;
  } finally {
    if (!disposed) {
      switching.value = false;
    }
  }
}

watch(
  () => props.apiBaseUrl,
  () => {
    if (shouldAutoLoad.value) {
      void loadUnifiedModels();
    }
  }
);

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener(SELECTION_SYNC_EVENT, handleExternalSelectionChanged);
  }
  if (shouldAutoLoad.value) {
    void loadUnifiedModels();
  }
});

onBeforeUnmount(() => {
  disposed = true;
  detachMenuListeners();
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener(SELECTION_SYNC_EVENT, handleExternalSelectionChanged);
  }
});

defineExpose({
  loading,
  hydrated,
  isVisible,
  menuOpen,
  switching,
  switchError,
  platformModels,
  tenantModels,
  personalProviders,
  policy,
  isPersonalByokAllowed,
  activeSelection,
  activeMode,
  activeBillingClass,
  loadUnifiedModels,
  openMenu,
  closeMenu,
  toggleMenu,
  selectOption: handleSelectOption
});
</script>

<style scoped>
.fyra-amp {
  --amp-pill-bg: #ffffff;
  --amp-pill-hover-bg: #f8fafc;
  --amp-pill-border: #cbd5e1;
  --amp-popover-bg: #ffffff;
  --amp-popover-border: #cbd5e1;
  --amp-divider: #e2e8f0;
  --amp-text: #0f172a;
  --amp-text-secondary: #475569;
  --amp-text-muted: #64748b;
  --amp-item-hover-bg: #f1f5f9;
  --amp-item-active-bg: #eff6ff;
  --amp-platform: #2563eb;
  --amp-platform-soft: #eff6ff;
  --amp-platform-border: #bfdbfe;
  --amp-tenant: #0f766e;
  --amp-tenant-soft: #f0fdfa;
  --amp-tenant-border: #99f6e4;
  --amp-personal: #6d28d9;
  --amp-personal-soft: #f5f3ff;
  --amp-personal-border: #ddd6fe;
  --amp-lock-bg: #fffbeb;
  --amp-lock-border: #fde68a;
  --amp-lock-text: #92400e;
  --amp-error-bg: #fef2f2;
  --amp-error-border: #fecaca;
  --amp-error-text: #b91c1c;
  --amp-shadow: 0 12px 32px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);

  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  max-width: 260px;
}

.fyra-amp.is-compact {
  max-width: 196px;
}

.fyra-amp.is-dark,
.fyra-amp[data-theme='dark'] {
  --amp-pill-bg: #1e293b;
  --amp-pill-hover-bg: #273549;
  --amp-pill-border: #3b4b63;
  --amp-popover-bg: #161e2e;
  --amp-popover-border: #334155;
  --amp-divider: #263244;
  --amp-text: #f1f5f9;
  --amp-text-secondary: #cbd5e1;
  --amp-text-muted: #94a3b8;
  --amp-item-hover-bg: #222f43;
  --amp-item-active-bg: #1d3254;
  --amp-platform: #60a5fa;
  --amp-platform-soft: #172554;
  --amp-platform-border: #1e40af;
  --amp-tenant: #2dd4bf;
  --amp-tenant-soft: #134e4a;
  --amp-tenant-border: #115e59;
  --amp-personal: #c4b5fd;
  --amp-personal-soft: #2e1065;
  --amp-personal-border: #5b21b6;
  --amp-lock-bg: #2d2310;
  --amp-lock-border: #78350f;
  --amp-lock-text: #fcd34d;
  --amp-error-bg: #3b141a;
  --amp-error-border: #991b1b;
  --amp-error-text: #fca5a5;
  --amp-shadow: 0 16px 38px rgba(0, 0, 0, 0.62), 0 4px 10px rgba(0, 0, 0, 0.4);
}

.fyra-amp-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 260px;
  min-width: 0;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--amp-pill-border);
  background: var(--amp-pill-bg);
  color: var(--amp-text);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;
}

.fyra-amp.is-compact .fyra-amp-pill {
  max-width: 196px;
  padding: 2px 7px;
  gap: 4px;
  font-size: 11px;
}

.fyra-amp-pill:hover:not(:disabled) {
  background: var(--amp-pill-hover-bg);
  border-color: var(--amp-platform);
}

.fyra-amp-pill.is-tenant:hover:not(:disabled) {
  border-color: var(--amp-tenant);
}

.fyra-amp-pill.is-personal:hover:not(:disabled) {
  border-color: var(--amp-personal);
}

.fyra-amp.is-open .fyra-amp-pill {
  border-color: var(--amp-platform);
  box-shadow: 0 0 0 2px var(--amp-platform-soft);
}

.fyra-amp-pill:disabled {
  opacity: 0.62;
  cursor: not-allowed;
}

.fyra-amp-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--amp-platform);
}

.fyra-amp-dot.is-platform {
  background: var(--amp-platform);
}

.fyra-amp-dot.is-tenant {
  background: var(--amp-tenant);
}

.fyra-amp-dot.is-personal {
  background: var(--amp-personal);
}

.fyra-amp-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 0 1 auto;
  color: var(--amp-text);
}

.fyra-amp-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.25;
  flex-shrink: 0;
  border: 1px solid transparent;
}

.fyra-amp-badge.is-platform {
  background: var(--amp-platform-soft);
  color: var(--amp-platform);
  border-color: var(--amp-platform-border);
}

.fyra-amp-badge.is-tenant {
  background: var(--amp-tenant-soft);
  color: var(--amp-tenant);
  border-color: var(--amp-tenant-border);
}

.fyra-amp-badge.is-personal {
  background: var(--amp-personal-soft);
  color: var(--amp-personal);
  border-color: var(--amp-personal-border);
}

.fyra-amp-caret {
  font-size: 9px;
  color: var(--amp-text-muted);
  flex-shrink: 0;
  line-height: 1;
}

/* Solid opaque DSH-style floating popover */
.fyra-amp-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 80;
  width: 288px;
  max-height: 340px;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--amp-popover-border);
  background: var(--amp-popover-bg);
  color: var(--amp-text);
  box-shadow: var(--amp-shadow);
  overflow: hidden;
  text-align: left;
  white-space: normal;
}

.fyra-amp-popover.is-compact {
  width: 264px;
}

.fyra-amp-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  border-bottom: 1px solid var(--amp-divider);
  background: var(--amp-popover-bg);
  flex-shrink: 0;
}

.fyra-amp-popover-title {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--amp-text);
}

.fyra-amp-popover-status {
  font-size: 11px;
  font-weight: 600;
  color: var(--amp-platform);
}

.fyra-amp-error {
  margin: 6px 8px 0;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--amp-error-border);
  background: var(--amp-error-bg);
  color: var(--amp-error-text);
  font-size: 11px;
  line-height: 1.4;
}

.fyra-amp-popover-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--amp-popover-bg);
}

.fyra-amp-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fyra-amp-group + .fyra-amp-group {
  padding-top: 6px;
  border-top: 1px solid var(--amp-divider);
}

.fyra-amp-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 6px 3px;
}

.fyra-amp-group-title {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--amp-text-muted);
}

.fyra-amp-group-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 4px;
  line-height: 1.45;
}

.fyra-amp-group-tag.is-platform {
  background: var(--amp-platform-soft);
  color: var(--amp-platform);
}

.fyra-amp-group-tag.is-tenant {
  background: var(--amp-tenant-soft);
  color: var(--amp-tenant);
}

.fyra-amp-group-tag.is-personal {
  background: var(--amp-personal-soft);
  color: var(--amp-personal);
}

.fyra-amp-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: var(--amp-popover-bg);
  color: var(--amp-text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}

.fyra-amp-option:hover:not(:disabled) {
  background: var(--amp-item-hover-bg);
}

.fyra-amp-option.is-active {
  background: var(--amp-item-active-bg);
  border-color: var(--amp-platform-border);
}

.fyra-amp-option.is-disabled,
.fyra-amp-option:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.fyra-amp-option-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1 1 auto;
}

.fyra-amp-option-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--amp-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-amp-option-sub {
  font-size: 10.5px;
  color: var(--amp-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-amp-check {
  font-size: 12px;
  font-weight: 700;
  color: var(--amp-platform);
  flex-shrink: 0;
}

.fyra-amp-lock-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid var(--amp-lock-border);
  background: var(--amp-lock-bg);
  color: var(--amp-lock-text);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
}

.fyra-amp-lock-icon {
  flex-shrink: 0;
  font-size: 11px;
}
</style>
