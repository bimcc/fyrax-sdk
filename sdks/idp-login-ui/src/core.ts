import {
  createFyraxbaseClient,
  FyraxbaseApiError,
  generatePkceS256Pair,
  type AuthClientBranding,
  type AuthOptionsResponse,
  type AuthProviderHint,
  type AuthUser,
  type CaptchaChallengeResponse,
  type CaptchaScene,
  type FetchLike,
  type FyraxbaseClient,
  type LoginResponse,
  type PublicEnterpriseProviderOption,
  type PublicEnterpriseWeComOrgOption,
  type QrChallengeCreateResponse,
  type QrChallengeStatus,
  type RegisterAccountResponse,
} from '@fyraopen/fyrax-sdk';
import { normalizeOrigin } from '@fyraopen/fyrax-sdk/embed';
import {
  applyFyraPalette,
  DEFAULT_FYRA_PALETTE_ID,
  FYRA_COLOR_PALETTES,
  getFyraPalette,
  type FyraColorPalette,
  type FyraColorPaletteId,
  type FyraThemeMode,
} from '@fyraopen/theme-tokens';

export type IdpLoginLocale = 'zh-CN' | 'en-US';
export type IdpLoginTheme = FyraThemeMode;
export type IdpLoginPaletteId = FyraColorPaletteId;
export type IdpLoginLayout = 'split' | 'card';
export type IdpActiveView = 'login' | 'register' | 'reset';
export type IdpLoginTab = 'password' | 'sms' | 'qr';
export type IdpResetTab = 'sms' | 'email';

export const FYRA_IDP_PALETTES: readonly FyraColorPalette[] = FYRA_COLOR_PALETTES;

export interface IdpBrandConfig {
  name?: string;
  tagline?: string;
  description?: string;
  logoUrl?: string;
  accentColor?: string;
  footerText?: string;
  heroTitle?: string;
  heroHighlights?: string[];
}

export interface SanitizedClientBranding {
  clientId: string;
  displayName: string;
  description?: string;
  appKey?: string;
  logoUrl?: string;
  accentColor?: string;
}

export interface IdpSameOriginGuardInput {
  baseUrl: string;
  currentOrigin?: string;
  allowedIdpOrigins?: string[];
  allowCrossOriginGateway?: boolean;
  hostedAuthorizeUrl?: string;
}

export interface IdpSameOriginGuardResult {
  allowed: boolean;
  guardBlocked: boolean;
  reason:
    | 'same_origin'
    | 'allowed_origin'
    | 'explicit_cross_origin_gateway'
    | 'cross_origin_blocked'
    | 'invalid_base_url';
  currentOrigin: string;
  idpOrigin: string;
  hostedLoginUrl: string;
}

export interface LoginEntryIntentInput {
  search?: string;
  provider?: string;
  loginHint?: string;
  clientId?: string;
  appKey?: string;
  returnTo?: string;
  inviteToken?: string;
}

export interface LoginEntryIntent {
  initialTab: IdpLoginTab;
  providerHint?: AuthProviderHint;
  loginHint?: string;
  clientId?: string;
  appKey?: string;
  returnTo: string;
  inviteToken?: string;
  hasAuthCallbackError?: boolean;
}

export interface WeComAutoLaunchInput {
  userAgent?: string;
  wecom?: PublicEnterpriseProviderOption;
  preferredOrgId?: string;
  baseUrl: string;
  returnTo?: string;
}

export type WeComAutoLaunchAction =
  | { action: 'none' }
  | { action: 'redirect'; url: string; orgId?: string }
  | { action: 'pick_org'; orgs: PublicEnterpriseWeComOrgOption[] }
  | { action: 'button_direct'; url: string; orgId?: string }
  | { action: 'button_picker'; orgs: PublicEnterpriseWeComOrgOption[] };

export interface IdpCaptchaFieldState {
  scene: CaptchaScene;
  visible: boolean;
  loading: boolean;
  challenge: CaptchaChallengeResponse | null;
  safeImageDataUrl: string | null;
  answer: string;
  error: string | null;
}

export interface IdpQrState {
  status: 'idle' | 'creating' | QrChallengeStatus | 'exchanging' | 'authenticated' | 'error';
  challenge: QrChallengeCreateResponse | null;
  confirmCode?: string;
  error: string | null;
}

export interface IdpMfaState {
  open: boolean;
  challengeToken: string;
  methods: string[];
  verifying: boolean;
  error: string | null;
}

export interface IdpWeComPickerState {
  open: boolean;
  orgs: PublicEnterpriseWeComOrgOption[];
}

export interface IdpAuthSuccessPayload {
  method: 'password' | 'sms' | 'qr' | 'totp' | 'register';
  user?: AuthUser;
  response: unknown;
  returnTo: string;
}

export interface IdpLoginState {
  guard: IdpSameOriginGuardResult;
  initializing: boolean;
  optionsLoaded: boolean;
  authOptions: AuthOptionsResponse | null;
  clientBranding: SanitizedClientBranding | null;
  activeView: IdpActiveView;
  loginTab: IdpLoginTab;
  resetTab: IdpResetTab;
  theme: IdpLoginTheme;
  paletteId: IdpLoginPaletteId;
  accentColor: string;
  locale: IdpLoginLocale;
  loginHint: string;
  returnTo: string;
  submitting: boolean;
  error: string | null;
  notice: string | null;
  phoneNotRegistered: boolean;
  pendingApprovalRequestId: string | null;
  smsLoginCooldown: number;
  smsResetCooldown: number;
  emailResetCooldown: number;
  registerCodeCooldown: number;
  captchas: Record<CaptchaScene, IdpCaptchaFieldState>;
  qr: IdpQrState;
  mfa: IdpMfaState;
  wecomPicker: IdpWeComPickerState;
  authenticatedUser: AuthUser | null;
}

export interface IdpLoginControllerOptions {
  baseUrl: string;
  currentOrigin?: string;
  allowedIdpOrigins?: string[];
  allowCrossOriginGateway?: boolean;
  hostedAuthorizeUrl?: string;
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
  initialTheme?: IdpLoginTheme;
  initialPaletteId?: IdpLoginPaletteId;
  initialLocale?: IdpLoginLocale;
  syncDocumentTheme?: boolean;
  credentials?: RequestCredentials;
  fetch?: FetchLike;
  client?: FyraxbaseClient;
  navigate?: (url: string) => void;
  onSuccess?: (payload: IdpAuthSuccessPayload) => void;
  onError?: (error: Error) => void;
}

export const IDP_LOGIN_I18N = {
  'zh-CN': {
    defaultBrandName: 'FyraBase 统一身份平台',
    defaultTagline: '企业级单点登录与多租户安全认证中心',
    defaultHeroTitle: '一次认证，安全畅行全生态工作台',
    defaultHeroHighlights: [
      '统一 OIDC PKCE 与 30s 一次性内嵌免登票据',
      '支持密码、短信、扫码、企业微信/飞书及 TOTP 双因素认证',
      '内置风险自适应图形验证码与同源安全护栏',
    ],
    signingInForClient: '正在授权登录至',
    tabPassword: '账号密码',
    tabSms: '短信验证码',
    tabQr: '扫码登录',
    usernameLabel: '账号 / 邮箱 / 手机号',
    usernamePlaceholder: '请输入账号、邮箱或手机号',
    passwordLabel: '密码',
    passwordPlaceholder: '请输入密码',
    phoneLabel: '手机号',
    phonePlaceholder: '请输入手机号',
    smsCodeLabel: '短信验证码',
    smsCodePlaceholder: '请输入 6 位验证码',
    sendCode: '获取验证码',
    resendAfter: '{s}s 后重发',
    captchaLabel: '图形验证码',
    captchaPlaceholder: '请输入图中字符',
    captchaRefresh: '看不清？换一张',
    captchaLoading: '加载验证码中...',
    captchaError: '验证码加载失败，点击重试',
    loginSubmit: '登录',
    loggingIn: '正在登录...',
    forgotPassword: '忘记密码？',
    goRegister: '注册新账号',
    backToLogin: '返回登录',
    otherMethods: '其他登录方式',
    wecomLogin: '企业微信登录',
    feishuLogin: '飞书登录',
    wechatLogin: '微信登录',
    socialLoginPrefix: '使用',
    phoneNotRegisteredHint: '该手机号尚未绑定或注册账号',
    tryPasswordLogin: '改用账号密码登录',
    goRegisterAccount: '前往注册账号',
    qrTitle: '使用 Fyra 移动端扫码登录',
    qrSubtitle: '或输入下方 8 位配对码完成授权',
    qrConfirmCode: '安全确认码',
    qrPending: '等待扫码...',
    qrScanned: '已扫码，请在移动端确认登录',
    qrApproved: '已授权，正在建立安全会话...',
    qrExpired: '二维码已过期，请刷新',
    qrRejected: '移动端已拒绝本次登录请求',
    qrRefresh: '刷新二维码',
    mfaTitle: '两步验证 (TOTP)',
    mfaSubtitle: '请输入身份验证器 App 中的 6 位动态验证码',
    mfaCodePlaceholder: '请输入 6 位动态码',
    mfaSubmit: '验证并登录',
    cancel: '取消',
    registerTitle: '注册账号',
    emailLabel: '工作邮箱',
    emailPlaceholder: '请输入邮箱地址',
    emailCodeLabel: '邮箱验证码',
    emailCodePlaceholder: '请输入邮箱验证码',
    displayNameLabel: '姓名 / 昵称（可选）',
    displayNamePlaceholder: '请输入显示名称',
    newPasswordLabel: '设置密码',
    newPasswordPlaceholder: '至少 8 位安全密码',
    registerSubmit: '完成注册',
    pendingApprovalTitle: '注册申请已提交审核',
    pendingApprovalDesc: '管理员审核通过后即可使用该账号登录，申请编号：',
    resetTitle: '重置密码',
    resetTabSms: '通过短信重置',
    resetTabEmail: '通过邮箱重置',
    resetUsernameLabel: '用户名',
    resetUsernamePlaceholder: '请输入用户名',
    resetSubmit: '确认重置密码',
    resetSuccess: '密码已重置，请使用新密码登录。',
    wecomOrgTitle: '选择企业微信组织',
    wecomOrgSubtitle: '当前平台配置了多个企业微信组织，请选择要登录的组织：',
    guardTitle: '跨源密码表单已按 ADR-011 护栏拦截',
    guardBody:
      '为防止钓鱼与凭证泄露，第一方密码登录界面默认仅允许在与 FyraBase 控制面同源的页面加载。业务系统请使用 Hosted OIDC PKCE 跳转至统一登录页。',
    guardAction: '前往统一登录页 (OIDC) →',
    guardOriginDetail: '当前页面来源：{current}，IdP 来源：{idp}',
    themeLight: '浅色',
    themeDark: '深色',
  },
  'en-US': {
    defaultBrandName: 'FyraBase Identity',
    defaultTagline: 'Enterprise Single Sign-On & Multi-Tenant Authentication',
    defaultHeroTitle: 'One Identity Across Your Entire Fyra Workspace',
    defaultHeroHighlights: [
      'Unified OIDC PKCE and 30-second one-shot embed-ticket SSO',
      'Password, SMS, Mobile QR, WeCom/Feishu & TOTP 2FA support',
      'Risk-based graphical captcha & ADR-011 same-origin guardrail',
    ],
    signingInForClient: 'Signing in to',
    tabPassword: 'Password',
    tabSms: 'SMS Code',
    tabQr: 'QR Code',
    usernameLabel: 'Username / Email / Phone',
    usernamePlaceholder: 'Enter username, email, or phone',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password',
    phoneLabel: 'Phone Number',
    phonePlaceholder: 'Enter phone number',
    smsCodeLabel: 'SMS Code',
    smsCodePlaceholder: 'Enter 6-digit code',
    sendCode: 'Send Code',
    resendAfter: 'Resend ({s}s)',
    captchaLabel: 'Security Captcha',
    captchaPlaceholder: 'Enter characters shown',
    captchaRefresh: 'Refresh captcha',
    captchaLoading: 'Loading captcha...',
    captchaError: 'Failed to load captcha. Click to retry.',
    loginSubmit: 'Sign In',
    loggingIn: 'Signing in...',
    forgotPassword: 'Forgot password?',
    goRegister: 'Create account',
    backToLogin: 'Back to sign in',
    otherMethods: 'Or continue with',
    wecomLogin: 'Sign in with WeCom',
    feishuLogin: 'Sign in with Feishu',
    wechatLogin: 'Sign in with WeChat',
    socialLoginPrefix: 'Continue with',
    phoneNotRegisteredHint: 'This phone number is not linked to an account yet.',
    tryPasswordLogin: 'Use Password Instead',
    goRegisterAccount: 'Create an Account',
    qrTitle: 'Scan with Fyra Mobile App',
    qrSubtitle: 'Or enter the 8-character pairing code below',
    qrConfirmCode: 'Confirm code',
    qrPending: 'Waiting for scan...',
    qrScanned: 'Scanned — confirm on your mobile device',
    qrApproved: 'Approved — establishing session...',
    qrExpired: 'QR code expired. Click refresh.',
    qrRejected: 'Sign-in request was rejected on mobile.',
    qrRefresh: 'Refresh QR',
    mfaTitle: 'Two-Factor Verification (TOTP)',
    mfaSubtitle: 'Enter the 6-digit code from your authenticator app',
    mfaCodePlaceholder: '6-digit verification code',
    mfaSubmit: 'Verify & Sign In',
    cancel: 'Cancel',
    registerTitle: 'Create Account',
    emailLabel: 'Work Email',
    emailPlaceholder: 'name@company.com',
    emailCodeLabel: 'Email Code',
    emailCodePlaceholder: 'Enter verification code',
    displayNameLabel: 'Display Name (optional)',
    displayNamePlaceholder: 'Your name',
    newPasswordLabel: 'Password',
    newPasswordPlaceholder: 'At least 8 characters',
    registerSubmit: 'Create Account',
    pendingApprovalTitle: 'Registration Pending Approval',
    pendingApprovalDesc: 'An administrator will review your request shortly. Request ID: ',
    resetTitle: 'Reset Password',
    resetTabSms: 'Via SMS',
    resetTabEmail: 'Via Email',
    resetUsernameLabel: 'Username',
    resetUsernamePlaceholder: 'Enter username',
    resetSubmit: 'Reset Password',
    resetSuccess: 'Password updated. Please sign in with your new password.',
    wecomOrgTitle: 'Select WeCom Organization',
    wecomOrgSubtitle: 'Multiple WeCom organizations are configured. Choose one to continue:',
    guardTitle: 'Cross-Origin Password Form Blocked (ADR-011)',
    guardBody:
      'To prevent credential phishing, first-party password login UI is restricted to the IdP origin by default. Third-party apps should redirect users to Hosted OIDC PKCE login.',
    guardAction: 'Continue to Hosted Login (OIDC) →',
    guardOriginDetail: 'Page origin: {current} · IdP origin: {idp}',
    themeLight: 'Light',
    themeDark: 'Dark',
  },
} as const;

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_IMAGE_DATA_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_CAPTCHA_SVG_BASE64_RE = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/;
const OAUTH2_AUTHORIZE_PATH = '/api/v1/oauth2/authorize';

const KNOWN_PROVIDER_HINTS = new Set<AuthProviderHint>([
  'password',
  'sms',
  'qr',
  'wecom',
  'feishu',
  'wechat',
  'dingtalk',
  'google',
  'github',
  'gitlab',
  'microsoft',
  'apple',
  'logto',
]);

export function normalizeIdpLocale(raw?: string | null): IdpLoginLocale {
  if (!raw) return 'zh-CN';
  return raw.trim().toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN';
}

export function sanitizeHexColor(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

function isSafeRelativeAssetUrl(trimmed: string): boolean {
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed, 'https://placeholder.invalid');
    if (parsed.origin !== 'https://placeholder.invalid') return false;
    if (parsed.pathname.startsWith('//')) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeBrandImageUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return undefined;
  if (SAFE_IMAGE_DATA_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    return isSafeRelativeAssetUrl(trimmed) ? trimmed : undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject unsafe schemes
  }
  return undefined;
}

/**
 * Validates captcha graphical data URLs so they can be safely bound strictly to `<img :src>`.
 * Strictly requires base64-encoded SVG (`data:image/svg+xml;base64,...`) per ADR-016.
 * Raw SVG markup is never injected directly into the DOM.
 */
export function sanitizeCaptchaImageDataUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 65536) return null;
  return SAFE_CAPTCHA_SVG_BASE64_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeClientBranding(
  raw?: AuthClientBranding | null,
): SanitizedClientBranding | null {
  if (!raw || typeof raw !== 'object') return null;
  const displayName = String(raw.displayName ?? '').trim();
  const clientId = String(raw.clientId ?? '').trim();
  if (!displayName && !clientId) return null;
  const logoUrl = sanitizeBrandImageUrl(raw.logoUrl);
  const accentColor = sanitizeHexColor(raw.accentColor);
  const description = typeof raw.description === 'string' ? raw.description.trim() : undefined;
  const appKey = typeof raw.appKey === 'string' ? raw.appKey.trim() : undefined;
  return {
    clientId,
    displayName: displayName || clientId,
    ...(description ? { description } : {}),
    ...(appKey ? { appKey } : {}),
    ...(logoUrl ? { logoUrl } : {}),
    ...(accentColor ? { accentColor } : {}),
  };
}

/**
 * ADR-011 Same-Origin Guardrail:
 * Ensures first-party password login UI only renders on the IdP origin (or explicit allowlisted
 * reverse-proxy gateway origins). Cross-origin embeds are blocked by default and shown a
 * Hosted OIDC PKCE redirect panel instead.
 */
export function evaluateIdpSameOriginGuard(
  input: IdpSameOriginGuardInput,
): IdpSameOriginGuardResult {
  const idpOrigin = normalizeOrigin(input.baseUrl || '');
  const rawCurrent =
    input.currentOrigin !== undefined
      ? input.currentOrigin
      : typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
  const currentOrigin = normalizeOrigin(rawCurrent) ?? rawCurrent.trim();

  let hostedLoginUrl = idpOrigin ? `${idpOrigin}/login` : '/login';
  if (input.hostedAuthorizeUrl) {
    try {
      const parsedHosted = new URL(input.hostedAuthorizeUrl);
      if (parsedHosted.protocol === 'https:' || parsedHosted.protocol === 'http:') {
        hostedLoginUrl = parsedHosted.toString();
      }
    } catch {
      // Ignore invalid hostedAuthorizeUrl
    }
  }

  if (!idpOrigin) {
    return {
      allowed: false,
      guardBlocked: true,
      reason: 'invalid_base_url',
      currentOrigin,
      idpOrigin: '',
      hostedLoginUrl,
    };
  }

  if (currentOrigin && currentOrigin === idpOrigin) {
    return {
      allowed: true,
      guardBlocked: false,
      reason: 'same_origin',
      currentOrigin,
      idpOrigin,
      hostedLoginUrl,
    };
  }

  const normalizedAllowed = (input.allowedIdpOrigins ?? [])
    .map((o) => normalizeOrigin(o))
    .filter((o): o is string => Boolean(o));

  if (currentOrigin && normalizedAllowed.includes(currentOrigin)) {
    return {
      allowed: true,
      guardBlocked: false,
      reason: 'allowed_origin',
      currentOrigin,
      idpOrigin,
      hostedLoginUrl,
    };
  }

  if (input.allowCrossOriginGateway === true) {
    return {
      allowed: true,
      guardBlocked: false,
      reason: 'explicit_cross_origin_gateway',
      currentOrigin,
      idpOrigin,
      hostedLoginUrl,
    };
  }

  return {
    allowed: false,
    guardBlocked: true,
    reason: 'cross_origin_blocked',
    currentOrigin,
    idpOrigin,
    hostedLoginUrl,
  };
}

function isSafeEnterpriseReturnToPath(candidate: string | null | undefined): string | null {
  if (typeof candidate !== 'string') return null;
  const val = candidate.trim();
  if (!val) return null;
  if (
    !val.startsWith('/') ||
    val.startsWith('//') ||
    val.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(val)
  ) {
    return null;
  }
  const pathPart = val.split(/[?#]/)[0] || '';
  if (pathPart.split('/').some((seg) => seg === '..')) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(val, 'https://fyrax.bimcc.com');
  } catch {
    return null;
  }
  if (parsed.origin !== 'https://fyrax.bimcc.com') {
    return null;
  }
  const normalizedPath = parsed.pathname;
  if (normalizedPath.startsWith('//')) {
    return null;
  }
  if (normalizedPath === '/login' || normalizedPath.startsWith('/login/')) {
    return null;
  }
  if (normalizedPath.startsWith('/api/')) {
    if (normalizedPath !== OAUTH2_AUTHORIZE_PATH) {
      return null;
    }
    if (val !== OAUTH2_AUTHORIZE_PATH && !val.startsWith(`${OAUTH2_AUTHORIZE_PATH}?`)) {
      return null;
    }
  }
  return val;
}

/**
 * Safely validates a relative `return_to` path for enterprise/social OAuth redirects.
 * Matches `fyrax-web` `isSafeEnterpriseReturnToPath` semantics: explicitly preserves
 * `/api/v1/oauth2/authorize?...` continuation chains while rejecting open redirects,
 * backslashes, `..` traversal, `/login*`, and arbitrary `/api/*` paths.
 */
export function resolveEnterpriseReturnTo(
  rawReturnTo?: string | null,
  fallbackPath = '/',
): string {
  const safeFallback = isSafeEnterpriseReturnToPath(fallbackPath) ?? '/';
  return isSafeEnterpriseReturnToPath(rawReturnTo) ?? safeFallback;
}

export function buildEnterpriseAuthStartUrl(
  baseUrl: string,
  startUrl: string,
  options?: { orgId?: string; returnTo?: string },
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const rawStart = startUrl.trim();
  const baseOrigin = normalizeOrigin(cleanBase);
  if (!baseOrigin) {
    throw new Error('Invalid baseUrl for enterprise auth start URL.');
  }

  const resolved = rawStart.startsWith('http://') || rawStart.startsWith('https://')
    ? new URL(rawStart)
    : new URL(rawStart.startsWith('/') ? rawStart : `/${rawStart}`, `${baseOrigin}/`);

  if (resolved.origin !== baseOrigin) {
    throw new Error('Enterprise auth startUrl must match the IdP baseUrl origin.');
  }

  if (options?.orgId && options.orgId.trim()) {
    resolved.searchParams.set('org_id', options.orgId.trim());
  }
  if (options?.returnTo) {
    const safeReturnTo = resolveEnterpriseReturnTo(options.returnTo, '/');
    resolved.searchParams.set('return_to', safeReturnTo);
  }
  return resolved.toString();
}

export function resolveLoginEntryIntent(input: LoginEntryIntentInput = {}): LoginEntryIntent {
  const searchStr =
    input.search !== undefined
      ? input.search
      : typeof window !== 'undefined' && window.location?.search
        ? window.location.search
        : '';
  const sp = new URLSearchParams(searchStr);

  const rawProvider = (input.provider ?? sp.get('provider') ?? '').trim().toLowerCase();
  const providerHint = KNOWN_PROVIDER_HINTS.has(rawProvider as AuthProviderHint)
    ? (rawProvider as AuthProviderHint)
    : undefined;

  let initialTab: IdpLoginTab = 'password';
  if (providerHint === 'sms') {
    initialTab = 'sms';
  } else if (providerHint === 'qr') {
    initialTab = 'qr';
  }

  const loginHint = (input.loginHint ?? sp.get('login_hint') ?? '').trim() || undefined;
  const clientId = (input.clientId ?? sp.get('client_id') ?? '').trim() || undefined;
  const appKey = (input.appKey ?? sp.get('app_key') ?? '').trim() || undefined;
  const rawReturnTo =
    input.returnTo ?? sp.get('redirect') ?? sp.get('return_to') ?? sp.get('next');
  const returnTo = resolveEnterpriseReturnTo(rawReturnTo, '/');
  const inviteToken = (input.inviteToken ?? sp.get('invite_token') ?? '').trim() || undefined;
  const hasAuthCallbackError = Boolean(
    (sp.get('auth_error') ?? '').trim() ||
      (sp.get('auth_status') ?? '').trim() ||
      (sp.get('error') ?? '').trim(),
  );

  return {
    initialTab,
    ...(providerHint ? { providerHint } : {}),
    ...(loginHint ? { loginHint } : {}),
    ...(clientId ? { clientId } : {}),
    ...(appKey ? { appKey } : {}),
    returnTo,
    ...(inviteToken ? { inviteToken } : {}),
    hasAuthCallbackError,
  };
}

export function resolveWeComAutoLaunchAction(
  input: WeComAutoLaunchInput,
): WeComAutoLaunchAction {
  const wecom = input.wecom;
  if (!wecom || !wecom.enabled || !wecom.allowLogin || !wecom.startUrl) {
    return { action: 'none' };
  }

  const loginOrgs = (wecom.orgs ?? []).filter((o) => o.allowLogin);
  const inWeComApp = /wxwork/i.test(input.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  const safeReturnTo = resolveEnterpriseReturnTo(input.returnTo, '/');

  if (loginOrgs.length === 0) {
    if (wecom.orgCount <= 1) {
      const url = buildEnterpriseAuthStartUrl(input.baseUrl, wecom.startUrl, {
        returnTo: safeReturnTo,
      });
      return inWeComApp ? { action: 'redirect', url } : { action: 'button_direct', url };
    }
    return { action: 'none' };
  }

  if (input.preferredOrgId) {
    const matched = loginOrgs.find((o) => o.orgId === input.preferredOrgId);
    if (matched) {
      const url = buildEnterpriseAuthStartUrl(input.baseUrl, wecom.startUrl, {
        orgId: matched.orgId,
        returnTo: safeReturnTo,
      });
      return inWeComApp
        ? { action: 'redirect', url, orgId: matched.orgId }
        : { action: 'button_direct', url, orgId: matched.orgId };
    }
  }

  if (loginOrgs.length === 1) {
    const org = loginOrgs[0];
    const url = buildEnterpriseAuthStartUrl(input.baseUrl, wecom.startUrl, {
      orgId: org.orgId,
      returnTo: safeReturnTo,
    });
    return inWeComApp
      ? { action: 'redirect', url, orgId: org.orgId }
      : { action: 'button_direct', url, orgId: org.orgId };
  }

  return inWeComApp
    ? { action: 'pick_org', orgs: loginOrgs }
    : { action: 'button_picker', orgs: loginOrgs };
}

export function extractCaptchaRequirement(error: unknown): {
  required: boolean;
  code: string;
  shouldRefresh: boolean;
} {
  if (!error || typeof error !== 'object') {
    return { required: false, code: '', shouldRefresh: false };
  }
  const apiErr = error as Partial<FyraxbaseApiError> & {
    code?: string;
    details?: Record<string, unknown>;
  };
  const code = typeof apiErr.code === 'string' ? apiErr.code : '';
  const details =
    apiErr.details && typeof apiErr.details === 'object'
      ? (apiErr.details as Record<string, unknown>)
      : null;

  if (code === 'captcha_required' || code === 'captcha_invalid' || code === 'captcha_expired') {
    return { required: true, code, shouldRefresh: true };
  }
  if (details && details.captchaRequired === true) {
    return { required: true, code: code || 'captcha_required', shouldRefresh: true };
  }
  return { required: false, code, shouldRefresh: false };
}

function createInitialCaptchaScene(scene: CaptchaScene): IdpCaptchaFieldState {
  return {
    scene,
    visible: false,
    loading: false,
    challenge: null,
    safeImageDataUrl: null,
    answer: '',
    error: null,
  };
}

function isSceneAlwaysRequired(options: AuthOptionsResponse | null, scene: CaptchaScene): boolean {
  const cap = options?.captcha;
  if (!cap || !cap.enabled || cap.policy === 'off') return false;
  let sceneVal: string | boolean | undefined;
  switch (scene) {
    case 'login':
      sceneVal = cap.scenes?.login;
      break;
    case 'sms_send':
      sceneVal = cap.scenes?.smsSend;
      break;
    case 'register':
      sceneVal = cap.scenes?.register;
      break;
    case 'password_reset':
      sceneVal = cap.scenes?.passwordReset;
      break;
    default:
      return false;
  }
  if (typeof sceneVal === 'string') {
    return sceneVal === 'always';
  }
  if (typeof sceneVal === 'boolean') {
    return cap.policy === 'always' && sceneVal;
  }
  return cap.policy === 'always';
}

export interface IdpLoginController {
  getState: () => IdpLoginState;
  subscribe: (listener: (state: IdpLoginState) => void) => () => void;
  init: () => Promise<IdpLoginState>;
  setActiveView: (view: IdpActiveView) => void;
  setLoginTab: (tab: IdpLoginTab) => void;
  setResetTab: (tab: IdpResetTab) => void;
  setTheme: (theme: IdpLoginTheme) => void;
  setPalette: (paletteId: IdpLoginPaletteId) => void;
  setLocale: (locale: IdpLoginLocale) => void;
  setCaptchaAnswer: (scene: CaptchaScene, answer: string) => void;
  loadCaptcha: (scene: CaptchaScene) => Promise<CaptchaChallengeResponse | null>;
  refreshCaptcha: (scene: CaptchaScene) => Promise<CaptchaChallengeResponse | null>;
  submitPasswordLogin: (input: {
    username: string;
    password: string;
    scope?: string;
    captchaAnswer?: string;
  }) => Promise<LoginResponse>;
  sendSmsLoginCode: (phone: string, captchaAnswer?: string) => Promise<void>;
  submitSmsLogin: (input: { phone: string; code: string }) => Promise<LoginResponse>;
  startQrSession: () => Promise<QrChallengeCreateResponse | null>;
  pollQrOnce: () => Promise<void>;
  stopQrSession: () => void;
  verifyTotpCode: (code: string) => Promise<void>;
  closeMfaModal: () => void;
  sendRegisterEmailCode: (email: string, captchaAnswer?: string) => Promise<void>;
  submitRegister: (input: {
    email: string;
    password: string;
    code?: string;
    username?: string;
    displayName?: string;
    captchaAnswer?: string;
  }) => Promise<RegisterAccountResponse>;
  sendSmsResetCode: (input: { phone: string; username?: string; captchaAnswer?: string }) => Promise<void>;
  confirmSmsReset: (input: { phone: string; code: string; newPassword: string; username?: string }) => Promise<void>;
  sendEmailResetCode: (input: { username: string; email: string; captchaAnswer?: string }) => Promise<void>;
  confirmEmailReset: (input: { username: string; email: string; code: string; newPassword: string }) => Promise<void>;
  launchWeCom: (orgId?: string) => WeComAutoLaunchAction;
  closeWeComPicker: () => void;
  launchFeishu: (orgId?: string) => string | null;
  launchLoginMethod: (methodId: string) => string | null;
  destroy: () => void;
}

export function createIdpLoginController(
  options: IdpLoginControllerOptions,
): IdpLoginController {
  const baseUrl = String(options.baseUrl ?? '').trim().replace(/\/+$/, '');
  const guard = evaluateIdpSameOriginGuard({
    baseUrl,
    currentOrigin: options.currentOrigin,
    allowedIdpOrigins: options.allowedIdpOrigins,
    allowCrossOriginGateway: options.allowCrossOriginGateway,
    hostedAuthorizeUrl: options.hostedAuthorizeUrl,
  });

  const intent = resolveLoginEntryIntent({
    search: options.search,
    provider: options.provider,
    loginHint: options.loginHint,
    clientId: options.clientId,
    appKey: options.appKey,
    returnTo: options.returnTo,
    inviteToken: options.inviteToken,
  });

  const client: FyraxbaseClient =
    options.client ??
    createFyraxbaseClient({
      baseUrl: baseUrl || 'https://localhost',
      credentials: options.credentials ?? 'include',
      fetch: options.fetch,
    });

  const syncDocumentTheme = options.syncDocumentTheme !== false;
  const initialTheme: IdpLoginTheme = options.initialTheme === 'dark' ? 'dark' : 'light';
  const initialPalette = getFyraPalette(options.initialPaletteId ?? DEFAULT_FYRA_PALETTE_ID);
  const initialLocale = normalizeIdpLocale(options.initialLocale);

  let state: IdpLoginState = {
    guard,
    initializing: false,
    optionsLoaded: false,
    authOptions: null,
    clientBranding: null,
    activeView: 'login',
    loginTab: intent.initialTab,
    resetTab: 'sms',
    theme: initialTheme,
    paletteId: initialPalette.id,
    accentColor: initialTheme === 'dark' ? initialPalette.dark : initialPalette.light,
    locale: initialLocale,
    loginHint: intent.loginHint ?? '',
    returnTo: intent.returnTo,
    submitting: false,
    error: null,
    notice: null,
    phoneNotRegistered: false,
    pendingApprovalRequestId: null,
    smsLoginCooldown: 0,
    smsResetCooldown: 0,
    emailResetCooldown: 0,
    registerCodeCooldown: 0,
    captchas: {
      login: createInitialCaptchaScene('login'),
      sms_send: createInitialCaptchaScene('sms_send'),
      register: createInitialCaptchaScene('register'),
      password_reset: createInitialCaptchaScene('password_reset'),
    },
    qr: {
      status: 'idle',
      challenge: null,
      error: null,
    },
    mfa: {
      open: false,
      challengeToken: '',
      methods: [],
      verifying: false,
      error: null,
    },
    wecomPicker: {
      open: false,
      orgs: [],
    },
    authenticatedUser: null,
  };

  // Strictly in-memory PKCE verifier for QR login (NEVER persisted to Web Storage!)
  let qrInMemoryCodeVerifier: string | null = null;
  let qrPollTimer: ReturnType<typeof setInterval> | null = null;
  let autoLaunchAttempted = false;
  let destroyed = false;
  const cooldownTimers = new Map<string, ReturnType<typeof setInterval>>();
  const listeners = new Set<(next: IdpLoginState) => void>();

  const emit = () => {
    const snap: IdpLoginState = {
      ...state,
      captchas: {
        login: { ...state.captchas.login },
        sms_send: { ...state.captchas.sms_send },
        register: { ...state.captchas.register },
        password_reset: { ...state.captchas.password_reset },
      },
      qr: { ...state.qr },
      mfa: { ...state.mfa },
      wecomPicker: { ...state.wecomPicker },
    };
    for (const listener of listeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber errors
      }
    }
  };

  const patch = (partial: Partial<IdpLoginState>) => {
    state = { ...state, ...partial };
    emit();
  };

  const patchCaptcha = (scene: CaptchaScene, partial: Partial<IdpCaptchaFieldState>) => {
    state = {
      ...state,
      captchas: {
        ...state.captchas,
        [scene]: {
          ...state.captchas[scene],
          ...partial,
        },
      },
    };
    emit();
  };

  const startCooldown = (
    key: 'smsLoginCooldown' | 'smsResetCooldown' | 'emailResetCooldown' | 'registerCodeCooldown',
    seconds: number,
  ) => {
    const existing = cooldownTimers.get(key);
    if (existing) clearInterval(existing);
    const total = Math.max(1, Math.floor(seconds || 60));
    patch({ [key]: total } as Partial<IdpLoginState>);
    const timer = setInterval(() => {
      if (destroyed) {
        clearInterval(timer);
        return;
      }
      const nextVal = Math.max(0, state[key] - 1);
      patch({ [key]: nextVal } as Partial<IdpLoginState>);
      if (nextVal <= 0) {
        clearInterval(timer);
        cooldownTimers.delete(key);
      }
    }, 1000);
    cooldownTimers.set(key, timer);
  };

  const navigateTo = (url: string) => {
    if (options.navigate) {
      options.navigate(url);
    } else if (typeof window !== 'undefined' && window.location?.assign) {
      window.location.assign(url);
    }
  };

  const applyThemeVisuals = (
    theme: IdpLoginTheme,
    paletteId: IdpLoginPaletteId,
    overrideAccent?: string,
  ) => {
    if (!syncDocumentTheme || typeof document === 'undefined') return;
    applyFyraPalette(paletteId, theme);
    if (overrideAccent && sanitizeHexColor(overrideAccent)) {
      document.documentElement.style.setProperty('--fyra-accent', overrideAccent);
    }
  };

  const loadCaptcha = async (scene: CaptchaScene): Promise<CaptchaChallengeResponse | null> => {
    patchCaptcha(scene, { visible: true, loading: true, error: null });
    try {
      const challenge = await client.iam.createCaptchaChallenge({ scene });
      const safeImageDataUrl = sanitizeCaptchaImageDataUrl(challenge.imageDataUrl);
      if (!safeImageDataUrl) {
        throw new Error('Captcha challenge returned an invalid image data URL.');
      }
      patchCaptcha(scene, {
        visible: true,
        loading: false,
        challenge,
        safeImageDataUrl,
        answer: '',
        error: null,
      });
      return challenge;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patchCaptcha(scene, {
        visible: true,
        loading: false,
        error: message,
      });
      return null;
    }
  };

  const refreshCaptcha = (scene: CaptchaScene) => loadCaptcha(scene);

  const clearCaptcha = (scene: CaptchaScene) => {
    patchCaptcha(scene, {
      visible: false,
      loading: false,
      challenge: null,
      safeImageDataUrl: null,
      answer: '',
      error: null,
    });
  };

  const settleConsumedCaptcha = async (scene: CaptchaScene, keepVisibleIfAlways: boolean) => {
    if (keepVisibleIfAlways && isSceneAlwaysRequired(state.authOptions, scene)) {
      await loadCaptcha(scene);
    } else {
      clearCaptcha(scene);
    }
  };

  const setCaptchaAnswer = (scene: CaptchaScene, answer: string) => {
    patchCaptcha(scene, { answer });
  };

  const stopQrSession = () => {
    if (qrPollTimer) {
      clearInterval(qrPollTimer);
      qrPollTimer = null;
    }
    qrInMemoryCodeVerifier = null;
    patch({
      qr: {
        status: 'idle',
        challenge: null,
        error: null,
      },
    });
  };

  const pollQrOnce = async () => {
    const active = state.qr.challenge;
    if (!active || destroyed) return;
    if (
      state.qr.status === 'exchanging' ||
      state.qr.status === 'authenticated' ||
      state.qr.status === 'expired' ||
      state.qr.status === 'rejected'
    ) {
      return;
    }
    try {
      const st = await client.iam.pollQrChallengeStatus(active.challenge_id);
      if (st.status === 'approved') {
        if (qrPollTimer) {
          clearInterval(qrPollTimer);
          qrPollTimer = null;
        }
        const verifier = qrInMemoryCodeVerifier;
        qrInMemoryCodeVerifier = null;
        if (!verifier) {
          patch({
            qr: { ...state.qr, status: 'error', error: 'Missing in-memory PKCE verifier.' },
          });
          return;
        }
        patch({ qr: { ...state.qr, status: 'exchanging', confirmCode: st.confirm_code } });
        const exchanged = await client.iam.exchangeQrChallenge(active.challenge_id, {
          code_verifier: verifier,
          device_name: options.qrDeviceName || 'Fyra Web IdP',
        });
        patch({
          qr: { ...state.qr, status: 'authenticated' },
          authenticatedUser: exchanged.user ?? null,
          error: null,
        });
        options.onSuccess?.({
          method: 'qr',
          user: exchanged.user,
          response: exchanged,
          returnTo: state.returnTo,
        });
      } else if (st.status === 'expired' || st.status === 'rejected' || st.status === 'consumed') {
        if (qrPollTimer) {
          clearInterval(qrPollTimer);
          qrPollTimer = null;
        }
        qrInMemoryCodeVerifier = null;
        patch({
          qr: {
            ...state.qr,
            status: st.status,
            confirmCode: st.confirm_code,
          },
        });
      } else {
        patch({
          qr: {
            ...state.qr,
            status: st.status,
            confirmCode: st.confirm_code,
          },
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patch({
        qr: { ...state.qr, status: 'error', error: message },
      });
    }
  };

  const startQrSession = async (): Promise<QrChallengeCreateResponse | null> => {
    stopQrSession();
    patch({ qr: { status: 'creating', challenge: null, error: null } });
    try {
      const pkce = await generatePkceS256Pair();
      // Keep codeVerifier strictly in memory
      qrInMemoryCodeVerifier = pkce.codeVerifier;
      const challenge = await client.iam.createQrChallenge({
        client_id: options.qrClientId || intent.clientId || 'fyra-idp-web',
        client_type: 'web',
        device_name: options.qrDeviceName || 'Fyra Web IdP',
        code_challenge: pkce.codeChallenge,
        code_challenge_method: 'S256',
      });
      patch({
        qr: {
          status: 'pending',
          challenge,
          error: null,
        },
      });
      const intervalMs = Math.max(1000, Number(challenge.poll_interval_ms) || 2000);
      qrPollTimer = setInterval(() => {
        void pollQrOnce();
      }, intervalMs);
      return challenge;
    } catch (err) {
      qrInMemoryCodeVerifier = null;
      const message = err instanceof Error ? err.message : String(err);
      patch({ qr: { status: 'error', challenge: null, error: message } });
      return null;
    }
  };

  const handleCaptchaEscalationIfNeeded = async (
    scene: CaptchaScene,
    err: unknown,
  ): Promise<boolean> => {
    const req = extractCaptchaRequirement(err);
    if (!req.required) return false;
    await loadCaptcha(scene);
    return true;
  };

  const submitPasswordLogin = async (input: {
    username: string;
    password: string;
    scope?: string;
    captchaAnswer?: string;
  }): Promise<LoginResponse> => {
    patch({ submitting: true, error: null, notice: null, phoneNotRegistered: false });
    const capState = state.captchas.login;
    const answer = (input.captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const sentCaptcha = Boolean(capState.visible && captchaId);

    try {
      const res = await client.iam.login({
        username: input.username.trim(),
        password: input.password,
        ...(input.scope || options.scope ? { scope: input.scope || options.scope } : {}),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });

      if (res.mfa_required && res.mfa_challenge_token) {
        if (sentCaptcha) {
          await settleConsumedCaptcha('login', true);
        }
        patch({
          submitting: false,
          mfa: {
            open: true,
            challengeToken: res.mfa_challenge_token,
            methods: res.methods ?? ['totp'],
            verifying: false,
            error: null,
          },
        });
        return res;
      }

      if (sentCaptcha) {
        clearCaptcha('login');
      }
      patch({
        submitting: false,
        authenticatedUser: res.user ?? null,
        error: null,
      });
      options.onSuccess?.({
        method: 'password',
        user: res.user,
        response: res,
        returnTo: state.returnTo,
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const escalated = await handleCaptchaEscalationIfNeeded('login', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('login');
      }
      patch({ submitting: false, error: message });
      options.onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    }
  };

  const sendSmsLoginCode = async (phone: string, captchaAnswer?: string): Promise<void> => {
    patch({ error: null, notice: null, phoneNotRegistered: false });
    const capState = state.captchas.sms_send;
    const answer = (captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const sentCaptcha = Boolean(capState.visible && captchaId);
    try {
      const res = await client.iam.sendSmsLoginCode({
        phone: phone.trim(),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });
      startCooldown('smsLoginCooldown', res.cooldownSeconds || 60);
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'sms_send')) {
        await settleConsumedCaptcha('sms_send', true);
      }
    } catch (err) {
      const apiErr = err as Partial<FyraxbaseApiError>;
      const message = err instanceof Error ? err.message : String(err);
      const isUnregistered = apiErr?.code === 'phone_not_registered';
      const escalated = await handleCaptchaEscalationIfNeeded('sms_send', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('sms_send');
      }
      patch({ error: message, phoneNotRegistered: isUnregistered });
      options.onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    }
  };

  const submitSmsLogin = async (input: {
    phone: string;
    code: string;
  }): Promise<LoginResponse> => {
    patch({ submitting: true, error: null, notice: null, phoneNotRegistered: false });
    try {
      const res = await client.iam.loginWithSmsCode({
        phone: input.phone.trim(),
        code: input.code.trim(),
      });
      if (res.mfa_required && res.mfa_challenge_token) {
        patch({
          submitting: false,
          mfa: {
            open: true,
            challengeToken: res.mfa_challenge_token,
            methods: res.methods ?? ['totp'],
            verifying: false,
            error: null,
          },
        });
        return res;
      }
      patch({
        submitting: false,
        authenticatedUser: res.user ?? null,
        error: null,
      });
      options.onSuccess?.({
        method: 'sms',
        user: res.user,
        response: res,
        returnTo: state.returnTo,
      });
      return res;
    } catch (err) {
      const apiErr = err as Partial<FyraxbaseApiError>;
      const message = err instanceof Error ? err.message : String(err);
      patch({
        submitting: false,
        error: message,
        phoneNotRegistered: apiErr?.code === 'phone_not_registered',
      });
      options.onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    }
  };

  const verifyTotpCode = async (code: string): Promise<void> => {
    if (!state.mfa.challengeToken) return;
    patch({ mfa: { ...state.mfa, verifying: true, error: null } });
    try {
      const res = await client.iam.verifyTotp({
        code: code.trim(),
        mfa_challenge_token: state.mfa.challengeToken,
      });
      patch({
        mfa: {
          open: false,
          challengeToken: '',
          methods: [],
          verifying: false,
          error: null,
        },
        authenticatedUser: res.user ?? null,
        error: null,
      });
      options.onSuccess?.({
        method: 'totp',
        user: res.user,
        response: res,
        returnTo: state.returnTo,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patch({ mfa: { ...state.mfa, verifying: false, error: message } });
      options.onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    }
  };

  const closeMfaModal = () => {
    patch({
      mfa: {
        open: false,
        challengeToken: '',
        methods: [],
        verifying: false,
        error: null,
      },
    });
  };

  const sendRegisterEmailCode = async (email: string, captchaAnswer?: string): Promise<void> => {
    patch({ error: null, notice: null });
    const capState = state.captchas.register;
    const answer = (captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const sentCaptcha = Boolean(capState.visible && captchaId);
    try {
      const res = await client.iam.sendRegistrationEmailCode({
        email: email.trim(),
        ...(intent.clientId ? { clientId: intent.clientId } : {}),
        ...(intent.appKey ? { appKey: intent.appKey } : {}),
        ...(intent.inviteToken ? { inviteToken: intent.inviteToken } : {}),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });
      startCooldown('registerCodeCooldown', res.cooldownSeconds || 60);
      // Reset consumed captcha immediately so subsequent submitRegister never resubmits it
      clearCaptcha('register');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const escalated = await handleCaptchaEscalationIfNeeded('register', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('register');
      }
      patch({ error: message });
      throw err;
    }
  };

  const submitRegister = async (input: {
    email: string;
    password: string;
    code?: string;
    username?: string;
    displayName?: string;
    captchaAnswer?: string;
  }): Promise<RegisterAccountResponse> => {
    patch({ submitting: true, error: null, notice: null, pendingApprovalRequestId: null });
    const capState = state.captchas.register;
    const answer = (input.captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const requireEmailVerification =
      state.authOptions?.registration?.requireEmailVerification !== false;
    // When email verification is enabled, the OTP send already consumed its captcha;
    // only attach captcha on /register if email verification is disabled OR a fresh challenge is explicitly loaded & answered.
    const sentCaptcha = Boolean(
      capState.visible &&
        captchaId &&
        (!requireEmailVerification || answer.length > 0),
    );
    try {
      const res = await client.iam.register({
        email: input.email.trim(),
        password: input.password,
        ...(input.code?.trim() ? { code: input.code.trim() } : {}),
        ...(input.username?.trim() ? { username: input.username.trim() } : {}),
        ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : {}),
        ...(intent.clientId ? { clientId: intent.clientId } : {}),
        ...(intent.appKey ? { appKey: intent.appKey } : {}),
        ...(intent.inviteToken ? { inviteToken: intent.inviteToken } : {}),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });
      if (sentCaptcha) {
        clearCaptcha('register');
      }
      if (res.status === 'pending_approval') {
        patch({
          submitting: false,
          pendingApprovalRequestId: res.requestId || 'pending',
          notice: res.message || null,
        });
        return res;
      }
      patch({
        submitting: false,
        authenticatedUser: res.user ?? null,
      });
      options.onSuccess?.({
        method: 'register',
        user: res.user,
        response: res,
        returnTo: state.returnTo,
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const escalated = await handleCaptchaEscalationIfNeeded('register', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('register');
      }
      patch({ submitting: false, error: message });
      throw err;
    }
  };

  const sendSmsResetCode = async (input: {
    phone: string;
    username?: string;
    captchaAnswer?: string;
  }): Promise<void> => {
    patch({ error: null, notice: null });
    const capState = state.captchas.password_reset;
    const answer = (input.captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const sentCaptcha = Boolean(capState.visible && captchaId);
    try {
      const res = await client.iam.sendSmsPasswordResetCode({
        phone: input.phone.trim(),
        ...(input.username?.trim() ? { username: input.username.trim() } : {}),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });
      startCooldown('smsResetCooldown', res.cooldownSeconds || 60);
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'password_reset')) {
        await settleConsumedCaptcha('password_reset', true);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const escalated = await handleCaptchaEscalationIfNeeded('password_reset', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('password_reset');
      }
      patch({ error: message });
      throw err;
    }
  };

  const confirmSmsReset = async (input: {
    phone: string;
    code: string;
    newPassword: string;
    username?: string;
  }): Promise<void> => {
    patch({ submitting: true, error: null, notice: null });
    try {
      await client.iam.confirmSmsPasswordReset({
        phone: input.phone.trim(),
        code: input.code.trim(),
        newPassword: input.newPassword,
        ...(input.username?.trim() ? { username: input.username.trim() } : {}),
      });
      patch({
        submitting: false,
        activeView: 'login',
        loginTab: 'password',
        notice: IDP_LOGIN_I18N[state.locale].resetSuccess,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patch({ submitting: false, error: message });
      throw err;
    }
  };

  const sendEmailResetCode = async (input: {
    username: string;
    email: string;
    captchaAnswer?: string;
  }): Promise<void> => {
    patch({ error: null, notice: null });
    const capState = state.captchas.password_reset;
    const answer = (input.captchaAnswer ?? capState.answer).trim();
    const captchaId = capState.challenge?.captchaId;
    const sentCaptcha = Boolean(capState.visible && captchaId);
    try {
      const res = await client.iam.sendEmailPasswordResetCode({
        username: input.username.trim(),
        email: input.email.trim(),
        ...(options.scope ? { scope: options.scope } : {}),
        ...(sentCaptcha ? { captchaId, captchaAnswer: answer } : {}),
      });
      startCooldown('emailResetCooldown', res.cooldownSeconds || res.retryAfterSeconds || 60);
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'password_reset')) {
        await settleConsumedCaptcha('password_reset', true);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const escalated = await handleCaptchaEscalationIfNeeded('password_reset', err);
      if (!escalated && sentCaptcha) {
        await loadCaptcha('password_reset');
      }
      patch({ error: message });
      throw err;
    }
  };

  const confirmEmailReset = async (input: {
    username: string;
    email: string;
    code: string;
    newPassword: string;
  }): Promise<void> => {
    patch({ submitting: true, error: null, notice: null });
    try {
      await client.iam.confirmEmailPasswordReset({
        username: input.username.trim(),
        email: input.email.trim(),
        code: input.code.trim(),
        newPassword: input.newPassword,
        ...(options.scope ? { scope: options.scope } : {}),
      });
      patch({
        submitting: false,
        activeView: 'login',
        loginTab: 'password',
        notice: IDP_LOGIN_I18N[state.locale].resetSuccess,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patch({ submitting: false, error: message });
      throw err;
    }
  };

  const launchWeCom = (orgId?: string): WeComAutoLaunchAction => {
    const action = resolveWeComAutoLaunchAction({
      wecom: state.authOptions?.enterpriseAuth?.wecom,
      preferredOrgId: orgId,
      baseUrl,
      returnTo: state.returnTo,
    });
    if (action.action === 'redirect' || action.action === 'button_direct') {
      patch({ wecomPicker: { open: false, orgs: [] } });
      navigateTo(action.url);
    } else if (action.action === 'pick_org' || action.action === 'button_picker') {
      patch({ wecomPicker: { open: true, orgs: action.orgs } });
    }
    return action;
  };

  const closeWeComPicker = () => {
    patch({ wecomPicker: { open: false, orgs: [] } });
  };

  const launchFeishu = (orgId?: string): string | null => {
    const feishu = state.authOptions?.enterpriseAuth?.feishu;
    if (!feishu || !feishu.enabled || !feishu.allowLogin || !feishu.startUrl) return null;
    const url = buildEnterpriseAuthStartUrl(baseUrl, feishu.startUrl, {
      orgId,
      returnTo: state.returnTo,
    });
    navigateTo(url);
    return url;
  };

  const launchLoginMethod = (methodId: string): string | null => {
    const method = (state.authOptions?.loginMethods ?? []).find((m) => m.id === methodId);
    if (!method) return null;
    const baseOrigin = normalizeOrigin(baseUrl);
    if (!baseOrigin) return null;
    const provider = String(method.provider || 'logto').trim();
    const resolved = new URL(
      `/api/v1/auth/oidc/${encodeURIComponent(provider)}/start`,
      `${baseOrigin}/`,
    );
    resolved.searchParams.set('scope', String(method.scope || 'tenant').trim() || 'tenant');
    if (method.kind === 'phone') {
      resolved.searchParams.set('screen', 'phone');
    } else {
      resolved.searchParams.set('method', method.id);
    }
    const safeReturnTo = isSafeEnterpriseReturnToPath(state.returnTo);
    if (safeReturnTo) {
      resolved.searchParams.set('returnTo', safeReturnTo);
    }
    const url = resolved.toString();
    navigateTo(url);
    return url;
  };

  const setActiveView = (view: IdpActiveView) => {
    if (view !== 'login') stopQrSession();
    patch({
      activeView: view,
      error: null,
      notice: null,
      phoneNotRegistered: false,
      pendingApprovalRequestId: null,
    });
    if (view === 'register' && isSceneAlwaysRequired(state.authOptions, 'register')) {
      void loadCaptcha('register');
    } else if (view === 'reset' && isSceneAlwaysRequired(state.authOptions, 'password_reset')) {
      void loadCaptcha('password_reset');
    }
  };

  const setLoginTab = (tab: IdpLoginTab) => {
    if (tab !== 'qr') stopQrSession();
    patch({ loginTab: tab, error: null, phoneNotRegistered: false });
    if (tab === 'password' && isSceneAlwaysRequired(state.authOptions, 'login')) {
      void loadCaptcha('login');
    } else if (tab === 'sms' && isSceneAlwaysRequired(state.authOptions, 'sms_send')) {
      void loadCaptcha('sms_send');
    } else if (tab === 'qr') {
      void startQrSession();
    }
  };

  const setResetTab = (tab: IdpResetTab) => {
    patch({ resetTab: tab, error: null, notice: null });
  };

  const setTheme = (theme: IdpLoginTheme) => {
    const resolved: IdpLoginTheme = theme === 'dark' ? 'dark' : 'light';
    const pal = getFyraPalette(state.paletteId);
    const accentColor =
      state.clientBranding?.accentColor ?? (resolved === 'dark' ? pal.dark : pal.light);
    applyThemeVisuals(resolved, pal.id, state.clientBranding?.accentColor);
    patch({ theme: resolved, accentColor });
  };

  const setPalette = (paletteId: IdpLoginPaletteId) => {
    const pal = getFyraPalette(paletteId);
    const accentColor = state.theme === 'dark' ? pal.dark : pal.light;
    applyThemeVisuals(state.theme, pal.id);
    patch({ paletteId: pal.id, accentColor });
  };

  const setLocale = (locale: IdpLoginLocale) => {
    patch({ locale: normalizeIdpLocale(locale) });
  };

  const init = async (): Promise<IdpLoginState> => {
    if (destroyed || state.guard.guardBlocked) {
      return { ...state };
    }
    patch({ initializing: true, error: null });
    try {
      const opts = await client.iam.getAuthOptions({
        ...(intent.clientId ? { clientId: intent.clientId } : {}),
        ...(intent.appKey ? { appKey: intent.appKey } : {}),
      });
      const sanitizedBranding = sanitizeClientBranding(opts.clientBranding);
      const nextAccent = sanitizedBranding?.accentColor ?? state.accentColor;
      if (sanitizedBranding?.accentColor) {
        applyThemeVisuals(state.theme, state.paletteId, sanitizedBranding.accentColor);
      }

      // Pick best initial tab based on server capabilities + intent
      let resolvedTab = state.loginTab;
      if (resolvedTab === 'sms' && !opts.smsAuth?.loginEnabled) {
        resolvedTab = 'password';
      }
      if (resolvedTab === 'password' && opts.passwordLoginEnabled === false && opts.smsAuth?.loginEnabled) {
        resolvedTab = 'sms';
      }

      const defaultResetTab: IdpResetTab = opts.smsAuth?.passwordResetEnabled ? 'sms' : 'email';

      patch({
        initializing: false,
        optionsLoaded: true,
        authOptions: opts,
        clientBranding: sanitizedBranding,
        accentColor: nextAccent,
        loginTab: resolvedTab,
        resetTab: defaultResetTab,
      });

      if (resolvedTab === 'password' && isSceneAlwaysRequired(opts, 'login')) {
        await loadCaptcha('login');
      } else if (resolvedTab === 'sms' && isSceneAlwaysRequired(opts, 'sms_send')) {
        await loadCaptcha('sms_send');
      } else if (resolvedTab === 'qr') {
        await startQrSession();
      }

      // Single-shot external provider hint & WeCom in-app auto-launch.
      // Strictly aborted when auth_error / auth_status / error is present in the URL query to prevent redirect loops.
      if (!intent.hasAuthCallbackError && !autoLaunchAttempted) {
        autoLaunchAttempted = true;
        const hint = intent.providerHint;
        if (hint === 'wecom') {
          launchWeCom();
        } else if (hint === 'feishu') {
          launchFeishu();
        } else if (hint && hint !== 'password' && hint !== 'sms' && hint !== 'qr') {
          const matchedMethod = (opts.loginMethods ?? []).find(
            (m) => m.id.toLowerCase() === hint || m.provider.toLowerCase() === hint,
          );
          if (matchedMethod) {
            launchLoginMethod(matchedMethod.id);
          }
        } else {
          // Handle WeCom auto-launch in WeCom in-app browser
          const wecomAction = resolveWeComAutoLaunchAction({
            wecom: opts.enterpriseAuth?.wecom,
            baseUrl,
            returnTo: state.returnTo,
          });
          if (wecomAction.action === 'redirect') {
            navigateTo(wecomAction.url);
          } else if (wecomAction.action === 'pick_org') {
            patch({ wecomPicker: { open: true, orgs: wecomAction.orgs } });
          }
        }
      }

      return { ...state };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patch({ initializing: false, optionsLoaded: true, error: message });
      return { ...state };
    }
  };

  const destroy = () => {
    destroyed = true;
    stopQrSession();
    for (const timer of cooldownTimers.values()) {
      clearInterval(timer);
    }
    cooldownTimers.clear();
    listeners.clear();
  };

  return {
    getState: () => ({ ...state }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    init,
    setActiveView,
    setLoginTab,
    setResetTab,
    setTheme,
    setPalette,
    setLocale,
    setCaptchaAnswer,
    loadCaptcha,
    refreshCaptcha,
    submitPasswordLogin,
    sendSmsLoginCode,
    submitSmsLogin,
    startQrSession,
    pollQrOnce,
    stopQrSession,
    verifyTotpCode,
    closeMfaModal,
    sendRegisterEmailCode,
    submitRegister,
    sendSmsResetCode,
    confirmSmsReset,
    sendEmailResetCode,
    confirmEmailReset,
    launchWeCom,
    closeWeComPicker,
    launchFeishu,
    launchLoginMethod,
    destroy,
  };
}
