# Fyra 前端认证套件与白标登录页接入指南（`@fyraopen/auth-kit` & `@fyraopen/idp-login-ui`）

> 架构依据：[ADR-011 收敛总纲](architecture-convergence-charter.md) · [ADR-016 前端认证套件与第一方登录页规范](architecture-auth-kit-and-idp-login.md)

本指南面向两类团队：
1. **接入 FyraBase 的业务前端团队（99% 场景）** → 安装 **`@fyraopen/auth-kit`**（零密码输入框，自动适配 OIDC PKCE 独立访问与 `fyra.mfe.v1` 30s `embed-ticket` 内嵌免登，开箱即用标准头像菜单 `<FyraUserMenu>`）。
2. **第一方 IdP 门户与私有化 L3 白标交付团队** → 安装 **`@fyraopen/idp-login-ui`**（全能力登录/注册/重置/图形验证码/扫码/TOTP 2FA/企业微信多组织选框，内置 ADR-011 同源护栏）。

---

## 一、安装与 Registry 配置

```bash
# 从 GitLab fyraopen 公开 npm 源安装（无需 Token）
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/

# 1. 业务应用（推荐）
npm install @fyraopen/auth-kit@^1.0.0

# 2. 第一方 IdP / 私有化 L3 白标登录页
npm install @fyraopen/idp-login-ui@^1.0.0

# 可选：同步更新底层 TS / Go SDK（已支持 Captcha、clientBranding、OIDC provider/login_hint 与 MFA）
npm install @fyraopen/fyrax-sdk@^2.5.0
```

---

## 二、业务应用接入：`@fyraopen/auth-kit`

### 2.1 Vue 3 完整示例（自动双态：`embed-ticket` + OIDC PKCE + `<FyraAuthGuard>` + `<FyraUserMenu>`）

```ts
// src/auth.ts
import { createFyraAuthKit } from "@fyraopen/auth-kit";
import "@fyraopen/auth-kit/style.css";

export const authKit = createFyraAuthKit({
  baseUrl: "https://fyrax.bimcc.com",
  clientId: "erp-web",
  redirectUri: `${window.location.origin}/auth/callback`,
  // 严禁 "*"！显式声明允许嵌入当前页面的 Fyra 宿主 Origin
  allowedHostOrigins: ["https://fyrax.bimcc.com", "dsh-app://app"],
  // 嵌入态：把 30s 一次性 embed-ticket 交给业务自身后端验票（严禁前端持有 client_secret）
  async exchangeEmbedTicket(ticket) {
    const res = await fetch("/api/auth/embed-exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket }),
    });
    if (!res.ok) throw new Error("Embed ticket exchange failed");
    return await res.json();
  },
  // 独立态：恢复已有 BFF 会话
  async fetchSession() {
    const res = await fetch("/api/auth/me");
    return res.ok ? await res.json() : null;
  },
  async onSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
  },
});
```

```vue
<!-- App.vue -->
<script setup lang="ts">
import {
  FyraAuthGuard,
  FyraUserMenu,
  provideFyraAuth,
  useFyraAuth,
} from "@fyraopen/auth-kit";
import { authKit } from "./auth";

provideFyraAuth(authKit);
const auth = useFyraAuth();
</script>

<template>
  <FyraAuthGuard
    brand-name="星云 ERP"
    :providers="['default', 'wecom', 'sms']"
  >
    <template #default="{ user }">
      <header class="app-topbar" v-if="!auth.hostChrome.value">
        <span>星云 ERP</span>
        <FyraUserMenu
          :user="user"
          apps-orders-url="https://fyrax.bimcc.com/#/apps"
          account-security-url="https://fyrax.bimcc.com/#/account"
          admin-console-url="https://fyrax.bimcc.com/admin"
        />
      </header>
      <router-view />
    </template>
  </FyraAuthGuard>
</template>
```

### 2.2 零 Vue / React / 原生 HTML 接入（`@fyraopen/auth-kit/core` + Shadow DOM Web Components / IIFE）

1. **纯 TypeScript / React 无框架核心引擎**：
   ```ts
   import { createFyraAuthKit } from "@fyraopen/auth-kit/core";
   // dist/core.js 零 Vue 依赖，直接用于 React / Angular / Svelte / 原生 SPA
   ```
2. **Shadow DOM Web Components（任意前端框架）**：
   ```ts
   import { registerFyraAuthElements } from "@fyraopen/auth-kit/elements";
   registerFyraAuthElements();
   ```
   ```html
   <fyra-sign-in-button
     provider="wecom"
     base-url="https://fyrax.bimcc.com"
     client-id="erp-web"
     redirect-uri="https://erp.example.test/auth/callback"
   ></fyra-sign-in-button>

   <fyra-user-menu
     display-name="张小明"
     tenant-name="华东设计院"
     role-label="租户管理员"
     roles="tenant_admin"
     admin-console-url="https://fyrax.bimcc.com/admin"
   ></fyra-user-menu>
   ```
3. **传统 MPA 单脚本 IIFE**：引入 `@fyraopen/auth-kit/standalone`（`dist/fyra-auth-kit.iife.js`），自动注册 `<fyra-sign-in-button>` / `<fyra-user-menu>` 并挂载 `window.FyraAuthKit`。

### 2.3 Go / TypeScript 后端携带 `provider` 与 `login_hint` 发起 OIDC 授权

```go
authURL, err := client.BuildAuthorizeURL(fyraxbase.AuthorizeURLParams{
    RedirectURI:   "https://erp.example.test/auth/callback",
    State:         state,
    CodeChallenge: pkce.CodeChallenge,
    Provider:      "wecom",
    LoginHint:     "alice@bimcc.com",
})
```

```ts
const authUrl = extClient.buildAuthorizeUrl({
  state,
  codeChallenge: pkce.codeChallenge,
  provider: "sms",
  loginHint: "13800138000",
});
```

### 2.4 单点登出与切换账号（RP-Initiated Logout + `prompt=login`）

业务应用退出登录或切换账号时，请先清理本地会话，再跳转到 FyraBase 标准 `end_session_endpoint`（`/.well-known/openid-configuration` 已声明），或使用 `prompt=login` / `prompt=select_account` 避免被 `.bimcc.com` 会话静默回弹：

```ts
import { buildOidcEndSessionUrl, resolveEndSessionEndpoint } from "@fyraopen/auth-kit";

// 1. 彻底单点登出（清除 FyraBase 会话 Cookie 后安全回跳本应用；origin 须与已注册 redirect_uri 严格一致）
const endSessionEndpoint = resolveEndSessionEndpoint(discoveryDoc, "https://fyrax.bimcc.com");
window.location.assign(buildOidcEndSessionUrl({
  endSessionEndpoint,
  clientId: "cubesite-web",
  postLogoutRedirectUri: `${window.location.origin}/`,
  idTokenHint: session?.idToken,
}));

// 2. 切换账号 / 强制重新登录（或调用 authKit.signOut({ federated: true, postLogoutRedirectUri })）
await authKit.signIn({ prompt: "login" });          // 强制重新输入凭据，不静默签发旧账号 code
await authKit.signIn({ prompt: "select_account" }); // 展示“继续使用当前账号 / 切换其他账号登录”
```

---

## 三、第一方 IdP 与私有化 L3 白标登录页：`@fyraopen/idp-login-ui`

> **合规提醒**：仅在与 FyraBase 控制面同源（或经运维明确配置的反向代理网关同源）的登录页中使用本套件。

### 3.1 Vue 3 接入示例

```vue
<script setup lang="ts">
import { FyraIdpLogin } from "@fyraopen/idp-login-ui";
import "@fyraopen/idp-login-ui/style.css";

function onLoginSuccess(payload: { returnTo: string }) {
  window.location.assign(payload.returnTo || "/");
}
</script>

<template>
  <FyraIdpLogin
    base-url="https://fyrax.bimcc.com"
    layout="split"
    :brand="{
      name: '总控数字身份中心',
      tagline: '统一身份 · 单点登录 · 零信任接入',
      logoUrl: '/brand/logo.png',
      accentColor: '#2563eb'
    }"
    @success="onLoginSuccess"
  />
</template>
```

### 3.2 Shadow DOM Web Component 与 IIFE 单脚本

```html
<!-- 方式 A：ESM 引入 -->
<script type="module">
  import { registerFyraIdpLoginElement } from "@fyraopen/idp-login-ui/elements";
  registerFyraIdpLoginElement();
</script>

<!-- 方式 B：IIFE 单脚本（dist/fyra-idp-login-ui.iife.js） -->
<fyra-idp-login
  base-url="https://fyrax.bimcc.com"
  layout="card"
  brand-name="客户白标统一登录"
  palette-id="ocean"
></fyra-idp-login>
```

### 3.3 能力自发现与安全清单

`<FyraIdpLogin>` 初始化时自动请求：
`GET /api/v1/auth/options?capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding`

- **图形验证码**：`always` 策略自动加载，`risk_based` 策略在接口返回 `captcha_required` / `captcha_invalid` / `captcha_expired` 或 `invalid_credentials`（`details.captchaRequired: true`）时自动弹出并刷新；严格通过 `<img :src="imageDataUrl">` 渲染（零 `v-html`）。
- **扫码登录（QR / 8 位配对码）**：通过 `@fyraopen/fyrax-sdk` 的 `generatePkceS256Pair` 生成 `S256` 挑战，`codeVerifier` 仅保存在内存闭包内，绝不写入 `localStorage` 或 `sessionStorage`。
- **企业微信多组织与 OIDC 续跳**：在企业微信内置浏览器（`wxwork`）中单组织自动跳转、多组织弹出组织选择框，同时安全保留 `/api/v1/oauth2/authorize?...` 续跳参数。
- **TOTP 2FA**：登录接口返回 `mfa_required: true` 时自动弹出 6 位 TOTP 验证模态框并携带 `mfa_challenge_token` 完成校验。
