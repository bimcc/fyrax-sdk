# Fyra 前端认证套件、图形验证码协议与第一方白标登录页解耦规范（ADR-016 公开镜像）

- **Status**: `accepted`
- **Date**: 2026-12-14
- **Authoritative Source**: `fyraxbase/docs/architecture/ADR-016-auth-kit-and-idp-login-ui.md`
- **Supersedes / Complements**: 深化并落地 [`ADR-011`](architecture-convergence-charter.md) 轴 A（唯一身份认证底座）与轴 B（L1.5/L2/L3 分级 UI 套件）
- **Target Audience**: 所有接入 FyraBase 的业务前端团队、私有化 L3 白标交付团队、IdP 门户研发及 AI 编程代理（Coding Agents）

> **核心结论**：本规范将“业务应用认证接入”与“第一方 IdP 登录页实现”彻底解耦为两套公开、零运行时依赖的前端开源套件——**`@fyraopen/auth-kit`**（面向所有业务应用，严禁自绘密码表单）与 **`@fyraopen/idp-login-ui`**（面向 FyraBase 控制面与私有化同源白标 IdP，内置 ADR-011 同源安全护栏），并锁定前后端一致的图形验证码（Captcha）、OIDC `provider`/`login_hint`、客户端品牌透传（`clientBranding`）与 TOTP MFA 线缆契约。

---

## 1. 两套认证 UI 套件的清晰边界（ADR-011 红线工程化）

| 套件 | 适用对象 | 是否包含密码输入框 | 核心能力 |
| :--- | :--- | :---: | :--- |
| **`@fyraopen/auth-kit@1.0.0`** | **所有接入 FyraBase 的业务应用**（Vue 3 / React / 原生 / 传统 MPA） | **严禁（零密码输入框）** | 自动识别嵌入态（`fyra.mfe.v1` + 30s `embed-ticket` BFF 换会话）与独立态（OIDC Authorization Code + PKCE `S256` 跳转 Hosted Login）；提供 `<FyraAuthGuard>`、`<FyraSignInButton>`、`<FyraSignInCard>`、FyraX 标准 `<FyraUserMenu>` 与 Shadow DOM `<fyra-sign-in-button>` / `<fyra-user-menu>` 及 IIFE 单脚本 |
| **`@fyraopen/idp-login-ui@1.0.0`** | **仅限 FyraBase 第一方登录页**及**私有化 L3 同源白标 IdP 门户** | **是（受同源护栏保护）** | 零 `portalStore` 耦合、按 `GET /api/v1/auth/options` 能力驱动渲染密码/短信/扫码/企业微信/飞书/社交登录、风险自适应图形验证码 `<FyraCaptchaField>`、TOTP 2FA、邮箱自助注册与密码重置、OIDC `clientBranding` 徽章与 Shadow DOM `<fyra-idp-login>` |

### ADR-011 同源安全护栏（Same-Origin Guardrail）

`@fyraopen/idp-login-ui` 内置 `evaluateIdpSameOriginGuard`：
1. 默认校验 `window.location.origin` 与 IdP `baseUrl` 同源（或命中显式配置的非通配 `allowedIdpOrigins`）。
2. 当第三方业务域名错误嵌入 `<FyraIdpLogin>` 或 `<fyra-idp-login>` 时，组件默认**强制阻断渲染密码表单**（页面零 `<input type="password">`），转为展示 ADR-011 安全引导面板及一键跳转 Hosted OIDC Login 链接。
3. 仅当私有化网关/反向代理架构确需跨源挂载时，运维方才可通过显式 `allowCrossOriginGateway: true` 解锁，杜绝钓鱼与业务侧误采密码。

---

## 2. 锁定的前后端线缆契约（Wire Contract）

### 2.1 能力与品牌发现：`GET /api/v1/auth/options`

查询参数新增 `captcha,client-branding`：

```text
GET /api/v1/auth/options?capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding[&client_id=...][&app_key=...]
```

响应新增两个可选字段：

```json
{
  "captcha": {
    "policy": "risk_based",
    "enabled": true,
    "challengeEndpoint": "/api/v1/auth/captcha/challenge",
    "riskFailureThreshold": 3,
    "length": 4,
    "expiresInSeconds": 180,
    "scenes": {
      "login": "risk_based",
      "smsSend": "always",
      "register": "always",
      "passwordReset": "always"
    }
  },
  "clientBranding": {
    "clientId": "erp-web",
    "displayName": "星云 ERP",
    "description": "企业资源计划",
    "appKey": "nebula-erp",
    "logoUrl": "https://erp.example.test/logo.png",
    "accentColor": "#2563eb"
  }
}
```

- `captcha.policy` 枚举：`"off" | "risk_based" | "always"`。
- `clientBranding` 在前端渲染前**必须**清洗：`logoUrl` 仅允许 `https:` / `http:` / 安全相对路径 `/` 或光栅 `data:image/(png|jpeg|webp|gif);base64,...`（严禁 `javascript:`、`//` 与未校验 SVG）；`accentColor` 仅允许精确 `#RRGGBB`。

### 2.2 图形验证码签发与提交

- **签发接口**：`POST /api/v1/auth/captcha/challenge`
  - 请求体：`{ "scene": "login" | "sms_send" | "register" | "password_reset" }`
  - 响应体：`{ "captchaId", "imageDataUrl", "imageSvg", "expiresInSeconds", "expiresAt", "length", "scene" }`
- **前端渲染硬约束**：所有前端组件必须且仅能通过 `<img :src="imageDataUrl">` 渲染图形验证码，**严禁**使用 `v-html` / `innerHTML` 注入 `imageSvg`。
- **支持携带 `{ captchaId?, captchaAnswer? }` 的 6 个认证端点**：
  1. `POST /api/v1/auth/login`
  2. `POST /api/v1/auth/sms/send`
  3. `POST /api/v1/auth/password-reset/sms/send`
  4. `POST /api/v1/auth/password-reset/email/send`
  5. `POST /api/v1/auth/register/email/send`
  6. `POST /api/v1/auth/register`
- **风险升级错误码**：
  - `captcha_required` / `captcha_invalid` / `captcha_expired`（`details.captchaRequired === true`）
  - `invalid_credentials` 在触发 `risk_based` 失败阈值时亦携带 `details.captchaRequired === true`，前端自动弹出并刷新图形验证码。

### 2.3 OIDC 入口提示与 MFA 响应

- `GET /api/v1/oauth2/authorize` 支持可选查询参数：
  - `login_hint`：预填用户名 / 邮箱 / 手机号；
  - `provider`：`password | sms | qr | wecom | feishu | wechat | dingtalk | google | github | gitlab | microsoft | apple | logto`。
- `POST /api/v1/auth/login` 与 `POST /api/v1/auth/sms/login` 在启用双因素认证时返回：
  ```json
  {
    "mfa_required": true,
    "mfa_challenge_token": "...",
    "methods": ["totp"]
  }
  ```
  前端弹出 TOTP 弹窗后调用 `POST /api/v1/auth/mfa/totp/verify` 完成验证。

---

## 3. 安全与打包硬约束

1. **零运行时依赖与零 `workspace:*`**：`@fyraopen/auth-kit` 与 `@fyraopen/idp-login-ui` 发布包均保持 `"dependencies": {}`，仅将 `vue: "^3.5.0"` 声明为可选 `peerDependencies`。
2. **零前端密钥与严格 Origin**：`embed-ticket` 必须通过业务自身 BFF 验票；`allowedHostOrigins` 严禁 `"*"`；PKCE `code_verifier`（独立 OIDC）按 `clientId` 隔离存于 `sessionStorage` 并在回调解析时立即清除；扫码登录 PKCE `codeVerifier` 仅驻留内存闭包，严禁落盘任何 Web Storage。
3. **企业微信/飞书回跳防开放重定向**：`resolveEnterpriseReturnTo` 仅放行同源相对路径（完整保留 `/api/v1/oauth2/authorize?...` OIDC 续跳链），拒绝外部域名与 `//` 协议相对地址。
