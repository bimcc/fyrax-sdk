import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import pkg from '../package.json';
import {
  buildEnterpriseAuthStartUrl,
  createIdpLoginController,
  evaluateIdpSameOriginGuard,
  FyraCaptchaField,
  FyraIdpLogin,
  resolveEnterpriseReturnTo,
  resolveLoginEntryIntent,
  resolveWeComAutoLaunchAction,
  sanitizeBrandImageUrl,
  sanitizeCaptchaImageDataUrl,
  sanitizeClientBranding,
  type IdpAuthSuccessPayload,
} from '../src/index.ts';
import { IDP_LOGIN_TAG_NAME, registerFyraIdpLoginElement } from '../src/elements.ts';

const SAMPLE_SVG_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjx0ZXh0PkFCMTI8L3RleHQ+PC9zdmc+';
const SAMPLE_SVG_DATA_URL_2 = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjx0ZXh0PkNEMzQ8L3RleHQ+PC9zdmc+';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mountComp(comp: ReturnType<typeof defineComponent>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const app = createApp(comp);
  app.mount(container);
  return {
    container,
    unmount: () => {
      app.unmount();
      container.remove();
    },
  };
}

function fullAuthOptions() {
  return {
    mode: 'session',
    passwordLoginEnabled: true,
    emailPasswordResetEnabled: true,
    loginMethods: [
      { id: 'wechat', kind: 'social', provider: 'logto', scope: 'tenant', startOrigin: 'https://fyrax.bimcc.com' },
    ],
    smsAuth: {
      mode: 'native',
      loginEnabled: true,
      passwordResetEnabled: true,
      available: true,
      reasonCode: 'available',
      codeLength: 6,
      cooldownSeconds: 60,
      expiresInSeconds: 300,
    },
    registration: {
      enabled: true,
      mode: 'open',
      emailOnly: true,
      allowedEmailDomains: [],
      requireEmailVerification: true,
      requireAdminApproval: true,
      landingMode: 'personal',
      logtoUnlinkedPolicy: 'prompt',
      emailDeliveryReady: true,
      scopeType: 'platform',
      scopeKey: 'default',
      codeLength: 6,
      cooldownSeconds: 60,
      expiresInSeconds: 600,
    },
    enterpriseAuth: {
      policyMode: 'allow_configured',
      feishu: {
        enabled: true,
        orgCount: 1,
        allowLogin: true,
        allowRegister: false,
        startUrl: '/api/v1/auth/enterprise/feishu/start',
      },
      wecom: {
        enabled: true,
        orgCount: 2,
        allowLogin: true,
        allowRegister: true,
        startUrl: '/api/v1/auth/enterprise/wecom/start',
        orgs: [
          { orgId: 'ww-corp-a', displayName: '总控集团本部', allowLogin: true, allowRegister: true },
          { orgId: 'ww-corp-b', displayName: '华南工程分公司', allowLogin: true, allowRegister: false },
        ],
      },
    },
    captcha: {
      policy: 'risk_based',
      enabled: true,
      challengeEndpoint: '/api/v1/auth/captcha/challenge',
      riskFailureThreshold: 3,
      length: 4,
      expiresInSeconds: 180,
      scenes: { login: true, smsSend: true, register: true, passwordReset: true },
    },
    clientBranding: {
      clientId: 'erp-web',
      displayName: '星云 ERP',
      description: '企业资源计划',
      appKey: 'nebula-erp',
      logoUrl: 'https://erp.example.test/logo.png',
      accentColor: '#0d9488',
    },
  };
}

describe('@fyraopen/idp-login-ui', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces ADR-011 Same-Origin Guardrail by default and supports explicit allowlist & gateway opt-in', async () => {
    const blocked = evaluateIdpSameOriginGuard({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://thirdparty-app.example.test',
    });
    expect(blocked.guardBlocked).toBe(true);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('cross_origin_blocked');
    expect(blocked.hostedLoginUrl).toBe('https://fyrax.bimcc.com/login');

    const sameOrigin = evaluateIdpSameOriginGuard({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
    });
    expect(sameOrigin.guardBlocked).toBe(false);
    expect(sameOrigin.reason).toBe('same_origin');

    const allowlisted = evaluateIdpSameOriginGuard({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://sso.partner.example.test',
      allowedIdpOrigins: ['https://sso.partner.example.test', '*'],
    });
    expect(allowlisted.guardBlocked).toBe(false);
    expect(allowlisted.reason).toBe('allowed_origin');

    const explicitGateway = evaluateIdpSameOriginGuard({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://gateway.customer.local',
      allowCrossOriginGateway: true,
    });
    expect(explicitGateway.guardBlocked).toBe(false);
    expect(explicitGateway.reason).toBe('explicit_cross_origin_gateway');

    // Mounted <FyraIdpLogin> on cross-origin MUST block and render ZERO password inputs!
    const guardEvents: unknown[] = [];
    const fetchSpy = vi.fn();
    const mounted = mountComp(
      defineComponent({
        setup: () => () =>
          h(FyraIdpLogin, {
            baseUrl: 'https://fyrax.bimcc.com',
            currentOrigin: 'https://thirdparty-app.example.test',
            hostedAuthorizeUrl: 'https://fyrax.bimcc.com/api/v1/oauth2/authorize?client_id=erp',
            fetch: fetchSpy,
            onGuardBlocked: (detail) => guardEvents.push(detail),
          }),
      }),
    );
    await nextTick();
    expect(mounted.container.querySelector('[data-guard-blocked="true"]')).not.toBeNull();
    expect(mounted.container.querySelectorAll('input[type="password"]').length).toBe(0);
    const link = mounted.container.querySelector('[data-guard-hosted-link="true"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://fyrax.bimcc.com/api/v1/oauth2/authorize?client_id=erp');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(guardEvents.length).toBe(1);
    mounted.unmount();
  });

  it('sanitizes OIDC clientBranding and captcha data URLs and resolves entry intent & WeCom auto-launch safely', () => {
    const cleanBranding = sanitizeClientBranding({
      clientId: 'app-1',
      displayName: 'Safe App',
      logoUrl: 'javascript:alert(1)',
      accentColor: 'expression(evil)',
    });
    expect(cleanBranding?.displayName).toBe('Safe App');
    expect(cleanBranding?.logoUrl).toBeUndefined();
    expect(cleanBranding?.accentColor).toBeUndefined();

    expect(sanitizeCaptchaImageDataUrl(SAMPLE_SVG_DATA_URL)).toBe(SAMPLE_SVG_DATA_URL);
    expect(sanitizeCaptchaImageDataUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBeNull();
    expect(sanitizeCaptchaImageDataUrl('javascript:alert(1)')).toBeNull();

    // Open redirect defense + OIDC /api/v1/oauth2/authorize preservation
    const oidcReturn = '/api/v1/oauth2/authorize?client_id=erp&state=st1&code_challenge=cc1';
    expect(resolveEnterpriseReturnTo(oidcReturn)).toBe(oidcReturn);
    expect(resolveEnterpriseReturnTo('https://evil.example.test/phish')).toBe('/');
    expect(resolveEnterpriseReturnTo('//evil.example.test/phish')).toBe('/');

    const intent = resolveLoginEntryIntent({
      search: `?provider=sms&login_hint=13800138000&client_id=erp-web&return_to=${encodeURIComponent(oidcReturn)}`,
    });
    expect(intent.initialTab).toBe('sms');
    expect(intent.loginHint).toBe('13800138000');
    expect(intent.clientId).toBe('erp-web');
    expect(intent.returnTo).toBe(oidcReturn);

    // WeCom auto-launch inside wxwork browser
    const singleOrgAction = resolveWeComAutoLaunchAction({
      userAgent: 'Mozilla/5.0 wxwork/4.1.0',
      baseUrl: 'https://fyrax.bimcc.com',
      returnTo: oidcReturn,
      wecom: {
        enabled: true,
        orgCount: 1,
        allowLogin: true,
        allowRegister: false,
        startUrl: '/api/v1/auth/enterprise/wecom/start',
        orgs: [{ orgId: 'ww-1', displayName: '集团', allowLogin: true, allowRegister: false }],
      },
    });
    expect(singleOrgAction.action).toBe('redirect');
    if (singleOrgAction.action === 'redirect') {
      const parsed = new URL(singleOrgAction.url);
      expect(parsed.searchParams.get('org_id')).toBe('ww-1');
      expect(parsed.searchParams.get('return_to')).toBe(oidcReturn);
    }

    const startUrl = buildEnterpriseAuthStartUrl('https://fyrax.bimcc.com', '/api/v1/auth/enterprise/wecom/start', {
      orgId: 'ww-2',
      returnTo: oidcReturn,
    });
    expect(new URL(startUrl).searchParams.get('return_to')).toBe(oidcReturn);
  });

  it('handles capability discovery, risk-based captcha escalation/refresh, <img> rendering, and TOTP 2FA modal', async () => {
    let loginAttempt = 0;
    let captchaSeq = 0;
    const successes: IdpAuthSuccessPayload[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.pathname === '/api/v1/auth/options') {
        expect(url.searchParams.get('capabilities')).toContain('captcha,client-branding');
        return jsonRes(fullAuthOptions());
      }
      if (url.pathname === '/api/v1/auth/captcha/challenge') {
        captchaSeq += 1;
        return jsonRes({
          captchaId: `cap-${captchaSeq}`,
          imageDataUrl: captchaSeq === 1 ? SAMPLE_SVG_DATA_URL : SAMPLE_SVG_DATA_URL_2,
          expiresInSeconds: 180,
          expiresAt: '2026-12-14T16:00:00Z',
          length: 4,
          scene: body?.scene ?? 'login',
        });
      }
      if (url.pathname === '/api/v1/auth/login') {
        loginAttempt += 1;
        if (loginAttempt === 1) {
          return jsonRes(
            {
              code: 'invalid_credentials',
              message: 'Invalid username or password',
              details: { captchaRequired: true },
            },
            401,
          );
        }
        if (loginAttempt === 2) {
          expect(body.captchaId).toBe('cap-1');
          return jsonRes(
            {
              code: 'captcha_invalid',
              message: 'Captcha answer is incorrect',
              details: { captchaRequired: true },
            },
            400,
          );
        }
        expect(body.captchaId).toBe('cap-2');
        expect(body.captchaAnswer).toBe('CD34');
        return jsonRes({
          authenticated: false,
          mfa_required: true,
          mfa_challenge_token: 'mfa_tok_999',
          methods: ['totp'],
        });
      }
      if (url.pathname === '/api/v1/auth/mfa/totp/verify') {
        expect(body.code).toBe('654321');
        expect(body.mfa_challenge_token).toBe('mfa_tok_999');
        return jsonRes({
          verified: true,
          authenticated: true,
          user: { id: 1, username: 'alice', displayName: 'Alice', scope: 'tenant', roles: ['member'], permissions: [] },
        });
      }
      return jsonRes({ code: 'not_found' }, 404);
    });

    const mounted = mountComp(
      defineComponent({
        setup: () => () =>
          h(FyraIdpLogin, {
            baseUrl: 'https://fyrax.bimcc.com',
            currentOrigin: 'https://fyrax.bimcc.com',
            clientId: 'erp-web',
            fetch: fetchMock,
            onSuccess: (p) => successes.push(p),
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(mounted.container.querySelector('[data-client-branding="true"]')).not.toBeNull();
    });
    expect(mounted.container.textContent).toContain('星云 ERP');

    // Fill username & password, submit attempt 1 -> triggers risk-based captcha!
    const userInput = mounted.container.querySelector('#fyra-idp-username') as HTMLInputElement;
    const pwInput = mounted.container.querySelector('#fyra-idp-password') as HTMLInputElement;
    userInput.value = 'alice';
    userInput.dispatchEvent(new Event('input'));
    pwInput.value = 'WrongPass1!';
    pwInput.dispatchEvent(new Event('input'));

    const form = mounted.container.querySelector('[data-form="password-login"]') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => {
      const img = mounted.container.querySelector('.fyra-captcha-field__img') as HTMLImageElement | null;
      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toBe(SAMPLE_SVG_DATA_URL);
    });
    // Captcha MUST render via <img>, NEVER inline <svg> via v-html!
    expect(mounted.container.querySelector('[data-captcha-visual="true"] svg')).toBeNull();

    // Attempt 2: submit wrong captcha -> auto-refreshes to cap-2 image!
    const capInput = mounted.container.querySelector('#fyra-idp-login-captcha') as HTMLInputElement;
    capInput.value = 'XXXX';
    capInput.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => {
      const img = mounted.container.querySelector('.fyra-captcha-field__img') as HTMLImageElement | null;
      expect(img?.getAttribute('src')).toBe(SAMPLE_SVG_DATA_URL_2);
    });

    // Attempt 3: valid captcha -> triggers TOTP 2FA modal!
    capInput.value = 'CD34';
    capInput.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => {
      expect(mounted.container.querySelector('[data-modal="totp-mfa"]')).not.toBeNull();
    });

    const totpInput = mounted.container.querySelector('[data-input="totp-code"]') as HTMLInputElement;
    totpInput.value = '654321';
    totpInput.dispatchEvent(new Event('input'));
    const mfaForm = mounted.container.querySelector('[data-modal="totp-mfa"] form') as HTMLFormElement;
    mfaForm.dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => {
      expect(successes.length).toBe(1);
    });
    expect(successes[0].method).toBe('totp');
    expect(successes[0].user?.username).toBe('alice');
    mounted.unmount();
  });

  it('handles SMS captcha & phone_not_registered recovery, WeCom multi-org picker, QR in-memory PKCE, registration & reset', async () => {
    const navigated: string[] = [];
    let qrStatusCalls = 0;
    const successes: IdpAuthSuccessPayload[] = [];
    const oidcReturn = '/api/v1/oauth2/authorize?client_id=erp-web&state=s1';

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.pathname === '/api/v1/auth/options') {
        return jsonRes(fullAuthOptions());
      }
      if (url.pathname === '/api/v1/auth/captcha/challenge') {
        return jsonRes({
          captchaId: `cap-${body?.scene}`,
          imageDataUrl: SAMPLE_SVG_DATA_URL,
          expiresInSeconds: 180,
          expiresAt: '2026-12-14T16:00:00Z',
          length: 4,
          scene: body?.scene ?? 'sms_send',
        });
      }
      if (url.pathname === '/api/v1/auth/sms/send') {
        if (!body?.captchaId) {
          return jsonRes({ code: 'captcha_required', message: 'Captcha required', details: { captchaRequired: true } }, 400);
        }
        return jsonRes({ code: 'phone_not_registered', message: 'Phone not registered' }, 404);
      }
      if (url.pathname === '/api/v1/auth/qr/challenges') {
        expect(body.code_challenge_method).toBe('S256');
        expect(body.code_challenge).toBeTruthy();
        return jsonRes({
          challenge_id: 'qr-ch-1',
          user_code: 'ABCD-EFGH',
          qr_uri: 'fyra://qr/qr-ch-1',
          expires_at: '2026-12-14T16:05:00Z',
          poll_interval_ms: 60000,
        });
      }
      if (url.pathname === '/api/v1/auth/qr/challenges/qr-ch-1/status') {
        qrStatusCalls += 1;
        return jsonRes({
          challenge_id: 'qr-ch-1',
          status: qrStatusCalls === 1 ? 'scanned' : 'approved',
          confirm_code: '42',
          expires_at: '2026-12-14T16:05:00Z',
        });
      }
      if (url.pathname === '/api/v1/auth/qr/challenges/qr-ch-1/exchange') {
        expect(body.code_verifier).toBeTruthy();
        return jsonRes({
          authenticated: true,
          user: { id: 2, username: 'qr_user', displayName: 'QR User', scope: 'tenant', roles: [], permissions: [] },
        });
      }
      if (url.pathname === '/api/v1/auth/register/email/send') {
        return jsonRes({ status: 'accepted', expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      if (url.pathname === '/api/v1/auth/register') {
        return jsonRes({ status: 'pending_approval', requestId: 'req-8899' });
      }
      if (url.pathname === '/api/v1/auth/password-reset/email/send') {
        return jsonRes({ status: 'accepted', expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      if (url.pathname === '/api/v1/auth/password-reset/email/confirm') {
        return jsonRes({ status: 'ok', reauthenticationRequired: true });
      }
      return jsonRes({ code: 'not_found' }, 404);
    });

    const controller = createIdpLoginController({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
      returnTo: oidcReturn,
      fetch: fetchMock,
      navigate: (u) => navigated.push(u),
      onSuccess: (p) => successes.push(p),
      syncDocumentTheme: false,
    });

    await controller.init();

    // 1. SMS send -> captcha_required -> load captcha -> send again -> phone_not_registered
    await expect(controller.sendSmsLoginCode('13900139000')).rejects.toThrow();
    expect(controller.getState().captchas.sms_send.visible).toBe(true);
    controller.setCaptchaAnswer('sms_send', 'AB12');
    await expect(controller.sendSmsLoginCode('13900139000')).rejects.toThrow();
    expect(controller.getState().phoneNotRegistered).toBe(true);

    // 2. WeCom multi-org picker -> select org -> redirect preserves /api/v1/oauth2/authorize
    const wecomStep1 = controller.launchWeCom();
    expect(wecomStep1.action).toBe('button_picker');
    expect(controller.getState().wecomPicker.open).toBe(true);
    expect(controller.getState().wecomPicker.orgs.length).toBe(2);

    controller.launchWeCom('ww-corp-b');
    expect(controller.getState().wecomPicker.open).toBe(false);
    expect(navigated.length).toBe(1);
    const wecomUrl = new URL(navigated[0]);
    expect(wecomUrl.searchParams.get('org_id')).toBe('ww-corp-b');
    expect(wecomUrl.searchParams.get('return_to')).toBe(oidcReturn);

    // 3. QR PKCE flow with ZERO Web Storage persistence
    await controller.startQrSession();
    expect(controller.getState().qr.challenge?.user_code).toBe('ABCD-EFGH');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    await controller.pollQrOnce();
    expect(controller.getState().qr.status).toBe('scanned');
    await controller.pollQrOnce();
    expect(controller.getState().qr.status).toBe('authenticated');
    expect(successes.some((s) => s.method === 'qr')).toBe(true);

    // 4. Registration pending_approval
    await controller.sendRegisterEmailCode('new@bimcc.com');
    const reg = await controller.submitRegister({
      email: 'new@bimcc.com',
      code: '123456',
      password: 'StrongPassword2026!',
    });
    expect(reg.status).toBe('pending_approval');
    expect(controller.getState().pendingApprovalRequestId).toBe('req-8899');

    // 5. Email password reset
    await controller.sendEmailResetCode({ username: 'alice', email: 'alice@bimcc.com' });
    await controller.confirmEmailReset({
      username: 'alice',
      email: 'alice@bimcc.com',
      code: '654321',
      newPassword: 'ResetPassword2026!',
    });
    expect(controller.getState().activeView).toBe('login');
    expect(controller.getState().notice).toContain('密码已重置');

    controller.destroy();
  });

  it('registers <fyra-idp-login> Shadow DOM custom element and renders FyraCaptchaField safely', async () => {
    const tag = registerFyraIdpLoginElement();
    expect(tag).toBe(IDP_LOGIN_TAG_NAME);

    // Cross-origin custom element must trigger ADR-011 guardrail inside Shadow DOM
    const el = document.createElement(IDP_LOGIN_TAG_NAME);
    el.setAttribute('base-url', 'https://fyrax.bimcc.com');
    el.setAttribute('current-origin', 'https://external-client.example.test');
    const blockedEvents: unknown[] = [];
    el.addEventListener('fyra-idp-guard-blocked', (ev) => blockedEvents.push((ev as CustomEvent).detail));
    document.body.appendChild(el);
    await nextTick();

    expect(el.shadowRoot?.querySelector('[data-guard-blocked="true"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('input[type="password"]').length).toBe(0);
    expect(blockedEvents.length).toBe(1);
    el.remove();

    // Direct FyraCaptchaField refresh test
    let refreshCount = 0;
    const capMounted = mountComp(
      defineComponent({
        setup: () => () =>
          h(FyraCaptchaField, {
            modelValue: '',
            imageDataUrl: SAMPLE_SVG_DATA_URL,
            locale: 'en-US',
            onRefresh: () => {
              refreshCount += 1;
            },
          }),
      }),
    );
    const refreshBtn = capMounted.container.querySelector('[data-captcha-refresh="true"]') as HTMLButtonElement;
    refreshBtn.click();
    expect(refreshCount).toBe(1);
    capMounted.unmount();
  });

  it('P0-1, P0-2, P0-5, P1-7: hardens URL & captcha sanitizers, parses ?redirect=, and enforces exact wecomAuthCore return_to parity', () => {
    // P0-1: backslash and traversal open-redirects rejected
    for (const unsafe of ['/\\evil.com', '/..//evil.com', '/a/..\\evil.com', '/logo\r\n.png']) {
      expect(sanitizeBrandImageUrl(unsafe)).toBeUndefined();
    }
    expect(sanitizeBrandImageUrl('/brand/logo.png')).toBe('/brand/logo.png');

    // P1-7: strict base64 SVG captcha regex
    expect(sanitizeCaptchaImageDataUrl(SAMPLE_SVG_DATA_URL)).toBe(SAMPLE_SVG_DATA_URL);
    expect(sanitizeCaptchaImageDataUrl('data:image/svg+xml;utf8,<svg/>')).toBeNull();
    expect(sanitizeCaptchaImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBeNull();
    expect(sanitizeCaptchaImageDataUrl(`${SAMPLE_SVG_DATA_URL} extra`)).toBeNull();

    // P0-5: exact isSafeEnterpriseReturnToPath parity (including fallbackPath validation)
    const oidcPath = '/api/v1/oauth2/authorize?client_id=erp&state=st1';
    expect(resolveEnterpriseReturnTo(oidcPath)).toBe(oidcPath);
    expect(resolveEnterpriseReturnTo('/api/v1/oauth2/authorize')).toBe('/api/v1/oauth2/authorize');
    expect(resolveEnterpriseReturnTo('/dashboard?tab=1')).toBe('/dashboard?tab=1');
    for (const blocked of [
      '/login',
      '/login?redirect=/',
      '/login/callback',
      '/api/v1/users',
      '/api/v1/oauth2/authorize/extra',
      '/api/v1/oauth2/authorize/../users',
      '/\\evil.com',
      '/..//evil.com',
      '//evil.com',
      'https://evil.com/phish',
    ]) {
      expect(resolveEnterpriseReturnTo(blocked, '/fallback')).toBe('/fallback');
    }
    expect(resolveEnterpriseReturnTo('https://evil.com', '/login')).toBe('/');

    // P0-2: ?redirect= takes priority over ?return_to= and ?next=
    const intentRedirect = resolveLoginEntryIntent({
      search: `?redirect=${encodeURIComponent(oidcPath)}&return_to=/other&next=/next&auth_error=access_denied`,
    });
    expect(intentRedirect.returnTo).toBe(oidcPath);
    expect(intentRedirect.hasAuthCallbackError).toBe(true);

    const intentNext = resolveLoginEntryIntent({
      search: '?next=/desktop-auth%3Fcode%3D1',
    });
    expect(intentNext.returnTo).toBe('/desktop-auth?code=1');
    expect(intentNext.hasAuthCallbackError).toBe(false);
  });

  it('P0-3, P0-5, P1-7: targets real /api/v1/auth/oidc/{provider}/start, honors external providerHint, and aborts auto-launch on auth_error', async () => {
    const navigated: string[] = [];
    const oidcReturn = '/api/v1/oauth2/authorize?client_id=erp&state=s9';

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/v1/auth/options') {
        const opts = fullAuthOptions();
        opts.loginMethods = [
          { id: 'wechat', kind: 'social', provider: 'logto', scope: 'tenant', startOrigin: 'https://fyrax.bimcc.com' },
          { id: 'logto-phone', kind: 'phone', provider: 'logto', scope: 'tenant', startOrigin: 'https://fyrax.bimcc.com' },
        ];
        return jsonRes(opts);
      }
      return jsonRes({ code: 'not_found' }, 404);
    });

    // 1. P1-7 external providerHint=wechat auto-launches real /api/v1/auth/oidc/logto/start?scope=tenant&method=wechat&returnTo=...
    const ctrl1 = createIdpLoginController({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
      search: `?provider=wechat&redirect=${encodeURIComponent(oidcReturn)}`,
      fetch: fetchMock,
      navigate: (u) => navigated.push(u),
      syncDocumentTheme: false,
    });
    await ctrl1.init();
    expect(navigated.length).toBe(1);
    const wechatUrl = new URL(navigated[0]);
    expect(wechatUrl.pathname).toBe('/api/v1/auth/oidc/logto/start');
    expect(wechatUrl.searchParams.get('scope')).toBe('tenant');
    expect(wechatUrl.searchParams.get('method')).toBe('wechat');
    expect(wechatUrl.searchParams.get('returnTo')).toBe(oidcReturn);

    // 2. P0-3 phone-kind login method sends screen=phone
    ctrl1.launchLoginMethod('logto-phone');
    const phoneUrl = new URL(navigated[1]);
    expect(phoneUrl.pathname).toBe('/api/v1/auth/oidc/logto/start');
    expect(phoneUrl.searchParams.get('screen')).toBe('phone');
    expect(phoneUrl.searchParams.get('method')).toBeNull();
    expect(phoneUrl.searchParams.get('returnTo')).toBe(oidcReturn);
    ctrl1.destroy();

    // 3. P0-5 abort auto-launch when auth_error / auth_status / error is present in URL query
    const navigatedOnErr: string[] = [];
    const ctrlErr = createIdpLoginController({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
      search: '?provider=wecom&auth_error=wecom_cancelled',
      fetch: fetchMock,
      navigate: (u) => navigatedOnErr.push(u),
      syncDocumentTheme: false,
    });
    await ctrlErr.init();
    expect(navigatedOnErr.length).toBe(0);
    expect(ctrlErr.getState().wecomPicker.open).toBe(false);
    ctrlErr.destroy();
  });

  it('P0-4 & P1-7: never resubmits consumed register captcha after sendRegisterEmailCode and refreshes burned captchas on non-captcha errors, reset sends, and MFA', async () => {
    let capSeq = 0;
    const registerBodies: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

      if (url.pathname === '/api/v1/auth/options') {
        const opts = fullAuthOptions();
        opts.captcha = {
          ...opts.captcha,
          policy: 'always',
          scenes: {
            login: 'always',
            smsSend: 'always',
            register: 'always',
            passwordReset: 'always',
          },
        };
        return jsonRes(opts);
      }
      if (url.pathname === '/api/v1/auth/captcha/challenge') {
        capSeq += 1;
        return jsonRes({
          captchaId: `cap-fresh-${capSeq}`,
          imageDataUrl: capSeq % 2 === 1 ? SAMPLE_SVG_DATA_URL : SAMPLE_SVG_DATA_URL_2,
          expiresInSeconds: 180,
          expiresAt: '2026-12-14T16:00:00Z',
          length: 4,
          scene: String(body.scene ?? 'login'),
        });
      }
      if (url.pathname === '/api/v1/auth/login') {
        return jsonRes({
          authenticated: false,
          mfa_required: true,
          mfa_challenge_token: 'mfa_tok_burned_cap',
          methods: ['totp'],
        });
      }
      if (url.pathname === '/api/v1/auth/sms/send') {
        return jsonRes({ code: 'phone_not_registered', message: 'Phone not registered' }, 404);
      }
      if (url.pathname === '/api/v1/auth/register/email/send') {
        expect(body.captchaId).toBeTruthy();
        return jsonRes({ status: 'accepted', expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      if (url.pathname === '/api/v1/auth/register') {
        registerBodies.push(body);
        return jsonRes({ status: 'pending_approval', requestId: 'req-clean-1' });
      }
      if (url.pathname === '/api/v1/auth/password-reset/sms/send') {
        return jsonRes({ status: 'accepted', expiresInSeconds: 300, cooldownSeconds: 60 });
      }
      if (url.pathname === '/api/v1/auth/password-reset/email/send') {
        return jsonRes({ status: 'accepted', expiresInSeconds: 600, cooldownSeconds: 60 });
      }
      return jsonRes({ code: 'not_found' }, 404);
    });

    const ctrl = createIdpLoginController({
      baseUrl: 'https://fyrax.bimcc.com',
      currentOrigin: 'https://fyrax.bimcc.com',
      fetch: fetchMock,
      syncDocumentTheme: false,
    });
    await ctrl.init();

    // 1. Password login entering MFA refreshes burned login captcha
    const loginCapBefore = ctrl.getState().captchas.login.challenge?.captchaId;
    expect(loginCapBefore).toBeTruthy();
    await ctrl.submitPasswordLogin({ username: 'alice', password: 'Password123!', captchaAnswer: 'AB12' });
    expect(ctrl.getState().mfa.open).toBe(true);
    expect(ctrl.getState().captchas.login.challenge?.captchaId).not.toBe(loginCapBefore);

    // 2. Non-captcha 404 phone_not_registered refreshes burned sms_send captcha
    await ctrl.loadCaptcha('sms_send');
    const smsCapBefore = ctrl.getState().captchas.sms_send.challenge?.captchaId;
    await expect(ctrl.sendSmsLoginCode('13800138000', 'AB12')).rejects.toThrow();
    expect(ctrl.getState().phoneNotRegistered).toBe(true);
    expect(ctrl.getState().captchas.sms_send.challenge?.captchaId).not.toBe(smsCapBefore);

    // 3. P0-4: sendRegisterEmailCode clears consumed captcha so submitRegister sends ZERO stale captchaId
    await ctrl.loadCaptcha('register');
    expect(ctrl.getState().captchas.register.visible).toBe(true);
    await ctrl.sendRegisterEmailCode('new@bimcc.com', 'AB12');
    expect(ctrl.getState().captchas.register.visible).toBe(false);
    expect(ctrl.getState().captchas.register.challenge).toBeNull();
    await ctrl.submitRegister({ email: 'new@bimcc.com', code: '123456', password: 'StrongPassword2026!' });
    expect(registerBodies.length).toBe(1);
    expect(registerBodies[0].captchaId).toBeUndefined();
    expect(registerBodies[0].captchaAnswer).toBeUndefined();

    // 4. P1-7: sendSmsResetCode & sendEmailResetCode refresh burned password_reset captcha on success
    await ctrl.loadCaptcha('password_reset');
    const resetCap1 = ctrl.getState().captchas.password_reset.challenge?.captchaId;
    await ctrl.sendSmsResetCode({ phone: '13800138000', captchaAnswer: 'AB12' });
    const resetCap2 = ctrl.getState().captchas.password_reset.challenge?.captchaId;
    expect(resetCap2).not.toBe(resetCap1);
    await ctrl.sendEmailResetCode({ username: 'alice', email: 'alice@bimcc.com', captchaAnswer: 'CD34' });
    const resetCap3 = ctrl.getState().captchas.password_reset.challenge?.captchaId;
    expect(resetCap3).not.toBe(resetCap2);

    ctrl.destroy();
  });

  it('P1-6: package.json keeps zero runtime dependencies and declares optional peerDependencies for sibling types', () => {
    expect(pkg.dependencies).toEqual({});
    expect(JSON.stringify(pkg)).not.toContain('workspace:');
    expect(pkg.peerDependencies['@fyraopen/fyrax-sdk']).toBe('^2.5.0');
    expect(pkg.peerDependencies['@fyraopen/theme-tokens']).toBe('^1.0.0');
    expect(pkg.peerDependenciesMeta['@fyraopen/fyrax-sdk']).toEqual({ optional: true });
    expect(pkg.peerDependenciesMeta['@fyraopen/theme-tokens']).toEqual({ optional: true });
  });
});
