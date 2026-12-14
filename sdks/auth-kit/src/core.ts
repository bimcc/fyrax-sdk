import {
  createFyraxbaseExternalAppClient,
  type AuthProviderHint,
  type FetchLike,
  type OAuth2TokenSet,
  type OidcUserInfo,
} from '@fyraopen/fyrax-sdk';
import {
  createFyraEmbedBridge,
  isEmbeddedInFyraBox,
  normalizeOrigin,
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

export interface FyraAuthSignInParams {
  provider?: FyraSignInProvider | AuthProviderHint;
  loginHint?: string;
  returnTo?: string;
  scope?: string;
  redirectUri?: string;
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
  signOut: () => Promise<void>;
  setTheme: (theme: FyraAuthTheme) => void;
  setPalette: (paletteId: FyraAuthPaletteId) => void;
  setLocale: (locale: FyraAuthLocale) => void;
  setSession: (sessionOrUser: FyraAuthSession | FyraAuthUser | null) => void;
  getEmbedBridge: () => FyraEmbedBridgeHandle | null;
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
    cardSubtitle: '通过 FyraBase 统一身份认证安全接入',
    cardFooter: '由 FyraBase OIDC PKCE 提供单点登录保障，本应用不触碰用户密码',
    orContinueWith: '或选择快捷登录方式',
    loadingSession: '正在校验统一身份会话...',
    forbiddenTitle: '无权访问当前页面',
    forbiddenDesc: '您的账号缺少访问此模块所需的角色或权限，请联系租户管理员。',
    errorTitle: '身份认证遇到问题',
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
    cardSubtitle: 'Secured by FyraBase Unified Single Sign-On',
    cardFooter: 'Protected by FyraBase OIDC PKCE — passwords are never handled by this app',
    orContinueWith: 'Or continue with',
    loadingSession: 'Verifying unified identity session...',
    forbiddenTitle: 'Access Restricted',
    forbiddenDesc: 'Your account does not have the required roles or permissions for this page.',
    errorTitle: 'Authentication Error',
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
  let lastConsumedTicket: string | null = null;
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

  const setSession = (sessionOrUser: FyraAuthSession | FyraAuthUser | null) => {
    const normalized = normalizeSessionResult(sessionOrUser, mode);
    if (normalized) {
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
  };

  const consumeEmbedTicket = async (
    ticket: string,
    context: FyraEmbedInitContext | null,
  ): Promise<FyraAuthSession | null> => {
    const cleanTicket = ticket.trim();
    if (!cleanTicket || cleanTicket === lastConsumedTicket) {
      return state.session;
    }
    if (!options.exchangeEmbedTicket) {
      patchState({
        status: 'error',
        error: 'exchangeEmbedTicket callback is required in embedded mode.',
      });
      return null;
    }
    lastConsumedTicket = cleanTicket;
    try {
      const exchanged = await options.exchangeEmbedTicket(cleanTicket, context);
      const normalized = normalizeSessionResult(exchanged, 'embedded');
      setSession(normalized);
      return normalized;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patchState({
        status: 'error',
        authenticated: false,
        user: null,
        session: null,
        error: message,
      });
      return null;
    }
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
    if (mode === 'embedded' && bridge && options.exchangeEmbedTicket) {
      const ack = await bridge.requestRefreshTicket();
      const ticket = typeof ack.ticket === 'string' ? ack.ticket.trim() : '';
      if (ticket) {
        const session = await consumeEmbedTicket(ticket, bridge.getContext());
        return { mode: 'embedded', session };
      }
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

    const authorizeUrl = externalClient.buildAuthorizeUrl({
      redirectUri,
      scope: params.scope?.trim() || defaultScope,
      state: stateToken,
      nonce,
      codeChallenge: pkce.codeChallenge,
      codeChallengeMethod: pkce.codeChallengeMethod,
      ...(params.loginHint?.trim() ? { loginHint: params.loginHint.trim() } : {}),
      ...(providerHint ? { provider: providerHint } : {}),
    });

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
      const message = errorDescription || errorCode;
      patchState({ status: 'error', authenticated: false, user: null, session: null, error: message });
      throw new Error(`OIDC callback error: ${message}`);
    }
    if (!code) {
      const message = 'Missing authorization code in OIDC callback URL.';
      patchState({ status: 'error', error: message });
      throw new Error(message);
    }
    if (!stored || !returnedState || stored.state !== returnedState) {
      const message = 'OIDC state mismatch or missing PKCE transaction.';
      patchState({ status: 'error', authenticated: false, user: null, session: null, error: message });
      throw new Error(message);
    }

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
      const message = err instanceof Error ? err.message : String(err);
      patchState({
        status: 'error',
        authenticated: false,
        user: null,
        session: null,
        error: message,
      });
      throw err;
    }
  };

  const refreshSession = async (): Promise<FyraAuthSession | null> => {
    try {
      if (options.refreshSession) {
        const refreshed = await options.refreshSession();
        const normalized = normalizeSessionResult(refreshed, mode);
        setSession(normalized);
        return normalized;
      }
      if (mode === 'embedded' && bridge && options.exchangeEmbedTicket) {
        const ack = await bridge.requestRefreshTicket();
        const ticket = typeof ack.ticket === 'string' ? ack.ticket.trim() : '';
        if (ticket) {
          return await consumeEmbedTicket(ticket, bridge.getContext());
        }
      }
      if (state.session?.refreshToken) {
        const tokens = await externalClient.refreshToken(state.session.refreshToken);
        const userInfo = await externalClient.getUserInfo(tokens.access_token);
        const nextSession = tokensToSession(tokens, userInfo, mode);
        setSession(nextSession);
        return nextSession;
      }
      if (options.fetchSession) {
        const fetched = await options.fetchSession();
        const normalized = normalizeSessionResult(fetched, mode);
        setSession(normalized);
        return normalized;
      }
      return state.session;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      patchState({
        status: 'unauthenticated',
        authenticated: false,
        user: null,
        session: null,
        error: message,
      });
      return null;
    }
  };

  const signOut = async (): Promise<void> => {
    clearStoredPkce();
    lastConsumedTicket = null;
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
    patchState({ locale: normalized });
  };

  const init = async (): Promise<FyraAuthState> => {
    if (destroyed) return { ...state };
    patchState({ status: 'initializing', error: null });

    if (mode === 'embedded') {
      const allowedHostOrigins = (options.allowedHostOrigins ?? [])
        .map((o) => normalizeOrigin(o))
        .filter((o): o is string => Boolean(o));
      if (allowedHostOrigins.length === 0) {
        const errMsg =
          'Embedded mode requires at least one valid origin in allowedHostOrigins (wildcard "*" is forbidden).';
        patchState({ status: 'error', error: errMsg });
        throw new Error(errMsg);
      }

      const urlTicket = stripUrlTicketParam();
      if (urlTicket && options.exchangeEmbedTicket) {
        await consumeEmbedTicket(urlTicket, null);
      }

      if (!bridge) {
        bridge = createFyraEmbedBridge({
          allowedHostOrigins,
          onInitContext: async (ctx) => {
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
              hostChrome: typeof ctx.hostChrome === 'boolean' ? ctx.hostChrome : true,
            });
            if (ctx.ticket && options.exchangeEmbedTicket) {
              await consumeEmbedTicket(ctx.ticket, ctx);
            }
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
        bridge.sendReady({ capabilities: ['auth-kit'] });
      }

      if (!state.authenticated && options.fetchSession) {
        try {
          const existing = await options.fetchSession();
          setSession(existing);
        } catch (err) {
          patchState({
            status: 'unauthenticated',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } else if (!state.authenticated && state.status === 'initializing') {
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
        patchState({
          status: 'unauthenticated',
          authenticated: false,
          user: null,
          session: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      patchState({ status: 'unauthenticated' });
    }
    return { ...state };
  };

  const destroy = () => {
    destroyed = true;
    bridge?.destroy();
    bridge = null;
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
    setTheme,
    setPalette,
    setLocale,
    setSession,
    getEmbedBridge: () => bridge,
    destroy,
  };
}
