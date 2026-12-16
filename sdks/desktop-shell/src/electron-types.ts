import type { SafeStorageLike } from "./secure-session-store.js";

/**
 * Minimal structural Electron API interfaces.
 *
 * Keeps the desktop shell SDK free of hard compile-time `electron` imports so
 * downstream consumers without `electron` installed still get clean `.d.ts` types,
 * and enables full in-process unit testing with lightweight mocks.
 */

export interface ElectronCookieLike {
  name: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  url?: string;
}

export interface ElectronCookiesLike {
  get?(filter?: Record<string, unknown>): Promise<ElectronCookieLike[]>;
  remove?(url: string, name: string): Promise<void>;
  flushStore?(): Promise<void>;
}

export interface ElectronSessionLike {
  clearStorageData?(options?: { storages?: string[]; origin?: string }): Promise<void>;
  clearCache?(): Promise<void>;
  clearAuthCache?(): Promise<void>;
  cookies?: ElectronCookiesLike;
}

export interface ElectronSessionManagerLike {
  defaultSession?: ElectronSessionLike;
  fromPartition?(partition: string): ElectronSessionLike;
}

export interface ElectronWebFrameLike {
  url?: string;
  executeJavaScript?(code: string, userGesture?: boolean): Promise<unknown>;
  frames?: ElectronWebFrameLike[];
  framesInSubtree?: ElectronWebFrameLike[];
}

export interface ElectronWebContentsEventLike {
  preventDefault(): void;
}

export interface ElectronWebContentsLike {
  readonly session?: ElectronSessionLike;
  readonly mainFrame?: ElectronWebFrameLike;
  setWindowOpenHandler(
    handler: (details: { url: string }) => { action: "allow" | "deny" }
  ): void;
  on(
    event: "will-navigate" | "will-redirect",
    listener: (event: ElectronWebContentsEventLike, url: string) => void
  ): void;
  on(
    event: "did-fail-load",
    listener: (
      event: unknown,
      errorCode: number,
      errorDescription: string,
      validatedURL: string,
      isMainFrame: boolean
    ) => void
  ): void;
  send(channel: string, ...args: unknown[]): void;
  getURL(): string;
  isDestroyed?(): boolean;
  reload?(): void;
  executeJavaScript?(code: string, userGesture?: boolean): Promise<unknown>;
}

export interface ElectronBrowserWindowOptionsLike {
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  title?: string;
  show?: boolean;
  autoHideMenuBar?: boolean;
  titleBarStyle?: "default" | "hidden" | "hiddenInset" | "customButtonsOnHover";
  parent?: ElectronBrowserWindowLike;
  modal?: boolean;
  resizable?: boolean;
  minimizable?: boolean;
  maximizable?: boolean;
  webPreferences: {
    preload?: string;
    contextIsolation: boolean;
    nodeIntegration: boolean;
    nodeIntegrationInWorker?: boolean;
    nodeIntegrationInSubFrames?: boolean;
    sandbox: boolean;
    webSecurity: boolean;
    allowRunningInsecureContent?: boolean;
    webviewTag?: boolean;
    partition?: string;
  };
}

export interface ElectronBrowserWindowLike {
  readonly webContents: ElectronWebContentsLike;
  loadURL(url: string): Promise<void> | void;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
  minimize(): void;
  isMaximized(): boolean;
  maximize(): void;
  unmaximize(): void;
  close(): void;
  setTitle(title: string): void;
  isDestroyed(): boolean;
  on(event: "closed", listener: () => void): void;
}

export interface ElectronBrowserWindowConstructorLike {
  new (options: ElectronBrowserWindowOptionsLike): ElectronBrowserWindowLike;
  getAllWindows(): ElectronBrowserWindowLike[];
}

export interface ElectronIpcMainInvokeEventLike {
  sender?: {
    getURL?: () => string;
  };
  senderFrame?: {
    url?: string;
  } | null;
}

export interface ElectronIpcMainLike {
  handle(
    channel: string,
    listener: (event: ElectronIpcMainInvokeEventLike, ...args: unknown[]) => unknown
  ): void;
  removeHandler(channel: string): void;
}

export interface ElectronAppLike {
  requestSingleInstanceLock(): boolean;
  setAsDefaultProtocolClient(protocol: string, path?: string, args?: string[]): boolean;
  whenReady(): Promise<void>;
  getPath(name: string): string;
  quit(): void;
  exit?(exitCode?: number): void;
  setName?(name: string): void;
  setAppUserModelId?(id: string): void;
  on(event: "second-instance", listener: (event: unknown, argv: string[], cwd: string) => void): void;
  on(event: "open-url", listener: (event: ElectronWebContentsEventLike, url: string) => void): void;
  on(event: "window-all-closed", listener: () => void): void;
  on(event: "activate", listener: () => void): void;
}

export interface ElectronShellLike {
  openExternal(url: string): Promise<void>;
}

export interface ElectronOpenDialogOptionsLike {
  title?: string;
  buttonLabel?: string;
  properties?: Array<"openFile" | "openDirectory" | "multiSelections">;
  filters?: Array<{ name: string; extensions: string[] }>;
}

export interface ElectronDialogLike {
  showOpenDialog(
    window: ElectronBrowserWindowLike | undefined,
    options: ElectronOpenDialogOptionsLike
  ): Promise<{ canceled: boolean; filePaths: string[] }>;
}

export interface ElectronNotificationInstanceLike {
  show(): void;
}

export interface ElectronNotificationConstructorLike {
  new (options: { title: string; body: string; silent?: boolean }): ElectronNotificationInstanceLike;
  isSupported?(): boolean;
}

export interface ElectronTrayInstanceLike {
  setToolTip(toolTip: string): void;
  setContextMenu(menu: unknown): void;
  on(event: "click" | "double-click", listener: () => void): void;
  destroy(): void;
}

export interface ElectronTrayConstructorLike {
  new (iconPath: string): ElectronTrayInstanceLike;
}

export interface ElectronMenuLike {
  buildFromTemplate(
    template: Array<{ label?: string; type?: "separator" | "normal"; click?: () => void }>
  ): unknown;
}

export interface ElectronModuleLike {
  app: ElectronAppLike;
  BrowserWindow: ElectronBrowserWindowConstructorLike;
  ipcMain: ElectronIpcMainLike;
  shell: ElectronShellLike;
  dialog: ElectronDialogLike;
  session?: ElectronSessionManagerLike;
  safeStorage?: SafeStorageLike;
  Notification?: ElectronNotificationConstructorLike;
  Tray?: ElectronTrayConstructorLike;
  Menu?: ElectronMenuLike;
}
