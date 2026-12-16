"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const SCHEMA_VERSION = "fyra.desktop-lite.v1";

const CHANNELS = Object.freeze({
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
});

function subscribeEvent(channel, callback, label) {
  if (typeof callback !== "function") {
    throw new TypeError(`${label} callback must be a function.`);
  }
  const listener = (_event, payload) => {
    callback(payload);
  };
  ipcRenderer.on(channel, listener);
  let disposed = false;
  return () => {
    if (disposed) {
      return;
    }
    disposed = true;
    ipcRenderer.removeListener(channel, listener);
  };
}

const qrLoginBridge = Object.freeze({
  createChallenge(options) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_CREATE, options);
  },
  pollStatus(challengeId) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_POLL, challengeId);
  },
  exchange(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_EXCHANGE, input);
  },
  cancel(challengeId) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_CANCEL, challengeId);
  },
});

const authBridge = Object.freeze({
  getSession() {
    return ipcRenderer.invoke(CHANNELS.AUTH_GET_SESSION);
  },
  signInPassword(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_SIGN_IN_PASSWORD, input);
  },
  sendSmsCode(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_SEND_SMS_CODE, input);
  },
  signInSms(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_SIGN_IN_SMS, input);
  },
  signInPkce(options) {
    return ipcRenderer.invoke(CHANNELS.AUTH_SIGN_IN_PKCE, options);
  },
  startQrLogin(options) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_START, options);
  },
  getQrLoginStatus(challengeId) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_STATUS, challengeId);
  },
  exchangeQrLogin(challengeIdOrInput) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_EXCHANGE, challengeIdOrInput);
  },
  cancelQrLogin(challengeId) {
    return ipcRenderer.invoke(CHANNELS.AUTH_QR_CANCEL, challengeId);
  },
  onQrStatusChange(callback) {
    return subscribeEvent(CHANNELS.AUTH_QR_STATUS_CHANGED, callback, "onQrStatusChange");
  },
  qrLogin: qrLoginBridge,
  verifyTotp(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_TOTP_VERIFY, input);
  },
  totpVerify(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_TOTP_VERIFY, input);
  },
  enrollTotp() {
    return ipcRenderer.invoke(CHANNELS.AUTH_TOTP_ENROLL);
  },
  verifyTotpEnrollment(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_TOTP_VERIFY_ENROLLMENT, input);
  },
  disableTotp(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_TOTP_DISABLE, input);
  },
  listDesktopSessions() {
    return ipcRenderer.invoke(CHANNELS.AUTH_LIST_DESKTOP_SESSIONS);
  },
  revokeDesktopSession(sessionId) {
    return ipcRenderer.invoke(CHANNELS.AUTH_REVOKE_DESKTOP_SESSION, sessionId);
  },
  issueEmbedTicket(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_ISSUE_EMBED_TICKET, input);
  },
  exchangeAppToken(input) {
    return ipcRenderer.invoke(CHANNELS.AUTH_EXCHANGE_APP_TOKEN, input);
  },
  signOut() {
    return ipcRenderer.invoke(CHANNELS.AUTH_SIGN_OUT);
  },
  onSessionChange(callback) {
    return subscribeEvent(CHANNELS.AUTH_SESSION_CHANGED, callback, "onSessionChange");
  },
  onSessionLogout(callback) {
    return subscribeEvent(CHANNELS.AUTH_SESSION_LOGOUT, callback, "onSessionLogout");
  },
});

const serverBridge = Object.freeze({
  getState() {
    return ipcRenderer.invoke(CHANNELS.SERVER_GET_STATE);
  },
  selectServer(id) {
    return ipcRenderer.invoke(CHANNELS.SERVER_SELECT, id);
  },
  addCustomServer(input) {
    return ipcRenderer.invoke(CHANNELS.SERVER_ADD_CUSTOM, input);
  },
  removeCustomServer(id) {
    return ipcRenderer.invoke(CHANNELS.SERVER_REMOVE_CUSTOM, id);
  },
  onServerChange(callback) {
    return subscribeEvent(CHANNELS.SERVER_CHANGED, callback, "onServerChange");
  },
});

const portalBridge = Object.freeze({
  getCatalog(options) {
    return ipcRenderer.invoke(CHANNELS.PORTAL_GET_CATALOG, options);
  },
  refreshCatalog() {
    return ipcRenderer.invoke(CHANNELS.PORTAL_REFRESH_CATALOG);
  },
});

const harnessBridge = Object.freeze({
  getConfig() {
    return ipcRenderer.invoke(CHANNELS.HARNESS_GET_CONFIG);
  },
  buildContextHeaders(input) {
    return ipcRenderer.invoke(CHANNELS.HARNESS_BUILD_CONTEXT_HEADERS, input);
  },
});

const updaterBridge = Object.freeze({
  getState() {
    return ipcRenderer.invoke(CHANNELS.UPDATER_GET_STATE);
  },
  checkForUpdates() {
    return ipcRenderer.invoke(CHANNELS.UPDATER_CHECK_FOR_UPDATES);
  },
});

const shellBridge = Object.freeze({
  openExternal(url) {
    return ipcRenderer.invoke(CHANNELS.SHELL_OPEN_EXTERNAL, url);
  },
  notify(input) {
    return ipcRenderer.invoke(CHANNELS.SHELL_NOTIFY, input);
  },
  pickFiles(options) {
    return ipcRenderer.invoke(CHANNELS.SHELL_PICK_FILES, options);
  },
});

const windowBridge = Object.freeze({
  minimize() {
    return ipcRenderer.invoke(CHANNELS.WINDOW_MINIMIZE);
  },
  toggleMaximize() {
    return ipcRenderer.invoke(CHANNELS.WINDOW_TOGGLE_MAXIMIZE);
  },
  close() {
    return ipcRenderer.invoke(CHANNELS.WINDOW_CLOSE);
  },
  setTitle(title) {
    return ipcRenderer.invoke(CHANNELS.WINDOW_SET_TITLE, title);
  },
});

const fyraDesktopBridge = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  getAppInfo() {
    return ipcRenderer.invoke(CHANNELS.GET_APP_INFO);
  },
  auth: authBridge,
  server: serverBridge,
  portal: portalBridge,
  harness: harnessBridge,
  updater: updaterBridge,
  shell: shellBridge,
  window: windowBridge,
});

contextBridge.exposeInMainWorld("fyraDesktop", fyraDesktopBridge);
