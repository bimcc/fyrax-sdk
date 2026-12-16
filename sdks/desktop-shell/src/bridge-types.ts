/**
 * Canonical renderer <-> main bridge contract (`fyra.desktop-lite.v1`).
 *
 * Pure TypeScript definitions + allowlisted IPC channel constants.
 * Zero Node.js or Electron runtime imports so web/Vue/React apps can import
 * the `/bridge` subpath directly.
 */

export const DESKTOP_LITE_BRIDGE_SCHEMA_VERSION = "fyra.desktop-lite.v1" as const;

export const DESKTOP_LITE_IPC_CHANNELS = Object.freeze({
  GET_APP_INFO: "fyraDesktop:getAppInfo",
  AUTH_GET_SESSION: "fyraDesktop:auth:getSession",
  AUTH_SIGN_IN_PASSWORD: "fyraDesktop:auth:signInPassword",
  AUTH_SEND_SMS_CODE: "fyraDesktop:auth:sendSmsCode",
  AUTH_SIGN_IN_SMS: "fyraDesktop:auth:signInSms",
  AUTH_SIGN_IN_PKCE: "fyraDesktop:auth:signInPkce",
  AUTH_QR_START: "fyraDesktop:auth:qrStart",
  AUTH_QR_STATUS: "fyraDesktop:auth:qrStatus",
  AUTH_QR_CREATE: "fyraDesktop:auth:qrCreate",
  AUTH_QR_POLL: "fyraDesktop:auth:qrPoll",
  AUTH_QR_EXCHANGE: "fyraDesktop:auth:qrExchange",
  AUTH_QR_CANCEL: "fyraDesktop:auth:qrCancel",
  AUTH_QR_STATUS_CHANGED: "fyraDesktop:auth:qrStatusChanged",
  AUTH_TOTP_VERIFY: "fyraDesktop:auth:totpVerify",
  AUTH_TOTP_ENROLL: "fyraDesktop:auth:totpEnroll",
  AUTH_TOTP_VERIFY_ENROLLMENT: "fyraDesktop:auth:totpVerifyEnrollment",
  AUTH_TOTP_DISABLE: "fyraDesktop:auth:totpDisable",
  AUTH_LIST_DESKTOP_SESSIONS: "fyraDesktop:auth:listDesktopSessions",
  AUTH_REVOKE_DESKTOP_SESSION: "fyraDesktop:auth:revokeDesktopSession",
  AUTH_ISSUE_EMBED_TICKET: "fyraDesktop:auth:issueEmbedTicket",
  AUTH_EXCHANGE_APP_TOKEN: "fyraDesktop:auth:exchangeAppToken",
  AUTH_SIGN_OUT: "fyraDesktop:auth:signOut",
  AUTH_SESSION_CHANGED: "fyraDesktop:auth:sessionChanged",
  AUTH_SESSION_LOGOUT: "fyraDesktop:auth:sessionLogout",
  SERVER_GET_STATE: "fyraDesktop:server:getState",
  SERVER_SELECT: "fyraDesktop:server:select",
  SERVER_ADD_CUSTOM: "fyraDesktop:server:addCustom",
  SERVER_REMOVE_CUSTOM: "fyraDesktop:server:removeCustom",
  SERVER_CHANGED: "fyraDesktop:server:changed",
  PORTAL_GET_CATALOG: "fyraDesktop:portal:getCatalog",
  PORTAL_REFRESH_CATALOG: "fyraDesktop:portal:refreshCatalog",
  HARNESS_GET_CONFIG: "fyraDesktop:harness:getConfig",
  HARNESS_BUILD_CONTEXT_HEADERS: "fyraDesktop:harness:buildContextHeaders",
  UPDATER_GET_STATE: "fyraDesktop:updater:getState",
  UPDATER_CHECK_FOR_UPDATES: "fyraDesktop:updater:checkForUpdates",
  SHELL_OPEN_EXTERNAL: "fyraDesktop:shell:openExternal",
  SHELL_NOTIFY: "fyraDesktop:shell:notify",
  SHELL_PICK_FILES: "fyraDesktop:shell:pickFiles",
  WINDOW_MINIMIZE: "fyraDesktop:window:minimize",
  WINDOW_TOGGLE_MAXIMIZE: "fyraDesktop:window:toggleMaximize",
  WINDOW_CLOSE: "fyraDesktop:window:close",
  WINDOW_SET_TITLE: "fyraDesktop:window:setTitle",
} as const);

export type DesktopLiteIpcChannel =
  (typeof DESKTOP_LITE_IPC_CHANNELS)[keyof typeof DESKTOP_LITE_IPC_CHANNELS];

export type DesktopLiteAuthMethod = "password" | "sms" | "pkce" | "qr";

export type DesktopLiteAuthWindowMode = "system-browser" | "embedded-window";

export type DesktopLitePkceProvider = "wecom" | "wechat" | "feishu";

export type DesktopLitePkceTab = "password" | "sms" | "qr" | "register";

export type DesktopLitePkcePrompt = "login" | "select_account";

export type DesktopLiteLocale = "zh-CN" | "en-US";

export type DesktopLiteSessionStorageMode = "os-encrypted" | "memory-only";

export interface DesktopLiteFeaturesInfo {
  chat: boolean;
  filebox: boolean;
  aiSidecar: boolean;
  singleAppMode: boolean;
}

export interface DesktopLiteAppInfo {
  schemaVersion: typeof DESKTOP_LITE_BRIDGE_SCHEMA_VERSION;
  appId: string;
  brandName: string;
  productSubtitle: string;
  version: string;
  platform: string;
  mode: "lite";
  fyraxbaseOrigin: string;
  harnessServerUrl: string;
  deepLinkScheme: string;
  authWindowMode: DesktopLiteAuthWindowMode;
  features: DesktopLiteFeaturesInfo;
}

export interface DesktopLiteUserSnapshot {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  tenantKind?: string;
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
  scope?: string;
  roles: string[];
  permissions: string[];
  actions?: string[];
}

/**
 * Pending second-factor (2FA / MFA) prompt surfaced to the desktop auth UI.
 * Raw `mfa_challenge_token` stays strictly in main-process memory.
 */
export interface DesktopLiteMfaChallenge {
  required: true;
  challengeId: string;
  methods: string[];
  prompt: string;
  expiresAt?: string;
}

/**
 * Sanitized session snapshot exposed to allowlisted renderer origins.
 * Never includes raw access tokens, refresh tokens, MFA challenge tokens, or session cookies.
 */
export interface DesktopLiteSessionSnapshot {
  authenticated: boolean;
  /** True when primary login succeeded and RFC 6238 TOTP 2FA verification is required. */
  mfaRequired?: boolean;
  mfaMethods?: string[];
  mfaChallenge?: DesktopLiteMfaChallenge;
  authMethod?: DesktopLiteAuthMethod;
  sessionId?: string;
  expiresAt?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
  actions?: string[];
  user: DesktopLiteUserSnapshot | null;
  storageMode: DesktopLiteSessionStorageMode;
  updatedAt: string;
}

export interface DesktopLitePasswordSignInInput {
  username: string;
  password: string;
  scope?: string;
}

export interface DesktopLiteSendSmsCodeInput {
  phone: string;
}

export interface DesktopLiteSendSmsCodeResult {
  status: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}

export interface DesktopLiteSmsSignInInput {
  phone: string;
  code: string;
}

export interface DesktopLitePkceSignInOptions {
  clientId?: string;
  deviceName?: string;
  authorizeBaseUrl?: string;
  timeoutMs?: number;
  useDeepLink?: boolean;
  /** Optional enterprise/social IdP shortcut appended cleanly to `/desktop-auth?provider=...`. */
  provider?: DesktopLitePkceProvider;
  /** Optional initial login tab shortcut appended cleanly to `/desktop-auth?tab=...`. */
  tab?: DesktopLitePkceTab;
  /** Optional OIDC prompt parameter (`"login"` or `"select_account"`). Auto-set to `"login"` after explicit sign-out. */
  prompt?: DesktopLitePkcePrompt;
  /**
   * Auth presentation mode:
   * - `"system-browser"` (default per RFC 8252): opens the user's system browser.
   * - `"embedded-window"`: opens a sandboxed first-party BrowserWindow loading `/desktop-auth`
   *   and auto-closes on loopback callback completion (for locked-down/air-gapped intranets).
   */
  authWindowMode?: DesktopLiteAuthWindowMode;
}

export type DesktopLiteQrChallengeStatus =
  | "pending"
  | "scanned"
  | "approved"
  | "rejected"
  | "expired"
  | "consumed"
  | "exchanged"
  | "cancelled";

export interface DesktopLiteQrSignInOptions {
  clientId?: string;
  deviceName?: string;
  /** When true (default), main process polls every `pollIntervalMs` and auto-exchanges on approval. */
  autoPoll?: boolean;
  /** Optional polling interval override in milliseconds (defaults to server `poll_interval_ms` or 2000ms). */
  pollIntervalMs?: number;
}

export interface DesktopLiteQrChallengeCreateOptions {
  clientId?: string;
  deviceName?: string;
}

/**
 * Sanitized QR / 8-char pairing code challenge returned to renderer UI.
 * Never exposes PKCE `code_verifier`.
 */
export interface DesktopLiteQrChallengeSnapshot {
  challengeId: string;
  userCode: string;
  qrUri: string;
  /** Standalone scannable ISO/IEC 18004 SVG markup rendered from `qrUri`. */
  qrSvg?: string;
  /** CSP-safe `data:image/svg+xml;charset=utf-8,...` URL suitable for `<img src="...">`. */
  qrSvgDataUrl?: string;
  status: DesktopLiteQrChallengeStatus;
  confirmCode?: string;
  requiresConfirmCode?: boolean;
  clientId: string;
  clientType: "desktop";
  deviceName: string;
  expiresAt: string;
  pollIntervalMs: number;
}

export interface DesktopLiteQrChallengeInfo {
  challengeId: string;
  userCode: string;
  qrUri: string;
  qrSvg?: string;
  qrSvgDataUrl?: string;
  expiresAt: string;
  pollIntervalMs: number;
}

export interface DesktopLiteQrStatusSnapshot {
  challengeId: string;
  status: DesktopLiteQrChallengeStatus;
  confirmCode?: string;
  requiresConfirmCode?: boolean;
  expiresAt?: string;
}

export type DesktopLiteQrPollResult = DesktopLiteQrStatusSnapshot;

export interface DesktopLiteQrExchangeInput {
  challengeId: string;
  deviceName?: string;
}

export interface DesktopLiteQrStatusEvent extends DesktopLiteQrStatusSnapshot {
  userCode?: string;
  qrUri?: string;
  session?: DesktopLiteSessionSnapshot;
  error?: string;
}

export interface DesktopLiteVerifyTotpInput {
  code: string;
  challengeId?: string;
  /** Optional direct token for standalone Node SDK callers (IPC uses opaque `challengeId`). */
  mfaChallengeToken?: string;
  purpose?: "login_2fa" | "step_up";
}

export type DesktopLiteTotpVerifyInput = DesktopLiteVerifyTotpInput;

export interface DesktopLiteVerifyTotpResult {
  verified: boolean;
  authenticated: boolean;
  session?: DesktopLiteSessionSnapshot;
}

export type DesktopLiteTotpVerifyResult = DesktopLiteVerifyTotpResult;

export interface DesktopLiteTotpEnrollResult {
  secretBase32: string;
  otpauthUri: string;
  qrSvg?: string;
  qrSvgDataUrl?: string;
  issuer: string;
  accountName: string;
  recoveryCodes: string[];
}

export interface DesktopLiteTotpVerifyEnrollmentInput {
  code: string;
}

export interface DesktopLiteTotpVerifyEnrollmentResult {
  enrolled: boolean;
  verified: boolean;
}

export interface DesktopLiteDisableTotpInput {
  currentPassword?: string;
  code?: string;
}

export interface DesktopLiteDisableTotpResult {
  disabled: boolean;
}

export interface DesktopLiteDeviceSession {
  sessionId: string;
  clientId: string;
  clientType?: string;
  deviceName: string;
  subjectId?: string;
  ipAddress?: string;
  location?: string;
  tenantId?: string;
  tenantCode?: string;
  username?: string;
  createdAt?: string;
  lastSeenAt?: string;
  expiresAt?: string;
  revokedAt?: string;
  isCurrent: boolean;
  /** Alias for `isCurrent` preserved for `@fyraopen/desktop-shell` v2.1 callers. */
  current?: boolean;
}

export type DesktopLiteDeviceSessionItem = DesktopLiteDeviceSession;

export interface DesktopLiteDeviceSessionsResult {
  items: DesktopLiteDeviceSession[];
  total: number;
  currentSessionId?: string;
}

export interface DesktopLiteRevokeSessionResult {
  revoked: boolean;
  sessionId: string;
  revokedCurrentSession: boolean;
  /** Alias for `revokedCurrentSession` preserved for `@fyraopen/desktop-shell` v2.1 callers. */
  signedOutCurrent?: boolean;
}

export type DesktopLiteRevokeDeviceSessionResult = DesktopLiteRevokeSessionResult;

export interface DesktopLiteCancelQrResult {
  cancelled: boolean;
  /** Alias for `cancelled` preserved for `@fyraopen/desktop-shell` v2.1 callers. */
  canceled?: boolean;
}

export interface FyraDesktopQrLoginBridge {
  createChallenge(options?: DesktopLiteQrChallengeCreateOptions): Promise<DesktopLiteQrChallengeInfo>;
  pollStatus(challengeId: string): Promise<DesktopLiteQrPollResult>;
  exchange(input: DesktopLiteQrExchangeInput): Promise<DesktopLiteSessionSnapshot>;
  cancel(challengeId?: string): Promise<DesktopLiteCancelQrResult>;
}

export interface DesktopLiteNotifyInput {
  title: string;
  body: string;
  silent?: boolean;
}

export interface DesktopLiteFileFilter {
  name: string;
  extensions: string[];
}

export interface DesktopLitePickFilesOptions {
  title?: string;
  buttonLabel?: string;
  multiSelections?: boolean;
  directories?: boolean;
  filters?: DesktopLiteFileFilter[];
}

export interface DesktopLitePickFilesResult {
  canceled: boolean;
  filePaths: string[];
}

export interface DesktopLiteSessionLogoutEvent {
  protocol: "fyra.mfe.v1";
  type: "fyra:mfe:event";
  topic: "session.logout";
  event: "session.logout";
  payload: {
    reason: "sign_out" | "server_switch" | "session_revoked";
    timestamp: string;
  };
}

export interface DesktopLiteIssueEmbedTicketInput {
  clientId?: string;
  appKey?: string;
  workspaceId?: string;
  moduleKey?: string;
}

export interface DesktopLiteEmbedTicketResult {
  ticket: string;
  clientId: string;
  appKey?: string;
  moduleKey?: string;
  launchUrl?: string;
  embedMode: "redirect" | "iframe";
  allowedOrigins?: string[];
  expiresIn: number;
  expiresAt: string;
}

export interface DesktopLiteExchangeAppTokenInput {
  targetClientId?: string;
  clientId?: string;
  appKey?: string;
  tenantId?: string;
  workspaceId?: string;
  scope?: string;
}

export interface DesktopLiteAppTokenResult {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  expiresAt: string;
  audience: string;
  tenantId?: string;
  workspaceId?: string;
}

export interface DesktopLiteServerProfilePublic {
  id: string;
  name: string;
  builtin: boolean;
  hideUrl: boolean;
  active: boolean;
  fyraxbaseOrigin?: string;
  startUrl?: string;
  harnessServerUrl?: string;
  createdAt?: string;
}

export interface DesktopLiteServerProfilesState {
  activeServerId: string;
  activeServerName: string;
  hideOfficialPreset: boolean;
  profiles: DesktopLiteServerProfilePublic[];
  updatedAt: string;
}

export interface DesktopLiteAddCustomServerInput {
  name: string;
  fyraxbaseOrigin: string;
  startUrl?: string;
  harnessServerUrl?: string;
}

export interface DesktopLitePortalAppSurface {
  enabled: boolean;
  launchUrl?: string;
  entryUrl?: string;
  mode?: string;
}

export interface DesktopLitePortalAppDesktopSurface extends DesktopLitePortalAppSurface {
  protocolUrl?: string;
  downloadUrl?: string;
}

export interface DesktopLitePortalApp {
  appKey: string;
  name: string;
  subtitle?: string;
  category?: string;
  categoryLabel?: string;
  icon?: string;
  accent?: string;
  launchUrl: string;
  origin: string;
  oidcClientId?: string;
  embedMode?: string;
  embedEntryQuery?: string;
  mcpEndpoints: string[];
  workspaceMode?: string;
  passWorkspaceParam?: boolean;
  tags?: string[];
  surfaces: {
    web?: DesktopLitePortalAppSurface;
    desktop: DesktopLitePortalAppDesktopSurface;
    mobile?: DesktopLitePortalAppSurface;
  };
}

export interface DesktopLitePortalCatalogResult {
  enabled: boolean;
  version: number;
  updatedAt?: string;
  fetchedAt: string;
  brandName?: string;
  brandTagline?: string;
  desktopDownloadUrl?: string;
  allowedOrigins: string[];
  apps: DesktopLitePortalApp[];
}

export interface DesktopLiteHarnessConfig {
  enabled: boolean;
  harnessServerUrl: string;
  fyraxbaseOrigin: string;
  appId: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
}

export interface DesktopLiteHarnessContextInput {
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
  appId?: string;
  tenantId?: string;
  tenantName?: string;
}

export interface DesktopLiteHarnessScopeContext {
  workspace_id?: string;
  workspace_code?: string;
  workspace_name?: string;
  tenant_id?: string;
  tenant_name?: string;
  app_id?: string;
}

export interface DesktopLiteHarnessContextResult {
  headers: Record<string, string>;
  scope_context: DesktopLiteHarnessScopeContext;
}

export type DesktopLiteUpdaterStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "error";

export interface DesktopLiteUpdateReleaseInfo {
  id?: string;
  appKey?: string;
  packageName: string;
  version: string;
  platform: string;
  arch: string;
  channel: string;
  filename?: string;
  size?: number;
  sha256?: string;
  sha512?: string;
  downloadUrl?: string;
  notes?: { zh?: string; en?: string };
  publishedAt?: string;
}

export interface DesktopLiteUpdaterState {
  status: DesktopLiteUpdaterStatus;
  enabled: boolean;
  currentVersion: string;
  packageName: string;
  platform: string;
  arch: string;
  channel: string;
  feedUrl: string;
  updateAvailable: boolean;
  checkedAt?: string;
  release?: DesktopLiteUpdateReleaseInfo;
  error?: string;
}

export interface FyraDesktopAuthBridge {
  getSession(): Promise<DesktopLiteSessionSnapshot>;
  signInPassword(input: DesktopLitePasswordSignInInput): Promise<DesktopLiteSessionSnapshot>;
  sendSmsCode(input: DesktopLiteSendSmsCodeInput): Promise<DesktopLiteSendSmsCodeResult>;
  signInSms(input: DesktopLiteSmsSignInInput): Promise<DesktopLiteSessionSnapshot>;
  signInPkce(options?: DesktopLitePkceSignInOptions): Promise<DesktopLiteSessionSnapshot>;
  startQrLogin(options?: DesktopLiteQrSignInOptions): Promise<DesktopLiteQrChallengeSnapshot>;
  getQrLoginStatus(challengeId: string): Promise<DesktopLiteQrStatusSnapshot>;
  exchangeQrLogin(
    challengeIdOrInput: string | DesktopLiteQrExchangeInput
  ): Promise<DesktopLiteSessionSnapshot>;
  cancelQrLogin(challengeId?: string): Promise<DesktopLiteCancelQrResult>;
  onQrStatusChange(callback: (event: DesktopLiteQrStatusEvent) => void): () => void;
  /** Legacy-compatible grouped QR helper namespace preserved for `@fyraopen/desktop-shell` v2.1 callers. */
  readonly qrLogin: FyraDesktopQrLoginBridge;
  verifyTotp(input: DesktopLiteVerifyTotpInput): Promise<DesktopLiteVerifyTotpResult>;
  /** Alias for `verifyTotp` preserved for `@fyraopen/desktop-shell` v2.1 callers. */
  totpVerify(input: DesktopLiteTotpVerifyInput): Promise<DesktopLiteTotpVerifyResult>;
  enrollTotp(): Promise<DesktopLiteTotpEnrollResult>;
  verifyTotpEnrollment(
    input: DesktopLiteTotpVerifyEnrollmentInput
  ): Promise<DesktopLiteTotpVerifyEnrollmentResult>;
  disableTotp(input: DesktopLiteDisableTotpInput): Promise<DesktopLiteDisableTotpResult>;
  listDesktopSessions(): Promise<DesktopLiteDeviceSessionsResult>;
  revokeDesktopSession(sessionId: string): Promise<DesktopLiteRevokeSessionResult>;
  issueEmbedTicket(input: DesktopLiteIssueEmbedTicketInput): Promise<DesktopLiteEmbedTicketResult>;
  exchangeAppToken(input: DesktopLiteExchangeAppTokenInput): Promise<DesktopLiteAppTokenResult>;
  signOut(): Promise<DesktopLiteSessionSnapshot>;
  onSessionChange(callback: (session: DesktopLiteSessionSnapshot) => void): () => void;
  onSessionLogout(callback: (event: DesktopLiteSessionLogoutEvent) => void): () => void;
}

export interface FyraDesktopServerBridge {
  getState(): Promise<DesktopLiteServerProfilesState>;
  selectServer(id: string): Promise<DesktopLiteServerProfilesState>;
  addCustomServer(input: DesktopLiteAddCustomServerInput): Promise<DesktopLiteServerProfilesState>;
  removeCustomServer(id: string): Promise<DesktopLiteServerProfilesState>;
  onServerChange(callback: (state: DesktopLiteServerProfilesState) => void): () => void;
}

export interface FyraDesktopPortalBridge {
  getCatalog(options?: { forceRefresh?: boolean }): Promise<DesktopLitePortalCatalogResult>;
  refreshCatalog(): Promise<DesktopLitePortalCatalogResult>;
}

export interface FyraDesktopHarnessBridge {
  getConfig(): Promise<DesktopLiteHarnessConfig>;
  buildContextHeaders(
    input?: DesktopLiteHarnessContextInput
  ): Promise<DesktopLiteHarnessContextResult>;
}

export interface FyraDesktopUpdaterBridge {
  getState(): Promise<DesktopLiteUpdaterState>;
  checkForUpdates(): Promise<DesktopLiteUpdaterState>;
}

export interface FyraDesktopShellBridge {
  openExternal(url: string): Promise<{ opened: boolean }>;
  notify(input: DesktopLiteNotifyInput): Promise<{ shown: boolean }>;
  pickFiles(options?: DesktopLitePickFilesOptions): Promise<DesktopLitePickFilesResult>;
}

export interface FyraDesktopWindowBridge {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<{ maximized: boolean }>;
  close(): Promise<void>;
  setTitle(title: string): Promise<void>;
}

export interface FyraDesktopBridge {
  readonly schemaVersion: typeof DESKTOP_LITE_BRIDGE_SCHEMA_VERSION;
  getAppInfo(): Promise<DesktopLiteAppInfo>;
  readonly auth: FyraDesktopAuthBridge;
  readonly server: FyraDesktopServerBridge;
  readonly portal: FyraDesktopPortalBridge;
  readonly harness: FyraDesktopHarnessBridge;
  readonly updater: FyraDesktopUpdaterBridge;
  readonly shell: FyraDesktopShellBridge;
  readonly window: FyraDesktopWindowBridge;
}

declare global {
  interface Window {
    fyraDesktop?: FyraDesktopBridge;
  }
}
