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
  AUTH_SIGN_OUT: "fyraDesktop:auth:signOut",
  AUTH_SESSION_CHANGED: "fyraDesktop:auth:sessionChanged",
  SHELL_OPEN_EXTERNAL: "fyraDesktop:shell:openExternal",
  SHELL_NOTIFY: "fyraDesktop:shell:notify",
  SHELL_PICK_FILES: "fyraDesktop:shell:pickFiles",
  WINDOW_MINIMIZE: "fyraDesktop:window:minimize",
  WINDOW_TOGGLE_MAXIMIZE: "fyraDesktop:window:toggleMaximize",
  WINDOW_CLOSE: "fyraDesktop:window:close",
  WINDOW_SET_TITLE: "fyraDesktop:window:setTitle",
});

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
    if (typeof callback !== "function") {
      throw new TypeError("onQrStatusChange callback must be a function.");
    }
    const listener = (_event, statusEvent) => {
      callback(statusEvent);
    };
    ipcRenderer.on(CHANNELS.AUTH_QR_STATUS_CHANGED, listener);
    let disposed = false;
    return () => {
      if (disposed) {
        return;
      }
      disposed = true;
      ipcRenderer.removeListener(CHANNELS.AUTH_QR_STATUS_CHANGED, listener);
    };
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
  signOut() {
    return ipcRenderer.invoke(CHANNELS.AUTH_SIGN_OUT);
  },
  onSessionChange(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("onSessionChange callback must be a function.");
    }
    const listener = (_event, snapshot) => {
      callback(snapshot);
    };
    ipcRenderer.on(CHANNELS.AUTH_SESSION_CHANGED, listener);
    let disposed = false;
    return () => {
      if (disposed) {
        return;
      }
      disposed = true;
      ipcRenderer.removeListener(CHANNELS.AUTH_SESSION_CHANGED, listener);
    };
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
  shell: shellBridge,
  window: windowBridge,
});

contextBridge.exposeInMainWorld("fyraDesktop", fyraDesktopBridge);
