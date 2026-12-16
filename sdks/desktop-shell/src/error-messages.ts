import type { DesktopLiteLocale } from "./bridge-types.js";

type BilingualMessage = Readonly<{ zh: string; en: string }>;

/**
 * ADR-017 §5.1 Forbidden Developer Jargon patterns that MUST NEVER appear
 * in end-user-facing desktop authentication error text (zh-CN or en-US).
 */
export const DESKTOP_AUTH_FORBIDDEN_JARGON_PATTERNS: readonly RegExp[] = [
  /\bOIDC\b/i,
  /\bPKCE\b/i,
  /\bS256\b/i,
  /\bcode_challenge\b/i,
  /\bcode_verifier\b/i,
  /\bredirect_uri\b/i,
  /\bembed[-_]?ticket\b/i,
  /\bBearer\b/i,
  /\bJWKS\b/i,
  /\bIdP\b/i,
  /\bTOTP\b/i,
  /\bADR-0\d{2}\b/i,
  /租户上下文/,
  /租户域/,
  /\bplatform_only(?:_account)?\b/i,
  /\ballowedHostOrigins\b/i,
  /\bexchangeEmbedTicket\b/i,
  /\bHTTP\s*[45]\d{2}\b/i,
  /\bFailed to fetch\b/i,
  /\bNetworkError\b/i,
  /\bTypeError\s*:/i,
  /\bECONNREFUSED\b/i,
  /\bENOTFOUND\b/i,
  /\bETIMEDOUT\b/i,
  /\bdsk_[A-Za-z0-9_-]*/i,
  /\b(?:invalid_credentials|captcha_required|phone_not_registered|sms_code_invalid|sms_code_expired|sms_rate_limited|totp_invalid|mfa_challenge_expired|rate_limited|access_denied|invalid_grant|state_mismatch|account_locked|account_disabled|password_expired|email_already_exists|registration_disabled|email_domain_not_allowed|invite_required|invite_expired|weak_password|reset_code_invalid|reset_code_expired|account_not_found|same_password|tenant_context_required|no_tenant_access|qr_expired|qr_rejected|qr_consumed|qr_session_invalid)\b/i,
];

export function containsForbiddenAuthJargon(text: string): boolean {
  return DESKTOP_AUTH_FORBIDDEN_JARGON_PATTERNS.some((re) => re.test(text));
}

function normalizeLocale(locale?: string): DesktopLiteLocale {
  if (typeof locale === "string" && locale.trim().toLowerCase().startsWith("en")) {
    return "en-US";
  }
  return "zh-CN";
}

function pick(pair: BilingualMessage, locale: DesktopLiteLocale): string {
  return locale === "en-US" ? pair.en : pair.zh;
}

/**
 * Canonical ADR-017 §5.2 eight-domain error dictionary (zh-CN & en-US parity).
 */
const CANONICAL_CODE_MAP: Readonly<Record<string, BilingualMessage>> = {
  // 1. Account & Password Login
  invalid_credentials: {
    zh: "账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。",
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  invalid_username_or_password: {
    zh: "账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。",
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  wrong_password: {
    zh: "账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。",
    en: 'Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it.',
  },
  account_locked: {
    zh: "密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。",
    en: "Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.",
  },
  account_disabled: {
    zh: "该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。",
    en: "This account has been disabled or suspended. Please contact your administrator to restore access.",
  },
  account_suspended: {
    zh: "该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。",
    en: "This account has been disabled or suspended. Please contact your administrator to restore access.",
  },
  password_expired: {
    zh: "您的密码已过期，请点击“忘记密码”设置新密码后再登录。",
    en: 'Your password has expired. Please use "Forgot password?" to set a new password before signing in.',
  },

  // 2. SMS Verification Code
  phone_not_registered: {
    zh: "该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。",
    en: "This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account.",
  },
  invalid_phone: {
    zh: "请输入有效的手机号码后重试。",
    en: "Please enter a valid phone number and try again.",
  },
  sms_code_invalid: {
    zh: "短信验证码不正确，请核对最新收到的 6 位验证码后重试。",
    en: "The SMS verification code is incorrect. Please check the latest 6-digit code and try again.",
  },
  sms_code_expired: {
    zh: "短信验证码已过期，请点击“获取验证码”重新获取。",
    en: "This SMS verification code has expired. Please request a new code.",
  },
  sms_rate_limited: {
    zh: "验证码发送过于频繁，请稍等片刻后再重新获取。",
    en: "You have requested codes too frequently. Please wait a moment before requesting another.",
  },
  sms_cooldown: {
    zh: "验证码发送过于频繁，请稍等片刻后再重新获取。",
    en: "You have requested codes too frequently. Please wait a moment before requesting another.",
  },
  sms_unavailable: {
    zh: "短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。",
    en: "SMS sign-in is currently unavailable. Please sign in with your password or another method.",
  },
  sms_not_configured: {
    zh: "短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。",
    en: "SMS sign-in is currently unavailable. Please sign in with your password or another method.",
  },

  // 3. Captcha / Image Verification
  captcha_required: {
    zh: "为保障账号安全，请前往浏览器完成图形验证码验证后再继续登录。",
    en: "For your security, please continue in your browser and complete the image verification challenge.",
  },
  captcha_invalid: {
    zh: "图形验证码输入有误，已为您自动刷新，请重新输入图中字符。",
    en: "The image verification code did not match. A new image has been loaded—please try again.",
  },
  captcha_expired: {
    zh: "图形验证码已过期，已为您刷新，请重新输入新图中的字符。",
    en: "The image verification code has expired. Please enter the characters from the refreshed image.",
  },
  captcha_load_failed: {
    zh: "图形验证码加载失败，请点击图片刷新重试。",
    en: "Unable to load the verification image. Click the image to try again.",
  },

  // 4. QR Sign-In
  qr_expired: {
    zh: "二维码已过期，请点击“刷新二维码”后重新扫码。",
    en: 'This QR code has expired. Click "Refresh QR" to generate a new one.',
  },
  qr_rejected: {
    zh: "手机端已取消本次登录授权，如需继续请刷新二维码重新扫码。",
    en: "Sign-in was declined on your mobile device. Refresh the QR code if you would like to try again.",
  },
  qr_consumed: {
    zh: "本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。",
    en: 'This QR sign-in session is no longer valid. Please click "Refresh QR" to start over.',
  },
  qr_session_invalid: {
    zh: "本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。",
    en: 'This QR sign-in session is no longer valid. Please click "Refresh QR" to start over.',
  },

  // 5. Two-Factor Verification
  totp_invalid: {
    zh: "动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。",
    en: "That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.",
  },
  mfa_code_invalid: {
    zh: "动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。",
    en: "That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.",
  },
  mfa_challenge_expired: {
    zh: "两步验证已超时，请返回重新输入账号密码后再验证。",
    en: "Your two-factor verification session timed out. Please return and sign in again.",
  },
  mfa_too_many_attempts: {
    zh: "动态验证码尝试次数过多，请稍候片刻后再试。",
    en: "Too many verification attempts. Please wait a moment before trying again.",
  },

  // 6. Account Registration
  email_already_exists: {
    zh: "该邮箱或账号已注册，请直接返回登录；如忘记密码可通过“忘记密码”找回。",
    en: "An account with this email or username already exists. Please sign in or reset your password.",
  },
  username_taken: {
    zh: "该邮箱或账号已注册，请直接返回登录；如忘记密码可通过“忘记密码”找回。",
    en: "An account with this email or username already exists. Please sign in or reset your password.",
  },
  registration_disabled: {
    zh: "当前暂未开放自助注册，请联系企业管理员为您创建账号。",
    en: "Self-registration is currently closed. Please contact your administrator to get an account.",
  },
  email_domain_not_allowed: {
    zh: "当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。",
    en: "This email domain is not permitted for registration. Please use an approved work email or contact your administrator.",
  },
  email_domain_forbidden: {
    zh: "当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。",
    en: "This email domain is not permitted for registration. Please use an approved work email or contact your administrator.",
  },
  invite_required: {
    zh: "邀请链接无效或已过期，请联系管理员重新发送邀请链接。",
    en: "This invitation link is invalid or has expired. Please ask your administrator for a new invite.",
  },
  invite_expired: {
    zh: "邀请链接无效或已过期，请联系管理员重新发送邀请链接。",
    en: "This invitation link is invalid or has expired. Please ask your administrator for a new invite.",
  },
  weak_password: {
    zh: "密码强度不足，请设置至少 8 位包含字母与数字的组合密码。",
    en: "Your password does not meet security requirements. Please use at least 8 characters combining letters and numbers.",
  },
  pending_approval: {
    zh: "您的注册申请已提交审核，请等待企业管理员通过后再登录。",
    en: "Your registration request is pending administrator approval. Please sign in after it is approved.",
  },

  // 7. Password Reset
  reset_code_invalid: {
    zh: "重置验证码不正确或已过期，请核对最新验证码或重新获取后再试。",
    en: "The reset code is incorrect or has expired. Please check the latest code or request a new one.",
  },
  reset_code_expired: {
    zh: "重置验证码不正确或已过期，请核对最新验证码或重新获取后再试。",
    en: "The reset code is incorrect or has expired. Please check the latest code or request a new one.",
  },
  account_not_found: {
    zh: "未找到匹配的账号信息，请核对用户名、邮箱或手机号后重试。",
    en: "We could not find a matching account. Please verify your username, email, or phone number.",
  },
  same_password: {
    zh: "新密码不能与原密码相同，请更换一个新的安全密码。",
    en: "Your new password must be different from your current password. Please choose another one.",
  },

  // 8. Platform-only / Organization Access / Session / Rate Limit / Network
  platform_only: {
    zh: "该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。",
    en: "This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.",
  },
  platform_only_account: {
    zh: "该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。",
    en: "This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.",
  },
  platform_user_tenant_login_forbidden: {
    zh: "该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。",
    en: "This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.",
  },
  tenant_context_required: {
    zh: "当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。",
    en: "Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.",
  },
  no_tenant_access: {
    zh: "当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。",
    en: "Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.",
  },
  session_expired: {
    zh: "登录状态已失效或过期，请重新点击登录。",
    en: "Your sign-in session has expired or is no longer valid. Please sign in again.",
  },
  state_mismatch: {
    zh: "登录状态已失效或过期，请重新点击登录。",
    en: "Your sign-in session has expired or is no longer valid. Please sign in again.",
  },
  invalid_grant: {
    zh: "登录状态已失效或过期，请重新点击登录。",
    en: "Your sign-in session has expired or is no longer valid. Please sign in again.",
  },
  access_denied: {
    zh: "当前账号暂无访问该工作台的权限，请切换账号或联系企业管理员开通。",
    en: "Your account does not have permission to access this workspace. Please switch accounts or contact your administrator.",
  },
  rate_limited: {
    zh: "操作过于频繁，请稍候片刻后再试。",
    en: "Too many requests in a short time. Please wait a moment and try again.",
  },
  too_many_requests: {
    zh: "操作过于频繁，请稍候片刻后再试。",
    en: "Too many requests in a short time. Please wait a moment and try again.",
  },
  network_error: {
    zh: "网络连接异常或服务暂时繁忙，请检查网络设置并稍后重试。",
    en: "Unable to reach the sign-in service or it is temporarily busy. Please check your connection and try again shortly.",
  },
  service_unavailable: {
    zh: "网络连接异常或服务暂时繁忙，请检查网络设置并稍后重试。",
    en: "Unable to reach the sign-in service or it is temporarily busy. Please check your connection and try again shortly.",
  },

  // Desktop-specific user-friendly actions
  desktop_timeout: {
    zh: "等待浏览器完成登录已超时，请重新点击「打开浏览器安全登录」按钮。",
    en: "Waiting for browser sign-in timed out. Please click Sign in with Browser again.",
  },
  desktop_cancelled: {
    zh: "本次登录已取消，您可以随时重新发起登录。",
    en: "Sign-in was cancelled. You can start again whenever you are ready.",
  },
  desktop_superseded: {
    zh: "已发起新的登录请求，请在新打开的页面中完成确认。",
    en: "A new sign-in request was started. Please continue in the newly opened page.",
  },
  desktop_origin_unauthorized: {
    zh: "当前页面未获得桌面端安全授权，请从桌面应用重新打开。",
    en: "This page is not authorized to use desktop sign-in. Please reopen it from the desktop app.",
  },
  desktop_fallback: {
    zh: "登录暂时未完成，请稍后重试或点击「打开浏览器安全登录」。",
    en: "Sign-in could not be completed right now. Please try again or sign in with your browser.",
  },
};

interface ExtractedErrorInfo {
  code: string;
  message: string;
  status?: number;
}

function extractErrorInfo(err: unknown): ExtractedErrorInfo {
  if (typeof err === "string") {
    const trimmed = err.trim();
    if (/^[a-z0-9][a-z0-9_.-]{1,63}$/i.test(trimmed) && !trimmed.includes(" ")) {
      return { code: trimmed.toLowerCase(), message: trimmed };
    }
    return { code: "", message: trimmed };
  }

  let code = "";
  let message = "";
  let status: number | undefined;

  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    const payload =
      rec.payload && typeof rec.payload === "object" && !Array.isArray(rec.payload)
        ? (rec.payload as Record<string, unknown>)
        : undefined;

    const rawCode =
      (typeof rec.code === "string" && rec.code.trim()) ||
      (typeof payload?.code === "string" && payload.code.trim()) ||
      (typeof payload?.error === "string" && payload.error.trim()) ||
      "";
    code = rawCode.toLowerCase();

    const rawMsg =
      (typeof rec.message === "string" && rec.message.trim()) ||
      (typeof payload?.message === "string" && payload.message.trim()) ||
      (typeof payload?.error_description === "string" && payload.error_description.trim()) ||
      "";
    message = rawMsg;

    if (typeof rec.status === "number" && Number.isFinite(rec.status)) {
      status = rec.status;
    } else if (typeof rec.statusCode === "number" && Number.isFinite(rec.statusCode)) {
      status = rec.statusCode;
    }
  }

  if (!code && message) {
    const snakeMatch = message.match(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/i);
    if (snakeMatch?.[1]) {
      code = snakeMatch[1].toLowerCase();
    }
  }

  if (status === undefined && message) {
    const httpMatch = message.match(/\b(?:http|status(?:\s+code)?)\s*[:=]?\s*(\d{3})\b/i);
    if (httpMatch?.[1]) {
      status = Number(httpMatch[1]);
    }
  }

  return { code, message, status };
}

/**
 * ADR-017 §5 Unified Human-Centered Desktop Auth Error Localizer.
 *
 * Converts raw FyraBase error codes, HTTP errors, network exceptions, and technical strings
 * into warm, actionable `zh-CN` / `en-US` messages with ZERO developer jargon.
 */
export function formatFriendlyDesktopAuthError(
  err: unknown,
  locale: DesktopLiteLocale | string = "zh-CN"
): string {
  const loc = normalizeLocale(locale);
  const { code, message, status } = extractErrorInfo(err);

  if (!code && !message && status === undefined) {
    return pick(CANONICAL_CODE_MAP.desktop_fallback!, loc);
  }

  // 1. Direct canonical code lookup
  if (code && CANONICAL_CODE_MAP[code]) {
    return pick(CANONICAL_CODE_MAP[code]!, loc);
  }

  // 2. Pattern matching across all 8 ADR-017 §5.2 domains + desktop lifecycle events
  const combined = `${code} ${message}`.trim();
  if (combined) {
    // Domain 8a: Platform-only accounts
    if (
      /platform[-_\s]?only|platform[-_\s]?admin[-_\s]?only|platform[-_\s]?account.*(?:tenant|workspace|denied|forbidden|not allowed)|仅(?:限)?平台|平台(?:专用|管理)?账号/i.test(
        combined
      )
    ) {
      return pick(CANONICAL_CODE_MAP.platform_only_account!, loc);
    }

    // Domain 8b: Tenant context / domain jargon
    if (
      /租户上下文|租户域|tenant[\s_-]*(?:context|domain|scope)|no[\s_-]*tenant|not a member of (?:this )?tenant/i.test(
        combined
      )
    ) {
      return pick(CANONICAL_CODE_MAP.tenant_context_required!, loc);
    }

    // Domain 3: Captcha
    if (/captcha[\s_-]*required|人机验证|需要(?:图形)?验证码/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.captcha_required!, loc);
    }
    if (/captcha.*(?:expir)|图形验证码已过期/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.captcha_expired!, loc);
    }
    if (/captcha.*(?:invalid|incorrect|wrong|mismatch|fail)|图形验证码(?:错误|有误|无效)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.captcha_invalid!, loc);
    }
    if (/captcha.*(?:image|load|challenge|svg)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.captcha_load_failed!, loc);
    }

    // Domain 2: SMS
    if (/phone[\s_-]*not[\s_-]*(?:registered|found|bound|linked)|手机号(?:未|尚未)(?:注册|绑定)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.phone_not_registered!, loc);
    }
    if (/invalid[\s_-]*phone|phone.*format|手机号格式/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.invalid_phone!, loc);
    }
    if (/sms.*(?:expir)|短信验证码已过期/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.sms_code_expired!, loc);
    }
    if (/sms.*(?:invalid|incorrect|wrong|mismatch)|短信验证码(?:错误|无效)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.sms_code_invalid!, loc);
    }
    if (/sms.*(?:rate|limit|cooldown|frequent|too many)|短信.*频繁/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.sms_rate_limited!, loc);
    }
    if (/sms.*(?:disabled|not configured|unavailable)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.sms_unavailable!, loc);
    }

    // Desktop-specific browser lifecycle events
    if (/superseded|新.*请求/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.desktop_superseded!, loc);
    }
    if (/window was closed|cancelled|canceled|\bcancel\b|本次登录已取消/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.desktop_cancelled!, loc);
    }
    if (/not allowlisted|安全桥接|fyraDesktop|allowedHostOrigins/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.desktop_origin_unauthorized!, loc);
    }

    // Domain 4: QR Sign-in
    if (/qr.*(?:reject|declin|cancel)|手机端已取消|拒绝/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.qr_rejected!, loc);
    }
    if (/qr.*(?:consum|already used|invalid|missing)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.qr_consumed!, loc);
    }
    if (/qr.*(?:expir)|二维码已过期|已过期/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.qr_expired!, loc);
    }

    // Domain 5: Two-factor verification
    if (/(?:totp|mfa).*(?:too many|attempts|rate)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.mfa_too_many_attempts!, loc);
    }
    if (/(?:totp|mfa).*(?:expir|timeout|invalid.*challenge)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.mfa_challenge_expired!, loc);
    }
    if (/(?:totp|mfa).*(?:invalid|incorrect|wrong|mismatch|reject|6-digit)|动态(?:口令|验证码)(?:错误|无效)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.totp_invalid!, loc);
    }

    // Domain 6: Registration
    if (/(?:email|account|user|username).*already (?:exists|registered|taken|in use)|已被(?:注册|占用)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.email_already_exists!, loc);
    }
    if (/registration[\s_-]*disabled|自助注册.*关闭/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.registration_disabled!, loc);
    }
    if (/domain.*(?:not allowed|forbidden|restricted)|邮箱后缀/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.email_domain_not_allowed!, loc);
    }
    if (/invit(?:e|ation).*(?:required|invalid|expir)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.invite_required!, loc);
    }
    if (/weak[\s_-]*password|password.*(?:too short|weak|policy|complexity|at least)|密码(?:长度|强度)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.weak_password!, loc);
    }
    if (/pending[\s_-]*approval|等待审核|待审核/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.pending_approval!, loc);
    }

    // Domain 7: Password reset
    if (/reset[\s_-]*code.*(?:invalid|expir)|重置验证码/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.reset_code_invalid!, loc);
    }
    if (/same[\s_-]*password|password.*reus|不能与原密码相同/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.same_password!, loc);
    }
    if (/account[\s_-]*not[\s_-]*found|未找到匹配.*账号/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.account_not_found!, loc);
    }

    // Domain 1: Password & account status
    if (/account.*lock|locked out|账号已(?:临时)?锁定/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.account_locked!, loc);
    }
    if (/account.*(?:disabled|suspended|inactive|banned)|账号已(?:停用|禁用|冻结)/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.account_disabled!, loc);
    }
    if (/password.*expir|密码已过期/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.password_expired!, loc);
    }
    if (/invalid (?:username|email|account|password|credentials)|incorrect (?:username|password)|账号或密码|用户名或密码/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.invalid_credentials!, loc);
    }

    // Desktop browser auth timeout (distinguished from generic network timeout)
    if (/waiting for browser|browser authorization|等待登录超时/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.desktop_timeout!, loc);
    }

    // Domain 8c: Protocol / session / state / embed-ticket jargon -> clean session-expired prompt
    if (
      /\boidc\b|\bpkce\b|\bs256\b|\bjwks\b|\bidp\b|\bbearer\b|code_challenge|code_verifier|redirect_uri|embed[-_]?ticket|exchangeEmbedTicket|state[\s_-]*mismatch|invalid_grant|session[\s_-]*expir|dsk_/i.test(
        combined
      )
    ) {
      return pick(CANONICAL_CODE_MAP.state_mismatch!, loc);
    }

    // Domain 8d: Rate limit
    if (/too many requests|rate[\s_-]*limit|throttl|操作(?:过于)?频繁/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.rate_limited!, loc);
    }

    // Domain 8e: Network & timeout
    if (
      /econnrefused|econnreset|enotfound|etimedout|failed to fetch|networkerror|network|fetch failed|offline|socket|dns|unable to connect|timed?\s*out|timeout|超时/i.test(
        combined
      )
    ) {
      if (/timed?\s*out|timeout|超时/i.test(combined) && /sign[- ]?in|auth|登录/i.test(combined)) {
        return pick(CANONICAL_CODE_MAP.desktop_timeout!, loc);
      }
      return pick(CANONICAL_CODE_MAP.network_error!, loc);
    }

    // Generic access denied
    if (/access[\s_-]*denied|forbidden|permission[\s_-]*denied|无权/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.access_denied!, loc);
    }
    if (/410|expired/i.test(combined)) {
      return pick(CANONICAL_CODE_MAP.qr_expired!, loc);
    }
  }

  // 3. HTTP status fallbacks (never leak status numbers)
  if (typeof status === "number") {
    if (status === 401) {
      return pick(CANONICAL_CODE_MAP.session_expired!, loc);
    }
    if (status === 403) {
      return pick(CANONICAL_CODE_MAP.access_denied!, loc);
    }
    if (status === 410) {
      return pick(CANONICAL_CODE_MAP.qr_expired!, loc);
    }
    if (status === 429) {
      return pick(CANONICAL_CODE_MAP.rate_limited!, loc);
    }
    if (status >= 500) {
      return pick(CANONICAL_CODE_MAP.service_unavailable!, loc);
    }
  }

  // 4. Preserve already-clean Chinese message when requested in zh-CN and guaranteed jargon-free
  if (
    loc === "zh-CN" &&
    message &&
    /[\u4e00-\u9fff]/.test(message) &&
    !containsForbiddenAuthJargon(message) &&
    !/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/i.test(message) &&
    message.length <= 100
  ) {
    return message;
  }

  return pick(CANONICAL_CODE_MAP.desktop_fallback!, loc);
}

/**
 * Generates an inline browser-safe JS function `toFriendlyError(err, locale)` mirroring
 * ADR-017 §5 rules for self-contained HTML shells (`buildDesktopLoginHtml` & white-label templates).
 */
export function buildInlineFriendlyErrorScript(): string {
  return `function toFriendlyError(err, locale) {
    const isEn = typeof locale === "string" && locale.toLowerCase().startsWith("en");
    const pick = (zh, en) => (isEn ? en : zh);
    const raw = typeof err === "string"
      ? err
      : (err && typeof err === "object"
          ? ((typeof err.code === "string" ? err.code + " " : "") + (typeof err.message === "string" ? err.message : ""))
          : "");
    const text = raw.trim();
    if (!text) {
      return pick("登录暂时未完成，请稍后重试或点击「打开浏览器安全登录」。", "Sign-in could not be completed right now. Please try again or sign in with your browser.");
    }
    if (/platform[-_\\s]?only|仅(?:限)?平台|平台(?:专用|管理)?账号/i.test(text)) {
      return pick("该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。", "This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal.");
    }
    if (/租户上下文|租户域|tenant[\\s_-]*(?:context|domain|scope)|no[\\s_-]*tenant/i.test(text)) {
      return pick("当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。", "Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access.");
    }
    if (/captcha[\\s_-]*required|人机验证|需要(?:图形)?验证码/i.test(text)) {
      return pick("为保障账号安全，请前往浏览器完成图形验证码验证后再继续登录。", "For your security, please continue in your browser and complete the image verification challenge.");
    }
    if (/captcha.*expir/i.test(text)) {
      return pick("图形验证码已过期，已为您刷新，请重新输入新图中的字符。", "The image verification code has expired. Please enter the characters from the refreshed image.");
    }
    if (/captcha.*(?:invalid|wrong|mismatch)/i.test(text)) {
      return pick("图形验证码输入有误，已为您自动刷新，请重新输入图中字符。", "The image verification code did not match. A new image has been loaded—please try again.");
    }
    if (/phone[\\s_-]*not[\\s_-]*(?:registered|found|bound)/i.test(text)) {
      return pick("该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。", "This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account.");
    }
    if (/sms.*expir/i.test(text)) {
      return pick("短信验证码已过期，请点击“获取验证码”重新获取。", "This SMS verification code has expired. Please request a new code.");
    }
    if (/sms.*(?:invalid|wrong)/i.test(text)) {
      return pick("短信验证码不正确，请核对最新收到的 6 位验证码后重试。", "The SMS verification code is incorrect. Please check the latest 6-digit code and try again.");
    }
    if (/sms.*(?:rate|cooldown|frequent)/i.test(text)) {
      return pick("验证码发送过于频繁，请稍等片刻后再重新获取。", "You have requested codes too frequently. Please wait a moment before requesting another.");
    }
    if (/superseded|新.*请求/i.test(text)) {
      return pick("已发起新的登录请求，请在新打开的页面中完成确认。", "A new sign-in request was started. Please continue in the newly opened page.");
    }
    if (/window was closed|cancelled|canceled|\\bcancel\\b|本次登录已取消/i.test(text)) {
      return pick("本次登录已取消，您可以随时重新发起登录。", "Sign-in was cancelled. You can start again whenever you are ready.");
    }
    if (/qr.*(?:reject|declin)|手机端已取消|拒绝/i.test(text)) {
      return pick("手机端已取消本次登录授权，如需继续请刷新二维码重新扫码。", "Sign-in was declined on your mobile device. Refresh the QR code if you would like to try again.");
    }
    if (/qr.*(?:consum|invalid)/i.test(text)) {
      return pick("本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。", "This QR sign-in session is no longer valid. Please click \\"Refresh QR\\" to start over.");
    }
    if (/qr.*expir|二维码已过期|已过期|\\b410\\b/i.test(text)) {
      return pick("二维码已过期，请点击“刷新二维码”后重新扫码。", "This QR code has expired. Click \\"Refresh QR\\" to generate a new one.");
    }
    if (/(?:totp|mfa).*expir/i.test(text)) {
      return pick("两步验证已超时，请返回重新输入账号密码后再验证。", "Your two-factor verification session timed out. Please return and sign in again.");
    }
    if (/(?:totp|mfa).*(?:invalid|wrong|mismatch)/i.test(text)) {
      return pick("动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。", "That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code.");
    }
    if (/account.*lock/i.test(text)) {
      return pick("密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。", "Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password.");
    }
    if (/account.*(?:disabled|suspended)/i.test(text)) {
      return pick("该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。", "This account has been disabled or suspended. Please contact your administrator to restore access.");
    }
    if (/invalid_credentials|账号或密码/i.test(text)) {
      return pick("账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。", "Incorrect account or password. Please check your details and try again, or use \\"Forgot password?\\" to reset it.");
    }
    if (/not allowlisted|安全桥接|fyraDesktop|allowedHostOrigins/i.test(text)) {
      return pick("当前页面未获得桌面端安全授权，请从桌面应用重新打开。", "This page is not authorized to use desktop sign-in. Please reopen it from the desktop app.");
    }
    if (/waiting for browser|browser authorization|等待登录超时/i.test(text)) {
      return pick("等待浏览器完成登录已超时，请重新点击「打开浏览器安全登录」按钮。", "Waiting for browser sign-in timed out. Please click Sign in with Browser again.");
    }
    if (/rate[\\s_-]*limit|too many requests|\\b429\\b/i.test(text)) {
      return pick("操作过于频繁，请稍候片刻后再试。", "Too many requests in a short time. Please wait a moment and try again.");
    }
    if (/\\boidc\\b|\\bpkce\\b|\\bs256\\b|\\bjwks\\b|\\bidp\\b|\\bbearer\\b|code_challenge|code_verifier|redirect_uri|embed[-_]?ticket|state[\\s_-]*mismatch|invalid_grant|session[\\s_-]*expir/i.test(text)) {
      return pick("登录状态已失效或过期，请重新点击登录。", "Your sign-in session has expired or is no longer valid. Please sign in again.");
    }
    if (/econnrefused|enotfound|etimedout|failed to fetch|networkerror|network|fetch failed|offline|socket|dns|timed?\\s*out|timeout|超时/i.test(text)) {
      return pick("网络连接异常或服务暂时繁忙，请检查网络设置并稍后重试。", "Unable to reach the sign-in service or it is temporarily busy. Please check your connection and try again shortly.");
    }
    if (/access[\\s_-]*denied|forbidden|\\b403\\b/i.test(text)) {
      return pick("当前账号暂无访问该工作台的权限，请切换账号或联系企业管理员开通。", "Your account does not have permission to access this workspace. Please switch accounts or contact your administrator.");
    }
    return pick("登录暂时未完成，请稍后重试或点击「打开浏览器安全登录」。", "Sign-in could not be completed right now. Please try again or sign in with your browser.");
  }`;
}
