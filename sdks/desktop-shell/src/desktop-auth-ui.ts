import type { DesktopLiteConfig } from "./config.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsString(text: string): string {
  return JSON.stringify(text).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

export interface DesktopAuthUiOptions {
  /**
   * Optional theme hint (`"auto"` follows OS preference via `prefers-color-scheme`,
   * or lock to `"light"` / `"dark"`). Defaults to `"auto"`.
   */
  theme?: "auto" | "light" | "dark";
  /**
   * Preserved optional hint for backwards compatibility with earlier callers.
   * Both browser security sign-in and mobile QR sign-in are shown together in the
   * unified RFC 8252 passwordless desktop login shell.
   */
  defaultTab?: "qr" | "browser" | "password";
}

/**
 * Converts technical auth / network / bridge errors into concise, human-centered
 * Chinese messages without exposing raw error codes, HTTP statuses, or protocol jargon.
 */
export function formatFriendlyDesktopAuthError(err: unknown): string {
  const raw =
    typeof err === "string"
      ? err
      : err && typeof err === "object" && "message" in err && typeof err.message === "string"
        ? err.message
        : "";
  const lower = raw.toLowerCase();

  if (!raw.trim()) {
    return "登录暂时未完成，请稍后重试。";
  }
  if (/captcha_required|人机验证/.test(lower) || /人机验证/.test(raw)) {
    return "需要完成安全验证，请点击「打开浏览器安全登录」继续。";
  }
  if (/timed?\s*out|timeout|超时/.test(lower) || /超时/.test(raw)) {
    return "等待登录超时，请重新点击登录按钮。";
  }
  if (/superseded|新.*请求/.test(lower)) {
    return "已发起新的登录请求，请在新打开的页面中完成确认。";
  }
  if (/window was closed|cancel|cancelled|canceled|取消/.test(lower) || /取消/.test(raw)) {
    return "本次登录已取消，您可以随时重新发起登录。";
  }
  if (/reject|拒绝/.test(lower) || /拒绝/.test(raw)) {
    return "手机端已取消本次登录确认，请刷新二维码后重试。";
  }
  if (/expired|410|已过期|失效/.test(lower) || /已过期/.test(raw)) {
    return "二维码已过期，请点击刷新获取新的二维码。";
  }
  if (/not allowlisted|origin|安全桥接|fyraDesktop/i.test(raw)) {
    return "当前页面未获得桌面端安全授权，请从桌面应用重新打开。";
  }
  if (
    /econnrefused|enotfound|etimedout|network|fetch failed|offline|socket|dns|unable to connect/.test(
      lower
    )
  ) {
    return "暂时无法连接到登录服务，请检查网络或企业代理后重试。";
  }
  if (/401|403|unauthorized|forbidden|mismatch|invalid/.test(lower)) {
    return "身份验证未通过，请重试或选择其他登录方式。";
  }
  // Preserve already-clean Chinese messages that contain no protocol or HTTP jargon.
  const hasChinese = /[\u4e00-\u9fff]/.test(raw);
  const hasJargon = /\b(pkce|oidc|oauth|jwt|dsk_|http\s*\d{3}|403|401|500|captcha_required|code_verifier)\b/i.test(
    raw
  );
  if (hasChinese && !hasJargon && raw.trim().length <= 80) {
    return raw.trim();
  }
  return "登录暂时未完成，请稍后重试或点击「打开浏览器安全登录」。";
}

/**
 * Generates a self-contained, RFC 8252 + ADR-017 compliant white-label PC Desktop Login HTML view:
 * - Zero embedded raw password/SMS forms (eliminates `403 captcha_required` deadlocks).
 * - Primary CTA: 「打开浏览器安全登录」 (`window.fyraDesktop.auth.signInPkce()`).
 * - Quick channel shortcuts: 「企业微信」 / 「微信扫码」 / 「短信登录」 (`provider` / `tab`).
 * - Built-in 「手机扫码直登」 panel rendering real scannable ISO/IEC 18004 SVG QR codes
 *   with compact bottom-right countdown + refresh, 2-digit anti-phishing confirm code,
 *   and 8-char pairing code with 1-click copy.
 * - Automatic light/dark theme adaptation and human-centered Chinese error messages.
 */
export function buildDesktopLoginHtml(
  config: DesktopLiteConfig,
  options: DesktopAuthUiOptions = {}
): string {
  const safeBrand = escapeHtml(config.brandName);
  const safeSubtitle = escapeHtml(config.productSubtitle || "安全轻量桌面端");
  const startUrlJs = escapeJsString(config.startUrl);
  const themeAttr =
    options.theme === "light" || options.theme === "dark" ? options.theme : "auto";

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${themeAttr}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeBrand} — 安全登录</title>
<style>
  :root {
    color-scheme: light dark;
    --bg-start: #f4f7fb;
    --bg-end: #e9eff8;
    --card-bg: #ffffff;
    --card-border: rgba(15, 23, 42, 0.08);
    --card-shadow: 0 20px 50px rgba(15, 23, 42, 0.09);
    --surface-subtle: #f8fafc;
    --surface-hover: #f1f5f9;
    --text-primary: #0f172a;
    --text-secondary: #475569;
    --text-muted: #64748b;
    --accent: #2563eb;
    --accent-hover: #1d4ed8;
    --accent-soft: rgba(37, 99, 235, 0.1);
    --accent-text: #1d4ed8;
    --border-subtle: rgba(15, 23, 42, 0.1);
    --confirm-bg: rgba(16, 185, 129, 0.1);
    --confirm-border: rgba(16, 185, 129, 0.35);
    --confirm-text: #047857;
    --error-bg: rgba(239, 68, 68, 0.08);
    --error-border: rgba(239, 68, 68, 0.28);
    --error-text: #b91c1c;
    --qr-badge-bg: rgba(15, 23, 42, 0.84);
    --qr-badge-text: #f8fafc;
  }
  @media (prefers-color-scheme: dark) {
    :root[data-theme="auto"] {
      --bg-start: #09111f;
      --bg-end: #111c34;
      --card-bg: rgba(15, 23, 42, 0.94);
      --card-border: rgba(148, 163, 184, 0.18);
      --card-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
      --surface-subtle: rgba(30, 41, 59, 0.72);
      --surface-hover: rgba(51, 65, 85, 0.85);
      --text-primary: #f8fafc;
      --text-secondary: #cbd5e1;
      --text-muted: #94a3b8;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --accent-soft: rgba(59, 130, 246, 0.18);
      --accent-text: #93c5fd;
      --border-subtle: rgba(148, 163, 184, 0.2);
      --confirm-bg: rgba(16, 185, 129, 0.16);
      --confirm-border: rgba(52, 211, 153, 0.42);
      --confirm-text: #6ee7b7;
      --error-bg: rgba(239, 68, 68, 0.16);
      --error-border: rgba(248, 113, 113, 0.36);
      --error-text: #fecaca;
      --qr-badge-bg: rgba(15, 23, 42, 0.9);
      --qr-badge-text: #f8fafc;
    }
  }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --bg-start: #09111f;
    --bg-end: #111c34;
    --card-bg: rgba(15, 23, 42, 0.94);
    --card-border: rgba(148, 163, 184, 0.18);
    --card-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    --surface-subtle: rgba(30, 41, 59, 0.72);
    --surface-hover: rgba(51, 65, 85, 0.85);
    --text-primary: #f8fafc;
    --text-secondary: #cbd5e1;
    --text-muted: #94a3b8;
    --accent: #3b82f6;
    --accent-hover: #2563eb;
    --accent-soft: rgba(59, 130, 246, 0.18);
    --accent-text: #93c5fd;
    --border-subtle: rgba(148, 163, 184, 0.2);
    --confirm-bg: rgba(16, 185, 129, 0.16);
    --confirm-border: rgba(52, 211, 153, 0.42);
    --confirm-text: #6ee7b7;
    --error-bg: rgba(239, 68, 68, 0.16);
    --error-border: rgba(248, 113, 113, 0.36);
    --error-text: #fecaca;
    --qr-badge-bg: rgba(15, 23, 42, 0.9);
    --qr-badge-text: #f8fafc;
  }
  :root[data-theme="light"] {
    color-scheme: light;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: linear-gradient(155deg, var(--bg-start) 0%, var(--bg-end) 100%);
    color: var(--text-primary);
  }
  .shell {
    width: 100%;
    max-width: 432px;
    padding: 26px 24px 22px;
    border-radius: 18px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    box-shadow: var(--card-shadow);
  }
  .header {
    text-align: center;
    margin-bottom: 18px;
  }
  .badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    background: var(--accent-soft);
    color: var(--accent-text);
    margin-bottom: 8px;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--text-primary);
  }
  .subtitle {
    margin: 0;
    font-size: 12px;
    color: var(--text-muted);
  }
  .primary-btn {
    width: 100%;
    padding: 12px 16px;
    border: 0;
    border-radius: 11px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    background: var(--accent);
    color: #ffffff;
    transition: background 140ms ease, opacity 140ms ease;
  }
  .primary-btn:hover { background: var(--accent-hover); }
  .primary-btn:disabled { opacity: 0.65; cursor: wait; }
  .channels {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-top: 10px;
  }
  .channel-btn {
    padding: 8px 6px;
    border-radius: 10px;
    border: 1px solid var(--border-subtle);
    background: var(--surface-subtle);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
  }
  .channel-btn:hover {
    background: var(--surface-hover);
    color: var(--text-primary);
    border-color: var(--accent);
  }
  .channel-btn:disabled { opacity: 0.6; cursor: wait; }
  .divider {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 18px 0 14px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .divider::before,
  .divider::after {
    content: "";
    flex: 1;
    height: 1px;
    background: var(--border-subtle);
  }
  .qr-section {
    padding: 14px;
    border-radius: 14px;
    background: var(--surface-subtle);
    border: 1px solid var(--border-subtle);
    text-align: center;
  }
  .qr-stage {
    position: relative;
    width: 184px;
    height: 184px;
    margin: 0 auto 12px;
    padding: 8px;
    border-radius: 12px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .qr-img {
    width: 100%;
    height: 100%;
    display: block;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }
  .qr-img.hidden { display: none; }
  .qr-placeholder {
    font-size: 12px;
    color: #64748b;
    padding: 0 10px;
    line-height: 1.5;
  }
  .qr-overlay {
    display: none;
    position: absolute;
    inset: 0;
    background: rgba(255, 255, 255, 0.92);
    color: #0f172a;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    font-size: 12px;
    font-weight: 600;
  }
  .qr-overlay.visible { display: flex; }
  .qr-overlay-btn {
    border: 0;
    border-radius: 8px;
    padding: 6px 12px;
    background: #2563eb;
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .qr-corner-bar {
    position: absolute;
    right: 6px;
    bottom: 6px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--qr-badge-bg);
    color: var(--qr-badge-text);
    font-size: 11px;
    line-height: 1.4;
  }
  .qr-countdown {
    font-variant-numeric: tabular-nums;
  }
  .qr-refresh-inline {
    border: 0;
    background: transparent;
    color: #93c5fd;
    font-size: 11px;
    font-weight: 600;
    padding: 0;
    cursor: pointer;
  }
  .qr-refresh-inline:hover { text-decoration: underline; }
  .confirm-banner {
    display: none;
    margin: 0 0 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--confirm-bg);
    border: 1px solid var(--confirm-border);
  }
  .confirm-banner.visible { display: block; }
  .confirm-label {
    font-size: 11px;
    color: var(--confirm-text);
  }
  .confirm-digits {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 32px;
    font-weight: 800;
    letter-spacing: 0.22em;
    color: var(--confirm-text);
    margin-top: 2px;
  }
  .pairing-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--card-bg);
    border: 1px solid var(--border-subtle);
    margin-bottom: 8px;
  }
  .pairing-meta {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .pairing-tag {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
  }
  .pairing-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: var(--text-primary);
  }
  .copy-btn {
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    padding: 4px 10px;
    background: var(--surface-subtle);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .copy-btn:hover {
    background: var(--surface-hover);
    color: var(--text-primary);
  }
  .status-text {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.5;
  }
  .error {
    display: none;
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--error-bg);
    border: 1px solid var(--error-border);
    color: var(--error-text);
    font-size: 12px;
    line-height: 1.5;
  }
  .error.visible { display: block; }
</style>
</head>
<body>
  <main class="shell">
    <header class="header">
      <div class="badge">${safeSubtitle}</div>
      <h1>${safeBrand}</h1>
      <p class="subtitle">安全登录 · 系统凭据保险箱加密保护</p>
    </header>

    <section aria-label="浏览器安全登录">
      <button id="browser-signin-btn" class="primary-btn" type="button">打开浏览器安全登录</button>
      <div class="channels">
        <button id="quick-wecom" class="channel-btn" type="button" data-provider="wecom">企业微信</button>
        <button id="quick-wechat" class="channel-btn" type="button" data-provider="wechat">微信扫码</button>
        <button id="quick-sms" class="channel-btn" type="button" data-tab="sms">短信登录</button>
      </div>
    </section>

    <div class="divider">手机扫码直登</div>

    <section id="panel-qr" class="qr-section" aria-label="手机扫码直登">
      <div id="qr-stage" class="qr-stage">
        <img id="qr-svg-img" class="qr-img hidden" alt="手机扫码登录二维码" />
        <div id="qr-placeholder" class="qr-placeholder">正在准备登录二维码...</div>
        <div id="qr-overlay" class="qr-overlay">
          <span id="qr-overlay-text">二维码已失效</span>
          <button id="qr-overlay-refresh" class="qr-overlay-btn" type="button">刷新二维码</button>
        </div>
        <div class="qr-corner-bar">
          <span id="qr-countdown" class="qr-countdown">120s</span>
          <button id="qr-refresh-btn" class="qr-refresh-inline" type="button" aria-label="刷新二维码">刷新</button>
        </div>
      </div>

      <div id="qr-confirm-banner" class="confirm-banner" aria-live="polite">
        <div class="confirm-label">防钓鱼确认数字（请在手机端核对一致）</div>
        <div id="qr-confirm-code" class="confirm-digits">--</div>
      </div>

      <div class="pairing-row">
        <div class="pairing-meta">
          <span class="pairing-tag">8 位配对码</span>
          <span id="qr-user-code" class="pairing-code">---- ----</span>
        </div>
        <button id="qr-copy-btn" class="copy-btn" type="button">复制</button>
      </div>

      <p id="qr-status" class="status-text">请使用手机端扫码，或输入 8 位配对码确认登录</p>
    </section>

    <div id="auth-error" class="error" role="alert"></div>
  </main>

<script>
(() => {
  const START_URL = ${startUrlJs};
  const bridge = window.fyraDesktop;
  const browserSignInBtn = document.getElementById("browser-signin-btn");
  const quickWecom = document.getElementById("quick-wecom");
  const quickWechat = document.getElementById("quick-wechat");
  const quickSms = document.getElementById("quick-sms");
  const qrImg = document.getElementById("qr-svg-img");
  const qrPlaceholder = document.getElementById("qr-placeholder");
  const qrOverlay = document.getElementById("qr-overlay");
  const qrOverlayText = document.getElementById("qr-overlay-text");
  const qrOverlayRefresh = document.getElementById("qr-overlay-refresh");
  const qrUserCode = document.getElementById("qr-user-code");
  const qrCopyBtn = document.getElementById("qr-copy-btn");
  const qrStatus = document.getElementById("qr-status");
  const qrCountdown = document.getElementById("qr-countdown");
  const qrConfirmBanner = document.getElementById("qr-confirm-banner");
  const qrConfirmCode = document.getElementById("qr-confirm-code");
  const qrRefreshBtn = document.getElementById("qr-refresh-btn");
  const authError = document.getElementById("auth-error");

  let activeChallengeId = null;
  let activePairingCode = "";
  let activeExpiresAt = 0;
  let countdownTimer = null;
  let copyResetTimer = null;

  function toFriendlyError(err) {
    const raw = err && typeof err.message === "string" ? err.message : (typeof err === "string" ? err : "");
    const lower = raw.toLowerCase();
    if (!raw.trim()) return "登录暂时未完成，请稍后重试。";
    if (/captcha_required|人机验证/.test(lower) || /人机验证/.test(raw)) {
      return "需要完成安全验证，请点击「打开浏览器安全登录」继续。";
    }
    if (/timed?\\s*out|timeout|超时/.test(lower) || /超时/.test(raw)) {
      return "等待登录超时，请重新点击登录按钮。";
    }
    if (/superseded/.test(lower)) {
      return "已发起新的登录请求，请在新打开的页面中完成确认。";
    }
    if (/window was closed|cancel|cancelled|canceled|取消/.test(lower) || /取消/.test(raw)) {
      return "本次登录已取消，您可以随时重新发起登录。";
    }
    if (/reject|拒绝/.test(lower) || /拒绝/.test(raw)) {
      return "手机端已取消本次登录确认，请刷新二维码后重试。";
    }
    if (/expired|410|已过期/.test(lower) || /已过期/.test(raw)) {
      return "二维码已过期，请点击刷新获取新的二维码。";
    }
    if (/not allowlisted|安全桥接|fyraDesktop/i.test(raw)) {
      return "当前页面未获得桌面端安全授权，请从桌面应用重新打开。";
    }
    if (/econnrefused|enotfound|etimedout|network|fetch failed|offline|socket|dns/.test(lower)) {
      return "暂时无法连接到登录服务，请检查网络或企业代理后重试。";
    }
    if (/401|403|unauthorized|forbidden|mismatch|invalid/.test(lower)) {
      return "身份验证未通过，请重试或选择其他登录方式。";
    }
    const hasChinese = /[\\u4e00-\\u9fff]/.test(raw);
    const hasJargon = /\\b(pkce|oidc|oauth|jwt|dsk_|http\\s*\\d{3}|403|401|500|captcha_required|code_verifier)\\b/i.test(raw);
    if (hasChinese && !hasJargon && raw.trim().length <= 80) {
      return raw.trim();
    }
    return "登录暂时未完成，请稍后重试。";
  }

  function showError(msg) {
    if (!msg) {
      authError.textContent = "";
      authError.classList.remove("visible");
      return;
    }
    authError.textContent = msg;
    authError.classList.add("visible");
  }

  function setBrowserButtonsBusy(busy) {
    browserSignInBtn.disabled = busy;
    quickWecom.disabled = busy;
    quickWechat.disabled = busy;
    quickSms.disabled = busy;
    browserSignInBtn.textContent = busy ? "正在等待完成安全登录..." : "打开浏览器安全登录";
  }

  function stopCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function showQrExpiredOverlay(label) {
    qrOverlayText.textContent = label || "二维码已过期";
    qrOverlay.classList.add("visible");
  }

  function hideQrOverlay() {
    qrOverlay.classList.remove("visible");
  }

  function startCountdown(expiresAtIso) {
    stopCountdown();
    activeExpiresAt = Date.parse(expiresAtIso) || (Date.now() + 120000);
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((activeExpiresAt - Date.now()) / 1000));
      qrCountdown.textContent = remaining > 0 ? (remaining + "s") : "已过期";
      if (remaining === 0) {
        stopCountdown();
        showQrExpiredOverlay("二维码已过期");
        qrStatus.textContent = "二维码已过期，请点击刷新获取新二维码";
      }
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  function resolveSafeQrDataUrl(challenge) {
    if (challenge && typeof challenge.qrSvgDataUrl === "string" && challenge.qrSvgDataUrl.startsWith("data:image/svg+xml;")) {
      return challenge.qrSvgDataUrl;
    }
    if (challenge && typeof challenge.qrSvg === "string" && challenge.qrSvg.trim().startsWith("<svg")) {
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(challenge.qrSvg);
    }
    return "";
  }

  async function initQrChallenge() {
    showError("");
    hideQrOverlay();
    qrConfirmBanner.classList.remove("visible");
    if (!bridge || !bridge.auth || !bridge.auth.startQrLogin) {
      qrImg.classList.add("hidden");
      qrPlaceholder.style.display = "block";
      qrPlaceholder.textContent = "请在桌面客户端内打开此页面";
      showError("当前页面未在桌面客户端内运行，请从桌面应用重新打开。");
      return;
    }
    qrStatus.textContent = "正在准备登录二维码...";
    try {
      const challenge = await bridge.auth.startQrLogin({ autoPoll: true });
      activeChallengeId = challenge.challengeId;
      activePairingCode = challenge.userCode || "";
      const svgDataUrl = resolveSafeQrDataUrl(challenge);
      if (svgDataUrl) {
        qrImg.src = svgDataUrl;
        qrImg.classList.remove("hidden");
        qrPlaceholder.style.display = "none";
      } else {
        qrImg.classList.add("hidden");
        qrPlaceholder.style.display = "block";
        qrPlaceholder.textContent = "请使用下方 8 位配对码完成登录";
      }
      qrUserCode.textContent = activePairingCode || "---- ----";
      qrStatus.textContent = "请使用手机端扫码，或输入 8 位配对码确认登录";
      startCountdown(challenge.expiresAt);
    } catch (err) {
      showQrExpiredOverlay("二维码加载失败");
      showError(toFriendlyError(err));
    }
  }

  async function launchBrowserSignIn(signInOptions) {
    showError("");
    if (!bridge || !bridge.auth || !bridge.auth.signInPkce) {
      showError("当前页面未在桌面客户端内运行，请从桌面应用重新打开。");
      return;
    }
    setBrowserButtonsBusy(true);
    try {
      const snap = await bridge.auth.signInPkce(signInOptions || {});
      if (snap && snap.authenticated) {
        window.location.href = START_URL;
      }
    } catch (err) {
      showError(toFriendlyError(err));
    } finally {
      setBrowserButtonsBusy(false);
    }
  }

  async function copyPairingCode() {
    if (!activePairingCode) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(activePairingCode);
      } else {
        const tmp = document.createElement("textarea");
        tmp.value = activePairingCode;
        tmp.style.position = "fixed";
        tmp.style.opacity = "0";
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand("copy");
        document.body.removeChild(tmp);
      }
      qrCopyBtn.textContent = "已复制";
      if (copyResetTimer) clearTimeout(copyResetTimer);
      copyResetTimer = setTimeout(() => {
        qrCopyBtn.textContent = "复制";
      }, 2000);
    } catch {
      showError("复制配对码失败，请手动输入屏幕上的 8 位配对码。");
    }
  }

  browserSignInBtn.addEventListener("click", () => void launchBrowserSignIn({}));
  quickWecom.addEventListener("click", () => void launchBrowserSignIn({ provider: "wecom" }));
  quickWechat.addEventListener("click", () => void launchBrowserSignIn({ provider: "wechat" }));
  quickSms.addEventListener("click", () => void launchBrowserSignIn({ tab: "sms" }));
  qrRefreshBtn.addEventListener("click", () => void initQrChallenge());
  qrOverlayRefresh.addEventListener("click", () => void initQrChallenge());
  qrCopyBtn.addEventListener("click", () => void copyPairingCode());

  if (bridge && bridge.auth && bridge.auth.onQrStatusChange) {
    bridge.auth.onQrStatusChange((ev) => {
      if (activeChallengeId && ev.challengeId !== activeChallengeId) {
        return;
      }
      if (ev.status === "scanned") {
        qrStatus.textContent = "手机已扫码，请在手机端核对确认数字并点击确认";
        if (ev.confirmCode) {
          qrConfirmCode.textContent = ev.confirmCode;
          qrConfirmBanner.classList.add("visible");
        }
      } else if (ev.status === "approved") {
        qrStatus.textContent = "手机已确认，正在安全进入工作台...";
      } else if (ev.status === "exchanged") {
        stopCountdown();
        qrStatus.textContent = "登录成功，正在进入工作台...";
        window.location.href = START_URL;
      } else if (ev.status === "rejected") {
        stopCountdown();
        qrConfirmBanner.classList.remove("visible");
        showQrExpiredOverlay("手机端已取消登录");
        qrStatus.textContent = "手机端已取消本次登录，请点击刷新重试";
      } else if (ev.status === "expired") {
        stopCountdown();
        qrConfirmBanner.classList.remove("visible");
        showQrExpiredOverlay("二维码已过期");
        qrStatus.textContent = "二维码已过期，请点击刷新获取新二维码";
        if (ev.error) {
          showError(toFriendlyError(ev.error));
        }
      }
    });
  }

  void initQrChallenge();
})();
</script>
</body>
</html>`;
}

/**
 * Generates a self-contained Desktop Settings HTML view displaying:
 * 1. Shared Online Devices across Web / PC / Mobile with 1-click remote revoke.
 * 2. TOTP 2FA Security Card (`enrollTotp`, `verifyTotpEnrollment`, `disableTotp`) with scannable SVG QR.
 */
export function buildDesktopSettingsHtml(config: DesktopLiteConfig): string {
  const safeBrand = escapeHtml(config.brandName);
  const safeSubtitle = escapeHtml(config.productSubtitle || "安全轻量桌面端");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeBrand} — 安全与在线设备</title>
<style>
  :root {
    color-scheme: light dark;
    --bg-start: #f4f7fb;
    --bg-end: #e9eff8;
    --card-bg: #ffffff;
    --card-border: rgba(15, 23, 42, 0.08);
    --surface-subtle: #f8fafc;
    --text-primary: #0f172a;
    --text-muted: #64748b;
    --accent: #2563eb;
    --accent-soft: rgba(37, 99, 235, 0.1);
    --accent-text: #1d4ed8;
    --border-subtle: rgba(15, 23, 42, 0.1);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg-start: #0b1220;
      --bg-end: #1e293b;
      --card-bg: rgba(15, 23, 42, 0.92);
      --card-border: rgba(148, 163, 184, 0.22);
      --surface-subtle: rgba(30, 41, 59, 0.72);
      --text-primary: #f8fafc;
      --text-muted: #94a3b8;
      --accent: #3b82f6;
      --accent-soft: rgba(56, 189, 248, 0.16);
      --accent-text: #7dd3fc;
      --border-subtle: rgba(148, 163, 184, 0.2);
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    padding: 28px 20px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: linear-gradient(145deg, var(--bg-start) 0%, var(--bg-end) 100%);
    color: var(--text-primary);
  }
  .container { max-width: 780px; margin: 0 auto; display: grid; gap: 18px; }
  .card {
    padding: 22px;
    border-radius: 16px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
  }
  .badge {
    display: inline-block;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 12px;
    background: var(--accent-soft);
    color: var(--accent-text);
  }
  h1 { margin: 8px 0 4px; font-size: 20px; }
  h2 { margin: 0 0 10px; font-size: 16px; color: var(--text-primary); }
  .muted { font-size: 13px; color: var(--text-muted); margin: 0 0 14px; }
  .device-list { display: grid; gap: 10px; }
  .device-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--surface-subtle);
    border: 1px solid var(--border-subtle);
  }
  .device-meta { font-size: 12px; color: var(--text-muted); margin-top: 4px; }
  .btn {
    border: 0;
    border-radius: 9px;
    padding: 8px 14px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    background: var(--accent);
    color: #ffffff;
  }
  .btn.danger { background: #dc2626; }
  .btn.secondary { background: #475569; }
  .totp-qr-wrap {
    width: 164px;
    height: 164px;
    padding: 8px;
    border-radius: 12px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.1);
    margin: 10px 0;
  }
  .totp-qr-wrap img { width: 100%; height: 100%; display: block; image-rendering: crisp-edges; }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    word-break: break-all;
    padding: 10px;
    border-radius: 10px;
    background: var(--surface-subtle);
    border: 1px solid var(--border-subtle);
    margin: 10px 0;
  }
  .row-inline { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  input {
    padding: 9px 12px;
    border-radius: 9px;
    border: 1px solid var(--border-subtle);
    background: var(--surface-subtle);
    color: var(--text-primary);
    font-size: 14px;
  }
</style>
</head>
<body>
  <main class="container">
    <header class="card">
      <div class="badge">${safeSubtitle}</div>
      <h1>${safeBrand} · 账号安全与在线设备</h1>
      <p id="storage-mode" class="muted">正在检查系统加密登录状态...</p>
    </header>

    <section class="card">
      <div class="row-inline" style="justify-content:space-between;margin-bottom:10px;">
        <h2 style="margin:0;">在线设备管理（电脑 / 网页 / 手机同步）</h2>
        <button id="refresh-devices" class="btn secondary" type="button">刷新设备列表</button>
      </div>
      <p class="muted">可随时查看已登录设备，并一键将不常用或异常设备退出下线。</p>
      <div id="device-list" class="device-list">加载中...</div>
    </section>

    <section class="card">
      <h2>两步验证（动态安全令牌）</h2>
      <p class="muted">绑定手机端动态安全令牌后，在需要二次校验时输入 6 位动态验证码以增强账号安全。</p>
      <div class="row-inline">
        <button id="enroll-totp-btn" class="btn" type="button">开启 / 绑定两步验证</button>
      </div>
      <div id="totp-enroll-box" style="display:none;margin-top:14px;">
        <div class="muted">请使用手机端或身份验证器扫描下方二维码完成绑定：</div>
        <div id="totp-qr-wrap" class="totp-qr-wrap" style="display:none;">
          <img id="totp-qr-img" alt="动态安全令牌绑定二维码" />
        </div>
        <div id="totp-uri" class="mono"></div>
        <div class="muted">一次性恢复码（请妥善离线保存）：</div>
        <div id="totp-recovery" class="mono"></div>
        <div class="row-inline">
          <input id="totp-verify-code" inputmode="numeric" maxlength="6" placeholder="输入 6 位动态码激活" />
          <button id="totp-verify-btn" class="btn" type="button">验证并激活</button>
        </div>
      </div>
      <p id="settings-message" class="muted" style="margin-top:12px;"></p>
    </section>
  </main>

<script>
(() => {
  const bridge = window.fyraDesktop;
  const storageEl = document.getElementById("storage-mode");
  const listEl = document.getElementById("device-list");
  const msgEl = document.getElementById("settings-message");
  const enrollBox = document.getElementById("totp-enroll-box");
  const totpQrWrap = document.getElementById("totp-qr-wrap");
  const totpQrImg = document.getElementById("totp-qr-img");
  const totpUriEl = document.getElementById("totp-uri");
  const totpRecoveryEl = document.getElementById("totp-recovery");

  async function refreshSessionAndDevices() {
    if (!bridge || !bridge.auth) {
      listEl.textContent = "请在桌面客户端内打开此页面。";
      return;
    }
    try {
      const snap = await bridge.auth.getSession();
      const modeLabel = snap.storageMode === "os-encrypted" ? "系统凭据保险箱加密" : "仅内存保护";
      storageEl.textContent = snap.authenticated
        ? ("当前账号：" + (snap.user && snap.user.username ? snap.user.username : "-") + " · " + modeLabel)
        : ("当前未登录 · " + modeLabel);
      const res = await bridge.auth.listDesktopSessions();
      listEl.textContent = "";
      if (!res.items || res.items.length === 0) {
        listEl.textContent = "暂无活跃在线设备。";
        return;
      }
      for (const item of res.items) {
        const row = document.createElement("div");
        row.className = "device-row";
        const left = document.createElement("div");
        const title = document.createElement("div");
        title.textContent = item.deviceName + (item.isCurrent ? "（当前设备）" : "");
        const meta = document.createElement("div");
        meta.className = "device-meta";
        meta.textContent = [item.clientType || item.clientId, item.ipAddress, item.location]
          .filter(Boolean)
          .join(" · ");
        left.appendChild(title);
        left.appendChild(meta);

        const btn = document.createElement("button");
        btn.className = "btn danger";
        btn.type = "button";
        btn.textContent = item.isCurrent ? "退出当前设备" : "下线该设备";
        btn.addEventListener("click", async () => {
          await bridge.auth.revokeDesktopSession(item.sessionId);
          await refreshSessionAndDevices();
        });
        row.appendChild(left);
        row.appendChild(btn);
        listEl.appendChild(row);
      }
    } catch {
      listEl.textContent = "暂时无法获取在线设备列表，请稍后重试。";
    }
  }

  document.getElementById("refresh-devices").addEventListener("click", () => void refreshSessionAndDevices());

  document.getElementById("enroll-totp-btn").addEventListener("click", async () => {
    msgEl.textContent = "";
    try {
      const enrolled = await bridge.auth.enrollTotp();
      if (enrolled.qrSvgDataUrl && enrolled.qrSvgDataUrl.startsWith("data:image/svg+xml;")) {
        totpQrImg.src = enrolled.qrSvgDataUrl;
        totpQrWrap.style.display = "block";
      } else {
        totpQrWrap.style.display = "none";
      }
      totpUriEl.textContent = enrolled.secretBase32 || enrolled.otpauthUri;
      totpRecoveryEl.textContent = (enrolled.recoveryCodes || []).join("  ");
      enrollBox.style.display = "block";
    } catch {
      msgEl.textContent = "暂时无法开启两步验证，请确认已登录后重试。";
    }
  });

  document.getElementById("totp-verify-btn").addEventListener("click", async () => {
    msgEl.textContent = "";
    try {
      const code = document.getElementById("totp-verify-code").value;
      const verified = await bridge.auth.verifyTotpEnrollment({ code });
      msgEl.textContent = verified.enrolled ? "两步验证已成功激活。" : "激活未完成，请核对动态码后重试。";
    } catch {
      msgEl.textContent = "动态验证码不正确或已过期，请核对后重试。";
    }
  });

  void refreshSessionAndDevices();
})();
</script>
</body>
</html>`;
}
