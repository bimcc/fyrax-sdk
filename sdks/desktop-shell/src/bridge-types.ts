/**
 * Canonical renderer <-> main bridge contract (`fyra.desktop-lite.v1`).
 *
 * Pure TypeScript definitions + allowlisted IPC channel constants.
 * Zero Node.js or Electron runtime imports so web/Vue/React apps can import
 * `@fyraopen/desktop-shell/bridge` directly.
 */

export const DESKTOP_LITE_BRIDGE_SCHEMA_VERSION = "fyra.desktop-lite.v1" as const;

export const DESKTOP_LITE_IPC_CHANNELS = Object.freeze({
  GET_APP_INFO: "fyraDesktop:getAppInfo",
  AUTH_GET_SESSION: "fyraDesktop:auth:getSession",
  AUTH_SIGN_IN_PASSWORD: "fyraDesktop:auth:signInPassword",
  AUTH_SEND_SMS_CODE: "fyraDesktop:auth:sendSmsCode",
  AUTH_SIGN_IN_SMS: "fyraDesktop:auth:signInSms",
  AUTH_SIGN_IN_PKCE: "fyraDesktop:auth:signInPkce",
  AUTH_QR_CREATE: "fyraDesktop:auth:qrCreate",
  AUTH_QR_POLL: "fyraDesktop:auth:qrPoll",
  AUTH_QR_EXCHANGE: "fyraDesktop:auth:qrExchange",
  AUTH_QR_CANCEL: "fyraDesktop:auth:qrCancel",
  AUTH_TOTP_VERIFY: "fyraDesktop:auth:totpVerify",
  AUTH_LIST_DESKTOP_SESSIONS: "fyraDesktop:auth:listDesktopSessions",
  AUTH_REVOKE_DESKTOP_SESSION: "fyraDesktop:auth:revokeDesktopSession",
  AUTH_SIGN_OUT: "fyraDesktop:auth:signOut",
  AUTH_SESSION_CHANGED: "fyraDesktop:auth:sessionChanged",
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
  tenantKind?: string;
  workspaceId?: string;
  scope?: string;
  roles: string[];
  permissions: string[];
}

/**
 * Sanitized session snapshot exposed to allowlisted renderer origins.
 * Never includes raw access tokens, refresh tokens, or session cookies.
 */
export interface DesktopLiteSessionSnapshot {
  authenticated: boolean;
  authMethod?: DesktopLiteAuthMethod;
  sessionId?: string;
  expiresAt?: string;
  tenantId?: string;
  tenantCode?: string;
  workspaceId?: string;
  /** True when primary login succeeded and RFC 6238 TOTP 2FA verification is required. */
  mfaRequired?: boolean;
  mfaMethods?: string[];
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
}

export interface DesktopLiteQrChallengeCreateOptions {
  clientId?: string;
  deviceName?: string;
}

export type DesktopLiteQrChallengeStatus =
  | "pending"
  | "scanned"
  | "approved"
  | "rejected"
  | "expired"
  | "consumed";

/**
 * Sanitized QR/pairing challenge returned to the renderer.
 * PKCE `codeVerifier` remains strictly in main-process memory and is never exposed.
 */
export interface DesktopLiteQrChallengeInfo {
  challengeId: string;
  userCode: string;
  qrUri: string;
  expiresAt: string;
  pollIntervalMs: number;
}

export interface DesktopLiteQrPollResult {
  challengeId: string;
  status: DesktopLiteQrChallengeStatus;
  confirmCode?: string;
  expiresAt: string;
}

export interface DesktopLiteQrExchangeInput {
  challengeId: string;
  deviceName?: string;
}

export interface DesktopLiteTotpVerifyInput {
  code: string;
  challengeId?: string;
  mfaChallengeToken?: string;
}

export interface DesktopLiteTotpVerifyResult {
  verified: boolean;
  authenticated: boolean;
  session?: DesktopLiteSessionSnapshot;
}

export interface DesktopLiteDeviceSessionItem {
  sessionId: string;
  clientId: string;
  deviceName: string;
  subjectId?: string;
  tenantId?: string;
  username?: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  current?: boolean;
}

export interface DesktopLiteDeviceSessionsResult {
  items: DesktopLiteDeviceSessionItem[];
  total: number;
}

export interface DesktopLiteRevokeDeviceSessionResult {
  revoked: boolean;
  sessionId: string;
  signedOutCurrent?: boolean;
}

export interface FyraDesktopQrLoginBridge {
  createChallenge(options?: DesktopLiteQrChallengeCreateOptions): Promise<DesktopLiteQrChallengeInfo>;
  pollStatus(challengeId: string): Promise<DesktopLiteQrPollResult>;
  exchange(input: DesktopLiteQrExchangeInput): Promise<DesktopLiteSessionSnapshot>;
  cancel(challengeId?: string): Promise<{ canceled: boolean }>;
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

export interface FyraDesktopAuthBridge {
  getSession(): Promise<DesktopLiteSessionSnapshot>;
  signInPassword(input: DesktopLitePasswordSignInInput): Promise<DesktopLiteSessionSnapshot>;
  sendSmsCode(input: DesktopLiteSendSmsCodeInput): Promise<DesktopLiteSendSmsCodeResult>;
  signInSms(input: DesktopLiteSmsSignInInput): Promise<DesktopLiteSessionSnapshot>;
  signInPkce(options?: DesktopLitePkceSignInOptions): Promise<DesktopLiteSessionSnapshot>;
  readonly qrLogin: FyraDesktopQrLoginBridge;
  totpVerify(input: DesktopLiteTotpVerifyInput): Promise<DesktopLiteTotpVerifyResult>;
  listDesktopSessions(): Promise<DesktopLiteDeviceSessionsResult>;
  revokeDesktopSession(sessionId: string): Promise<DesktopLiteRevokeDeviceSessionResult>;
  signOut(): Promise<DesktopLiteSessionSnapshot>;
  onSessionChange(callback: (session: DesktopLiteSessionSnapshot) => void): () => void;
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
  readonly shell: FyraDesktopShellBridge;
  readonly window: FyraDesktopWindowBridge;
}

declare global {
  interface Window {
    fyraDesktop?: FyraDesktopBridge;
  }
}
