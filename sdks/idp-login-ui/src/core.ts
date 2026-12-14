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
export type IdpErrorScene =
  | 'login'
  | 'sms'
  | 'captcha'
  | 'qr'
  | 'totp'
  | 'register'
  | 'reset'
  | 'session'
  | 'init';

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
  authCallbackError?: string;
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
    defaultTagline: '安全便捷的企业统一账号登录中心',
    defaultHeroTitle: '一次登录，畅行全部工作台',
    defaultHeroHighlights: [
      '一次登录，安全免密畅行所有已接入应用',
      '支持密码、短信、手机扫码、企业微信/飞书及动态口令两步验证',
      '内置智能风险验证与防钓鱼保护，全程守护账号安全',
    ],
    signingInForClient: '正在登录至',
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
    smsSentNotice: '短信验证码已发送，请注意查收短信。',
    emailCodeSentNotice: '邮箱验证码已发送，请查收邮件（如未收到请检查垃圾箱）。',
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
    dingtalkLogin: '钉钉登录',
    phoneMethodLogin: '手机验证码登录',
    socialLoginPrefix: '使用',
    socialLoginSuffix: '登录',
    phoneNotRegisteredHint: '该手机号尚未绑定或注册账号',
    tryPasswordLogin: '改用账号密码登录',
    goRegisterAccount: '前往注册账号',
    qrTitle: '使用 Fyra 移动端扫码登录',
    qrSubtitle: '或输入下方 8 位配对码完成授权',
    qrConfirmCode: '安全确认码',
    qrCreating: '正在生成二维码...',
    qrPending: '请使用 Fyra 手机端扫描二维码',
    qrScanned: '已扫码，请在手机端点击确认登录',
    qrApproved: '已确认，正在为您登录...',
    qrAuthenticated: '登录成功，正在跳转...',
    qrExpired: '二维码已过期，请点击刷新重新获取',
    qrRejected: '已在手机端取消本次登录，如需登录请刷新重试',
    qrConsumed: '该二维码已使用，请点击刷新获取新的二维码',
    qrRefresh: '刷新二维码',
    mfaTitle: '两步验证',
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
    pendingApprovalNotice: '注册申请已提交，管理员审核通过后即可登录。',
    resetTitle: '重置密码',
    resetTabSms: '通过短信重置',
    resetTabEmail: '通过邮箱重置',
    resetUsernameLabel: '用户名',
    resetUsernamePlaceholder: '请输入用户名',
    resetSubmit: '确认重置密码',
    resetSuccess: '密码已重置，请使用新密码登录。',
    wecomOrgTitle: '选择企业微信组织',
    wecomOrgSubtitle: '当前平台配置了多个企业微信组织，请选择要登录的组织：',
    guardTitle: '请在官方安全登录页完成登录',
    guardBody:
      '为保护您的账号与密码安全，当前页面不直接提供密码登录。请点击下方按钮前往官方安全登录页，完成验证后将自动返回。',
    guardAction: '前往官方安全登录页 →',
    guardOriginDetail: '当前访问地址：{current} · 官方登录地址：{idp}',
    guardUnknownOrigin: '未知地址',
    guardInvalidOrigin: '未配置',
    paletteAriaLabel: '主题配色',
    themeLight: '浅色',
    themeDark: '深色',
  },
  'en-US': {
    defaultBrandName: 'FyraBase Identity',
    defaultTagline: 'Secure, seamless single sign-on for your organization',
    defaultHeroTitle: 'One Sign-In Across All Your Workspaces',
    defaultHeroHighlights: [
      'One-click single sign-on across all your connected apps',
      'Sign in with password, SMS, mobile QR, WeCom/Feishu, or authenticator app',
      'Smart security verification and phishing protection built in',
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
    smsSentNotice: 'Verification code sent via SMS. Please check your messages.',
    emailCodeSentNotice: 'Verification code sent. Please check your inbox and spam folder.',
    captchaLabel: 'Security Verification',
    captchaPlaceholder: 'Enter characters shown',
    captchaRefresh: 'Refresh image',
    captchaLoading: 'Loading image...',
    captchaError: 'Unable to load image. Click to retry.',
    loginSubmit: 'Sign In',
    loggingIn: 'Signing in...',
    forgotPassword: 'Forgot password?',
    goRegister: 'Create account',
    backToLogin: 'Back to sign in',
    otherMethods: 'Or continue with',
    wecomLogin: 'Sign in with WeCom',
    feishuLogin: 'Sign in with Feishu',
    wechatLogin: 'Sign in with WeChat',
    dingtalkLogin: 'Sign in with DingTalk',
    phoneMethodLogin: 'Sign in with Phone',
    socialLoginPrefix: 'Continue with',
    socialLoginSuffix: '',
    phoneNotRegisteredHint: 'This phone number is not linked to an account yet.',
    tryPasswordLogin: 'Use Password Instead',
    goRegisterAccount: 'Create an Account',
    qrTitle: 'Scan with Fyra Mobile App',
    qrSubtitle: 'Or enter the 8-character pairing code below',
    qrConfirmCode: 'Confirm code',
    qrCreating: 'Generating QR code...',
    qrPending: 'Scan this code with the Fyra mobile app',
    qrScanned: 'Scanned — please confirm sign-in on your phone',
    qrApproved: 'Confirmed — signing you in...',
    qrAuthenticated: 'Signed in — redirecting...',
    qrExpired: 'This QR code has expired. Click refresh to get a new one.',
    qrRejected: 'Sign-in was cancelled on your phone. Refresh to try again.',
    qrConsumed: 'This QR code has already been used. Click refresh for a new one.',
    qrRefresh: 'Refresh QR',
    mfaTitle: 'Two-Factor Verification',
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
    pendingApprovalNotice: 'Registration submitted. You can sign in once an administrator approves your request.',
    resetTitle: 'Reset Password',
    resetTabSms: 'Via SMS',
    resetTabEmail: 'Via Email',
    resetUsernameLabel: 'Username',
    resetUsernamePlaceholder: 'Enter username',
    resetSubmit: 'Reset Password',
    resetSuccess: 'Password updated. Please sign in with your new password.',
    wecomOrgTitle: 'Select WeCom Organization',
    wecomOrgSubtitle: 'Multiple WeCom organizations are configured. Choose one to continue:',
    guardTitle: 'Please Sign In on the Official Login Page',
    guardBody:
      'To keep your password safe, password sign-in is not available directly on this page. Continue to the official sign-in page and you will be brought right back.',
    guardAction: 'Continue to Official Sign-In →',
    guardOriginDetail: 'Current site: {current} · Official sign-in: {idp}',
    guardUnknownOrigin: 'unknown',
    guardInvalidOrigin: 'not configured',
    paletteAriaLabel: 'Theme palettes',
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
  const authCallbackError =
    (sp.get('auth_error') ?? '').trim() ||
    (sp.get('error') ?? '').trim() ||
    (sp.get('error_description') ?? '').trim() ||
    undefined;
  const hasAuthCallbackError = Boolean(
    authCallbackError || (sp.get('auth_status') ?? '').trim(),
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
    ...(authCallbackError ? { authCallbackError } : {}),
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

const KNOWN_SOCIAL_DISPLAY_NAMES: Record<string, { zh: string; en: string }> = {
  google: { zh: 'Google', en: 'Google' },
  github: { zh: 'GitHub', en: 'GitHub' },
  gitlab: { zh: 'GitLab', en: 'GitLab' },
  microsoft: { zh: 'Microsoft', en: 'Microsoft' },
  apple: { zh: 'Apple', en: 'Apple' },
  dingtalk: { zh: '钉钉', en: 'DingTalk' },
  wecom: { zh: '企业微信', en: 'WeCom' },
  feishu: { zh: '飞书', en: 'Feishu' },
  wechat: { zh: '微信', en: 'WeChat' },
};

export function formatIdpLoginMethodLabel(
  method: { id: string; kind?: string; provider?: string },
  locale: IdpLoginLocale | string = 'zh-CN',
): string {
  const loc = normalizeIdpLocale(locale);
  const dict = IDP_LOGIN_I18N[loc];
  const idLower = String(method.id || '').trim().toLowerCase();
  if (method.kind === 'phone' || idLower === 'phone' || idLower.endsWith('-phone')) {
    return dict.phoneMethodLogin;
  }
  if (idLower === 'wechat') return dict.wechatLogin;
  if (idLower === 'wecom') return dict.wecomLogin;
  if (idLower === 'feishu') return dict.feishuLogin;
  if (idLower === 'dingtalk') return dict.dingtalkLogin;
  const known = KNOWN_SOCIAL_DISPLAY_NAMES[idLower];
  const brand =
    known
      ? loc === 'en-US'
        ? known.en
        : known.zh
      : idLower
          .replace(/^logto[-_]?/i, '')
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .trim() || (loc === 'en-US' ? 'SSO' : '快捷方式');
  return loc === 'en-US'
    ? `${dict.socialLoginPrefix} ${brand}`
    : `${dict.socialLoginPrefix} ${brand} ${dict.socialLoginSuffix}`.trim();
}

interface ExtractedIdpErrorInfo {
  code: string;
  message: string;
  status?: number;
  retryAfterSeconds?: number;
  captchaRequired: boolean;
}

function extractIdpErrorInfo(raw: unknown): ExtractedIdpErrorInfo {
  let code = '';
  let message = '';
  let status: number | undefined;
  let retryAfterSeconds: number | undefined;
  let captchaRequired = false;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    message = trimmed;
    if (/^[a-z0-9][a-z0-9_.:-]*$/i.test(trimmed)) {
      code = trimmed.toLowerCase();
    }
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const details =
      obj.details && typeof obj.details === 'object'
        ? (obj.details as Record<string, unknown>)
        : undefined;

    const rawCode =
      (typeof obj.code === 'string' && obj.code.trim()) ||
      (typeof obj.error === 'string' && obj.error.trim()) ||
      (typeof details?.code === 'string' && details.code.trim()) ||
      (typeof details?.reasonCode === 'string' && details.reasonCode.trim()) ||
      (typeof details?.reason === 'string' && details.reason.trim()) ||
      '';
    code = rawCode.toLowerCase();

    const rawMsg =
      (typeof obj.message === 'string' && obj.message.trim()) ||
      (typeof obj.error_description === 'string' && obj.error_description.trim()) ||
      (typeof details?.message === 'string' && details.message.trim()) ||
      '';
    message = rawMsg;

    if (typeof obj.status === 'number' && Number.isFinite(obj.status)) {
      status = obj.status;
    } else if (typeof obj.statusCode === 'number' && Number.isFinite(obj.statusCode)) {
      status = obj.statusCode;
    }

    const rawRetry =
      details?.retryAfterSeconds ??
      details?.cooldownSeconds ??
      details?.retry_after ??
      obj.retryAfterSeconds;
    if (typeof rawRetry === 'number' && Number.isFinite(rawRetry) && rawRetry > 0) {
      retryAfterSeconds = Math.ceil(rawRetry);
    }

    if (details?.captchaRequired === true) {
      captchaRequired = true;
    }
  }

  if (!code && message) {
    const codeHint = message.match(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/i);
    if (codeHint) {
      code = codeHint[1].toLowerCase();
    }
  }

  if (status === undefined) {
    const httpCodeMatch = code.match(/^http[_-]?(\d{3})$/i);
    if (httpCodeMatch) {
      status = Number(httpCodeMatch[1]);
    } else if (message) {
      const msgHttpMatch = message.match(/\b(?:http|status(?:\s+code)?)\s*[:=]?\s*(\d{3})\b/i);
      if (msgHttpMatch) {
        status = Number(msgHttpMatch[1]);
      }
    }
  }

  return { code, message, status, retryAfterSeconds, captchaRequired };
}

type BilingualMessage = Readonly<{ zh: string; en: string }>;

function pickMsg(pair: BilingualMessage, locale: IdpLoginLocale): string {
  return locale === 'en-US' ? pair.en : pair.zh;
}

const IDP_ERROR_CODE_MAP: Readonly<Record<string, BilingualMessage>> = {
  // 1. Platform-only accounts & organization/tenant access
  platform_only: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_only_account: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_account_only: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_admin_only: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_account_not_allowed: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_account_tenant_denied: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_scope_only: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  platform_user_tenant_login_forbidden: {
    zh: '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。',
    en: 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.',
  },
  tenant_context_required: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  tenant_context_missing: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  tenant_scope_required: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  tenant_domain_mismatch: {
    zh: '当前账号不属于该组织入口，请核对登录地址或切换到对应的组织账号。',
    en: 'This account does not belong to the organization for this sign-in page. Please check the sign-in address or switch accounts.',
  },
  tenant_not_bound: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  no_tenant_membership: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  no_tenant_access: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  user_not_in_tenant: {
    zh: '当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。',
    en: 'Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.',
  },
  tenant_disabled: {
    zh: '当前所属组织暂不可用或已停用，请确认访问入口或联系企业管理员。',
    en: 'This organization is currently unavailable or suspended. Please verify the sign-in address or contact your administrator.',
  },
  tenant_suspended: {
    zh: '当前所属组织暂不可用或已停用，请确认访问入口或联系企业管理员。',
    en: 'This organization is currently unavailable or suspended. Please verify the sign-in address or contact your administrator.',
  },
  tenant_inactive: {
    zh: '当前所属组织暂不可用或已停用，请确认访问入口或联系企业管理员。',
    en: 'This organization is currently unavailable or suspended. Please verify the sign-in address or contact your administrator.',
  },
  tenant_not_found: {
    zh: '未找到对应的组织入口，请检查访问地址是否正确或联系企业管理员。',
    en: 'We could not find this organization. Please check the sign-in address or contact your administrator.',
  },
  org_disabled: {
    zh: '当前所属组织暂不可用或已停用，请确认访问入口或联系企业管理员。',
    en: 'This organization is currently unavailable or suspended. Please verify the sign-in address or contact your administrator.',
  },

  // 2. Password login & account status
  invalid_credentials: {
    zh: '账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。',
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  invalid_username_or_password: {
    zh: '账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。',
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  wrong_password: {
    zh: '账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。',
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  bad_credentials: {
    zh: '账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。',
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  authentication_failed: {
    zh: '账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。',
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  account_locked: {
    zh: '密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。',
    en: 'Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.',
  },
  user_locked: {
    zh: '密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。',
    en: 'Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.',
  },
  login_locked: {
    zh: '密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。',
    en: 'Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.',
  },
  too_many_failed_attempts: {
    zh: '密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。',
    en: 'Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.',
  },
  account_disabled: {
    zh: '该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。',
    en: 'This account has been disabled or suspended. Please contact your administrator to restore access.',
  },
  user_disabled: {
    zh: '该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。',
    en: 'This account has been disabled or suspended. Please contact your administrator to restore access.',
  },
  account_suspended: {
    zh: '该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。',
    en: 'This account has been disabled or suspended. Please contact your administrator to restore access.',
  },
  account_inactive: {
    zh: '该账号尚未激活或已停用，请联系企业管理员协助开通。',
    en: 'This account is inactive. Please contact your administrator for assistance.',
  },
  user_inactive: {
    zh: '该账号尚未激活或已停用，请联系企业管理员协助开通。',
    en: 'This account is inactive. Please contact your administrator for assistance.',
  },
  account_banned: {
    zh: '该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。',
    en: 'This account has been disabled or suspended. Please contact your administrator to restore access.',
  },
  account_pending_approval: {
    zh: '您的账号申请正在管理员审核中，审核通过后即可登录。',
    en: 'Your account registration is pending administrator approval. You can sign in once it is approved.',
  },
  registration_pending: {
    zh: '您的账号申请正在管理员审核中，审核通过后即可登录。',
    en: 'Your account registration is pending administrator approval. You can sign in once it is approved.',
  },
  pending_approval: {
    zh: '您的账号申请正在管理员审核中，审核通过后即可登录。',
    en: 'Your account registration is pending administrator approval. You can sign in once it is approved.',
  },
  password_expired: {
    zh: '您的密码已过期，请点击“忘记密码”设置新密码后再登录。',
    en: 'Your password has expired. Please use "Forgot password?" to set a new password before signing in.',
  },
  password_reset_required: {
    zh: '为保障账号安全，请先点击“忘记密码”设置新密码后再登录。',
    en: 'For your security, please use "Forgot password?" to set a new password before signing in.',
  },
  must_change_password: {
    zh: '为保障账号安全，请先点击“忘记密码”设置新密码后再登录。',
    en: 'For your security, please use "Forgot password?" to set a new password before signing in.',
  },
  password_login_disabled: {
    zh: '当前未开启账号密码登录，请改用短信验证码、扫码或企业快捷登录。',
    en: 'Password sign-in is not enabled here. Please use SMS code, QR code, or your organization sign-in instead.',
  },
  password_auth_disabled: {
    zh: '当前未开启账号密码登录，请改用短信验证码、扫码或企业快捷登录。',
    en: 'Password sign-in is not enabled here. Please use SMS code, QR code, or your organization sign-in instead.',
  },
  empty_credentials: {
    zh: '请输入完整的账号和密码后再试。',
    en: 'Please enter both your account and password to continue.',
  },
  missing_credentials: {
    zh: '请输入完整的账号和密码后再试。',
    en: 'Please enter both your account and password to continue.',
  },
  username_required: {
    zh: '请输入账号、邮箱或手机号后再试。',
    en: 'Please enter your username, email, or phone number to continue.',
  },
  password_required: {
    zh: '请输入密码后再试。',
    en: 'Please enter your password to continue.',
  },

  // 3. Captcha
  captcha_required: {
    zh: '为保障账号安全，请先输入下方图形验证码后再继续。',
    en: 'For your security, please enter the characters shown in the image below to continue.',
  },
  captcha_invalid: {
    zh: '图形验证码输入有误，已为您自动刷新，请重新输入图中字符。',
    en: 'The image verification code did not match. A new image has been loaded—please try again.',
  },
  captcha_incorrect: {
    zh: '图形验证码输入有误，已为您自动刷新，请重新输入图中字符。',
    en: 'The image verification code did not match. A new image has been loaded—please try again.',
  },
  captcha_mismatch: {
    zh: '图形验证码输入有误，已为您自动刷新，请重新输入图中字符。',
    en: 'The image verification code did not match. A new image has been loaded—please try again.',
  },
  captcha_expired: {
    zh: '图形验证码已过期，已为您刷新，请重新输入新图中的字符。',
    en: 'The image verification code has expired. Please enter the characters from the refreshed image.',
  },
  captcha_load_failed: {
    zh: '图形验证码加载失败，请点击图片刷新重试。',
    en: 'Unable to load the verification image. Click the image to try again.',
  },
  invalid_captcha_image: {
    zh: '图形验证码加载失败，请点击图片刷新重试。',
    en: 'Unable to load the verification image. Click the image to try again.',
  },

  // 4. SMS
  phone_not_registered: {
    zh: '该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。',
    en: 'This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account.',
  },
  phone_not_found: {
    zh: '该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。',
    en: 'This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account.',
  },
  phone_unlinked: {
    zh: '该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。',
    en: 'This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account.',
  },
  invalid_phone: {
    zh: '手机号格式不正确，请核对后重新输入。',
    en: 'Please enter a valid phone number and try again.',
  },
  phone_invalid: {
    zh: '手机号格式不正确，请核对后重新输入。',
    en: 'Please enter a valid phone number and try again.',
  },
  phone_format_invalid: {
    zh: '手机号格式不正确，请核对后重新输入。',
    en: 'Please enter a valid phone number and try again.',
  },
  sms_code_invalid: {
    zh: '短信验证码不正确，请核对最新收到的 6 位验证码后重试。',
    en: 'The SMS verification code is incorrect. Please check the latest 6-digit code and try again.',
  },
  invalid_sms_code: {
    zh: '短信验证码不正确，请核对最新收到的 6 位验证码后重试。',
    en: 'The SMS verification code is incorrect. Please check the latest 6-digit code and try again.',
  },
  otp_invalid: {
    zh: '验证码不正确，请核对最新收到的验证码后重试。',
    en: 'The verification code is incorrect. Please check the latest code and try again.',
  },
  verification_code_invalid: {
    zh: '验证码不正确，请核对最新收到的验证码后重试。',
    en: 'The verification code is incorrect. Please check the latest code and try again.',
  },
  sms_code_expired: {
    zh: '短信验证码已过期，请点击“获取验证码”重新获取。',
    en: 'This SMS verification code has expired. Please request a new code.',
  },
  otp_expired: {
    zh: '验证码已过期，请重新获取验证码后再试。',
    en: 'This verification code has expired. Please request a new code.',
  },
  verification_code_expired: {
    zh: '验证码已过期，请重新获取验证码后再试。',
    en: 'This verification code has expired. Please request a new code.',
  },
  sms_rate_limited: {
    zh: '验证码发送过于频繁，请稍等片刻后再重新获取。',
    en: 'You have requested codes too frequently. Please wait a moment before requesting another.',
  },
  sms_cooldown: {
    zh: '验证码发送过于频繁，请稍等片刻后再重新获取。',
    en: 'You have requested codes too frequently. Please wait a moment before requesting another.',
  },
  sms_too_frequent: {
    zh: '验证码发送过于频繁，请稍等片刻后再重新获取。',
    en: 'You have requested codes too frequently. Please wait a moment before requesting another.',
  },
  sms_quota_exceeded: {
    zh: '今日短信验证码获取次数已达上限，请明天再试，或改用账号密码登录。',
    en: 'You have reached the daily SMS code limit. Please try again tomorrow or sign in with your password.',
  },
  sms_not_configured: {
    zh: '短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。',
    en: 'SMS sign-in is currently unavailable. Please sign in with your password or another method.',
  },
  sms_disabled: {
    zh: '短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。',
    en: 'SMS sign-in is currently unavailable. Please sign in with your password or another method.',
  },
  sms_unavailable: {
    zh: '短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。',
    en: 'SMS sign-in is currently unavailable. Please sign in with your password or another method.',
  },
  sms_login_disabled: {
    zh: '短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。',
    en: 'SMS sign-in is currently unavailable. Please sign in with your password or another method.',
  },
  sms_provider_unavailable: {
    zh: '短信服务暂时繁忙，请稍后重试，或改用账号密码登录。',
    en: 'SMS delivery is temporarily busy. Please try again shortly or sign in with your password.',
  },
  sms_send_failed: {
    zh: '短信验证码发送失败，请确认手机号无误并稍后重试。',
    en: 'We could not send the SMS code right now. Please check your phone number and try again shortly.',
  },
  sms_delivery_failed: {
    zh: '短信验证码发送失败，请确认手机号无误并稍后重试。',
    en: 'We could not send the SMS code right now. Please check your phone number and try again shortly.',
  },

  // 5. QR Code
  qr_expired: {
    zh: '二维码已过期，请点击“刷新二维码”后重新扫码。',
    en: 'This QR code has expired. Click "Refresh QR" to generate a new one.',
  },
  challenge_expired: {
    zh: '二维码已过期，请点击“刷新二维码”后重新扫码。',
    en: 'This QR code has expired. Click "Refresh QR" to generate a new one.',
  },
  qr_rejected: {
    zh: '手机端已取消本次登录授权，如需继续请刷新二维码重新扫码。',
    en: 'Sign-in was declined on your mobile device. Refresh the QR code if you would like to try again.',
  },
  challenge_rejected: {
    zh: '手机端已取消本次登录授权，如需继续请刷新二维码重新扫码。',
    en: 'Sign-in was declined on your mobile device. Refresh the QR code if you would like to try again.',
  },
  qr_consumed: {
    zh: '该二维码已使用，请点击“刷新二维码”重新扫码登录。',
    en: 'This QR code has already been used. Click "Refresh QR" to sign in again.',
  },
  qr_already_used: {
    zh: '该二维码已使用，请点击“刷新二维码”重新扫码登录。',
    en: 'This QR code has already been used. Click "Refresh QR" to sign in again.',
  },
  challenge_consumed: {
    zh: '该二维码已使用，请点击“刷新二维码”重新扫码登录。',
    en: 'This QR code has already been used. Click "Refresh QR" to sign in again.',
  },
  qr_not_found: {
    zh: '本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。',
    en: 'This QR sign-in session is no longer valid. Please click "Refresh QR" to start over.',
  },
  challenge_not_found: {
    zh: '本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。',
    en: 'This QR sign-in session is no longer valid. Please click "Refresh QR" to start over.',
  },
  qr_session_invalid: {
    zh: '本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。',
    en: 'This QR sign-in session is no longer valid. Please click "Refresh QR" to start over.',
  },
  qr_disabled: {
    zh: '当前未开启扫码登录，请改用其他登录方式。',
    en: 'QR code sign-in is currently unavailable. Please choose another sign-in method.',
  },
  qr_login_disabled: {
    zh: '当前未开启扫码登录，请改用其他登录方式。',
    en: 'QR code sign-in is currently unavailable. Please choose another sign-in method.',
  },
  qr_challenge_failed: {
    zh: '暂时无法生成二维码，请点击“刷新二维码”重试，或改用其他方式登录。',
    en: 'Unable to generate a QR code right now. Please click "Refresh QR" or use another sign-in method.',
  },
  qr_exchange_failed: {
    zh: '扫码登录未完成，请点击“刷新二维码”重试，或改用其他方式登录。',
    en: 'QR sign-in could not be completed. Please click "Refresh QR" or use another sign-in method.',
  },

  // 6. Two-Factor Verification (TOTP / MFA)
  mfa_required: {
    zh: '为保护您的账号安全，请输入身份验证器中的 6 位动态验证码完成登录。',
    en: 'For your security, please enter the 6-digit code from your authenticator app to finish signing in.',
  },
  totp_invalid: {
    zh: '动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。',
    en: 'That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.',
  },
  invalid_totp: {
    zh: '动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。',
    en: 'That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.',
  },
  invalid_totp_code: {
    zh: '动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。',
    en: 'That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.',
  },
  mfa_code_invalid: {
    zh: '动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。',
    en: 'That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.',
  },
  invalid_mfa_code: {
    zh: '动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。',
    en: 'That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.',
  },
  recovery_code_invalid: {
    zh: '备用恢复码不正确或已使用，请核对后重试或改用身份验证器动态码。',
    en: 'That recovery code is invalid or already used. Please check the code or use your authenticator app instead.',
  },
  mfa_challenge_expired: {
    zh: '两步验证已超时，请返回重新输入账号密码后再验证。',
    en: 'Your two-factor verification session timed out. Please return and sign in again.',
  },
  mfa_session_expired: {
    zh: '两步验证已超时，请返回重新输入账号密码后再验证。',
    en: 'Your two-factor verification session timed out. Please return and sign in again.',
  },
  mfa_token_expired: {
    zh: '两步验证已超时，请返回重新输入账号密码后再验证。',
    en: 'Your two-factor verification session timed out. Please return and sign in again.',
  },
  mfa_token_invalid: {
    zh: '两步验证已失效，请返回重新输入账号密码后再验证。',
    en: 'Your two-factor verification session is no longer valid. Please return and sign in again.',
  },
  mfa_too_many_attempts: {
    zh: '动态验证码尝试次数过多，请稍候片刻后再试。',
    en: 'Too many verification attempts. Please wait a moment before trying again.',
  },
  totp_rate_limited: {
    zh: '动态验证码尝试次数过多，请稍候片刻后再试。',
    en: 'Too many verification attempts. Please wait a moment before trying again.',
  },
  totp_not_enrolled: {
    zh: '当前账号尚未启用两步验证，请刷新页面后重新登录。',
    en: 'Two-factor verification is not set up on this account. Please refresh and sign in again.',
  },
  mfa_not_configured: {
    zh: '当前账号尚未启用两步验证，请刷新页面后重新登录。',
    en: 'Two-factor verification is not set up on this account. Please refresh and sign in again.',
  },

  // 7. Account registration
  email_already_exists: {
    zh: '该邮箱已注册账号，请直接返回登录；如忘记密码可通过“忘记密码”找回。',
    en: 'An account with this email already exists. Please sign in or reset your password.',
  },
  email_taken: {
    zh: '该邮箱已注册账号，请直接返回登录；如忘记密码可通过“忘记密码”找回。',
    en: 'An account with this email already exists. Please sign in or reset your password.',
  },
  user_already_exists: {
    zh: '该邮箱或账号已注册，请直接返回登录；如忘记密码可通过“忘记密码”找回。',
    en: 'An account with this email or username already exists. Please sign in or reset your password.',
  },
  account_already_exists: {
    zh: '该邮箱或账号已注册，请直接返回登录；如忘记密码可通过“忘记密码”找回。',
    en: 'An account with this email or username already exists. Please sign in or reset your password.',
  },
  username_already_exists: {
    zh: '该用户名已被使用，请更换其他用户名后重试。',
    en: 'That username is already taken. Please choose a different username.',
  },
  username_taken: {
    zh: '该用户名已被使用，请更换其他用户名后重试。',
    en: 'That username is already taken. Please choose a different username.',
  },
  registration_disabled: {
    zh: '当前暂未开放自助注册，请联系企业管理员为您创建账号。',
    en: 'Self-registration is currently closed. Please contact your administrator to get an account.',
  },
  self_registration_disabled: {
    zh: '当前暂未开放自助注册，请联系企业管理员为您创建账号。',
    en: 'Self-registration is currently closed. Please contact your administrator to get an account.',
  },
  signup_disabled: {
    zh: '当前暂未开放自助注册，请联系企业管理员为您创建账号。',
    en: 'Self-registration is currently closed. Please contact your administrator to get an account.',
  },
  email_domain_not_allowed: {
    zh: '当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。',
    en: 'This email domain is not permitted for registration. Please use an approved work email or contact your administrator.',
  },
  domain_not_allowed: {
    zh: '当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。',
    en: 'This email domain is not permitted for registration. Please use an approved work email or contact your administrator.',
  },
  email_domain_forbidden: {
    zh: '当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。',
    en: 'This email domain is not permitted for registration. Please use an approved work email or contact your administrator.',
  },
  invite_required: {
    zh: '当前需要受邀才可注册，请通过管理员发送的邀请链接打开页面。',
    en: 'An invitation is required to create an account. Please use the invite link sent by your administrator.',
  },
  invitation_required: {
    zh: '当前需要受邀才可注册，请通过管理员发送的邀请链接打开页面。',
    en: 'An invitation is required to create an account. Please use the invite link sent by your administrator.',
  },
  invite_invalid: {
    zh: '邀请链接已失效或过期，请联系管理员重新发送邀请。',
    en: 'This invitation link is invalid or has expired. Please ask your administrator for a new invite.',
  },
  invite_expired: {
    zh: '邀请链接已失效或过期，请联系管理员重新发送邀请。',
    en: 'This invitation link is invalid or has expired. Please ask your administrator for a new invite.',
  },
  invitation_invalid: {
    zh: '邀请链接已失效或过期，请联系管理员重新发送邀请。',
    en: 'This invitation link is invalid or has expired. Please ask your administrator for a new invite.',
  },
  invitation_expired: {
    zh: '邀请链接已失效或过期，请联系管理员重新发送邀请。',
    en: 'This invitation link is invalid or has expired. Please ask your administrator for a new invite.',
  },
  email_code_invalid: {
    zh: '邮箱验证码不正确，请核对邮件中最新的验证码后重试。',
    en: 'The email verification code is incorrect. Please check the latest code in your inbox and try again.',
  },
  invalid_email_code: {
    zh: '邮箱验证码不正确，请核对邮件中最新的验证码后重试。',
    en: 'The email verification code is incorrect. Please check the latest code in your inbox and try again.',
  },
  email_verification_failed: {
    zh: '邮箱验证码不正确，请核对邮件中最新的验证码后重试。',
    en: 'The email verification code is incorrect. Please check the latest code in your inbox and try again.',
  },
  email_code_expired: {
    zh: '邮箱验证码已过期，请点击“获取验证码”重新发送。',
    en: 'This email verification code has expired. Please request a new code.',
  },
  email_verification_expired: {
    zh: '邮箱验证码已过期，请点击“获取验证码”重新发送。',
    en: 'This email verification code has expired. Please request a new code.',
  },
  email_delivery_unavailable: {
    zh: '验证邮件暂时无法发送，请检查邮箱地址是否正确，或稍后重试。',
    en: 'We could not send the verification email right now. Please check the email address and try again shortly.',
  },
  email_not_configured: {
    zh: '邮件服务暂未开启，请联系管理员协助完成操作。',
    en: 'Email delivery is not available right now. Please contact your administrator for help.',
  },
  email_send_failed: {
    zh: '验证邮件发送失败，请检查邮箱地址是否正确并稍后重试。',
    en: 'We could not send the verification email. Please verify your email address and try again shortly.',
  },
  invalid_email: {
    zh: '邮箱格式不正确，请检查后重新输入。',
    en: 'Please enter a valid email address and try again.',
  },
  email_invalid: {
    zh: '邮箱格式不正确，请检查后重新输入。',
    en: 'Please enter a valid email address and try again.',
  },
  weak_password: {
    zh: '密码强度不足，请设置至少 8 位包含字母与数字的组合密码。',
    en: 'Your password does not meet security requirements. Please use at least 8 characters combining letters and numbers.',
  },
  password_too_short: {
    zh: '密码长度不足，请设置至少 8 位包含字母与数字的组合密码。',
    en: 'Your password is too short. Please use at least 8 characters combining letters and numbers.',
  },
  password_policy_violation: {
    zh: '密码强度不足，请设置至少 8 位包含字母与数字的组合密码。',
    en: 'Your password does not meet security requirements. Please use at least 8 characters combining letters and numbers.',
  },
  invalid_password_policy: {
    zh: '密码强度不足，请设置至少 8 位包含字母与数字的组合密码。',
    en: 'Your password does not meet security requirements. Please use at least 8 characters combining letters and numbers.',
  },

  // 8. Password reset
  password_reset_disabled: {
    zh: '当前未开启自助重置密码功能，请联系管理员协助重置。',
    en: 'Self-service password reset is not enabled. Please contact your administrator for help.',
  },
  email_reset_disabled: {
    zh: '当前未开启邮箱重置密码功能，请改用短信重置或联系管理员。',
    en: 'Email password reset is not enabled. Please use SMS reset or contact your administrator.',
  },
  sms_reset_disabled: {
    zh: '当前未开启短信重置密码功能，请改用邮箱重置或联系管理员。',
    en: 'SMS password reset is not enabled. Please use email reset or contact your administrator.',
  },
  reset_code_invalid: {
    zh: '重置验证码不正确，请核对最新收到的验证码后重试。',
    en: 'The reset code is incorrect. Please check your latest message and try again.',
  },
  invalid_reset_code: {
    zh: '重置验证码不正确，请核对最新收到的验证码后重试。',
    en: 'The reset code is incorrect. Please check your latest message and try again.',
  },
  reset_code_expired: {
    zh: '重置验证码已过期，请重新获取验证码后再试。',
    en: 'This reset code has expired. Please request a new code and try again.',
  },
  account_not_found: {
    zh: '未找到匹配的账号信息，请核对用户名、邮箱或手机号后重试。',
    en: 'We could not find a matching account. Please verify your username, email, or phone number.',
  },
  user_not_found: {
    zh: '未找到匹配的账号信息，请核对用户名、邮箱或手机号后重试。',
    en: 'We could not find a matching account. Please verify your username, email, or phone number.',
  },
  reset_account_not_found: {
    zh: '未找到匹配的账号信息，请核对用户名、邮箱或手机号后重试。',
    en: 'We could not find a matching account. Please verify your username, email, or phone number.',
  },
  same_password: {
    zh: '新密码不能与原密码相同，请更换一个新的安全密码。',
    en: 'Your new password must be different from your current password. Please choose another one.',
  },
  password_reused: {
    zh: '新密码不能与近期使用过的密码相同，请更换一个新的安全密码。',
    en: 'Please choose a new password that you have not used recently.',
  },

  // 9. Enterprise / Social callbacks & Sessions
  wecom_cancelled: {
    zh: '您已取消企业微信登录，可重新发起或改用其他方式登录。',
    en: 'WeCom sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  feishu_cancelled: {
    zh: '您已取消飞书登录，可重新发起或改用其他方式登录。',
    en: 'Feishu sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  login_cancelled: {
    zh: '您已取消快捷登录，可重新发起或改用其他方式登录。',
    en: 'Sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  user_cancelled: {
    zh: '您已取消快捷登录，可重新发起或改用其他方式登录。',
    en: 'Sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  cancelled: {
    zh: '您已取消本次登录，可重新发起或改用其他方式登录。',
    en: 'Sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  canceled: {
    zh: '您已取消本次登录，可重新发起或改用其他方式登录。',
    en: 'Sign-in was cancelled. You can try again or choose another sign-in method.',
  },
  enterprise_account_unlinked: {
    zh: '该企业账号尚未关联平台账号，请先使用账号密码登录并绑定，或联系管理员。',
    en: 'This organization account is not linked yet. Please sign in with your password to link it, or contact your administrator.',
  },
  external_identity_unlinked: {
    zh: '该第三方账号尚未关联平台账号，请先使用账号密码登录并绑定，或联系管理员。',
    en: 'This external account is not linked yet. Please sign in with your password to link it, or contact your administrator.',
  },
  social_account_unlinked: {
    zh: '该第三方账号尚未关联平台账号，请先使用账号密码登录并绑定，或联系管理员。',
    en: 'This external account is not linked yet. Please sign in with your password to link it, or contact your administrator.',
  },
  access_denied: {
    zh: '您的账号暂无访问当前应用的权限，请切换账号或联系管理员开通。',
    en: 'Your account does not have permission to access this app. Please switch accounts or contact your administrator.',
  },
  forbidden: {
    zh: '您的账号暂无访问当前应用的权限，请切换账号或联系管理员开通。',
    en: 'Your account does not have permission to access this app. Please switch accounts or contact your administrator.',
  },
  permission_denied: {
    zh: '您的账号暂无访问当前应用的权限，请切换账号或联系管理员开通。',
    en: 'Your account does not have permission to access this app. Please switch accounts or contact your administrator.',
  },
  insufficient_scope: {
    zh: '您的账号暂无访问当前应用的权限，请切换账号或联系管理员开通。',
    en: 'Your account does not have permission to access this app. Please switch accounts or contact your administrator.',
  },
  session_expired: {
    zh: '登录状态已过期，请重新完成登录。',
    en: 'Your sign-in session has expired. Please sign in again.',
  },
  unauthorized: {
    zh: '登录状态已失效，请重新完成登录。',
    en: 'Your sign-in session is no longer active. Please sign in again.',
  },
  unauthenticated: {
    zh: '登录状态已失效，请重新完成登录。',
    en: 'Your sign-in session is no longer active. Please sign in again.',
  },
  token_expired: {
    zh: '登录状态已过期，请重新完成登录。',
    en: 'Your sign-in session has expired. Please sign in again.',
  },
  invalid_token: {
    zh: '登录凭证已失效，请重新发起登录。',
    en: 'Your sign-in session is no longer valid. Please sign in again.',
  },
  invalid_grant: {
    zh: '本次登录授权已过期，请重新发起登录。',
    en: 'This sign-in authorization has expired. Please sign in again.',
  },
  state_mismatch: {
    zh: '登录请求已失效或过期，请刷新页面后重新发起登录。',
    en: 'Your sign-in request has expired or is no longer valid. Please refresh the page and try again.',
  },
  invalid_state: {
    zh: '登录请求已失效或过期，请刷新页面后重新发起登录。',
    en: 'Your sign-in request has expired or is no longer valid. Please refresh the page and try again.',
  },
  invalid_request: {
    zh: '登录请求已失效，请刷新页面后重新发起登录。',
    en: 'Your sign-in request could not be processed. Please refresh the page and try again.',
  },
  invalid_client: {
    zh: '当前应用登录配置异常，请联系管理员检查后重试。',
    en: 'Sign-in for this application is not configured properly. Please contact your administrator.',
  },
  redirect_uri_mismatch: {
    zh: '登录跳转地址配置异常，请联系管理员检查后重试。',
    en: 'The sign-in return address is not configured properly. Please contact your administrator.',
  },
  embed_ticket_expired: {
    zh: '快捷登录凭证已过期，请刷新页面后重新进入。',
    en: 'Your quick sign-in pass has expired. Please refresh the page to reconnect.',
  },
  embed_ticket_invalid: {
    zh: '快捷登录凭证已失效，请刷新页面后重新进入。',
    en: 'Your quick sign-in pass is no longer valid. Please refresh the page to reconnect.',
  },

  // 10. Rate limit, network & server
  rate_limited: {
    zh: '操作过于频繁，请稍候片刻后再试。',
    en: 'Too many requests in a short time. Please wait a moment and try again.',
  },
  too_many_requests: {
    zh: '操作过于频繁，请稍候片刻后再试。',
    en: 'Too many requests in a short time. Please wait a moment and try again.',
  },
  throttled: {
    zh: '操作过于频繁，请稍候片刻后再试。',
    en: 'Too many requests in a short time. Please wait a moment and try again.',
  },
  network_error: {
    zh: '网络连接异常，暂时无法连接登录服务。请检查网络设置后重试。',
    en: 'Unable to reach the sign-in service. Please check your internet connection and try again.',
  },
  timeout: {
    zh: '连接登录服务超时，请检查网络后重试。',
    en: 'The connection timed out. Please check your network and try again.',
  },
  request_timeout: {
    zh: '连接登录服务超时，请检查网络后重试。',
    en: 'The connection timed out. Please check your network and try again.',
  },
  service_unavailable: {
    zh: '登录服务暂时繁忙，请稍候片刻再试；如持续异常请联系管理员。',
    en: 'The sign-in service is temporarily busy. Please try again in a moment, or contact your administrator if the issue persists.',
  },
  internal_error: {
    zh: '登录服务暂时繁忙，请稍候片刻再试；如持续异常请联系管理员。',
    en: 'The sign-in service is temporarily busy. Please try again in a moment, or contact your administrator if the issue persists.',
  },
  internal_server_error: {
    zh: '登录服务暂时繁忙，请稍候片刻再试；如持续异常请联系管理员。',
    en: 'The sign-in service is temporarily busy. Please try again in a moment, or contact your administrator if the issue persists.',
  },
  bad_gateway: {
    zh: '登录服务暂时繁忙，请稍候片刻再试；如持续异常请联系管理员。',
    en: 'The sign-in service is temporarily busy. Please try again in a moment, or contact your administrator if the issue persists.',
  },
  gateway_timeout: {
    zh: '登录服务响应超时，请稍候片刻再试。',
    en: 'The sign-in service took too long to respond. Please try again shortly.',
  },
};

const IDP_SCENE_FALLBACKS: Readonly<Record<IdpErrorScene, BilingualMessage>> = {
  login: {
    zh: '登录未能完成，请检查填写信息后重试；如问题持续存在，请联系管理员。',
    en: 'Sign-in could not be completed. Please check your details and try again, or contact your administrator.',
  },
  sms: {
    zh: '短信验证暂未成功，请核对手机号与验证码后重试。',
    en: 'SMS verification could not be completed. Please check your phone number and code and try again.',
  },
  captcha: {
    zh: '图形验证码加载或校验失败，请点击图片刷新后重试。',
    en: 'Verification image check failed. Click the image to refresh and try again.',
  },
  qr: {
    zh: '扫码登录暂未成功，请点击“刷新二维码”重新尝试。',
    en: 'QR sign-in could not be completed. Click "Refresh QR" to try again.',
  },
  totp: {
    zh: '两步验证未通过，请重新输入身份验证器中最新的 6 位动态码。',
    en: 'Two-factor verification failed. Please enter the latest 6-digit code from your authenticator app.',
  },
  register: {
    zh: '注册未能完成，请检查填写信息后重试，或联系管理员协助。',
    en: 'Registration could not be completed. Please review your details and try again, or contact your administrator.',
  },
  reset: {
    zh: '密码重置未能完成，请检查填写信息后重试。',
    en: 'Password reset could not be completed. Please verify your details and try again.',
  },
  session: {
    zh: '登录状态已失效，请刷新页面后重新登录。',
    en: 'Your sign-in session is no longer active. Please refresh the page and sign in again.',
  },
  init: {
    zh: '登录页面初始化失败，请检查网络连接并刷新页面重试。',
    en: 'Unable to load sign-in options. Please check your connection and refresh the page.',
  },
};

/**
 * ADR-017 Human-Centered Auth Error Localizer:
 * Maps raw FyraBase error codes, API errors, network exceptions, and technical strings
 * into warm, actionable zh-CN / en-US messages with ZERO developer jargon.
 */
export function localizeIdpError(
  rawCodeOrMessage: unknown,
  locale: IdpLoginLocale | string = 'zh-CN',
  scene?: IdpErrorScene,
): string {
  const loc = normalizeIdpLocale(locale);
  const info = extractIdpErrorInfo(rawCodeOrMessage);
  const { code, message, status, retryAfterSeconds, captchaRequired } = info;

  // Risk-escalated credential failure: tell user both credentials + captcha next step
  if (
    captchaRequired &&
    (code === 'invalid_credentials' ||
      code === 'invalid_username_or_password' ||
      code === 'wrong_password' ||
      code === 'bad_credentials')
  ) {
    return loc === 'en-US'
      ? 'Incorrect account or password. Please check your details and enter the verification image characters below.'
      : '账号或密码不正确，请核对后重新输入，并填写下方图形验证码。';
  }

  // Rate-limit with explicit retry seconds
  if (
    retryAfterSeconds &&
    (code === 'sms_rate_limited' ||
      code === 'sms_cooldown' ||
      code === 'sms_too_frequent' ||
      code === 'rate_limited' ||
      code === 'too_many_requests' ||
      status === 429)
  ) {
    if (scene === 'sms' || code.startsWith('sms_')) {
      return loc === 'en-US'
        ? `You have requested codes too frequently. Please wait ${retryAfterSeconds} seconds before trying again.`
        : `验证码发送过于频繁，请 ${retryAfterSeconds} 秒后再重新获取。`;
    }
    return loc === 'en-US'
      ? `Too many requests in a short time. Please wait ${retryAfterSeconds} seconds and try again.`
      : `操作过于频繁，请 ${retryAfterSeconds} 秒后再试。`;
  }

  // 1. Direct canonical code lookup
  if (code && IDP_ERROR_CODE_MAP[code]) {
    return pickMsg(IDP_ERROR_CODE_MAP[code], loc);
  }

  // 2. Pattern matching over raw message / compound codes
  const combined = `${code} ${message}`.trim();
  if (combined) {
    // Platform-only accounts
    if (
      /platform[-_\s]?only|platform[-_\s]?admin[-_\s]?only|platform[-_\s]?account.*(?:tenant|workspace|denied|forbidden|not allowed)|仅(?:限)?平台|平台(?:专用|管理)?账号/i.test(
        combined,
      )
    ) {
      return pickMsg(IDP_ERROR_CODE_MAP.platform_only_account, loc);
    }

    // Tenant context / domain jargon
    if (
      /租户上下文|租户域|tenant[\s_-]*(?:context|domain|scope)|no[\s_-]*tenant|not a member of (?:this )?tenant/i.test(
        combined,
      )
    ) {
      return pickMsg(IDP_ERROR_CODE_MAP.tenant_context_required, loc);
    }
    if (/tenant[\s_-]*(?:disabled|suspended|inactive)|组织已(?:停用|禁用)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.tenant_disabled, loc);
    }

    // Captcha
    if (/captcha[\s_-]*required|需要(?:图形)?验证码/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.captcha_required, loc);
    }
    if (/captcha.*(?:expir)|图形验证码已过期/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.captcha_expired, loc);
    }
    if (/captcha.*(?:invalid|incorrect|wrong|mismatch|fail)|图形验证码(?:错误|有误|无效)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.captcha_invalid, loc);
    }
    if (/captcha.*(?:image|load|challenge|svg|data url)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.captcha_load_failed, loc);
    }

    // SMS
    if (/phone[\s_-]*not[\s_-]*(?:registered|found|bound|linked)|手机号(?:未|尚未)(?:注册|绑定)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.phone_not_registered, loc);
    }
    if (/invalid[\s_-]*phone|phone.*format|手机号格式/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.invalid_phone, loc);
    }
    if (/sms.*(?:expir)|短信验证码已过期/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.sms_code_expired, loc);
    }
    if (/sms.*(?:invalid|incorrect|wrong|mismatch)|短信验证码(?:错误|无效)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.sms_code_invalid, loc);
    }
    if (/sms.*(?:rate|limit|cooldown|frequent|too many)|短信.*频繁/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.sms_rate_limited, loc);
    }
    if (/sms.*(?:disabled|not configured|unavailable)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.sms_unavailable, loc);
    }

    // QR & in-memory PKCE verifier
    if (/qr.*(?:expir)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.qr_expired, loc);
    }
    if (/qr.*(?:reject|declin|cancel)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.qr_rejected, loc);
    }
    if (/qr.*(?:consum|already used)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.qr_consumed, loc);
    }
    if (/in-memory pkce|missing.*verifier|code_verifier/i.test(combined)) {
      return pickMsg(
        scene === 'qr' ? IDP_ERROR_CODE_MAP.qr_session_invalid : IDP_ERROR_CODE_MAP.state_mismatch,
        loc,
      );
    }

    // TOTP / MFA
    if (/mfa.*(?:expir|timeout)|challenge.*expir/i.test(combined) && scene === 'totp') {
      return pickMsg(IDP_ERROR_CODE_MAP.mfa_challenge_expired, loc);
    }
    if (/(?:totp|mfa).*(?:invalid|incorrect|wrong|mismatch)|动态(?:口令|验证码)(?:错误|无效)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.totp_invalid, loc);
    }
    if (/mfa.*(?:expir|invalid.*token|timeout)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.mfa_challenge_expired, loc);
    }

    // Register & Password policy
    if (/(?:email|account|user|username).*already (?:exists|registered|taken|in use)|已被(?:注册|占用)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.email_already_exists, loc);
    }
    if (/domain.*(?:not allowed|forbidden|restricted)|邮箱后缀/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.email_domain_not_allowed, loc);
    }
    if (/invit(?:e|ation).*(?:required)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.invite_required, loc);
    }
    if (/invit(?:e|ation).*(?:invalid|expir)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.invite_expired, loc);
    }
    if (/email.*code.*expir|邮箱验证码已过期/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.email_code_expired, loc);
    }
    if (/email.*code.*(?:invalid|incorrect|wrong)|邮箱验证码(?:错误|无效)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.email_code_invalid, loc);
    }
    if (/password.*(?:too short|weak|policy|complexity|at least)|密码(?:长度|强度|不符合)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.weak_password, loc);
    }
    if (/same password|password.*reus/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.same_password, loc);
    }

    // Credentials & Account state
    if (/invalid (?:username|email|account|password|credentials)|incorrect (?:username|password)|账号或密码|用户名或密码/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.invalid_credentials, loc);
    }
    if (/account.*lock|locked out|账号已(?:临时)?锁定/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.account_locked, loc);
    }
    if (/account.*(?:disabled|suspended|inactive|banned)|账号已(?:停用|禁用|冻结)/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.account_disabled, loc);
    }
    if (/pending[\s_-]*approval|等待审核|待审核/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.pending_approval, loc);
    }

    // OIDC / PKCE / embed-ticket / state jargon
    if (/\boidc\b|\bpkce\b|code_challenge|state mismatch|invalid_grant|embed[-_]?ticket|redirect_uri/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.state_mismatch, loc);
    }

    // Rate limit
    if (/too many requests|rate[\s_-]*limit|throttl|操作(?:过于)?频繁/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.rate_limited, loc);
    }

    // Network & Timeout
    if (
      /failed to fetch|networkerror|network request failed|load failed|err_network|econnrefused|econnreset|enotfound|etimedout|timed?[\s_-]*out|abort/i.test(
        combined,
      )
    ) {
      return pickMsg(IDP_ERROR_CODE_MAP.network_error, loc);
    }

    // Access denied / not found
    if (/access[\s_-]*denied|forbidden|permission[\s_-]*denied|无权/i.test(combined)) {
      return pickMsg(IDP_ERROR_CODE_MAP.access_denied, loc);
    }
    if (/not found/i.test(combined) && scene === 'reset') {
      return pickMsg(IDP_ERROR_CODE_MAP.account_not_found, loc);
    }
  }

  // 3. HTTP status fallbacks (never expose raw HTTP 4xx/5xx numbers)
  if (typeof status === 'number') {
    if (status === 401) {
      if (scene === 'login') return pickMsg(IDP_ERROR_CODE_MAP.invalid_credentials, loc);
      if (scene === 'totp') return pickMsg(IDP_ERROR_CODE_MAP.totp_invalid, loc);
      return pickMsg(IDP_ERROR_CODE_MAP.session_expired, loc);
    }
    if (status === 403) {
      return pickMsg(IDP_ERROR_CODE_MAP.access_denied, loc);
    }
    if (status === 404 && scene === 'reset') {
      return pickMsg(IDP_ERROR_CODE_MAP.account_not_found, loc);
    }
    if (status === 409 && scene === 'register') {
      return pickMsg(IDP_ERROR_CODE_MAP.email_already_exists, loc);
    }
    if (status === 429) {
      return pickMsg(IDP_ERROR_CODE_MAP.rate_limited, loc);
    }
    if (status >= 500) {
      return pickMsg(IDP_ERROR_CODE_MAP.service_unavailable, loc);
    }
  }

  // 4. Clean scene fallback — guarantees zero developer jargon or raw snake_case leakage
  return pickMsg(IDP_SCENE_FALLBACKS[scene ?? 'login'], loc);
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
  let lastGlobalError: { raw: unknown; scene: IdpErrorScene } | null = null;
  let lastMfaError: unknown | null = null;
  let lastQrError: unknown | null = null;
  let lastNoticeKey:
    | 'smsSentNotice'
    | 'emailCodeSentNotice'
    | 'resetSuccess'
    | 'pendingApprovalNotice'
    | null = null;
  const lastCaptchaErrors: Partial<Record<CaptchaScene, unknown>> = {};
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
    delete lastCaptchaErrors[scene];
    patchCaptcha(scene, { visible: true, loading: true, error: null });
    try {
      const challenge = await client.iam.createCaptchaChallenge({ scene });
      const safeImageDataUrl = sanitizeCaptchaImageDataUrl(challenge.imageDataUrl);
      if (!safeImageDataUrl) {
        throw new Error('captcha_load_failed');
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
      lastCaptchaErrors[scene] = err;
      const message = localizeIdpError(err, state.locale, 'captcha');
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
    delete lastCaptchaErrors[scene];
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
    lastQrError = null;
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
          lastQrError = 'qr_session_invalid';
          patch({
            qr: {
              ...state.qr,
              status: 'error',
              error: localizeIdpError('qr_session_invalid', state.locale, 'qr'),
            },
          });
          return;
        }
        lastQrError = null;
        patch({ qr: { ...state.qr, status: 'exchanging', confirmCode: st.confirm_code, error: null } });
        const exchanged = await client.iam.exchangeQrChallenge(active.challenge_id, {
          code_verifier: verifier,
          device_name: options.qrDeviceName || 'Fyra Web IdP',
        });
        lastGlobalError = null;
        patch({
          qr: { ...state.qr, status: 'authenticated', error: null },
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
        lastQrError = null;
        patch({
          qr: {
            ...state.qr,
            status: st.status,
            confirmCode: st.confirm_code,
            error: null,
          },
        });
      } else {
        lastQrError = null;
        patch({
          qr: {
            ...state.qr,
            status: st.status,
            confirmCode: st.confirm_code,
            error: null,
          },
        });
      }
    } catch (err) {
      lastQrError = err;
      const message = localizeIdpError(err, state.locale, 'qr');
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
      lastQrError = null;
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
      lastQrError = err;
      const message = localizeIdpError(err, state.locale, 'qr');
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
        lastMfaError = null;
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
      lastGlobalError = { raw: err, scene: 'login' };
      const message = localizeIdpError(err, state.locale, 'login');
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
      lastNoticeKey = 'smsSentNotice';
      patch({ notice: IDP_LOGIN_I18N[state.locale].smsSentNotice });
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'sms_send')) {
        await settleConsumedCaptcha('sms_send', true);
      }
    } catch (err) {
      const apiErr = err as Partial<FyraxbaseApiError>;
      lastGlobalError = { raw: err, scene: 'sms' };
      const message = localizeIdpError(err, state.locale, 'sms');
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
    lastGlobalError = null;
    lastNoticeKey = null;
    patch({ submitting: true, error: null, notice: null, phoneNotRegistered: false });
    try {
      const res = await client.iam.loginWithSmsCode({
        phone: input.phone.trim(),
        code: input.code.trim(),
      });
      if (res.mfa_required && res.mfa_challenge_token) {
        lastMfaError = null;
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
      lastGlobalError = { raw: err, scene: 'sms' };
      const message = localizeIdpError(err, state.locale, 'sms');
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
    lastMfaError = null;
    patch({ mfa: { ...state.mfa, verifying: true, error: null } });
    try {
      const res = await client.iam.verifyTotp({
        code: code.trim(),
        mfa_challenge_token: state.mfa.challengeToken,
      });
      lastGlobalError = null;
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
      lastMfaError = err;
      const message = localizeIdpError(err, state.locale, 'totp');
      patch({ mfa: { ...state.mfa, verifying: false, error: message } });
      options.onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    }
  };

  const closeMfaModal = () => {
    lastMfaError = null;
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
      lastNoticeKey = 'emailCodeSentNotice';
      patch({ notice: IDP_LOGIN_I18N[state.locale].emailCodeSentNotice });
      // Reset consumed captcha immediately so subsequent submitRegister never resubmits it
      clearCaptcha('register');
    } catch (err) {
      lastGlobalError = { raw: err, scene: 'register' };
      const message = localizeIdpError(err, state.locale, 'register');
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
        lastNoticeKey = res.message ? 'pendingApprovalNotice' : null;
        patch({
          submitting: false,
          pendingApprovalRequestId: res.requestId || 'pending',
          notice: res.message ? IDP_LOGIN_I18N[state.locale].pendingApprovalNotice : null,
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
      lastGlobalError = { raw: err, scene: 'register' };
      const message = localizeIdpError(err, state.locale, 'register');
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
      lastNoticeKey = 'smsSentNotice';
      patch({ notice: IDP_LOGIN_I18N[state.locale].smsSentNotice });
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'password_reset')) {
        await settleConsumedCaptcha('password_reset', true);
      }
    } catch (err) {
      lastGlobalError = { raw: err, scene: 'reset' };
      const message = localizeIdpError(err, state.locale, 'reset');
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
    lastGlobalError = null;
    lastNoticeKey = null;
    patch({ submitting: true, error: null, notice: null });
    try {
      await client.iam.confirmSmsPasswordReset({
        phone: input.phone.trim(),
        code: input.code.trim(),
        newPassword: input.newPassword,
        ...(input.username?.trim() ? { username: input.username.trim() } : {}),
      });
      lastNoticeKey = 'resetSuccess';
      patch({
        submitting: false,
        activeView: 'login',
        loginTab: 'password',
        notice: IDP_LOGIN_I18N[state.locale].resetSuccess,
      });
    } catch (err) {
      lastGlobalError = { raw: err, scene: 'reset' };
      const message = localizeIdpError(err, state.locale, 'reset');
      patch({ submitting: false, error: message });
      throw err;
    }
  };

  const sendEmailResetCode = async (input: {
    username: string;
    email: string;
    captchaAnswer?: string;
  }): Promise<void> => {
    lastGlobalError = null;
    lastNoticeKey = null;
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
      lastNoticeKey = 'emailCodeSentNotice';
      patch({ notice: IDP_LOGIN_I18N[state.locale].emailCodeSentNotice });
      if (sentCaptcha || isSceneAlwaysRequired(state.authOptions, 'password_reset')) {
        await settleConsumedCaptcha('password_reset', true);
      }
    } catch (err) {
      lastGlobalError = { raw: err, scene: 'reset' };
      const message = localizeIdpError(err, state.locale, 'reset');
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
    lastGlobalError = null;
    lastNoticeKey = null;
    patch({ submitting: true, error: null, notice: null });
    try {
      await client.iam.confirmEmailPasswordReset({
        username: input.username.trim(),
        email: input.email.trim(),
        code: input.code.trim(),
        newPassword: input.newPassword,
        ...(options.scope ? { scope: options.scope } : {}),
      });
      lastNoticeKey = 'resetSuccess';
      patch({
        submitting: false,
        activeView: 'login',
        loginTab: 'password',
        notice: IDP_LOGIN_I18N[state.locale].resetSuccess,
      });
    } catch (err) {
      lastGlobalError = { raw: err, scene: 'reset' };
      const message = localizeIdpError(err, state.locale, 'reset');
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
    lastGlobalError = null;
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
    lastGlobalError = null;
    lastNoticeKey = null;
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
    const nextLocale = normalizeIdpLocale(locale);
    const nextCaptchas: Record<CaptchaScene, IdpCaptchaFieldState> = {
      login: { ...state.captchas.login },
      sms_send: { ...state.captchas.sms_send },
      register: { ...state.captchas.register },
      password_reset: { ...state.captchas.password_reset },
    };
    for (const scene of ['login', 'sms_send', 'register', 'password_reset'] as const) {
      if (nextCaptchas[scene].error && lastCaptchaErrors[scene] !== undefined) {
        nextCaptchas[scene].error = localizeIdpError(
          lastCaptchaErrors[scene],
          nextLocale,
          'captcha',
        );
      }
    }
    patch({
      locale: nextLocale,
      ...(state.error && lastGlobalError
        ? { error: localizeIdpError(lastGlobalError.raw, nextLocale, lastGlobalError.scene) }
        : {}),
      ...(state.notice && lastNoticeKey
        ? { notice: IDP_LOGIN_I18N[nextLocale][lastNoticeKey] }
        : {}),
      captchas: nextCaptchas,
      ...(state.mfa.error && lastMfaError !== null
        ? { mfa: { ...state.mfa, error: localizeIdpError(lastMfaError, nextLocale, 'totp') } }
        : {}),
      ...(state.qr.error && lastQrError !== null
        ? { qr: { ...state.qr, error: localizeIdpError(lastQrError, nextLocale, 'qr') } }
        : {}),
    });
  };

  const init = async (): Promise<IdpLoginState> => {
    if (destroyed || state.guard.guardBlocked) {
      return { ...state };
    }
    lastGlobalError = null;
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

      let callbackErrorText: string | null = null;
      if (intent.authCallbackError) {
        lastGlobalError = { raw: intent.authCallbackError, scene: 'login' };
        callbackErrorText = localizeIdpError(intent.authCallbackError, state.locale, 'login');
      }

      patch({
        initializing: false,
        optionsLoaded: true,
        authOptions: opts,
        clientBranding: sanitizedBranding,
        accentColor: nextAccent,
        loginTab: resolvedTab,
        resetTab: defaultResetTab,
        error: callbackErrorText,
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
      lastGlobalError = { raw: err, scene: 'init' };
      const message = localizeIdpError(err, state.locale, 'init');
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
