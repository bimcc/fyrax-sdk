# Fyra 桌面端登录强收敛与人性化认证错误治理规范（ADR-017 公开镜像）

- **Status**: `accepted`
- **Date**: 2026-12-14
- **Authoritative Source**: `fyraxbase/docs/architecture/ADR-017-desktop-login-convergence.md`
- **Supersedes / Complements**: 延续并收口 [`ADR-011`](architecture-convergence-charter.md) 轴 A（全生态唯一登录页铁律）与 [`ADR-016`](architecture-auth-kit-and-idp-login.md)（前端认证套件与第一方登录页解耦）至全系桌面客户端，并确立全生态用户侧认证错误文案治理基线
- **Target Audience**: 桌面端宿主与白标壳团队（`FyraX-Desktop`、`FyraX-Desktop-Lite`、`@fyraopen/desktop-shell`、独立桌面工具应用）、前端认证套件团队、IdP 研发及 AI 编程代理（Coding Agents）

> **核心结论**：
> 1. **桌面端登录三轨收敛**：所有桌面客户端默认统一采用 **RFC 8252 系统浏览器 PKCE 授权流（`/desktop-auth`）**；可选开启**应用内纯 SVG 无密移动端扫码登录（`/api/v1/auth/qr/challenges`）**；仅在无外部浏览器或强隔离政企内网环境下，显式启用**隔离式第一方 `BrowserWindow` 认证模式**。
> 2. **全面废弃桌面渲染进程内的密码/短信表单**：从架构根源终结 `captcha_required` 登录死锁、TOTP/注册/重置能力漂移与 5 路登录 UI 分叉维护。
> 3. **单一事实源收敛**：`fyrax-desktop-lite` 与 `@fyraopen/desktop-shell` 收敛为同一份认证状态机、OS 加密持久化与桌面壳实现，禁止多仓复制登录页与鉴权代码。
> 4. **人性化认证错误治理标准**：面向终端用户的所有登录、短信、验证码、扫码、两步验证、注册、密码重置与仅平台账号错误提示，**严禁**透传开发者黑话与后端原始码，**必须**在中英文双语下同时提供「清晰原因 + 可执行下一步」。

---

## 1. 背景与历史痛点诊断

在 ADR-016 落地风险自适应图形验证码（`risk_based` / `always`）、TOTP 双因素认证、邮箱自助注册审批与 OIDC 客户端品牌透传之后，历史桌面客户端沿用“渲染进程自绘密码/短信表单直连控制面 API”的做法暴露出四类结构性顽疾：

1. **`captcha_required` 死锁**：当 `FyraBase` 按风险策略或全局策略要求图形验证码时，未实现 `GET /api/v1/auth/options` 与 `POST /api/v1/auth/captcha/challenge` 的桌面手写表单直接收到 `400 captcha_required` 或 `401 invalid_credentials (details.captchaRequired: true)`，终端用户无法看见验证码图片，陷入永久登录死锁。
2. **TOTP / 注册 / 重置与企业身份能力持续漂移**：第一方登录页（`@fyraopen/idp-login-ui`）已完整覆盖 TOTP 两步验证弹窗、邮箱/短信密码重置、域名受限与管理员审批注册、企业微信多组织选择器与飞书/社交登录；桌面手写表单每滞后一次升级，用户就会在桌面端遭遇能力断层。
3. **5 路登录 UI 分叉（5-Way UI Fragmentation）**：第一方 Web 登录页、`FyraX-Desktop`、`fyrax-desktop-lite` 独立桌面工程、`@fyraopen/desktop-shell` 公开 SDK 与独立工具桌面端各自维护一套表单、状态机和文案，视觉、交互、安全与无障碍修复需 5 处重复施工。
4. **渲染进程凭证暴露与晦涩错误提示**：在 Electron 渲染进程收集明文密码违背 RFC 8252（OAuth 2.0 for Native Apps）最佳实践；同时各端直接把后端 `snake_case` 错误码、`HTTP 4xx/5xx`、`OIDC`/`PKCE`/`code_challenge`、以及“租户上下文”“租户域”等内部领域术语透传给普通用户，导致用户看不懂原因也不知道如何自救。

---

## 2. 决策一：桌面端登录三轨收敛架构

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  Desktop Renderer（纯无密界面：零 <input type="password"> / 零短信表单）        │
│   • 主按钮：「前往浏览器安全登录」  ──► 触发主进程 RFC 8252 PKCE 授权流          │
│   • 可选快捷区：纯 SVG 手机扫码 + 8 位配对码（严格无密，/api/v1/auth/qr/*）     │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ 严格 Origin 校验的 IPC（window.fyraDesktop）
┌───────────────────────────────▼──────────────────────────────────────────────┐
│  Desktop Main Process（@fyraopen/desktop-shell 单一认证编排器）                │
│   1. 默认首选：RFC 8252 系统浏览器 PKCE（/desktop-auth → loopback/deeplink）  │
│   2. 可选无密：应用内纯 SVG 扫码（POST/GET/exchange /api/v1/auth/qr/challenges）│
│   3. 内网兜底：显式开启隔离第一方 BrowserWindow（临时分区 + 严控同源导航）       │
│   ──► 主进程持内存 code_verifier 换取可吊销 dsk_ 会话 → OS safeStorage 加密存盘 │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 默认主路径（MUST）：RFC 8252 系统浏览器 PKCE（`/desktop-auth`）

所有面向公网与标准企业内网的桌面客户端**必须**将系统浏览器授权流作为默认主登录路径：

1. **主进程发起挑战**：桌面主进程在内存中生成 256-bit 高熵 `code_verifier`、计算 `S256` `code_challenge` 与随机 `state`，优先监听一次性本地回环地址 `http://127.0.0.1:<ephemeral_port>/callback`（同时兼容已注册的自定义深链回调 `<deepLinkScheme>://auth/callback`）。
2. **唤起系统浏览器访问第一方 `/desktop-auth`**：通过操作系统默认浏览器打开 `FyraBase` 第一方授权入口 `/desktop-auth`（携带 `client_id`、`redirect_uri`、`state`、`code_challenge`、`code_challenge_method=S256`、`device_name` 等参数）。
   - 若用户已在系统浏览器登录 `FyraBase`，`/desktop-auth` 直接复用既有浏览器 SSO 会话，用户点击确认即可 1 秒完成桌面授权；
   - 若用户尚未登录，自动跳转同源唯一登录页（`@fyraopen/idp-login-ui`），天然获得完整的密码、短信、图形验证码、扫码、企业微信/飞书/社交登录、TOTP 两步验证、自助注册与密码重置能力。
3. **单次授权码回跳与主进程换票**：第一方页面调用 `POST /api/v1/auth/desktop/authorize` 签发一次性短时授权码并重定向回本地回环端口或自定义深链；主进程严格校验 `state` 一致性后，持内存中保存的 `code_verifier` 调用 `POST /api/v1/auth/desktop/token` 换取可吊销的桌面端会话（`dsk_` Bearer Token），立即销毁内存中的 `code_verifier` 并关闭临时回环监听端口。
4. **OS 加密存储与会话治理**：
   - `dsk_` Token 经 Electron `safeStorage`（Windows DPAPI / macOS Keychain / Linux Secret Service）加密落盘；当系统加密不可用时**fail-closed** 降级为纯内存会话，绝不写入明文文件，绝不向渲染进程暴露裸 Token；
   - 桌面端按需通过 `POST /api/v1/auth/desktop/app-token` 换取面向具体业务应用的短时 RS256 OIDC Access Token；
   - 用户可在账号安全中心通过 `GET /api/v1/auth/desktop/sessions` 与 `POST /api/v1/auth/desktop/sessions/{sessionId}:revoke` 查看并远程吊销任意桌面设备会话。

### 2.2 可选无密快捷路径（SHOULD / Optional）：应用内纯 SVG 移动端扫码登录

为提升手机端已登录用户的首登效率，桌面客户端可在无密码登录页中提供**严格无密（Passwordless）**的应用内扫码区：

1. **契约路径**：统一对接 `FyraBase` 标准跨端扫码协议（详见 `contracts/auth-qr-totp-v1.schema.json`）：
   - `POST /api/v1/auth/qr/challenges`（`client_type: "desktop"`，`code_challenge_method: "S256"`，`code_verifier` 仅驻留主进程内存闭包，严禁写入任何 Web Storage 或磁盘）；
   - `GET /api/v1/auth/qr/challenges/{id}/status` 轮询状态（`pending` → `scanned` → `approved` / `rejected` / `expired` / `consumed`），已扫码时展示 2 位安全确认码 `confirm_code` 防止跨屏钓鱼；
   - `POST /api/v1/auth/qr/challenges/{id}/exchange` 凭主进程内存 `code_verifier` 原子换取桌面端可吊销会话（`dsk_`），同样经 `safeStorage` 持久化。
2. **渲染与安全约束**：
   - 二维码在桌面端以**纯矢量 SVG（或安全光栅 Data URL）**呈现，搭配 8 位配对码 `user_code` 与一键刷新按钮；
   - 该面板仅包含扫码/配对码与状态反馈，**严禁**混入任何密码或短信输入框；
   - 当扫码过期、被手机端取消或会话失效时，展示清晰的中文/英文引导并提供一键刷新。

### 2.3 受限内网兜底路径（Optional / Air-Gapped Intranets）：隔离式第一方 `BrowserWindow` 模式

在无法唤起外部系统浏览器、或政企专网强制终端应用走独立代理隧道的场景下，允许通过白标配置显式开启隔离认证窗口模式（默认**关闭**，不得替代系统浏览器成为公网默认模式）：

1. **独立临时分区**：每次登录使用全新非持久化分区（如 `partition: "temp:fyra-auth-<nonce>"`），认证结束或窗口关闭后立即清理临时缓存与 Cookie；
2. **严格安全配置**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、`webviewTag: false`，**严禁**加载业务 Preload 脚本；
3. **同源第一方导航白名单**：仅加载 `fyraxbaseOrigin` 同源 `/desktop-auth` 与 `/login`（完整复用服务端托管的 `@fyraopen/idp-login-ui`），`will-navigate` / `will-redirect` / `setWindowOpenHandler` 仅放行 `fyraxbaseOrigin` 及平台已登记的企业 IdP 域名，拦截回调地址后立即关闭窗口并交由主进程完成 `/api/v1/auth/desktop/token` 换票。

---

## 3. 决策二：废弃桌面渲染进程内的原始密码/短信表单

自本规范生效起：

| 维度 | 旧模式（已废弃 / Deprecated） | ADR-017 新规范（强制基线） |
| :--- | :--- | :--- |
| **渲染进程表单** | 桌面渲染器自绘密码/短信输入框 | **严禁**出现 `<input type="password">`、短信输入框或自绘注册/重置表单 |
| **图形验证码** | 触发 `captcha_required` 即死锁 | 第一方托管页（`@fyraopen/idp-login-ui`）原生全量支持 `risk_based` / `always` |
| **TOTP / 注册 / 重置 / 企微飞书** | 桌面端缺位或持续漂移 | 与 Web 第一方登录页 100% 同源同步，零重复开发 |
| **凭据边界** | 密码与短信码流经渲染进程与自定义 IPC | 密码不进入桌面端；`code_verifier` 与 `dsk_` 仅存主进程与 OS `safeStorage` |
| **UI 维护面** | 5 路登录页分叉维护 | 唯一第一方 IdP 登录页 + 统一无密桌面壳入口 |

- **废弃过渡说明**：历史桌面客户端在渲染进程直调 `POST /api/v1/auth/login`、`POST /api/v1/auth/sms/send`、`POST /api/v1/auth/sms/login` 的路径即日起标注为 **`Deprecated`**。新建与升级中的桌面应用**禁止**新增直调密码/短信登录表单；存量桌面壳须在下一个发布周期内切换至 `/desktop-auth` + 可选应用内扫码。

---

## 4. 决策三：`fyrax-desktop-lite` 与 `@fyraopen/desktop-shell` 单一事实源收敛

为彻底终结桌面壳双仓分叉，明确以下单一事实源（Single Source of Truth）边界：

1. **`@fyraopen/desktop-shell` 是轻量桌面运行时与认证编排的唯一实现源**：
   - 统一承载 RFC 8252 系统浏览器 PKCE 认证器、可选应用内纯 SVG 扫码控制器、可选隔离第一方 `BrowserWindow` 认证器、OS `safeStorage` 加密会话存储、strict Origin 沙箱、`fyra.desktop-lite.v1` Preload 桥接与统一错误文案本地化。
2. **`fyrax-desktop-lite` 消费 `@fyraopen/desktop-shell` 而非维护分叉副本**：
   - `fyrax-desktop-lite` 及所有客户白标 PC 客户端仅通过声明式配置（`fyra.desktop-lite.config.v1`）与受控钩子定制品牌名、图标、`startUrl`、`fyraxbaseOrigin`、`deepLinkScheme` 与认证模式选项，**禁止**在应用仓库内复制认证状态机或另写登录表单。
3. **`FyraX-Desktop`（重型工作台）对齐同一认证契约**：
   - 重型桌面工作台同样遵守 `/desktop-auth` 系统浏览器 PKCE + 可选无密扫码 + OS 加密存储 + 零渲染进程密码表单铁律，保证全系桌面产品登录体验、设备会话列表与安全策略一致。

---

## 5. 决策四：全生态人性化认证错误治理标准（Human-Centered Auth Error Governance Standard）

本标准强制适用于 **Web（`@fyraopen/idp-login-ui`、`@fyraopen/auth-kit`）、Desktop（`@fyraopen/desktop-shell`、`FyraX-Desktop`）、Mobile（`FyraX-Mobile`）** 的所有终端用户可见错误提示、状态横幅、引导语与按钮文案。

### 5.1 四条铁律

1. **严禁开发者黑话（Zero Developer Jargon）**：
   任何面向终端用户的文案中，**禁止出现**以下术语与原始串：
   - 协议与实现缩写：`OIDC`、`PKCE`、`S256`、`code_challenge`、`code_verifier`、`redirect_uri`、`embed-ticket`、`Bearer`、`JWKS`、`IdP`、`TOTP`、`ADR-011` / `ADR-016` / `ADR-017`
   - 后端内部领域黑话：`租户上下文`、`租户域`、`platform_only`、`allowedHostOrigins`、`exchangeEmbedTicket`
   - 原始 HTTP 与异常字符串：`HTTP 400` / `HTTP 401` / `HTTP 403` / `HTTP 404` / `HTTP 429` / `HTTP 500` / `HTTP 502` / `HTTP 503`、`Failed to fetch`、`NetworkError`、`TypeError:`、`ECONNREFUSED`
   - 原始后端 `snake_case` 错误码：`invalid_credentials`、`captcha_required`、`phone_not_registered`、`sms_code_invalid`、`totp_invalid`、`mfa_challenge_expired`、`rate_limited`、`access_denied`、`invalid_grant`、`state_mismatch` 等
   - *分层说明*：开发者日志、服务端响应体 `code` 字段、以及抛给调用方代码的 `Error` 调试消息仍保留精确结构化诊断信息；**面向用户的 UI 状态字段（如 `state.error`、`qr.error`、`mfa.error`、横幅与模态提示）必须经过本地化映射层过滤**。
2. **原因清晰 + 可执行下一步（Cause + Actionable Next Step）**：
   每条错误提示必须回答两个问题：① 发生了什么（用日常自然语言）；② 用户下一步该点哪里或联系谁（例如刷新图形验证码、检查手机时间同步、改用密码登录、等待片刻重试、切换成员账号或联系管理员）。
3. **温暖克制 + 安全防枚举**：
   不责怪用户（禁用“非法输入”“参数错误”等生硬措辞），并遵循账号安全最小披露原则（例如密码登录失败统一提示“账号或密码不正确”，不单独泄露“该账号存在但密码错误”）。
4. **中英文双语同等质量（zh-CN & en-US Parity）**：
   同一错误码在中文与英文下均须自然地道、语义完整；切换语言时当前可见错误提示应实时同步为目标语言。

### 5.2 八大认证域权威映射表（Canonical Mapping Standard）

| 认证域 | 典型后端码 / 触发条件 | 中文规范文案（`zh-CN`） | 英文规范文案（`en-US`） |
| :--- | :--- | :--- | :--- |
| **1. 账号密码登录** | `invalid_credentials` | 账号或密码不正确，请核对后重新输入；如忘记密码可点击下方“忘记密码”找回。 | Incorrect account or password. Please check your details and try again, or use "Forgot password?" to reset it. |
| | `account_locked` | 密码连续输错次数过多，账号已临时保护性锁定。请稍后再试，或点击“忘记密码”重置后登录。 | Your account has been temporarily locked after too many unsuccessful attempts. Please try again later or reset your password. |
| | `account_disabled` / `account_suspended` | 该账号已被停用或暂停访问，暂无法登录。如需恢复使用，请联系企业管理员。 | This account has been disabled or suspended. Please contact your administrator to restore access. |
| | `password_expired` | 您的密码已过期，请点击“忘记密码”设置新密码后再登录。 | Your password has expired. Please use "Forgot password?" to set a new password before signing in. |
| **2. 短信验证码** | `phone_not_registered` | 该手机号尚未绑定账号，请检查号码是否正确，或改用账号密码登录、注册新账号。 | This phone number is not linked to an account yet. Check the number, sign in with password, or create a new account. |
| | `sms_code_invalid` | 短信验证码不正确，请核对最新收到的 6 位验证码后重试。 | The SMS verification code is incorrect. Please check the latest 6-digit code and try again. |
| | `sms_code_expired` | 短信验证码已过期，请点击“获取验证码”重新获取。 | This SMS verification code has expired. Please request a new code. |
| | `sms_rate_limited` / `sms_cooldown` | 验证码发送过于频繁，请稍等片刻后再重新获取。 | You have requested codes too frequently. Please wait a moment before requesting another. |
| | `sms_unavailable` / `sms_not_configured` | 短信登录服务暂未开启或正在维护，请改用账号密码或其他方式登录。 | SMS sign-in is currently unavailable. Please sign in with your password or another method. |
| **3. 图形验证码** | `captcha_required` | 为保障账号安全，请先输入下方图形验证码后再继续。 | For your security, please enter the characters shown in the image below to continue. |
| | `captcha_invalid` | 图形验证码输入有误，已为您自动刷新，请重新输入图中字符。 | The image verification code did not match. A new image has been loaded—please try again. |
| | `captcha_expired` | 图形验证码已过期，已为您刷新，请重新输入新图中的字符。 | The image verification code has expired. Please enter the characters from the refreshed image. |
| | `captcha_load_failed` | 图形验证码加载失败，请点击图片刷新重试。 | Unable to load the verification image. Click the image to try again. |
| **4. 扫码登录** | `qr_expired` | 二维码已过期，请点击“刷新二维码”后重新扫码。 | This QR code has expired. Click "Refresh QR" to generate a new one. |
| | `qr_rejected` | 手机端已取消本次登录授权，如需继续请刷新二维码重新扫码。 | Sign-in was declined on your mobile device. Refresh the QR code if you would like to try again. |
| | `qr_consumed` / `qr_session_invalid` | 本次扫码会话已失效，请点击“刷新二维码”重新发起扫码。 | This QR sign-in session is no longer valid. Please click "Refresh QR" to start over. |
| **5. 两步验证** | `totp_invalid` / `mfa_code_invalid` | 动态验证码不正确，请确认手机时间已自动同步，并输入身份验证器中最新的 6 位数字。 | That verification code is incorrect. Make sure your phone clock is set automatically and enter the latest 6-digit code. |
| | `mfa_challenge_expired` | 两步验证已超时，请返回重新输入账号密码后再验证。 | Your two-factor verification session timed out. Please return and sign in again. |
| | `mfa_too_many_attempts` | 动态验证码尝试次数过多，请稍候片刻后再试。 | Too many verification attempts. Please wait a moment before trying again. |
| **6. 账号注册** | `email_already_exists` / `username_taken` | 该邮箱或账号已注册，请直接返回登录；如忘记密码可通过“忘记密码”找回。 | An account with this email or username already exists. Please sign in or reset your password. |
| | `registration_disabled` | 当前暂未开放自助注册，请联系企业管理员为您创建账号。 | Self-registration is currently closed. Please contact your administrator to get an account. |
| | `email_domain_not_allowed` | 当前仅支持指定企业邮箱后缀注册，请更换工作邮箱或联系管理员。 | This email domain is not permitted for registration. Please use an approved work email or contact your administrator. |
| | `invite_required` / `invite_expired` | 邀请链接无效或已过期，请联系管理员重新发送邀请链接。 | This invitation link is invalid or has expired. Please ask your administrator for a new invite. |
| | `weak_password` | 密码强度不足，请设置至少 8 位包含字母与数字的组合密码。 | Your password does not meet security requirements. Please use at least 8 characters combining letters and numbers. |
| **7. 密码重置** | `reset_code_invalid` / `reset_code_expired` | 重置验证码不正确或已过期，请核对最新验证码或重新获取后再试。 | The reset code is incorrect or has expired. Please check the latest code or request a new one. |
| | `account_not_found` | 未找到匹配的账号信息，请核对用户名、邮箱或手机号后重试。 | We could not find a matching account. Please verify your username, email, or phone number. |
| | `same_password` | 新密码不能与原密码相同，请更换一个新的安全密码。 | Your new password must be different from your current password. Please choose another one. |
| **8. 仅平台账号 / 权限 / 会话 / 网络** | `platform_only_account` / 仅平台账号限制 | 该账号为平台管理账号，暂不支持直接登录当前工作台。请切换到成员账号登录，或前往平台管理入口使用。 | This is a platform administrator account and cannot sign in to this workspace directly. Please switch to a member account or use the admin portal. |
| | `tenant_context_required` / `no_tenant_access` / 含“租户上下文”“租户域”原错 | 当前账号尚未加入对应组织，暂时无法进入该工作台。请核对登录账号，或联系管理员为您开通组织访问权限。 | Your account is not linked to an active organization for this workspace. Please check your account or ask an administrator for access. |
| | `session_expired` / `state_mismatch` / `invalid_grant` | 登录状态已失效或过期，请重新点击登录。 | Your sign-in session has expired or is no longer valid. Please sign in again. |
| | `rate_limited` / HTTP 429 | 操作过于频繁，请稍候片刻后再试。 | Too many requests in a short time. Please wait a moment and try again. |
| | 网络断开 / 超时 / HTTP 5xx | 网络连接异常或服务暂时繁忙，请检查网络设置并稍后重试。 | Unable to reach the sign-in service or it is temporarily busy. Please check your connection and try again shortly. |

### 5.3 SDK 工程落地与自动化门禁

1. **`@fyraopen/idp-login-ui`（`>= 1.1.0`）**：
   - 导出 `localizeIdpError(rawCodeOrMessage, locale, scene?)`，覆盖上述全部 8 大域；
   - 控制器内所有错误状态（`state.error`、`state.mfa.error`、`state.qr.error`、`state.captchas[scene].error`）以及 URL 回调错误参数（`auth_error` / `error`）统一经 `localizeIdpError` 转换，切换语言时实时重译；
   - 清理组件内所有终端用户可见字符串（Hero 卖点、两步验证标题、安全引导面板等），确保零 `OIDC` / `PKCE` / `ADR-011` / `IdP` / `TOTP` 泄露。
2. **`@fyraopen/auth-kit`（`>= 1.0.1`）**：
   - 导出 `localizeAuthKitError(rawError, locale)`，确保 `<FyraAuthGuard>`、`<FyraSignInCard>`、`<FyraUserMenu>` 与 Web Components 零协议黑话、零 `snake_case` 角色/错误码透传；
   - 页脚与加载/权限提示全部替换为面向普通用户的自然语言。
3. **`@fyraopen/desktop-shell`（与 `fyrax-desktop-lite` 单一事实源）**：
   - 桌面端登录、系统浏览器超时/取消、扫码状态与网络异常均遵循同一套零黑话双语映射规范。
4. **CI 回归测试门禁**：
   - 认证 UI 与桌面壳测试套件必须包含 **禁用术语正则守卫（Forbidden Jargon Guard）**，校验所有已映射错误输出与 UI 字典不包含 `OIDC`、`PKCE`、`code_challenge`、`租户上下文`、`租户域`、`HTTP 4xx/5xx` 或未转译的 `snake_case` 后端码。

---

## 6. 合规与迁移验收清单

1. **桌面渲染进程零密码表单**：确认桌面渲染产物中无 `<input type="password">`、无短信登录/注册/重置表单。
2. **RFC 8252 系统浏览器闭环**：`/desktop-auth` → 本地回环/深链回调 → 主进程 `/api/v1/auth/desktop/token` → `safeStorage` 加密存储，且 `code_verifier` 不落盘。
3. **可选扫码严格无密**：应用内扫码仅调用 `/api/v1/auth/qr/challenges*`，纯矢量 SVG + 8 位配对码 + 2 位确认码，`code_verifier` 仅存主进程内存。
4. **内网隔离模式默认关闭**：仅在显式配置时启用临时分区、严控同源、零业务 Preload 的隔离 `BrowserWindow`。
5. **全端零黑话错误提示**：覆盖 8 大认证域的中英文单测与禁用术语守卫全部通过。
