# Fyra Flutter / Dart Public SDKs (`sdks/flutter/`)

面向所有外部与内部 Flutter / Dart 移动端项目的零授权公开 SDK 套件（**零平台硬件依赖**，可在任意 Android / iOS / Web / Desktop Flutter 应用中直接引用）：

| 包目录 | 定位 | 核心能力 |
| :--- | :--- | :--- |
| **`fyra_core_sdk`** | L1 纯 Dart 核心底座 SDK | FyraBase v2 Core OIDC PKCE 登录、租户/工作区/通知控制面、SHA-256 强校验 `OfflineAssetVault` 离线库、`fyra.mobile.v1` JSBridge 严白名单契约 |
| **`fyra_copilot_module`** | L2 Flutter AI 助手与 FyraHarness 客户端 | 对接 `FyraHarness Server Mode`（支持 **FyraBase 套件模式** 与 **无 FyraBase 独立 `trusted-bff` / `oidc` 模式**）、纯 Dart 跨语言一致 `signTrustedBffHeaders` HMAC-SHA256、工作区与通用 `scope_context`、多模态现场照片附件、服务端会话归档/恢复与防误删确认弹窗 |

## 在外部 Flutter 项目的 `pubspec.yaml` 中零授权引用

```yaml
dependencies:
  fyra_core_sdk:
    git:
      url: https://git.bimcc.com/fyraopen/fyrax-sdk.git
      path: sdks/flutter/fyra_core_sdk
      ref: main
  fyra_copilot_module:
    git:
      url: https://git.bimcc.com/fyraopen/fyrax-sdk.git
      path: sdks/flutter/fyra_copilot_module
      ref: main
```

## 本地验证

```bash
cd sdks/flutter/fyra_core_sdk && dart pub get && dart test
cd ../fyra_copilot_module && flutter pub get && flutter test
```
