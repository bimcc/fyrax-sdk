import { describe, expect, it } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import pkg from '../package.json';
import {
  AUTH_KIT_I18N,
  createFyraAuthKit,
  formatAuthRoleLabel,
  FyraSignInCard,
  FyraUserMenu,
  localizeAuthKitError,
  sanitizeAuthKitDisplayError,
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
  /allowedHostOrigins/i,
  /exchangeEmbedTicket/i,
  /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
];

function assertNoForbiddenJargon(text: string, context: string) {
  expect(text.trim().length, `${context} should be non-empty`).toBeGreaterThan(0);
  for (const re of FORBIDDEN_JARGON_PATTERNS) {
    expect(re.test(text), `${context} leaked forbidden jargon (${re}): "${text}"`).toBe(false);
  }
}

describe('ADR-017 Zero-Jargon Error Governance (@fyraopen/auth-kit)', () => {
  it('bumps package version to 1.0.1 and keeps zero forbidden jargon across AUTH_KIT_I18N', () => {
    expect(pkg.version).toBe('1.0.1');
    for (const locale of ['zh-CN', 'en-US'] as const) {
      for (const [key, value] of Object.entries(AUTH_KIT_I18N[locale])) {
        assertNoForbiddenJargon(value, `AUTH_KIT_I18N[${locale}].${key}`);
      }
    }
  });

  it('localizes auth-kit errors cleanly in zh-CN and en-US and sanitizes raw jargon props', () => {
    const rawInputs: unknown[] = [
      'platform_only_account',
      '租户上下文缺失，无法进入当前租户域',
      'access_denied',
      'wecom_cancelled',
      'exchangeEmbedTicket callback is required in embedded mode.',
      'Embedded mode requires at least one valid origin in allowedHostOrigins (wildcard "*" is forbidden).',
      'embed_ticket_expired',
      'OIDC state mismatch or missing PKCE transaction.',
      'Missing authorization code in OIDC callback URL.',
      'HTTP 503 Service Unavailable',
      'HTTP 401 Unauthorized',
      new TypeError('Failed to fetch'),
      'unknown_snake_case_error',
    ];

    for (const raw of rawInputs) {
      const zh = localizeAuthKitError(raw, 'zh-CN');
      const en = localizeAuthKitError(raw, 'en-US');
      assertNoForbiddenJargon(zh, `localizeAuthKitError(${String(raw)}) [zh-CN]`);
      assertNoForbiddenJargon(en, `localizeAuthKitError(${String(raw)}) [en-US]`);
    }

    expect(localizeAuthKitError('platform_only_account', 'zh-CN')).toContain('平台管理账号');
    expect(localizeAuthKitError('platform_only_account', 'en-US')).toMatch(/platform administrator account/i);

    // sanitizeAuthKitDisplayError catches jargon while preserving clean custom copy
    const cleaned = sanitizeAuthKitDisplayError('HTTP 500: OIDC PKCE code_challenge mismatch', 'zh-CN');
    expect(cleaned).not.toBeNull();
    assertNoForbiddenJargon(cleaned!, 'sanitizeAuthKitDisplayError jargon');

    expect(sanitizeAuthKitDisplayError('系统例行维护中，请 10 分钟后再试。', 'zh-CN')).toBe(
      '系统例行维护中，请 10 分钟后再试。',
    );
  });

  it('keeps state.error human-friendly on callback failure, live-translates on setLocale, and formats roles in FyraUserMenu', async () => {
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'demo-app',
      redirectUri: 'https://demo.example.test/cb',
      forceMode: 'standalone',
      syncDocumentTheme: false,
    });

    await expect(
      kit.handleCallback('https://demo.example.test/cb?code=c1&state=bad'),
    ).rejects.toThrow(/state mismatch/i);

    const zhStateErr = kit.getState().error!;
    assertNoForbiddenJargon(zhStateErr, 'kit.state.error [zh-CN]');
    expect(zhStateErr).toContain('重新登录');

    kit.setLocale('en-US');
    const enStateErr = kit.getState().error!;
    assertNoForbiddenJargon(enStateErr, 'kit.state.error [en-US]');
    expect(enStateErr).toMatch(/sign in again/i);

    // FyraSignInCard renders zero-jargon footer and sanitizes raw error prop
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp(
      defineComponent({
        setup: () => () =>
          h('div', [
            h(FyraSignInCard, {
              brandName: '星云协作',
              locale: 'zh-CN',
              error: 'HTTP 403 platform_only_account 租户上下文',
            }),
            h(FyraUserMenu, {
              locale: 'zh-CN',
              user: {
                displayName: '林工',
                tenantName: '华东院',
                roles: ['tenant_admin'],
              },
            }),
          ]),
      }),
    );
    app.mount(container);

    const cardText = container.querySelector('.fyra-signin-card')?.textContent || '';
    assertNoForbiddenJargon(cardText, 'FyraSignInCard rendered text');
    expect(cardText).toContain('平台管理账号');

    // Open FyraUserMenu -> snake_case role 'tenant_admin' is formatted cleanly
    (container.querySelector('.fyra-user-menu__trigger') as HTMLButtonElement).click();
    await nextTick();
    const metaText = container.querySelector('.fyra-user-menu__header-meta')?.textContent || '';
    expect(metaText).toBe('华东院 · 组织管理员');
    assertNoForbiddenJargon(metaText, 'FyraUserMenu header meta');
    expect(formatAuthRoleLabel('platform_admin', 'en-US')).toBe('Platform Admin');

    app.unmount();
    container.remove();
    kit.destroy();
  });
});
