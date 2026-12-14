import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import pkg from '../package.json';
import {
  createIdpLoginController,
  formatIdpLoginMethodLabel,
  FyraIdpLogin,
  IDP_LOGIN_I18N,
  localizeIdpError,
  type IdpErrorScene,
  type IdpLoginLocale,
} from '../src/index.ts';

const FORBIDDEN_JARGON_PATTERNS: readonly RegExp[] = [
  /\bOIDC\b/i,
  /\bPKCE\b/i,
  /\bS256\b/,
  /code_challenge/i,
  /code_verifier/i,
  /redirect_uri/i,
  /embed[-_]?ticket/i,
  /租户上下文/,
  /租户域/,
  /\bHTTP\s*[45]\d{2}\b/i,
  /\bHTTP\s*\d{3}\b/i,
  /\bIdP\b/,
  /\bTOTP\b/i,
  /\bADR-\d+\b/i,
  /Failed to fetch/i,
  /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
];

function assertNoForbiddenJargon(text: string, context: string) {
  const withoutPlaceholders = text.replace(/\{[a-zA-Z0-9_]+\}/g, '');
  expect(withoutPlaceholders.trim().length, `${context} should be non-empty`).toBeGreaterThan(0);
  for (const re of FORBIDDEN_JARGON_PATTERNS) {
    expect(
      re.test(withoutPlaceholders),
      `${context} leaked forbidden jargon (${re}): "${text}"`,
    ).toBe(false);
  }
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ADR-017 Human-Centered Auth Error Governance (@fyraopen/idp-login-ui)', () => {
  it('bumps package version to 1.1.0 and keeps zero forbidden jargon across IDP_LOGIN_I18N', () => {
    expect(pkg.version).toBe('1.1.0');
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const dict = IDP_LOGIN_I18N[locale];
      for (const [key, value] of Object.entries(dict)) {
        if (Array.isArray(value)) {
          value.forEach((item, idx) =>
            assertNoForbiddenJargon(item, `IDP_LOGIN_I18N[${locale}].${key}[${idx}]`),
          );
        } else if (typeof value === 'string' && value.length > 0) {
          assertNoForbiddenJargon(value, `IDP_LOGIN_I18N[${locale}].${key}`);
        }
      }
    }
  });

  it('localizes all 8 auth error domains into warm, actionable zh-CN and en-US with zero jargon', () => {
    const cases: Array<{
      name: string;
      input: unknown;
      scene?: IdpErrorScene;
      expectZh: RegExp;
      expectEn: RegExp;
    }> = [
      // 1. Login & credentials
      {
        name: 'invalid_credentials',
        input: { code: 'invalid_credentials', message: 'Invalid username or password', status: 401 },
        scene: 'login',
        expectZh: /账号或密码不正确.*忘记密码/,
        expectEn: /Incorrect account or password.*Forgot password/i,
      },
      {
        name: 'invalid_credentials + risk captcha escalation',
        input: {
          code: 'invalid_credentials',
          message: 'Invalid credentials',
          status: 401,
          details: { captchaRequired: true },
        },
        scene: 'login',
        expectZh: /账号或密码不正确.*图形验证码/,
        expectEn: /Incorrect account or password.*verification image/i,
      },
      {
        name: 'account_locked',
        input: 'account_locked',
        expectZh: /锁定.*稍后再试/,
        expectEn: /locked.*try again later/i,
      },
      {
        name: 'account_disabled',
        input: 'account_disabled',
        expectZh: /停用.*管理员/,
        expectEn: /disabled.*administrator/i,
      },
      {
        name: 'password_expired',
        input: 'password_expired',
        expectZh: /密码已过期.*忘记密码/,
        expectEn: /password has expired.*Forgot password/i,
      },
      // 2. Captcha
      {
        name: 'captcha_required',
        input: 'captcha_required',
        scene: 'captcha',
        expectZh: /图形验证码/,
        expectEn: /characters shown in the image/i,
      },
      {
        name: 'captcha_invalid',
        input: 'captcha_invalid',
        scene: 'captcha',
        expectZh: /自动刷新/,
        expectEn: /new image has been loaded/i,
      },
      {
        name: 'captcha_expired',
        input: 'captcha_expired',
        scene: 'captcha',
        expectZh: /已过期.*刷新/,
        expectEn: /expired.*refreshed/i,
      },
      // 3. SMS
      {
        name: 'phone_not_registered',
        input: 'phone_not_registered',
        scene: 'sms',
        expectZh: /手机号尚未绑定.*账号密码/,
        expectEn: /phone number is not linked.*password/i,
      },
      {
        name: 'sms_code_invalid',
        input: 'sms_code_invalid',
        scene: 'sms',
        expectZh: /短信验证码不正确.*6 位/,
        expectEn: /SMS verification code is incorrect/i,
      },
      {
        name: 'sms_code_expired',
        input: 'sms_code_expired',
        scene: 'sms',
        expectZh: /已过期.*获取验证码/,
        expectEn: /expired.*request a new code/i,
      },
      {
        name: 'sms_rate_limited with retryAfterSeconds',
        input: { code: 'sms_rate_limited', details: { retryAfterSeconds: 45 }, status: 429 },
        scene: 'sms',
        expectZh: /45 秒/,
        expectEn: /45 seconds/i,
      },
      {
        name: 'sms_not_configured',
        input: 'sms_not_configured',
        scene: 'sms',
        expectZh: /暂未开启.*账号密码/,
        expectEn: /unavailable.*password/i,
      },
      // 4. QR
      {
        name: 'qr_expired',
        input: 'qr_expired',
        scene: 'qr',
        expectZh: /二维码已过期.*刷新二维码/,
        expectEn: /QR code has expired.*Refresh QR/i,
      },
      {
        name: 'qr_rejected',
        input: 'qr_rejected',
        scene: 'qr',
        expectZh: /手机端已取消.*重新扫码/,
        expectEn: /declined on your mobile/i,
      },
      {
        name: 'missing in-memory PKCE verifier raw error',
        input: new Error('Missing in-memory PKCE verifier.'),
        scene: 'qr',
        expectZh: /扫码会话已失效.*刷新二维码/,
        expectEn: /QR sign-in session is no longer valid.*Refresh QR/i,
      },
      // 5. TOTP / MFA
      {
        name: 'totp_invalid',
        input: 'totp_invalid',
        scene: 'totp',
        expectZh: /动态验证码不正确.*时间/,
        expectEn: /verification code is incorrect.*clock/i,
      },
      {
        name: 'mfa_challenge_expired',
        input: 'mfa_challenge_expired',
        scene: 'totp',
        expectZh: /两步验证已超时.*重新输入/,
        expectEn: /two-factor verification session timed out/i,
      },
      // 6. Register
      {
        name: 'email_already_exists',
        input: 'email_already_exists',
        scene: 'register',
        expectZh: /已注册.*返回登录/,
        expectEn: /already exists.*sign in/i,
      },
      {
        name: 'email_domain_not_allowed',
        input: 'email_domain_not_allowed',
        scene: 'register',
        expectZh: /企业邮箱后缀/,
        expectEn: /email domain is not permitted/i,
      },
      {
        name: 'invite_expired',
        input: 'invite_expired',
        scene: 'register',
        expectZh: /邀请链接.*管理员/,
        expectEn: /invitation link.*administrator/i,
      },
      {
        name: 'weak_password',
        input: 'weak_password',
        scene: 'register',
        expectZh: /密码强度不足.*8 位/,
        expectEn: /at least 8 characters/i,
      },
      // 7. Password Reset
      {
        name: 'reset_code_invalid',
        input: 'reset_code_invalid',
        scene: 'reset',
        expectZh: /重置验证码不正确/,
        expectEn: /reset code is incorrect/i,
      },
      {
        name: 'same_password',
        input: 'same_password',
        scene: 'reset',
        expectZh: /不能与原密码相同/,
        expectEn: /different from your current password/i,
      },
      // 8. Platform-only accounts, tenant jargon, OIDC/PKCE jargon, HTTP, network & unknown
      {
        name: 'platform_only_account',
        input: {
          code: 'platform_only_account',
          message: 'platform_only account rejected in 租户上下文',
          status: 403,
        },
        scene: 'login',
        expectZh: /平台管理账号.*成员账号/,
        expectEn: /platform administrator account.*member account/i,
      },
      {
        name: 'raw 租户上下文 / 租户域 backend message',
        input: '缺少有效的租户上下文，当前租户域未就绪',
        scene: 'login',
        expectZh: /尚未加入对应组织.*管理员/,
        expectEn: /not linked to an active organization/i,
      },
      {
        name: 'raw OIDC PKCE code_challenge jargon',
        input: 'OIDC PKCE code_challenge verification failed (invalid_grant)',
        scene: 'session',
        expectZh: /登录.*过期|失效/,
        expectEn: /expired|no longer valid/i,
      },
      {
        name: 'raw HTTP 502 error',
        input: 'HTTP 502 Bad Gateway',
        scene: 'login',
        expectZh: /服务暂时繁忙.*稍候/,
        expectEn: /temporarily busy.*try again/i,
      },
      {
        name: 'network error (Failed to fetch)',
        input: new TypeError('Failed to fetch'),
        scene: 'init',
        expectZh: /网络连接异常.*检查网络/,
        expectEn: /Unable to reach.*internet connection/i,
      },
      {
        name: 'unknown raw snake_case code',
        input: 'weird_unmapped_backend_error_xyz',
        scene: 'login',
        expectZh: /登录未能完成.*重试/,
        expectEn: /Sign-in could not be completed.*try again/i,
      },
    ];

    for (const tc of cases) {
      const zh = localizeIdpError(tc.input, 'zh-CN', tc.scene);
      const en = localizeIdpError(tc.input, 'en-US', tc.scene);
      assertNoForbiddenJargon(zh, `${tc.name} [zh-CN]`);
      assertNoForbiddenJargon(en, `${tc.name} [en-US]`);
      expect(zh, `${tc.name} [zh-CN]`).toMatch(tc.expectZh);
      expect(en, `${tc.name} [en-US]`).toMatch(tc.expectEn);
    }

    // All scene fallbacks on completely unknown inputs must remain jargon-free
    const scenes: IdpErrorScene[] = [
      'login',
      'sms',
      'captcha',
      'qr',
      'totp',
      'register',
      'reset',
      'session',
      'init',
    ];
    for (const scene of scenes) {
      for (const loc of ['zh-CN', 'en-US'] as IdpLoginLocale[]) {
        assertNoForbiddenJargon(
          localizeIdpError('unmapped_raw_code_999', loc, scene),
          `fallback[${scene}][${loc}]`,
        );
      }
    }
  });

  it('localizes controller errors, live-translates on setLocale, handles callback auth_error, and formats login methods', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/v1/auth/options') {
        return jsonRes({
          mode: 'session',
          passwordLoginEnabled: true,
          loginMethods: [],
        });
      }
      if (url.pathname === '/api/v1/auth/login') {
        return jsonRes(
          {
            code: 'platform_only_account',
            message: 'HTTP 403: platform_only account cannot access 租户上下文',
          },
          403,
        );
      }
      if (url.pathname === '/api/v1/auth/captcha/challenge') {
        return jsonRes({ captchaId: 'bad', imageDataUrl: 'javascript:alert(1)' });
      }
      return jsonRes({ code: 'not_found' }, 404);
    });

    const ctrl = createIdpLoginController({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
      search: '?auth_error=wecom_cancelled',
      fetch: fetchMock,
      syncDocumentTheme: false,
    });

    await ctrl.init();
    // Callback error from query string is immediately localized cleanly
    expect(ctrl.getState().error).toContain('取消企业微信登录');
    assertNoForbiddenJargon(ctrl.getState().error!, 'init callback auth_error [zh-CN]');

    // Password login error (platform_only_account) is localized with zero jargon
    await expect(
      ctrl.submitPasswordLogin({ username: 'platform_root', password: 'Secret123!' }),
    ).rejects.toThrow();
    const zhErr = ctrl.getState().error!;
    expect(zhErr).toContain('平台管理账号');
    assertNoForbiddenJargon(zhErr, 'controller login error [zh-CN]');

    // Invalid captcha image error is localized cleanly
    await ctrl.loadCaptcha('login');
    const zhCapErr = ctrl.getState().captchas.login.error!;
    expect(zhCapErr).toContain('图形验证码');
    assertNoForbiddenJargon(zhCapErr, 'controller captcha error [zh-CN]');

    // Switching locale live-translates BOTH global error and captcha error!
    ctrl.setLocale('en-US');
    const enErr = ctrl.getState().error!;
    const enCapErr = ctrl.getState().captchas.login.error!;
    expect(enErr).toMatch(/platform administrator account/i);
    expect(enCapErr).toMatch(/verification image/i);
    assertNoForbiddenJargon(enErr, 'controller login error [en-US]');
    assertNoForbiddenJargon(enCapErr, 'controller captcha error [en-US]');

    // Social login method label formatting avoids raw IDs like "logto-phone"
    expect(formatIdpLoginMethodLabel({ id: 'google', kind: 'social' }, 'zh-CN')).toBe('使用 Google 登录');
    expect(formatIdpLoginMethodLabel({ id: 'dingtalk', kind: 'social' }, 'zh-CN')).toBe('钉钉登录');
    expect(formatIdpLoginMethodLabel({ id: 'logto-phone', kind: 'phone' }, 'zh-CN')).toBe('手机验证码登录');
    expect(formatIdpLoginMethodLabel({ id: 'logto-phone', kind: 'phone' }, 'en-US')).toBe('Sign in with Phone');

    // Cross-origin guard rendered in Vue has zero OIDC/PKCE/ADR-011/IdP jargon
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(
      defineComponent({
        setup: () => () =>
          h(FyraIdpLogin, {
            baseUrl: 'https://fyrax.bimcc.com',
            currentOrigin: 'https://external.example.test',
            fetch: fetchMock,
          }),
      }),
    );
    app.mount(container);
    assertNoForbiddenJargon(container.textContent || '', 'FyraIdpLogin guard UI [zh-CN]');
    app.unmount();
    container.remove();

    ctrl.destroy();
  });
});
