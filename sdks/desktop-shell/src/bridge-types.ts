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

export type DesktopLiteAuthMethod = "password" | "sms" | "pkce";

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
