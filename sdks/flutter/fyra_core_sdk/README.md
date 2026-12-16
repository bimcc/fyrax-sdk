# `fyra_core_sdk`

> **ADR-010 L1 纯 Dart 核心协议 SDK** — 面向 `FyraX-Mobile` 与所有外部 Flutter 业务移动端的无 UI 基础底座（零 Flutter UI 依赖）。

## 核心能力

- **RFC 8252 / RFC 7636 OIDC S256 PKCE**：`PkceGenerator` 生成加密安全的 `code_verifier`、`S256` `code_challenge` 与防 CSRF `state`。
- **FyraBase v2 Core 客户端（`FyraBaseClient`）**：支持 OIDC 授权码换 Token、刷新/撤销 Token、设备 PKCE 会话（`dsk_`）、账号密码/短信登录、多租户列表与无缝切租户、门户外部子系统（`/api/v1/portal/external-modules`）、通知中心与 30 秒一次性 Embed Ticket 签发。
- **安全凭证存储契约（`SecureTokenStore`）**：提供 `MemoryTokenStore` 与 `FileTokenStore` 默认实现，外部 App 可轻松桥接 Android KeyStore / iOS Keychain。
- **租户与工作区隔离离线资产库（`OfflineAssetVault`）**：支持流式写入、SHA-256 完整性校验、路径穿越防护，供 `.gva` 模型、`ar-pack/1` 与图纸文档离线复用。
- **移动端安全桥接契约**：`fyra.mobile.v1` / `fyra.mfe.v1`、`OriginTrustPolicy`（fail-closed Origin 白名单）与 `CrossModuleShareCard` 跨模块卡片载荷。

## 安装（Git 版本化标签）

在外部 Flutter / Dart 项目的 `pubspec.yaml` 中添加：

```yaml
dependencies:
  fyra_core_sdk:
    git:
      url: https://github.com/bimcc/fyrax-sdk.git
      ref: main
      path: sdks/flutter/fyra_core_sdk
```

> 亦可使用内网公开镜像 `https://git.bimcc.com/fyraopen/fyrax-sdk.git`，发版与 CI 建议锁定具体语义化 Tag 或 Commit SHA。

## 最小使用示例

```dart
import 'package:fyra_core_sdk/fyra_core_sdk.dart';

Future<void> main() async {
  const config = FyraServerConfig(
    baseUrl: 'https://fyrax.bimcc.com',
    clientId: 'your-mobile-app',
    redirectUri: 'yourapp://auth/callback',
    harnessServerUrl: 'https://fyra.bimcc.com:8451',
  );

  final authClient = FyraBaseClient(config: config);
  final pkce = PkceGenerator.generate();
  final state = PkceGenerator.randomUrlSafeToken();

  // 1. 构建标准 RFC 8252 S256 PKCE 登录链接（由系统浏览器 Custom Tabs / ASWebAuthenticationSession 打开）
  final authorizeUri = authClient.buildOidcAuthorizeUrl(
    pkce: pkce,
    state: state,
  );

  // 2. 回调收到 authorization code 后换取会话
  // final session = await authClient.exchangeOidcCode(
  //   code: callbackCode,
  //   codeVerifier: pkce.codeVerifier,
  // );

  // 3. 校验 WebView Origin 白名单
  final trusted = OriginTrustPolicy.isAllowedOrigin(
    'https://app.bimcc.com',
    const <String>['https://app.bimcc.com'],
  );

  authClient.close();
  assert(authorizeUri.queryParameters['code_challenge_method'] == 'S256');
  assert(trusted);
}
```

## 验证与单测

```bash
cd sdks/flutter/fyra_core_sdk
dart pub get
dart analyze
dart test
```

完整架构与契约详见 [`docs/product-architecture-and-integration-guide.md`](../../../docs/product-architecture-and-integration-guide.md) 与 [`contracts/fyra-mfe-v1.schema.json`](../../../contracts/fyra-mfe-v1.schema.json)。
