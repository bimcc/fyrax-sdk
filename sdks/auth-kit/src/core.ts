import {
  createFyraxbaseExternalAppClient,
  type AuthProviderHint,
  type FetchLike,
  type OAuth2TokenSet,
  type OidcUserInfo,
} from '@fyraopen/fyrax-sdk';
import {
  createFyraEmbedAuthController,
  createFyraEmbedBridge,
  isEmbeddedInFyraBox,
  normalizeOrigin,
  type FyraEmbedAuthControllerHandle,
  type FyraEmbedBridgeHandle,
  type FyraEmbedInitContext,
} from '@fyraopen/fyrax-sdk/embed';
import {
  applyFyraPalette,
  DEFAULT_FYRA_PALETTE_ID,
  FYRA_COLOR_PALETTES,
  getFyraPalette,
  type FyraColorPalette,
  type FyraColorPaletteId,
  type FyraThemeMode,
} from '@fyraopen/theme-tokens';

export type FyraAuthMode = 'embedded' | 'standalone';

export type FyraAuthStatus =
  | 'idle'
  | 'initializing'
  | 'authenticated'
  | 'unauthenticated'
  | 'error';

export type FyraAuthLocale = 'zh-CN' | 'en-US';
export type FyraAuthTheme = FyraThemeMode;
export type FyraAuthPaletteId = FyraColorPaletteId;

export type FyraSignInProvider =
  | 'default'
  | 'wecom'
  | 'wechat'
  | 'feishu'
  | 'sms'
  | 'password'
  | 'qr';

export interface FyraAuthUser {
  id?: string | number;
  sub?: string;
  username?: string;
  displayName: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  roleLabel?: string;
  roles?: string[];
  permissions?: string[];
  isAdmin?: boolean;
}

export interface FyraAuthSession {
  user: FyraAuthUser;
  accessToken?: string;
  idToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  mode: FyraAuthMode;
  raw?: unknown;
}

export interface FyraAuthState {
  status: FyraAuthStatus;
  mode: FyraAuthMode;
  isEmbedded: boolean;
  authenticated: boolean;
  user: FyraAuthUser | null;
  session: FyraAuthSession | null;
  theme: FyraAuthTheme;
  paletteId: FyraAuthPaletteId;
  accentColor: string;
  locale: FyraAuthLocale;
  hostChrome: boolean;
  error: string | null;
}

export type OidcPromptValue = 'none' | 'login' | 'select_account' | 'consent';
export type OidcPromptInput = OidcPromptValue | readonly OidcPromptValue[] | string;

export interface OidcDiscoveryMetadataLike {
  issuer?: string | null;
  authorization_endpoint?: string | null;
  end_session_endpoint?: string | null;
}

export interface BuildOidcAuthorizeUrlParams {
  issuer?: string;
  baseUrl?: string;
  authorizationEndpoint?: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
  state?: string;
  nonce?: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  loginHint?: string;
  provider?: FyraSignInProvider | AuthProviderHint;
  prompt?: OidcPromptInput;
  maxAge?: number;
  uiLocales?: string;
}

export interface BuildOidcEndSessionUrlParams {
  issuer?: string;
  endSessionEndpoint?: string;
  clientId?: string;
  postLogoutRedirectUri?: string;
  idTokenHint?: string;
  state?: string;
}

export interface FyraAuthSignOutParams {
  /** Also redirect the browser to FyraBase OIDC end_session_endpoint after local sign-out. */
  federated?: boolean;
  endSessionEndpoint?: string;
  postLogoutRedirectUri?: string;
  idTokenHint?: string;
  state?: string;
}

export interface FyraAuthSignInParams {
  provider?: FyraSignInProvider | AuthProviderHint;
  loginHint?: string;
  returnTo?: string;
  scope?: string;
  redirectUri?: string;
  prompt?: OidcPromptInput;
  maxAge?: number;
}

export interface FyraAuthSignInResult {
  mode: FyraAuthMode;
  authorizeUrl?: string;
  state?: string;
  codeChallenge?: string;
  session?: FyraAuthSession | null;
}

export interface FyraAuthCallbackResult {
  session: FyraAuthSession;
  returnTo?: string;
}

export interface FyraAuthStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FyraAuthKitOptions {
  /** FyraBase control-plane base URL (e.g. "https://fyrax.bimcc.com"). */
  baseUrl: string;
  /** OAuth2 / OIDC client_id registered in FyraBase. */
  clientId: string;
  /** Default OIDC redirect_uri for standalone authorization-code PKCE flows. */
  redirectUri?: string;
  /** OIDC scopes (default: "openid profile email fyraxbase.tenant fyraxbase.roles"). */
  scope?: string;
  /**
   * Explicit allowlist of trusted Fyra host origins for embedded mode
   * (e.g. ["https://fyrax.bimcc.com", "dsh-app://app"]). Wildcard "*" is forbidden.
   */
  allowedHostOrigins?: string[];
  /**
   * Backend exchange callback for 30s single-use embed-tickets.
   * NEVER place client_secret in browser code; forward the ticket to your own BFF.
   */
  exchangeEmbedTicket?: (
    ticket: string,
    context: FyraEmbedInitContext | null,
  ) => Promise<FyraAuthSession | FyraAuthUser | null>;
  /**
   * Optional backend callback to exchange an OIDC authorization code + PKCE verifier
   * (recommended for confidential clients via BFF). When omitted, uses the public
   * PKCE `/api/v1/oauth2/token` + `/api/v1/oauth2/userinfo` flow.
   */
  exchangeAuthorizationCode?: (params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    state: string;
  }) => Promise<FyraAuthSession | FyraAuthUser | null>;
  /** Optional session hydration callback invoked during init(). */
  fetchSession?: () => Promise<FyraAuthSession | FyraAuthUser | null>;
  /** Optional custom session refresh callback. */
  refreshSession?: () => Promise<FyraAuthSession | FyraAuthUser | null>;
  /** Optional sign-out callback (e.g. call BFF logout endpoint). */
  onSignOut?: () => void | Promise<void>;
  /**
   * Optional callback invoked when the host shell broadcasts a `fyra:mfe:event`
   * `session.logout` signal (after local auth-kit session state is cleared).
   */
  onSessionLogout?: (payload: unknown, hostOrigin?: string) => void | Promise<void>;
  /**
   * Optional dirty-state guard blocking automatic workspace switches in embedded mode
   * while unsaved user edits exist.
   */
  isDirty?: () => boolean;
  /** Invoked when a host workspace switch arrives while `isDirty()` returns `true`. */
  onDeferredWorkspaceSwitch?: (ctx: FyraEmbedInitContext, hostOrigin: string) => void;
  /** Optional guest application identifier forwarded on embedded ticket refresh RPCs. */
  appId?: string;
  /** Optional navigation handler (defaults to window.location.assign). */
  navigate?: (url: string) => void;
  /** Optional Fetch implementation (for tests or custom runtimes). */
  fetch?: FetchLike;
  /** Initial visual theme ("light" | "dark"). */
  initialTheme?: FyraAuthTheme;
  /** Initial accent color palette ("indigo" | "ocean" | "emerald" | "violet" | "amber"). */
  initialPaletteId?: FyraAuthPaletteId;
  /** Initial interface locale ("zh-CN" | "en-US"). */
  initialLocale?: FyraAuthLocale;
  /** Override auto-detected mode ("embedded" | "standalone"). */
  forceMode?: FyraAuthMode;
  /** Optional sessionStorage override (for tests or non-browser runtimes). */
  storage?: FyraAuthStorageLike;
  /** Automatically apply theme/palette tokens onto document.documentElement (default: true). */
  syncDocumentTheme?: boolean;
  /** Automatically call init() right after construction (default: false). */
  autoInit?: boolean;
}

export interface FyraAuthKit {
  readonly options: Readonly<{
    baseUrl: string;
    clientId: string;
    redirectUri?: string;
    scope: string;
  }>;
  getState: () => FyraAuthState;
  subscribe: (listener: (state: FyraAuthState) => void) => () => void;
  init: () => Promise<FyraAuthState>;
  signIn: (params?: FyraAuthSignInParams) => Promise<FyraAuthSignInResult>;
  handleCallback: (callbackUrl?: string) => Promise<FyraAuthCallbackResult>;
  refreshSession: () => Promise<FyraAuthSession | null>;
  signOut: (params?: FyraAuthSignOutParams) => Promise<void>;
  buildEndSessionUrl: (
    params?: Omit<BuildOidcEndSessionUrlParams, 'issuer' | 'clientId'> & {
      issuer?: string;
      clientId?: string;
    },
  ) => string;
  setTheme: (theme: FyraAuthTheme) => void;
  setPalette: (paletteId: FyraAuthPaletteId) => void;
  setLocale: (locale: FyraAuthLocale) => void;
  setSession: (sessionOrUser: FyraAuthSession | FyraAuthUser | null) => void;
  getEmbedBridge: () => FyraEmbedBridgeHandle | null;
  getEmbedAuthController: () => FyraEmbedAuthControllerHandle<FyraAuthSession> | null;
  destroy: () => void;
}

interface StoredPkceTransaction {
  codeVerifier: string;
  state: string;
  nonce: string;
  redirectUri: string;
  returnTo?: string;
  createdAt: number;
}

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const ADMIN_ROLE_KEYS = new Set([
  'admin',
  'platform_admin',
  'tenant_admin',
  'super_admin',
  'owner',
  'system_admin',
]);

export const FYRA_AUTH_PALETTES: readonly FyraColorPalette[] = FYRA_COLOR_PALETTES;

export const AUTH_KIT_I18N = {
  'zh-CN': {
    signInDefault: '使用 Fyra 账号登录',
    signInWecom: '企业微信登录',
    signInWechat: '微信登录',
    signInFeishu: '飞书登录',
    signInSms: '短信验证码登录',
    signInPassword: '账号密码登录',
    signInQr: '扫码登录',
    cardTitle: '登录到应用',
    cardSubtitle: '使用 Fyra 统一账号安全登录',
    cardFooter: '由统一安全登录中心提供保护，本应用不会获取或保存您的密码',
    signInCardAriaLabel: 'Fyra 统一登录',
    orContinueWith: '或选择快捷登录方式',
    loadingSession: '正在确认您的登录状态...',
    forbiddenTitle: '无权访问当前页面',
    forbiddenDesc: '您当前的账号暂无权限访问此页面。请切换其他账号，或联系管理员为您开通权限。',
    errorTitle: '登录遇到了一点问题',
    retrySignIn: '重新登录',
    myAppsAndOrders: '我的应用与订单',
    accountAndSecurity: '账号与安全',
    appearance: '外观主题',
    light: '浅色',
    dark: '深色',
    accentColor: '主题配色',
    language: '界面语言',
    adminConsole: '进入 FyraBase 管理台 ↗',
    switchAccount: '更换账号',
    signOut: '退出登录',
    memberFallback: '成员',
  },
  'en-US': {
    signInDefault: 'Sign in with Fyra',
    signInWecom: 'Sign in with WeCom',
    signInWechat: 'Sign in with WeChat',
    signInFeishu: 'Sign in with Feishu',
    signInSms: 'Sign in with SMS',
    signInPassword: 'Sign in with Password',
    signInQr: 'Sign in with QR Code',
    cardTitle: 'Sign in to continue',
    cardSubtitle: 'Sign in securely with your Fyra account',
    cardFooter: 'Protected by Fyra unified sign-in — this app never sees or stores your password',
    signInCardAriaLabel: 'Fyra Sign-In',
    orContinueWith: 'Or continue with',
    loadingSession: 'Checking your sign-in status...',
    forbiddenTitle: 'Access Restricted',
    forbiddenDesc: 'Your account does not have access to this page. Please switch accounts or ask your administrator for permission.',
    errorTitle: 'Unable to Sign In',
    retrySignIn: 'Try Again',
    myAppsAndOrders: 'My Apps & Orders',
    accountAndSecurity: 'Account & Security',
    appearance: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    accentColor: 'Accent Color',
    language: 'Language',
    adminConsole: 'FyraBase Admin Console ↗',
    switchAccount: 'Switch Account',
    signOut: 'Sign Out',
    memberFallback: 'Member',
  },
} as const;

const KNOWN_ROLE_LABELS: Readonly<Record<string, Readonly<{ zh: string; en: string }>>> = {
  platform_admin: { zh: '平台管理员', en: 'Platform Admin' },
  tenant_admin: { zh: '组织管理员', en: 'Organization Admin' },
  super_admin: { zh: '超级管理员', en: 'Super Admin' },
  system_admin: { zh: '系统管理员', en: 'System Admin' },
  admin: { zh: '管理员', en: 'Admin' },
  owner: { zh: '负责人', en: 'Owner' },
  member: { zh: '成员', en: 'Member' },
  viewer: { zh: '只读成员', en: 'Viewer' },
  guest: { zh: '访客', en: 'Guest' },
};

export function formatAuthRoleLabel(
  role?: string | null,
  locale: FyraAuthLocale | string = 'zh-CN',
): string {
  const raw = String(role ?? '').trim();
  if (!raw) return '';
  const loc = normalizeAuthLocale(locale);
  const key = raw.toLowerCase();
  const known = KNOWN_ROLE_LABELS[key];
  if (known) {
    return loc === 'en-US' ? known.en : known.zh;
  }
  // Avoid leaking raw snake_case role identifiers when no localized label is supplied
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(raw)) {
    return loc === 'en-US'
      ? raw
          .split('_')
          .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
          .join(' ')
      : AUTH_KIT_I18N['zh-CN'].memberFallback;
  }
  return raw;
}

const AUTH_KIT_JARGON_RE =
  /\boidc\b|\bpkce\b|\bs256\b|\bidp\b|\btotp\b|code_challenge|code_verifier|redirect_uri|embed[-_]?ticket|租户上下文|租户域|\bhttp\s*[45]\d{2}\b|\bhttp\s*\d{3}\b|allowedHostOrigins|exchangeEmbedTicket|failed to fetch|networkerror|typeerror:|adr-\d+|\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/i;

/**
 * ADR-017 Human-Centered Auth Error Localizer for business applications:
 * Ensures end users see warm, actionable zh-CN / en-US copy with ZERO developer jargon.
 */
export function localizeAuthKitError(
  rawError: unknown,
  locale: FyraAuthLocale | string = 'zh-CN',
): string {
  const loc = normalizeAuthLocale(locale);
  let code = '';
  let message = '';
  let status: number | undefined;

  if (typeof rawError === 'string') {
    const trimmed = rawError.trim();
    message = trimmed;
    if (/^[a-z0-9][a-z0-9_.:-]*$/i.test(trimmed)) {
      code = trimmed.toLowerCase();
    }
  } else if (rawError && typeof rawError === 'object') {
    const obj = rawError as Record<string, unknown>;
    const details =
      obj.details && typeof obj.details === 'object'
        ? (obj.details as Record<string, unknown>)
        : undefined;
    code = String(
      (typeof obj.code === 'string' && obj.code.trim()) ||
        (typeof obj.error === 'string' && obj.error.trim()) ||
        (typeof details?.code === 'string' && details.code.trim()) ||
        '',
    ).toLowerCase();
    message = String(
      (typeof obj.message === 'string' && obj.message.trim()) ||
        (typeof obj.error_description === 'string' && obj.error_description.trim()) ||
        '',
    );
    if (typeof obj.status === 'number' && Number.isFinite(obj.status)) {
      status = obj.status;
    } else if (typeof obj.statusCode === 'number' && Number.isFinite(obj.statusCode)) {
      status = obj.statusCode;
    }
  }

  if (status === undefined) {
    const m = `${code} ${message}`.match(/\b(?:http[_-]?|status(?:\s+code)?\s*[:=]?\s*)(\d{3})\b/i);
    if (m) status = Number(m[1]);
  }

  const combined = `${code} ${message}`.trim();

  // Platform-only accounts
  if (
    /platform[-_\s]?only|platform[-_\s]?admin[-_\s]?only|platform[-_\s]?account.*(?:tenant|workspace|denied|forbidden|not allowed)|仅(?:限)?平台|平台(?:专用|管理)?账号/i.test(
      combined,
    )
  ) {
    return loc === 'en-US'
      ? 'This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.'
      : '该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。';
  }

  // Tenant / org context issues
  if (
    /租户上下文|租户域|tenant[\s_-]*(?:context|domain|scope)|no[\s_-]*tenant|user_not_in_tenant/i.test(
      combined,
    )
  ) {
    return loc === 'en-US'
      ? 'Your account is not linked to an active organization for this app. Please check your account or ask an administrator for access.'
      : '当前账号尚未加入对应组织，暂时无法进入该应用。请切换账号，或联系管理员为您开通访问权限。';
  }

  // User cancelled
  if (/wecom_cancelled|feishu_cancelled|login_cancelled|user_cancelled|\bcancell?ed\b/i.test(combined)) {
    return loc === 'en-US'
      ? 'Sign-in was cancelled. Click below whenever you are ready to try again.'
      : '您已取消本次登录，如需继续请点击下方按钮重新登录。';
  }

  // Permission / access denied
  if (/access_denied|forbidden|permission_denied|insufficient_scope/i.test(combined) || status === 403) {
    return loc === 'en-US'
      ? 'Your account does not have permission to access this app. Please switch accounts or contact your administrator.'
      : '您的账号暂无权限访问当前应用，请更换账号或联系管理员为您开通权限。';
  }

  // Embedded host / integration setup issues
  if (/exchangeembedticket|allowedhostorigins/i.test(combined)) {
    return loc === 'en-US'
      ? 'Sign-in could not be initialized in this window. Please refresh the page or contact your administrator.'
      : '当前页面的快捷登录未能正常初始化，请刷新页面重试或联系管理员。';
  }

  // Embed ticket expired / invalid
  if (/embed[-_\s]?ticket/i.test(combined)) {
    return loc === 'en-US'
      ? 'Your quick sign-in pass has expired. Please refresh the page or click sign in again.'
      : '快捷登录凭证已过期或失效，请刷新页面或点击下方按钮重新登录。';
  }

  // Callback state / PKCE / OIDC / authorization code expired or mismatch
  if (
    /state[\s_-]*mismatch|invalid_state|invalid_grant|missing authorization code|code_challenge|code_verifier|\boidc\b|\bpkce\b|redirect_uri/i.test(
      combined,
    )
  ) {
    return loc === 'en-US'
      ? 'This sign-in request has expired or is no longer valid. Please click below to sign in again.'
      : '本次登录请求已失效或过期，请点击下方按钮重新登录。';
  }

  // Session expired / invalid session
  if (
    /session_expired|unauthorized|unauthenticated|token_expired|invalid_token|valid session/i.test(
      combined,
    ) ||
    status === 401
  ) {
    return loc === 'en-US'
      ? 'Your sign-in session has expired. Please sign in again to continue.'
      : '您的登录状态已过期，请重新登录以继续使用。';
  }

  // Rate limited
  if (/rate_limited|too_many_requests|throttl/i.test(combined) || status === 429) {
    return loc === 'en-US'
      ? 'Too many sign-in attempts in a short time. Please wait a moment and try again.'
      : '操作过于频繁，请稍候片刻后再试。';
  }

  // Network / timeout
  if (
    /failed to fetch|networkerror|network request failed|load failed|err_network|econnrefused|econnreset|enotfound|etimedout|timed?[\s_-]*out|abort/i.test(
      combined,
    )
  ) {
    return loc === 'en-US'
      ? 'Unable to connect to the sign-in service. Please check your internet connection and try again.'
      : '网络连接异常，暂时无法连接登录服务。请检查网络设置后重试。';
  }

  // Server 5xx
  if (
    /service_unavailable|internal_error|internal_server_error|bad_gateway|gateway_timeout/i.test(
      combined,
    ) ||
    (typeof status === 'number' && status >= 500)
  ) {
    return loc === 'en-US'
      ? 'The sign-in service is temporarily busy. Please try again in a moment, or contact your administrator.'
      : '登录服务暂时繁忙，请稍候片刻再试；如持续异常请联系管理员。';
  }

  return loc === 'en-US'
    ? 'Sign-in could not be completed. Please try again, or contact your administrator if the issue persists.'
    : '暂时无法完成登录，请点击下方按钮重试；如问题持续存在，请联系管理员。';
}

/**
 * Sanitizes an error string before rendering in UI: any raw developer jargon,
 * HTTP status code, or backend snake_case code is mapped through `localizeAuthKitError`.
 */
export function sanitizeAuthKitDisplayError(
  raw: string | null | undefined,
  locale: FyraAuthLocale | string = 'zh-CN',
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (AUTH_KIT_JARGON_RE.test(trimmed)) {
    return localizeAuthKitError(trimmed, locale);
  }
  return trimmed;
}

export function normalizeAuthLocale(raw?: string | null): FyraAuthLocale {
  if (!raw) return 'zh-CN';
  const lowered = raw.trim().toLowerCase();
  if (lowered.startsWith('en')) return 'en-US';
  return 'zh-CN';
}

function isSafeRelativeUrl(trimmed: string): boolean {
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

export function sanitizeSafeImageUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return undefined;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    return isSafeRelativeUrl(trimmed) ? trimmed : undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or dangerous URLs (javascript:, vbscript:, data:text/html, data:image/svg+xml)
  }
  return undefined;
}

export function sanitizeSafeLinkUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/')) {
    return isSafeRelativeUrl(trimmed) ? trimmed : undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject unsafe protocols
  }
  return undefined;
}

export function sanitizeAccentHex(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Generates a concise avatar monogram supporting both CJK names (last 2 CJK chars for
 * 3+ char names, full 1-2 CJK chars otherwise) and Latin/alphanumeric names.
 */
export function getAvatarMonogram(displayName?: string | null, username?: string | null): string {
  const source = String(displayName || username || '').trim();
  if (!source) return 'U';
  const cjkChars = source.match(/[\u4e00-\u9fff]/g);
  if (cjkChars && cjkChars.length > 0) {
    if (cjkChars.length <= 2) {
      return cjkChars.join('');
    }
    return cjkChars.slice(-2).join('');
  }
  const parts = source
    .split(/[\s._-]+/)
    .map((p) => p.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function isFyraAdminUser(user?: FyraAuthUser | null, explicitOverride?: boolean): boolean {
  if (typeof explicitOverride === 'boolean') return explicitOverride;
  if (!user) return false;
  if (user.isAdmin === true) return true;
  if (Array.isArray(user.roles)) {
    for (const role of user.roles) {
      const normalized = String(role || '').trim().toLowerCase();
      if (ADMIN_ROLE_KEYS.has(normalized) || normalized.endsWith('_admin') || normalized.endsWith(':admin')) {
        return true;
      }
    }
  }
  return false;
}

export function userHasAccess(
  user: FyraAuthUser | null,
  requireRoles?: readonly string[],
  requirePermissions?: readonly string[],
): boolean {
  if (!user) return false;
  if (requireRoles && requireRoles.length > 0) {
    const userRoles = new Set((user.roles ?? []).map((r) => String(r).trim()));
    if (!requireRoles.some((req) => userRoles.has(req))) {
      return false;
    }
  }
  if (requirePermissions && requirePermissions.length > 0) {
    const userPerms = new Set((user.permissions ?? []).map((p) => String(p).trim()));
    if (!requirePermissions.every((req) => userPerms.has(req))) {
      return false;
    }
  }
  return true;
}

export function getProviderButtonLabel(
  provider: FyraSignInProvider,
  locale: FyraAuthLocale = 'zh-CN',
): string {
  const dict = AUTH_KIT_I18N[locale] ?? AUTH_KIT_I18N['zh-CN'];
  switch (provider) {
    case 'wecom':
      return dict.signInWecom;
    case 'wechat':
      return dict.signInWechat;
    case 'feishu':
      return dict.signInFeishu;
    case 'sms':
      return dict.signInSms;
    case 'password':
      return dict.signInPassword;
    case 'qr':
      return dict.signInQr;
    case 'default':
    default:
      return dict.signInDefault;
  }
}

function randomBase64Url(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function normalizeUserRecord(raw: FyraAuthUser): FyraAuthUser {
  const safeAvatar = sanitizeSafeImageUrl(raw.avatarUrl);
  return {
    ...raw,
    displayName: raw.displayName || raw.username || raw.email || raw.sub || 'User',
    ...(safeAvatar ? { avatarUrl: safeAvatar } : { avatarUrl: undefined }),
  };
}

function normalizeSessionResult(
  result: FyraAuthSession | FyraAuthUser | null | undefined,
  mode: FyraAuthMode,
): FyraAuthSession | null {
  if (!result) return null;
  if ('user' in result && result.user && typeof result.user === 'object') {
    return {
      ...result,
      mode: result.mode ?? mode,
      user: normalizeUserRecord(result.user),
    };
  }
  return {
    user: normalizeUserRecord(result as FyraAuthUser),
    mode,
  };
}

function userInfoToAuthUser(info: OidcUserInfo): FyraAuthUser {
  return normalizeUserRecord({
    id: info.sub,
    sub: info.sub,
    username: info.preferred_username,
    displayName: info.name || info.preferred_username || info.sub,
    tenantId: info.tenant_id,
    tenantCode: info.tenant_code,
    roles: info.roles ?? [],
    permissions: info.permissions ?? [],
  });
}

function tokensToSession(
  tokens: OAuth2TokenSet,
  info: OidcUserInfo,
  mode: FyraAuthMode,
): FyraAuthSession {
  const expiresAt =
    typeof tokens.expires_in === 'number' && tokens.expires_in > 0
      ? Date.now() + tokens.expires_in * 1000
      : undefined;
  return {
    user: userInfoToAuthUser(info),
    accessToken: tokens.access_token,
    idToken: tokens.id_token,
    refreshToken: tokens.refresh_token,
    expiresAt,
    mode,
    raw: { tokens, userInfo: info },
  };
}

export function pkceStorageKeyForClient(clientId: string): string {
  return `fyra_auth_pkce:${clientId.trim()}`;
}

const VALID_OIDC_PROMPT_VALUES = new Set<OidcPromptValue>([
  'none',
  'login',
  'select_account',
  'consent',
]);

function isLoopbackOidcHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

function assertSafeOidcHttpUrl(raw: string, fieldName: string): URL {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f\s\\#]/.test(trimmed)) {
    throw new Error(`${fieldName} must be a valid https: (or loopback http:) URL without fragments.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${fieldName} must be a valid absolute URL.`);
  }
  if (parsed.username || parsed.password || parsed.hash) {
    throw new Error(`${fieldName} must not contain credentials or fragments.`);
  }
  const proto = parsed.protocol.toLowerCase();
  if (proto === 'https:') {
    if (!parsed.hostname) {
      throw new Error(`${fieldName} must include a hostname.`);
    }
    return parsed;
  }
  if (proto === 'http:' && isLoopbackOidcHost(parsed.hostname)) {
    return parsed;
  }
  throw new Error(`${fieldName} must use https: (or http://127.0.0.1 / http://localhost for local dev).`);
}

function normalizeOidcPrompt(prompt?: OidcPromptInput): string | undefined {
  if (prompt === undefined || prompt === null) return undefined;
  const rawTokens = Array.isArray(prompt)
    ? prompt.flatMap((item) => String(item ?? '').trim().split(/\s+/))
    : String(prompt).trim().split(/\s+/);
  const tokens = rawTokens.filter(Boolean);
  if (tokens.length === 0) return undefined;
  const out: OidcPromptValue[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!VALID_OIDC_PROMPT_VALUES.has(token as OidcPromptValue)) {
      throw new Error(`Invalid OIDC prompt value "${token}".`);
    }
    if (!seen.has(token)) {
      seen.add(token);
      out.push(token as OidcPromptValue);
    }
  }
  if (seen.has('none') && seen.size > 1) {
    throw new Error('OIDC prompt "none" cannot be combined with other prompt values.');
  }
  return out.join(' ');
}

function normalizeOidcMaxAge(maxAge?: number): string | undefined {
  if (maxAge === undefined || maxAge === null) return undefined;
  if (typeof maxAge !== 'number' || !Number.isInteger(maxAge) || maxAge < 0) {
    throw new Error('OIDC maxAge must be a non-negative integer.');
  }
  return String(maxAge);
}

/**
 * Resolve the OIDC RP-Initiated Logout `end_session_endpoint` from an
 * `/.well-known/openid-configuration` discovery document, falling back to
 * `<issuer>/api/v1/oauth2/logout`.
 */
export function resolveEndSessionEndpoint(
  discovery?: OidcDiscoveryMetadataLike | null,
  fallbackIssuer?: string,
): string {
  const advertised = typeof discovery?.end_session_endpoint === 'string'
    ? discovery.end_session_endpoint.trim()
    : '';
  if (advertised) {
    return assertSafeOidcHttpUrl(advertised, 'end_session_endpoint').toString();
  }
  const issuer =
    (typeof discovery?.issuer === 'string' && discovery.issuer.trim()) ||
    String(fallbackIssuer ?? '').trim();
  if (!issuer) {
    throw new Error('resolveEndSessionEndpoint requires discovery.end_session_endpoint or a fallbackIssuer.');
  }
  const parsedIssuer = assertSafeOidcHttpUrl(issuer, 'issuer');
  return `${parsedIssuer.toString().replace(/\/+$/, '')}/api/v1/oauth2/logout`;
}

/**
 * Build a standards-compliant OIDC RP-Initiated Logout 1.0 URL
 * (`end_session_endpoint`, defaulting to `<issuer>/api/v1/oauth2/logout`).
 */
export function buildOidcEndSessionUrl(params: BuildOidcEndSessionUrlParams): string {
  const endpointRaw = params.endSessionEndpoint?.trim()
    ? assertSafeOidcHttpUrl(params.endSessionEndpoint, 'endSessionEndpoint').toString()
    : resolveEndSessionEndpoint(null, params.issuer);
  const target = new URL(endpointRaw);

  const clientId = params.clientId?.trim();
  if (clientId) {
    target.searchParams.set('client_id', clientId);
  }
  if (params.postLogoutRedirectUri !== undefined && params.postLogoutRedirectUri.trim() !== '') {
    const safePostLogout = assertSafeOidcHttpUrl(
      params.postLogoutRedirectUri,
      'postLogoutRedirectUri',
    ).toString();
    target.searchParams.set('post_logout_redirect_uri', safePostLogout);
  }
  const idTokenHint = params.idTokenHint?.trim();
  if (idTokenHint) {
    target.searchParams.set('id_token_hint', idTokenHint);
  }
  const state = params.state?.trim();
  if (state) {
    target.searchParams.set('state', state);
  }
  return target.toString();
}

/**
 * Build a standards-compliant OIDC Core 1.0 Authorization Request URL supporting
 * `prompt` (`none` | `login` | `select_account` | `consent`) and `max_age` (incl. `0`).
 */
export function buildOidcAuthorizeUrl(params: BuildOidcAuthorizeUrlParams): string {
  const clientId = String(params.clientId ?? '').trim();
  if (!clientId) {
    throw new Error('buildOidcAuthorizeUrl requires a non-empty clientId.');
  }
  const redirectUri = String(params.redirectUri ?? '').trim();
  if (!redirectUri) {
    throw new Error('buildOidcAuthorizeUrl requires a non-empty redirectUri.');
  }

  let endpointRaw: string;
  if (params.authorizationEndpoint?.trim()) {
    endpointRaw = assertSafeOidcHttpUrl(
      params.authorizationEndpoint,
      'authorizationEndpoint',
    ).toString();
  } else {
    const issuerRaw = (params.issuer ?? params.baseUrl ?? '').trim();
    if (!issuerRaw) {
      throw new Error('buildOidcAuthorizeUrl requires issuer, baseUrl, or authorizationEndpoint.');
    }
    const parsedIssuer = assertSafeOidcHttpUrl(issuerRaw, 'issuer');
    endpointRaw = `${parsedIssuer.toString().replace(/\/+$/, '')}/api/v1/oauth2/authorize`;
  }

  const target = new URL(endpointRaw);
  target.searchParams.set('client_id', clientId);
  target.searchParams.set('redirect_uri', redirectUri);
  target.searchParams.set('response_type', 'code');
  target.searchParams.set(
    'scope',
    params.scope?.trim() || 'openid profile email fyraxbase.tenant fyraxbase.roles',
  );
  if (params.state?.trim()) target.searchParams.set('state', params.state.trim());
  if (params.nonce?.trim()) target.searchParams.set('nonce', params.nonce.trim());
  if (params.codeChallenge?.trim()) {
    target.searchParams.set('code_challenge', params.codeChallenge.trim());
    target.searchParams.set('code_challenge_method', params.codeChallengeMethod || 'S256');
  }
  if (params.loginHint?.trim()) target.searchParams.set('login_hint', params.loginHint.trim());
  if (params.provider && params.provider !== 'default' && String(params.provider).trim()) {
    target.searchParams.set('provider', String(params.provider).trim());
  }
  const normalizedPrompt = normalizeOidcPrompt(params.prompt);
  if (normalizedPrompt) {
    target.searchParams.set('prompt', normalizedPrompt);
  }
  const normalizedMaxAge = normalizeOidcMaxAge(params.maxAge);
  if (normalizedMaxAge !== undefined) {
    target.searchParams.set('max_age', normalizedMaxAge);
  }
  if (params.uiLocales?.trim()) {
    target.searchParams.set('ui_locales', params.uiLocales.trim());
  }
  return target.toString();
}

function resolveDefaultStorage(): FyraAuthStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

function stripUrlTicketParam(): string | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  try {
    const url = new URL(window.location.href);
    const ticket = url.searchParams.get('ticket')?.trim() || '';
    if (!ticket) return null;
    url.searchParams.delete('ticket');
    if (typeof window.history?.replaceState === 'function') {
      window.history.replaceState(window.history.state, '', url.toString());
    }
    return ticket;
  } catch {
    return null;
  }
}

export function createFyraAuthKit(options: FyraAuthKitOptions): FyraAuthKit {
  const baseUrl = String(options.baseUrl ?? '').trim().replace(/\/+$/, '');
  const clientId = String(options.clientId ?? '').trim();
  if (!baseUrl) {
    throw new Error('createFyraAuthKit requires a non-empty baseUrl.');
  }
  if (!clientId) {
    throw new Error('createFyraAuthKit requires a non-empty clientId.');
  }

  const defaultScope =
    options.scope?.trim() || 'openid profile email fyraxbase.tenant fyraxbase.roles';
  const mode: FyraAuthMode = options.forceMode ?? (isEmbeddedInFyraBox() ? 'embedded' : 'standalone');
  const syncDocumentTheme = options.syncDocumentTheme !== false;
  const storage = options.storage ?? resolveDefaultStorage();
  const pkceKey = pkceStorageKeyForClient(clientId);

  const externalClient = createFyraxbaseExternalAppClient({
    baseUrl,
    clientId,
    redirectUri: options.redirectUri,
    fetch: options.fetch,
  });

  const initialTheme: FyraAuthTheme = options.initialTheme === 'dark' ? 'dark' : 'light';
  const initialPalette = getFyraPalette(options.initialPaletteId ?? DEFAULT_FYRA_PALETTE_ID);
  const initialLocale: FyraAuthLocale = normalizeAuthLocale(options.initialLocale);

  let state: FyraAuthState = {
    status: 'idle',
    mode,
    isEmbedded: mode === 'embedded',
    authenticated: false,
    user: null,
    session: null,
    theme: initialTheme,
    paletteId: initialPalette.id,
    accentColor: initialTheme === 'dark' ? initialPalette.dark : initialPalette.light,
    locale: initialLocale,
    hostChrome: mode === 'embedded',
    error: null,
  };

  let bridge: FyraEmbedBridgeHandle | null = null;
  let embedController: FyraEmbedAuthControllerHandle<FyraAuthSession> | null = null;
  let inFlightRefreshPromise: Promise<FyraAuthSession | null> | null = null;
  let lastRawError: unknown | null = null;
  let destroyed = false;
  const listeners = new Set<(next: FyraAuthState) => void>();

  const emitState = () => {
    const snapshot = { ...state };
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  };

  const patchState = (partial: Partial<FyraAuthState>) => {
    state = { ...state, ...partial };
    emitState();
  };

  const applyThemeSideEffect = (
    theme: FyraAuthTheme,
    paletteId: FyraAuthPaletteId,
    explicitAccent?: string,
  ) => {
    if (!syncDocumentTheme || typeof document === 'undefined') return;
    applyFyraPalette(paletteId, theme);
    if (explicitAccent && sanitizeAccentHex(explicitAccent)) {
      document.documentElement.style.setProperty('--fyra-accent', explicitAccent);
    }
  };

  const applySessionToState = (
    sessionOrUser: FyraAuthSession | FyraAuthUser | null,
    syncController = true,
  ): FyraAuthSession | null => {
    const normalized = normalizeSessionResult(sessionOrUser, mode);
    if (syncController && embedController) {
      embedController.setSession(normalized, {
        workspaceId: normalized?.user.workspaceId ?? null,
      });
    }
    if (normalized) {
      lastRawError = null;
      patchState({
        status: 'authenticated',
        authenticated: true,
        user: normalized.user,
        session: normalized,
        error: null,
      });
    } else {
      patchState({
        status: 'unauthenticated',
        authenticated: false,
        user: null,
        session: null,
      });
    }
    return normalized;
  };

  const setSession = (sessionOrUser: FyraAuthSession | FyraAuthUser | null) => {
    applySessionToState(sessionOrUser, true);
  };

  const applyHostVisualContext = (ctx: FyraEmbedInitContext) => {
    const nextTheme: FyraAuthTheme = ctx.theme === 'dark' ? 'dark' : 'light';
    const nextPal = getFyraPalette(ctx.paletteId ?? state.paletteId);
    const safeAccent = sanitizeAccentHex(ctx.accentColor);
    const nextAccent = safeAccent ?? (nextTheme === 'dark' ? nextPal.dark : nextPal.light);
    const nextLocale = normalizeAuthLocale(ctx.locale || state.locale);
    applyThemeSideEffect(nextTheme, nextPal.id, safeAccent);
    patchState({
      theme: nextTheme,
      paletteId: nextPal.id,
      accentColor: nextAccent,
      locale: nextLocale,
      hostChrome: typeof ctx.hostChrome === 'boolean' ? ctx.hostChrome : state.hostChrome,
    });
  };

  const readStoredPkce = (): StoredPkceTransaction | null => {
    if (!storage) return null;
    try {
      const raw = storage.getItem(pkceKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredPkceTransaction>;
      if (
        typeof parsed.codeVerifier === 'string' &&
        typeof parsed.state === 'string' &&
        typeof parsed.redirectUri === 'string'
      ) {
        return {
          codeVerifier: parsed.codeVerifier,
          state: parsed.state,
          nonce: typeof parsed.nonce === 'string' ? parsed.nonce : '',
          redirectUri: parsed.redirectUri,
          returnTo: typeof parsed.returnTo === 'string' ? parsed.returnTo : undefined,
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        };
      }
    } catch {
      // Malformed storage entry
    }
    return null;
  };

  const clearStoredPkce = () => {
    if (!storage) return;
    try {
      storage.removeItem(pkceKey);
    } catch {
      // Ignore
    }
  };

  const resolveRedirectUri = (override?: string): string => {
    const candidate = override?.trim() || options.redirectUri?.trim();
    if (candidate) return candidate;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${window.location.pathname}`;
    }
    throw new Error('redirectUri is required for standalone OIDC PKCE sign-in.');
  };

  const signIn = async (params: FyraAuthSignInParams = {}): Promise<FyraAuthSignInResult> => {
    if (mode === 'embedded' && embedController && options.exchangeEmbedTicket) {
      const session = await embedController.refreshSession({ reason: 'manual', force: true });
      return { mode: 'embedded', session };
    }

    const redirectUri = resolveRedirectUri(params.redirectUri);
    const pkce = await externalClient.generatePkce();
    const stateToken = randomBase64Url(24);
    const nonce = randomBase64Url(24);

    if (storage) {
      const tx: StoredPkceTransaction = {
        codeVerifier: pkce.codeVerifier,
        state: stateToken,
        nonce,
        redirectUri,
        ...(params.returnTo ? { returnTo: params.returnTo } : {}),
        createdAt: Date.now(),
      };
      storage.setItem(pkceKey, JSON.stringify(tx));
    }

    const providerHint: AuthProviderHint | undefined =
      params.provider && params.provider !== 'default'
        ? (params.provider as AuthProviderHint)
        : undefined;
    const normalizedPrompt = normalizeOidcPrompt(params.prompt);
    const normalizedMaxAge = normalizeOidcMaxAge(params.maxAge);

    const baseAuthorizeUrl = externalClient.buildAuthorizeUrl({
      redirectUri,
      scope: params.scope?.trim() || defaultScope,
      state: stateToken,
      nonce,
      codeChallenge: pkce.codeChallenge,
      codeChallengeMethod: pkce.codeChallengeMethod,
      ...(params.loginHint?.trim() ? { loginHint: params.loginHint.trim() } : {}),
      ...(providerHint ? { provider: providerHint } : {}),
    });
    const authorizeParsed = new URL(baseAuthorizeUrl);
    if (normalizedPrompt) {
      authorizeParsed.searchParams.set('prompt', normalizedPrompt);
    }
    if (normalizedMaxAge !== undefined) {
      authorizeParsed.searchParams.set('max_age', normalizedMaxAge);
    }
    const authorizeUrl = authorizeParsed.toString();

    if (options.navigate) {
      options.navigate(authorizeUrl);
    } else if (typeof window !== 'undefined' && window.location?.assign) {
      window.location.assign(authorizeUrl);
    }

    return {
      mode: 'standalone',
      authorizeUrl,
      state: stateToken,
      codeChallenge: pkce.codeChallenge,
    };
  };

  const handleCallback = async (callbackUrl?: string): Promise<FyraAuthCallbackResult> => {
    const rawUrl =
      callbackUrl || (typeof window !== 'undefined' ? window.location.href : '');
    if (!rawUrl) {
      throw new Error('callbackUrl is required to handle OIDC callback.');
    }
    const parsed = new URL(rawUrl, 'https://localhost');
    const errorCode = parsed.searchParams.get('error');
    const errorDescription = parsed.searchParams.get('error_description');
    const code = parsed.searchParams.get('code')?.trim() || '';
    const returnedState = parsed.searchParams.get('state')?.trim() || '';

    const stored = readStoredPkce();
    // Always clean PKCE verifier + state from sessionStorage immediately
    clearStoredPkce();

    if (errorCode) {
      const rawMessage = errorDescription || errorCode;
      lastRawError = { code: errorCode, message: rawMessage };
      patchState({
        status: 'error',
        authenticated: false,
        user: null,
        session: null,
        error: localizeAuthKitError(lastRawError, state.locale),
      });
      throw new Error(`OIDC callback error: ${rawMessage}`);
    }
    if (!code) {
      const message = 'Missing authorization code in OIDC callback URL.';
      lastRawError = message;
      patchState({ status: 'error', error: localizeAuthKitError(message, state.locale) });
      throw new Error(message);
    }
    if (!stored || !returnedState || stored.state !== returnedState) {
      const message = 'OIDC state mismatch or missing PKCE transaction.';
      lastRawError = 'state_mismatch';
      patchState({
        status: 'error',
        authenticated: false,
        user: null,
        session: null,
        error: localizeAuthKitError('state_mismatch', state.locale),
      });
      throw new Error(message);
    }

    lastRawError = null;
    patchState({ status: 'initializing', error: null });
    try {
      let session: FyraAuthSession | null = null;
      if (options.exchangeAuthorizationCode) {
        const result = await options.exchangeAuthorizationCode({
          code,
          codeVerifier: stored.codeVerifier,
          redirectUri: stored.redirectUri,
          state: returnedState,
        });
        session = normalizeSessionResult(result, 'standalone');
      } else {
        const tokens = await externalClient.exchangeAuthorizationCode({
          code,
          redirectUri: stored.redirectUri,
          codeVerifier: stored.codeVerifier,
        });
        const userInfo = await externalClient.getUserInfo(tokens.access_token);
        session = tokensToSession(tokens, userInfo, 'standalone');
      }
      if (!session) {
        throw new Error('Authorization code exchange did not return a valid session.');
      }
      setSession(session);
      return { session, ...(stored.returnTo ? { returnTo: stored.returnTo } : {}) };
    } catch (err) {
      lastRawError = err;
      patchState({
        status: 'error',
        authenticated: false,
        user: null,
        session: null,
        error: localizeAuthKitError(err, state.locale),
      });
      throw err;
    }
  };

  const refreshSession = async (): Promise<FyraAuthSession | null> => {
    if (inFlightRefreshPromise) {
      return inFlightRefreshPromise;
    }
    const run = (async (): Promise<FyraAuthSession | null> => {
      try {
        if (options.refreshSession) {
          const refreshed = await options.refreshSession();
          return applySessionToState(refreshed, true);
        }
        if (mode === 'embedded' && embedController && options.exchangeEmbedTicket) {
          return await embedController.refreshSession({ reason: 'manual', force: true });
        }
        if (state.session?.refreshToken) {
          const tokens = await externalClient.refreshToken(state.session.refreshToken);
          const userInfo = await externalClient.getUserInfo(tokens.access_token);
          const nextSession = tokensToSession(tokens, userInfo, mode);
          return applySessionToState(nextSession, true);
        }
        if (options.fetchSession) {
          const fetched = await options.fetchSession();
          return applySessionToState(fetched, true);
        }
        return state.session;
      } catch (err) {
        lastRawError = err;
        patchState({
          status: 'unauthenticated',
          authenticated: false,
          user: null,
          session: null,
          error: localizeAuthKitError(err, state.locale),
        });
        return null;
      }
    })();

    inFlightRefreshPromise = run;
    try {
      return await run;
    } finally {
      if (inFlightRefreshPromise === run) {
        inFlightRefreshPromise = null;
      }
    }
  };

  const buildEndSessionUrl = (
    params: Omit<BuildOidcEndSessionUrlParams, 'issuer' | 'clientId'> & {
      issuer?: string;
      clientId?: string;
    } = {},
  ): string =>
    buildOidcEndSessionUrl({
      issuer: params.issuer ?? baseUrl,
      endSessionEndpoint: params.endSessionEndpoint,
      clientId: params.clientId ?? clientId,
      postLogoutRedirectUri: params.postLogoutRedirectUri,
      idTokenHint: params.idTokenHint ?? state.session?.idToken,
      state: params.state,
    });

  const signOut = async (params?: FyraAuthSignOutParams): Promise<void> => {
    const priorIdToken = state.session?.idToken;
    clearStoredPkce();
    embedController?.clearSession();
    lastRawError = null;
    try {
      await options.onSignOut?.();
    } finally {
      patchState({
        status: 'unauthenticated',
        authenticated: false,
        user: null,
        session: null,
        error: null,
      });
    }
    if (params?.federated) {
      const endSessionUrl = buildOidcEndSessionUrl({
        issuer: baseUrl,
        endSessionEndpoint: params.endSessionEndpoint,
        clientId,
        postLogoutRedirectUri: params.postLogoutRedirectUri,
        idTokenHint: params.idTokenHint ?? priorIdToken,
        state: params.state,
      });
      if (options.navigate) {
        options.navigate(endSessionUrl);
      } else if (typeof window !== 'undefined' && window.location?.assign) {
        window.location.assign(endSessionUrl);
      }
    }
  };

  const setTheme = (theme: FyraAuthTheme) => {
    const resolved: FyraAuthTheme = theme === 'dark' ? 'dark' : 'light';
    const pal = getFyraPalette(state.paletteId);
    const accentColor = resolved === 'dark' ? pal.dark : pal.light;
    applyThemeSideEffect(resolved, pal.id);
    patchState({ theme: resolved, accentColor });
  };

  const setPalette = (paletteId: FyraAuthPaletteId) => {
    const pal = getFyraPalette(paletteId);
    const accentColor = state.theme === 'dark' ? pal.dark : pal.light;
    applyThemeSideEffect(state.theme, pal.id);
    patchState({ paletteId: pal.id, accentColor });
  };

  const setLocale = (locale: FyraAuthLocale) => {
    const normalized = normalizeAuthLocale(locale);
    patchState({
      locale: normalized,
      ...(state.error && lastRawError !== null
        ? { error: localizeAuthKitError(lastRawError, normalized) }
        : {}),
    });
  };

  const init = async (): Promise<FyraAuthState> => {
    if (destroyed) return { ...state };
    lastRawError = null;
    patchState({ status: 'initializing', error: null });

    if (mode === 'embedded') {
      const allowedHostOrigins = (options.allowedHostOrigins ?? [])
        .map((o) => normalizeOrigin(o))
        .filter((o): o is string => Boolean(o));
      if (allowedHostOrigins.length === 0) {
        const errMsg =
          'Embedded mode requires at least one valid origin in allowedHostOrigins (wildcard "*" is forbidden).';
        lastRawError = errMsg;
        patchState({ status: 'error', error: localizeAuthKitError(errMsg, state.locale) });
        throw new Error(errMsg);
      }

      const urlTicket = stripUrlTicketParam();

      if (!bridge) {
        bridge = createFyraEmbedBridge({
          allowedHostOrigins,
          autoReady: false,
          onContext: (ctx, origin) => {
            applyHostVisualContext(ctx);
            return embedController ? embedController.handleHostContext(ctx, origin).then(() => undefined) : undefined;
          },
          onThemeChange: (nextTheme, _origin, accentColor) => {
            const safeAccent = sanitizeAccentHex(accentColor);
            const pal = getFyraPalette(state.paletteId);
            applyThemeSideEffect(nextTheme, pal.id, safeAccent);
            patchState({
              theme: nextTheme,
              accentColor: safeAccent ?? (nextTheme === 'dark' ? pal.dark : pal.light),
            });
          },
          onLocaleChange: (nextLocale) => {
            patchState({ locale: normalizeAuthLocale(nextLocale) });
          },
          onThemeTokensChange: (payload) => {
            const nextTheme: FyraAuthTheme = payload.theme ?? state.theme;
            const nextPal = getFyraPalette(payload.paletteId ?? state.paletteId);
            const safeAccent = sanitizeAccentHex(payload.accentColor);
            applyThemeSideEffect(nextTheme, nextPal.id, safeAccent);
            patchState({
              theme: nextTheme,
              paletteId: nextPal.id,
              accentColor: safeAccent ?? (nextTheme === 'dark' ? nextPal.dark : nextPal.light),
            });
          },
        });
      }

      if (!embedController) {
        embedController = createFyraEmbedAuthController<FyraAuthSession>({
          bridge: () => bridge,
          isEmbedded: true,
          appId: options.appId ?? clientId,
          getSessionWorkspaceId: (s) => s.user.workspaceId ?? null,
          isDirty: options.isDirty,
          onDeferredWorkspaceSwitch: options.onDeferredWorkspaceSwitch,
          exchangeTicket: async (ticket, exCtx) => {
            if (!options.exchangeEmbedTicket) {
              throw new Error('exchangeEmbedTicket callback is required in embedded mode.');
            }
            const exchanged = await options.exchangeEmbedTicket(ticket, exCtx.hostContext);
            return normalizeSessionResult(exchanged, 'embedded');
          },
          onAuthenticated: (session) => {
            applySessionToState(session, false);
          },
          onSessionLogout: async (payload, hostOrigin) => {
            lastRawError = null;
            try {
              await options.onSignOut?.();
            } finally {
              patchState({
                status: 'unauthenticated',
                authenticated: false,
                user: null,
                session: null,
                error: null,
              });
            }
            await options.onSessionLogout?.(payload, hostOrigin);
          },
          onFatalAuthError: (info) => {
            lastRawError = info.error;
            patchState({
              status: 'error',
              authenticated: false,
              user: null,
              session: null,
              error: localizeAuthKitError(info.error, state.locale),
            });
          },
        });
      }

      // Reserve urlTicket synchronously inside bootstrap(), then emit sendReady() immediately
      // without blocking the host handshake on slow config/ticket exchanges.
      const bootPromise = embedController.bootstrap({
        urlTicket,
        restore: options.fetchSession
          ? async () => {
              const existing = await options.fetchSession!();
              return normalizeSessionResult(existing, 'embedded');
            }
          : undefined,
      });

      bridge.sendReady({ capabilities: ['auth-kit'] });

      await bootPromise;

      if (!state.authenticated && state.status === 'initializing') {
        patchState({ status: 'unauthenticated' });
      }
      return { ...state };
    }

    // Standalone mode: detect active OIDC callback matching our clientId PKCE storage
    if (typeof window !== 'undefined' && window.location?.search) {
      const sp = new URLSearchParams(window.location.search);
      const stored = readStoredPkce();
      if (stored && sp.get('code') && sp.get('state') === stored.state) {
        try {
          await handleCallback(window.location.href);
          return { ...state };
        } catch {
          return { ...state };
        }
      }
    }

    if (options.fetchSession) {
      try {
        const existing = await options.fetchSession();
        setSession(existing);
      } catch (err) {
        lastRawError = err;
        patchState({
          status: 'unauthenticated',
          authenticated: false,
          user: null,
          session: null,
          error: localizeAuthKitError(err, state.locale),
        });
      }
    } else {
      patchState({ status: 'unauthenticated' });
    }
    return { ...state };
  };

  const destroy = () => {
    destroyed = true;
    embedController?.destroy();
    embedController = null;
    bridge?.destroy();
    bridge = null;
    inFlightRefreshPromise = null;
    listeners.clear();
  };

  if (options.autoInit) {
    void init();
  }

  return {
    options: Object.freeze({
      baseUrl,
      clientId,
      redirectUri: options.redirectUri,
      scope: defaultScope,
    }),
    getState: () => ({ ...state }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    init,
    signIn,
    handleCallback,
    refreshSession,
    signOut,
    buildEndSessionUrl,
    setTheme,
    setPalette,
    setLocale,
    setSession,
    getEmbedBridge: () => bridge,
    getEmbedAuthController: () => embedController,
    destroy,
  };
}
