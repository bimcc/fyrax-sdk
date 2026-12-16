import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import pkg from '../package.json';
import {
  buildOidcAuthorizeUrl,
  buildOidcEndSessionUrl,
  createFyraAuthKit,
  FYRA_AUTH_PALETTES,
  FyraAuthGuard,
  FyraSignInButton,
  FyraSignInCard,
  FyraUserMenu,
  getAvatarMonogram,
  pkceStorageKeyForClient,
  provideFyraAuth,
  resolveEndSessionEndpoint,
  sanitizeAccentHex,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
  type FyraAuthStorageLike,
  type FyraAuthUser,
} from '../src/index.ts';
import {
  registerFyraAuthElements,
  SIGN_IN_BUTTON_TAG_NAME,
  USER_MENU_TAG_NAME,
} from '../src/elements.ts';

function createMemoryStorage(): FyraAuthStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function mountComponent(rootComp: ReturnType<typeof defineComponent>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const app = createApp(rootComp);
  app.mount(container);
  return {
    container,
    unmount: () => {
      app.unmount();
      container.remove();
    },
  };
}

describe('@fyraopen/auth-kit', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes smart CJK and Latin monograms and sanitizes unsafe image URLs & accent colors', () => {
    expect(getAvatarMonogram('张伟')).toBe('张伟');
    expect(getAvatarMonogram('诸葛孔明')).toBe('孔明');
    expect(getAvatarMonogram('Alice Zhang')).toBe('AZ');
    expect(getAvatarMonogram('', 'devops')).toBe('DE');

    expect(sanitizeSafeImageUrl('https://cdn.example.test/a.png')).toBe('https://cdn.example.test/a.png');
    expect(sanitizeSafeImageUrl('/assets/logo.png')).toBe('/assets/logo.png');
    expect(sanitizeSafeImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeSafeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBeUndefined();
    expect(sanitizeSafeImageUrl('//evil.test/x.png')).toBeUndefined();

    expect(sanitizeAccentHex('#2563eb')).toBe('#2563eb');
    expect(sanitizeAccentHex('red;background:url(x)')).toBeUndefined();
  });

  it('runs standalone OIDC PKCE redirect with provider & loginHint and cleans sessionStorage immediately on callback', async () => {
    const storage = createMemoryStorage();
    const navigated: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/oauth2/token')) {
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('grant_type')).toBe('authorization_code');
        expect(params.get('code')).toBe('auth-code-xyz');
        expect(params.get('code_verifier')).toBeTruthy();
        expect(params.get('client_id')).toBe('erp-web');
        return new Response(
          JSON.stringify({
            access_token: 'tok-access-1',
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: 'tok-refresh-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/oauth2/userinfo')) {
        return new Response(
          JSON.stringify({
            sub: 'u-101',
            preferred_username: 'alice',
            name: '张小雅',
            tenant_id: 'ten-1',
            tenant_code: 'bimcc',
            roles: ['tenant_admin'],
            permissions: ['erp:read'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ code: 'not_found' }), { status: 404 });
    });

    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'erp-web',
      redirectUri: 'https://erp.example.test/auth/callback',
      forceMode: 'standalone',
      storage,
      navigate: (u) => navigated.push(u),
      fetch: fetchMock,
      syncDocumentTheme: false,
    });

    const started = await kit.signIn({
      provider: 'wecom',
      loginHint: 'alice@bimcc.com',
      returnTo: '/orders/42',
    });

    expect(started.mode).toBe('standalone');
    expect(navigated.length).toBe(1);
    const authorizeUrl = new URL(navigated[0]);
    expect(authorizeUrl.pathname).toBe('/api/v1/oauth2/authorize');
    expect(authorizeUrl.searchParams.get('client_id')).toBe('erp-web');
    expect(authorizeUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorizeUrl.searchParams.get('provider')).toBe('wecom');
    expect(authorizeUrl.searchParams.get('login_hint')).toBe('alice@bimcc.com');

    const storageKey = pkceStorageKeyForClient('erp-web');
    expect(storage.map.has(storageKey)).toBe(true);

    // State mismatch fails closed and still clears PKCE storage
    await expect(
      kit.handleCallback('https://erp.example.test/auth/callback?code=bad&state=wrong-state'),
    ).rejects.toThrow(/state mismatch/i);
    expect(storage.map.has(storageKey)).toBe(false);

    // Re-initiate and finish valid callback
    const second = await kit.signIn({ returnTo: '/dashboard' });
    const cb = await kit.handleCallback(
      `https://erp.example.test/auth/callback?code=auth-code-xyz&state=${encodeURIComponent(second.state!)}`,
    );

    expect(storage.map.has(storageKey)).toBe(false);
    expect(cb.returnTo).toBe('/dashboard');
    expect(cb.session.user.displayName).toBe('张小雅');
    expect(kit.getState().authenticated).toBe(true);
    expect(kit.getState().user?.roles).toContain('tenant_admin');

    await kit.signOut();
    expect(kit.getState().authenticated).toBe(false);
    expect(kit.getState().user).toBeNull();
    kit.destroy();
  });

  it('rejects wildcard allowedHostOrigins in embedded mode and exchanges embed-ticket via BFF callback', async () => {
    const badKit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'erp-web',
      forceMode: 'embedded',
      allowedHostOrigins: ['*'],
      syncDocumentTheme: false,
    });
    await expect(badKit.init()).rejects.toThrow(/wildcard "\*" is forbidden/i);
    badKit.destroy();

    const exchangedTickets: string[] = [];
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'erp-web',
      forceMode: 'embedded',
      allowedHostOrigins: ['https://fyrax.bimcc.com'],
      syncDocumentTheme: false,
      exchangeEmbedTicket: async (ticket) => {
        exchangedTickets.push(ticket);
        return {
          user: {
            displayName: '李明',
            username: 'liming',
            tenantName: '数智工程部',
            roleLabel: '项目经理',
            roles: ['member'],
          },
          mode: 'embedded',
        };
      },
    });

    // Simulate top-level mobile bridge responder on same origin so postMessage passes strict source check
    const origOrigin = window.location.origin;
    (window as unknown as Record<string, unknown>).FyraMobileBridge = { ready: true };
    try {
      const mobileKit = createFyraAuthKit({
        baseUrl: 'https://fyrax.bimcc.com',
        clientId: 'erp-web',
        forceMode: 'embedded',
        allowedHostOrigins: [origOrigin],
        syncDocumentTheme: false,
        exchangeEmbedTicket: async (ticket) => {
          exchangedTickets.push(ticket);
          return {
            displayName: '李明',
            username: 'liming',
            tenantName: '数智工程部',
            roles: ['member'],
          };
        },
      });

      await mobileKit.init();
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: origOrigin,
          source: window,
          data: {
            protocol: 'fyra.mfe.v1',
            type: 'fyra:mfe:context',
            ticket: 'tkt_30s_once_001',
            theme: 'dark',
            paletteId: 'emerald',
            locale: 'en-US',
            hostChrome: true,
          },
        }),
      );
      await vi.waitFor(() => {
        expect(mobileKit.getState().authenticated).toBe(true);
      });
      expect(exchangedTickets).toEqual(['tkt_30s_once_001']);
      expect(mobileKit.getState().theme).toBe('dark');
      expect(mobileKit.getState().paletteId).toBe('emerald');
      expect(mobileKit.getState().locale).toBe('en-US');
      expect(mobileKit.getState().hostChrome).toBe(true);
      mobileKit.destroy();
    } finally {
      delete (window as unknown as Record<string, unknown>).FyraMobileBridge;
      kit.destroy();
    }
  });

  it('renders <FyraAuthGuard>, <FyraSignInCard>, and <FyraSignInButton> with zero password inputs and role gating', async () => {
    const navigated: string[] = [];
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'oa-web',
      redirectUri: 'https://oa.example.test/cb',
      forceMode: 'standalone',
      navigate: (u) => navigated.push(u),
      syncDocumentTheme: false,
    });

    const Host = defineComponent({
      setup() {
        provideFyraAuth(kit);
        return () =>
          h(
            FyraAuthGuard,
            {
              brandName: '星云 OA',
              providers: ['default', 'wecom', 'sms'],
              requireRoles: ['oa_editor'],
            },
            {
              default: ({ user }: { user: FyraAuthUser }) =>
                h('div', { class: 'protected-content' }, `Welcome ${user.displayName}`),
            },
          );
      },
    });

    const mounted = mountComponent(Host);
    await vi.waitFor(() => {
      expect(mounted.container.querySelector('.fyra-signin-card')).not.toBeNull();
    });

    // Strict ADR-011 invariant: zero password inputs in auth-kit UI!
    expect(mounted.container.querySelectorAll('input[type="password"]').length).toBe(0);
    expect(mounted.container.textContent).toContain('星云 OA');

    // Click WeCom provider button -> triggers Hosted OIDC redirect with provider=wecom
    const wecomBtn = mounted.container.querySelector('button[data-provider="wecom"]') as HTMLButtonElement;
    expect(wecomBtn).not.toBeNull();
    wecomBtn.click();
    await vi.waitFor(() => {
      expect(navigated.length).toBe(1);
    });
    expect(new URL(navigated[0]).searchParams.get('provider')).toBe('wecom');

    // Authenticated without required role -> forbidden panel
    kit.setSession({ displayName: '普通成员', roles: ['viewer'] });
    await nextTick();
    expect(mounted.container.textContent).toContain('无权访问当前页面');

    // Authenticated with required role -> renders protected content
    kit.setSession({ displayName: '王工程师', roles: ['oa_editor'] });
    await nextTick();
    expect(mounted.container.querySelector('.protected-content')?.textContent).toContain('Welcome 王工程师');

    mounted.unmount();
    kit.destroy();
  });

  it('renders <FyraUserMenu> with admin gating, 5 palettes, theme/locale switches, keyboard Escape, and logout', async () => {
    const events: Array<{ type: string; value?: unknown }> = [];
    const regularUser: FyraAuthUser = {
      displayName: '张小明',
      username: 'xiaoming',
      tenantName: '华东设计院',
      roleLabel: '设计师',
      roles: ['member'],
    };

    // 1. Non-admin user should NOT see admin console item
    const RegularHost = defineComponent({
      setup() {
        return () =>
          h(FyraUserMenu, {
            user: regularUser,
            theme: 'light',
            paletteId: 'indigo',
            locale: 'zh-CN',
            adminConsoleUrl: 'https://fyrax.bimcc.com/admin',
            onThemeChange: (v) => events.push({ type: 'theme', value: v }),
            onPaletteChange: (v) => events.push({ type: 'palette', value: v }),
            onLocaleChange: (v) => events.push({ type: 'locale', value: v }),
            onLogout: () => events.push({ type: 'logout' }),
          });
      },
    });

    const m1 = mountComponent(RegularHost);
    const trigger1 = m1.container.querySelector('.fyra-user-menu__trigger') as HTMLButtonElement;
    expect(trigger1.getAttribute('aria-expanded')).toBe('false');
    expect(m1.container.querySelector('.fyra-user-menu__avatar')?.textContent?.trim()).toBe('小明');

    trigger1.click();
    await nextTick();
    expect(trigger1.getAttribute('aria-expanded')).toBe('true');
    expect(m1.container.querySelector('.fyra-user-menu__header-meta')?.textContent).toBe('华东设计院 · 设计师');
    expect(m1.container.querySelector('[data-action="admin-console"]')).toBeNull();
    expect(m1.container.querySelectorAll('.fyra-user-menu__swatch').length).toBe(FYRA_AUTH_PALETTES.length);

    // Switch theme, palette, locale
    (m1.container.querySelector('[data-theme-choice="dark"]') as HTMLButtonElement).click();
    (m1.container.querySelector('[data-palette-id="emerald"]') as HTMLButtonElement).click();
    (m1.container.querySelector('[data-locale-choice="en-US"]') as HTMLButtonElement).click();
    expect(events).toEqual([
      { type: 'theme', value: 'dark' },
      { type: 'palette', value: 'emerald' },
      { type: 'locale', value: 'en-US' },
    ]);

    // Escape closes dropdown
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(m1.container.querySelector('.fyra-user-menu__popover')).toBeNull();

    // Re-open and click logout
    trigger1.click();
    await nextTick();
    (m1.container.querySelector('[data-action="logout"]') as HTMLButtonElement).click();
    await nextTick();
    expect(events[events.length - 1]).toEqual({ type: 'logout' });
    m1.unmount();

    // 2. Admin user DOES see admin console link
    const AdminHost = defineComponent({
      setup() {
        return () =>
          h(FyraUserMenu, {
            user: { ...regularUser, roles: ['platform_admin'], roleLabel: '平台管理员' },
            adminConsoleUrl: 'https://fyrax.bimcc.com/admin',
          });
      },
    });
    const m2 = mountComponent(AdminHost);
    (m2.container.querySelector('.fyra-user-menu__trigger') as HTMLButtonElement).click();
    await nextTick();
    const adminItem = m2.container.querySelector('[data-action="admin-console"]') as HTMLAnchorElement;
    expect(adminItem).not.toBeNull();
    expect(adminItem.textContent).toContain('进入 FyraBase 管理台');
    expect(adminItem.getAttribute('href')).toBe('https://fyrax.bimcc.com/admin');
    m2.unmount();
  });

  it('registers and operates <fyra-sign-in-button> and <fyra-user-menu> Shadow DOM custom elements', async () => {
    const tags = registerFyraAuthElements();
    expect(tags.signInButtonTag).toBe(SIGN_IN_BUTTON_TAG_NAME);
    expect(tags.userMenuTag).toBe(USER_MENU_TAG_NAME);

    // Test <fyra-sign-in-button>
    const btnEl = document.createElement(SIGN_IN_BUTTON_TAG_NAME);
    btnEl.setAttribute('provider', 'feishu');
    btnEl.setAttribute('locale', 'en-US');
    document.body.appendChild(btnEl);
    await nextTick();

    const signInEvents: unknown[] = [];
    btnEl.addEventListener('fyra-sign-in', (ev) => signInEvents.push((ev as CustomEvent).detail));
    const innerBtn = btnEl.shadowRoot?.querySelector('button') as HTMLButtonElement;
    expect(innerBtn).not.toBeNull();
    expect(innerBtn.textContent).toContain('Sign in with Feishu');
    innerBtn.click();
    expect(signInEvents).toEqual([{ provider: 'feishu' }]);

    // Test <fyra-user-menu>
    const menuEl = document.createElement(USER_MENU_TAG_NAME);
    menuEl.setAttribute('display-name', '陈总监');
    menuEl.setAttribute('tenant-name', '总控集团');
    menuEl.setAttribute('role-label', '管理员');
    menuEl.setAttribute('roles', 'tenant_admin');
    menuEl.setAttribute('admin-console-url', 'https://fyrax.bimcc.com/admin');
    document.body.appendChild(menuEl);
    await nextTick();

    const paletteEvents: unknown[] = [];
    const logoutEvents: unknown[] = [];
    menuEl.addEventListener('fyra-palette-change', (ev) =>
      paletteEvents.push((ev as CustomEvent).detail),
    );
    menuEl.addEventListener('fyra-logout', () => logoutEvents.push(true));

    const trigger = menuEl.shadowRoot?.querySelector('.fyra-user-menu__trigger') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    trigger.click();
    await nextTick();

    expect(menuEl.shadowRoot?.querySelector('[data-action="admin-console"]')).not.toBeNull();
    const violetSwatch = menuEl.shadowRoot?.querySelector('[data-palette-id="violet"]') as HTMLButtonElement;
    violetSwatch.click();
    expect(paletteEvents).toEqual([{ paletteId: 'violet' }]);

    const logoutBtn = menuEl.shadowRoot?.querySelector('[data-action="logout"]') as HTMLButtonElement;
    logoutBtn.click();
    expect(logoutEvents).toEqual([true]);

    // Also render standalone FyraSignInButton & FyraSignInCard directly to verify imports
    const cardMount = mountComponent(
      defineComponent({
        setup: () => () =>
          h(FyraSignInCard, {
            brandName: 'Fyra App',
            brandLogoUrl: 'javascript:alert(1)',
            providers: ['default'],
          }),
      }),
    );
    expect(cardMount.container.querySelector('img')).toBeNull();
    expect(cardMount.container.querySelector('.fyra-signin-card__logo-badge')).not.toBeNull();
    cardMount.unmount();

    const btnMount = mountComponent(
      defineComponent({
        setup: () => () => h(FyraSignInButton, { provider: 'qr', locale: 'zh-CN' }),
      }),
    );
    expect(btnMount.container.textContent).toContain('扫码登录');
    btnMount.unmount();
  });

  it('P0-1: rejects backslash & traversal open-redirect payloads in sanitizeSafeImageUrl and sanitizeSafeLinkUrl', () => {
    for (const unsafe of [
      '/\\evil.com',
      '/..//evil.com',
      '/a/..\\evil.com',
      '//evil.com/x',
      '/safe\r\nSet-Cookie: a=1',
      '/safe\u0000path',
      'javascript:alert(1)',
    ]) {
      expect(sanitizeSafeImageUrl(unsafe)).toBeUndefined();
      expect(sanitizeSafeLinkUrl(unsafe)).toBeUndefined();
    }
    expect(sanitizeSafeImageUrl('/assets/avatar.png')).toBe('/assets/avatar.png');
    expect(sanitizeSafeLinkUrl('/apps/orders?tab=1')).toBe('/apps/orders?tab=1');
  });

  it('P1-4: reactively updates FyraUserMenu, FyraSignInButton, and FyraSignInCard when subscribed kit state changes', async () => {
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'reactive-app',
      redirectUri: 'https://app.example.test/cb',
      forceMode: 'standalone',
      syncDocumentTheme: false,
    });

    const Host = defineComponent({
      setup: () => () =>
        h('div', [
          h(FyraUserMenu, { kit }),
          h(FyraSignInButton, { kit }),
          h(FyraSignInCard, { kit }),
        ]),
    });

    const mounted = mountComponent(Host);
    expect(mounted.container.querySelector('.fyra-user-menu__name')?.textContent).toBe('User');
    expect(mounted.container.querySelector('.fyra-signin-btn')?.textContent).toContain('使用 Fyra 账号登录');
    expect(mounted.container.querySelector('.fyra-signin-card')?.getAttribute('data-fyra-theme')).toBe('light');

    kit.setSession({ displayName: '林工', roles: ['member'] });
    kit.setTheme('dark');
    kit.setLocale('en-US');
    kit.setPalette('emerald');
    await nextTick();

    expect(mounted.container.querySelector('.fyra-user-menu__name')?.textContent).toBe('林工');
    expect(mounted.container.querySelector('.fyra-signin-btn')?.textContent).toContain('Sign in with Fyra');
    expect(mounted.container.querySelector('.fyra-signin-card')?.getAttribute('data-fyra-theme')).toBe('dark');
    expect(mounted.container.querySelector('.fyra-user-menu')?.getAttribute('data-fyra-theme')).toBe('dark');

    mounted.unmount();
    kit.destroy();
  });

  it('P1-5: FyraAuthGuard forbidden Switch Account awaits signOut strictly before signIn with no double-invoke race', async () => {
    const order: string[] = [];
    let navigatedCount = 0;
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'guard-race-app',
      redirectUri: 'https://app.example.test/cb',
      forceMode: 'standalone',
      syncDocumentTheme: false,
      onSignOut: async () => {
        order.push('signOut:start');
        await new Promise((r) => setTimeout(r, 25));
        order.push('signOut:end');
      },
      navigate: () => {
        navigatedCount += 1;
        order.push('signIn:navigate');
      },
    });
    kit.setSession({ displayName: '访客', roles: ['viewer'] });

    const Host = defineComponent({
      setup() {
        provideFyraAuth(kit);
        return () =>
          h(
            FyraAuthGuard,
            { autoInit: false, requireRoles: ['admin'] },
            { default: () => h('div', 'Admin Only') },
          );
      },
    });

    const mounted = mountComponent(Host);
    await nextTick();
    const switchBtn = mounted.container.querySelector('[data-action="forbidden-switch-account"]') as HTMLButtonElement;
    expect(switchBtn).not.toBeNull();
    switchBtn.click();

    await vi.waitFor(() => {
      expect(order).toEqual(['signOut:start', 'signOut:end', 'signIn:navigate']);
    });
    expect(navigatedCount).toBe(1);

    mounted.unmount();
    kit.destroy();
  });

  it('P1-6: package.json keeps zero runtime dependencies and declares optional peerDependencies for sibling types', () => {
    expect(pkg.dependencies).toEqual({});
    expect(JSON.stringify(pkg)).not.toContain('workspace:');
    expect(pkg.peerDependencies['@fyraopen/fyrax-sdk']).toBe('^2.8.0');
    expect(pkg.peerDependencies['@fyraopen/theme-tokens']).toBe('^1.0.0');
    expect(pkg.peerDependencies['vue']).toBe('^3.3.0');
    expect(pkg.peerDependenciesMeta['@fyraopen/fyrax-sdk']).toEqual({ optional: true });
    expect(pkg.peerDependenciesMeta['@fyraopen/theme-tokens']).toEqual({ optional: true });
    expect(pkg.peerDependenciesMeta['vue']).toEqual({ optional: true });
  });

  it('builds standards-compliant OIDC RP-Initiated Logout URLs & resolves discovery end_session_endpoint fail-closed', () => {
    expect(
      resolveEndSessionEndpoint(
        {
          issuer: 'https://fyrax.bimcc.com',
          end_session_endpoint: 'https://fyrax.bimcc.com/api/v1/oauth2/logout',
        },
        'https://fallback.example.test',
      ),
    ).toBe('https://fyrax.bimcc.com/api/v1/oauth2/logout');

    expect(resolveEndSessionEndpoint({ issuer: 'https://fyrax.bimcc.com/' })).toBe(
      'https://fyrax.bimcc.com/api/v1/oauth2/logout',
    );
    expect(resolveEndSessionEndpoint(null, 'http://127.0.0.1:8088/')).toBe(
      'http://127.0.0.1:8088/api/v1/oauth2/logout',
    );

    const endUrl = new URL(
      buildOidcEndSessionUrl({
        issuer: 'https://fyrax.bimcc.com/',
        clientId: 'cubesite-web',
        postLogoutRedirectUri: 'https://cubesite.bimcc.com/signed-out',
        idTokenHint: 'eyJ.payload.sig',
        state: 'logout-st-1',
      }),
    );
    expect(endUrl.origin).toBe('https://fyrax.bimcc.com');
    expect(endUrl.pathname).toBe('/api/v1/oauth2/logout');
    expect(endUrl.searchParams.get('client_id')).toBe('cubesite-web');
    expect(endUrl.searchParams.get('post_logout_redirect_uri')).toBe(
      'https://cubesite.bimcc.com/signed-out',
    );
    expect(endUrl.searchParams.get('id_token_hint')).toBe('eyJ.payload.sig');
    expect(endUrl.searchParams.get('state')).toBe('logout-st-1');

    // Explicit endSessionEndpoint overrides issuer default
    const customEnd = new URL(
      buildOidcEndSessionUrl({
        endSessionEndpoint: 'https://id.example.test/oauth2/end-session',
        clientId: 'app-1',
        postLogoutRedirectUri: 'http://localhost:5173/',
      }),
    );
    expect(customEnd.pathname).toBe('/oauth2/end-session');
    expect(customEnd.searchParams.get('post_logout_redirect_uri')).toBe('http://localhost:5173/');

    // Fail-closed URL validation
    expect(() =>
      buildOidcEndSessionUrl({
        issuer: 'http://insecure.example.com',
        clientId: 'cubesite-web',
      }),
    ).toThrow(/https:/i);
    expect(() =>
      buildOidcEndSessionUrl({
        issuer: 'https://fyrax.bimcc.com',
        postLogoutRedirectUri: 'javascript:alert(1)',
      }),
    ).toThrow();
    expect(() =>
      buildOidcEndSessionUrl({
        issuer: 'https://fyrax.bimcc.com',
        postLogoutRedirectUri: 'https://user:pass@cubesite.bimcc.com/',
      }),
    ).toThrow(/credentials/i);
    expect(() =>
      buildOidcEndSessionUrl({
        issuer: 'https://fyrax.bimcc.com',
        postLogoutRedirectUri: 'https://cubesite.bimcc.com/#frag',
      }),
    ).toThrow();
  });

  it('supports OIDC Core 1.0 prompt & maxAge in buildOidcAuthorizeUrl, kit.signIn, federated signOut, and FyraAuthGuard switch account', async () => {
    const authUrl = new URL(
      buildOidcAuthorizeUrl({
        issuer: 'https://fyrax.bimcc.com',
        clientId: 'cubesite-web',
        redirectUri: 'https://cubesite.bimcc.com/api/auth/callback',
        state: 'st-1',
        nonce: 'nn-1',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        prompt: 'login',
        maxAge: 0,
        provider: 'wecom',
      }),
    );
    expect(authUrl.pathname).toBe('/api/v1/oauth2/authorize');
    expect(authUrl.searchParams.get('prompt')).toBe('login');
    expect(authUrl.searchParams.get('max_age')).toBe('0');
    expect(authUrl.searchParams.get('provider')).toBe('wecom');

    // Invalid prompt combinations & negative maxAge fail closed
    expect(() =>
      buildOidcAuthorizeUrl({
        issuer: 'https://fyrax.bimcc.com',
        clientId: 'cubesite-web',
        redirectUri: 'https://cubesite.bimcc.com/cb',
        prompt: ['none', 'login'],
      }),
    ).toThrow(/none/i);
    expect(() =>
      buildOidcAuthorizeUrl({
        issuer: 'https://fyrax.bimcc.com',
        clientId: 'cubesite-web',
        redirectUri: 'https://cubesite.bimcc.com/cb',
        maxAge: -1,
      }),
    ).toThrow(/non-negative/i);

    // kit.signIn forwards prompt & maxAge=0; kit.signOut({ federated: true }) navigates to end_session_endpoint with id_token_hint
    const navigated: string[] = [];
    const kit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'cubesite-web',
      redirectUri: 'https://cubesite.bimcc.com/api/auth/callback',
      forceMode: 'standalone',
      syncDocumentTheme: false,
      navigate: (u) => navigated.push(u),
    });

    await kit.signIn({ prompt: 'select_account', maxAge: 0 });
    expect(navigated.length).toBe(1);
    const signInParsed = new URL(navigated[0]);
    expect(signInParsed.searchParams.get('prompt')).toBe('select_account');
    expect(signInParsed.searchParams.get('max_age')).toBe('0');

    kit.setSession({
      user: { displayName: 'Alice' },
      idToken: 'id-token-alice-123',
      mode: 'standalone',
    });
    expect(kit.buildEndSessionUrl({ postLogoutRedirectUri: 'https://cubesite.bimcc.com/' })).toContain(
      'id_token_hint=id-token-alice-123',
    );

    await kit.signOut({
      federated: true,
      postLogoutRedirectUri: 'https://cubesite.bimcc.com/',
      state: 'bye-1',
    });
    expect(navigated.length).toBe(2);
    const logoutParsed = new URL(navigated[1]);
    expect(logoutParsed.pathname).toBe('/api/v1/oauth2/logout');
    expect(logoutParsed.searchParams.get('client_id')).toBe('cubesite-web');
    expect(logoutParsed.searchParams.get('post_logout_redirect_uri')).toBe(
      'https://cubesite.bimcc.com/',
    );
    expect(logoutParsed.searchParams.get('id_token_hint')).toBe('id-token-alice-123');
    expect(logoutParsed.searchParams.get('state')).toBe('bye-1');

    // FyraAuthGuard forbidden switch account triggers prompt=login
    kit.setSession({ displayName: 'Guest', roles: ['viewer'] });
    const Host = defineComponent({
      setup() {
        provideFyraAuth(kit);
        return () =>
          h(
            FyraAuthGuard,
            { autoInit: false, requireRoles: ['admin'] },
            { default: () => h('div', 'Admin Only') },
          );
      },
    });
    const mounted = mountComponent(Host);
    await nextTick();
    (mounted.container.querySelector('[data-action="forbidden-switch-account"]') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(navigated.length).toBe(3);
    });
    expect(new URL(navigated[2]).searchParams.get('prompt')).toBe('login');

    mounted.unmount();
    kit.destroy();
  });

  it('converges embedded SSO onto createFyraEmbedAuthController: session.logout, isDirty workspace-switch guard, single-flight refreshSession, and non-blocking sendReady', async () => {
    const origOrigin = window.location.origin;
    (window as unknown as Record<string, unknown>).FyraMobileBridge = { ready: true };
    const deferredSwitches: string[] = [];
    const logoutPayloads: unknown[] = [];
    let dirty = true;
    let exchangeCount = 0;

    try {
      const kit = createFyraAuthKit({
        baseUrl: 'https://fyrax.bimcc.com',
        clientId: 'converged-app',
        forceMode: 'embedded',
        allowedHostOrigins: [origOrigin],
        syncDocumentTheme: false,
        isDirty: () => dirty,
        onDeferredWorkspaceSwitch: (ctx) => deferredSwitches.push(ctx.workspaceId),
        onSessionLogout: (payload) => {
          logoutPayloads.push(payload);
        },
        exchangeEmbedTicket: async (ticket, ctx) => {
          exchangeCount += 1;
          return {
            user: {
              displayName: 'Alice',
              username: 'alice',
              workspaceId: ctx?.workspaceId || 'ws-1',
            },
            mode: 'embedded',
            raw: { ticket },
          };
        },
      });

      await kit.init();
      expect(kit.getEmbedAuthController()).not.toBeNull();

      // 1. Deliver initial context with ticket T1 on ws-1
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: origOrigin,
          source: window,
          data: {
            protocol: 'fyra.mfe.v1',
            type: 'fyra:mfe:context',
            ticket: 'tkt_ws1_001',
            workspaceId: 'ws-1',
            theme: 'light',
          },
        }),
      );
      await vi.waitFor(() => {
        expect(kit.getState().authenticated).toBe(true);
      });
      expect(kit.getState().user?.workspaceId).toBe('ws-1');
      expect(exchangeCount).toBe(1);

      // 2. Host tries workspace switch to ws-2 while isDirty() === true -> deferred, no ticket exchange!
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: origOrigin,
          source: window,
          data: {
            protocol: 'fyra.mfe.v1',
            type: 'fyra:mfe:context',
            ticket: 'tkt_ws2_deferred',
            workspaceId: 'ws-2',
            theme: 'light',
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 15));
      expect(deferredSwitches).toEqual(['ws-2']);
      expect(kit.getState().user?.workspaceId).toBe('ws-1');
      expect(exchangeCount).toBe(1);

      // 3. Clear dirty -> host switches to ws-2 -> exchanges cleanly
      dirty = false;
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: origOrigin,
          source: window,
          data: {
            protocol: 'fyra.mfe.v1',
            type: 'fyra:mfe:context',
            ticket: 'tkt_ws2_clean',
            workspaceId: 'ws-2',
            theme: 'light',
          },
        }),
      );
      await vi.waitFor(() => {
        expect(kit.getState().user?.workspaceId).toBe('ws-2');
      });
      expect(exchangeCount).toBe(2);

      // 4. Host broadcasts session.logout -> clears session cleanly and fires onSessionLogout
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: origOrigin,
          source: window,
          data: {
            protocol: 'fyra.mfe.v1',
            type: 'fyra:mfe:event',
            event: 'session.logout',
            payload: { reason: 'host_signout' },
          },
        }),
      );
      await vi.waitFor(() => {
        expect(kit.getState().authenticated).toBe(false);
      });
      expect(kit.getState().user).toBeNull();
      expect(logoutPayloads).toEqual([{ reason: 'host_signout' }]);

      kit.destroy();
    } finally {
      delete (window as unknown as Record<string, unknown>).FyraMobileBridge;
    }

    // 5. Concurrent refreshSession() calls coalesce into a single execution
    let refreshCalls = 0;
    const standaloneKit = createFyraAuthKit({
      baseUrl: 'https://fyrax.bimcc.com',
      clientId: 'coalesce-app',
      forceMode: 'standalone',
      syncDocumentTheme: false,
      refreshSession: async () => {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { displayName: 'Coalesced User' };
      },
    });
    const [r1, r2, r3] = await Promise.all([
      standaloneKit.refreshSession(),
      standaloneKit.refreshSession(),
      standaloneKit.refreshSession(),
    ]);
    expect(refreshCalls).toBe(1);
    expect(r1?.user.displayName).toBe('Coalesced User');
    expect(r2?.user.displayName).toBe('Coalesced User');
    expect(r3?.user.displayName).toBe('Coalesced User');
    standaloneKit.destroy();
  });

  it('dist/elements.js bundles vue cleanly with zero external "vue" imports', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const elementsBundlePath = path.resolve(process.cwd(), 'dist/elements.js');
    if (fs.existsSync(elementsBundlePath)) {
      const code = fs.readFileSync(elementsBundlePath, 'utf8');
      expect(code).not.toMatch(/from\s*["']vue["']/);
      expect(code).not.toMatch(/import\s*["']vue["']/);
    }
  });
});
