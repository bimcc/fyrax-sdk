# `fyra_copilot_module`

> **ADR-010 L2 原生 Flutter AI 副驾驶模块** — 将 **FyraHarness Server Mode** 云端多角色智能体、SSE 流式推理、人工写操作确认门禁（Human-in-the-Loop）、离线本地意图路由与紧凑语音 UI 零拷贝嵌入任意 Flutter 业务 App。

## 核心能力

- **云端 FyraHarness Server SSE 客户端（`HarnessServerClient`）**：直连 `/api/v1/mobile/health`、`/api/v1/mobile/turns`（`text/event-stream`：`reasoning` / `tool_step` / `client_action` / `approval_required` / `delta` / `done` / `error`）与 `/api/v1/mobile/approvals/<id>`，自动透传 `Authorization: Bearer`、`X-Fyra-Tenant-Id` 与 `X-Fyra-Workspace-Id`。
- **5 大工程角色预设（`CopilotPresetRole`）**：工程总助理、安全合规、质量核验、造价合约、进度计划。
- **三层容错执行链路（`CopilotController`）**：云端 `FyraHarness Server` → 可选直连 OpenAI/DeepSeek 兼容接口（`OpenAiCompatibleClient`）→ 离线 `LocalIntentRouter` 即时兜底。
- **实时客户端动作总线（`MobileActionExecutor`）**：只读视图动作即时执行，外部写操作强制 `requiresConfirmation: true` 并通过 1-Tap 审批卡片确认后方可触发。
- **开箱即用 Material 3 UI**：`CopilotVoiceFab`、`CopilotSheet` 与全屏 AR 场景专用 `ArVoiceQuickBar`。

## 安装（Git 版本化标签）

在外部 Flutter 项目的 `pubspec.yaml` 中添加（`fyra_copilot_module` 内部通过相对路径 `../fyra_core_sdk` 引用同仓核心包，`flutter pub get` 会自动在同一 Git 仓库内无缝解析）：

```yaml
dependencies:
  fyra_core_sdk:
    git:
      url: https://github.com/bimcc/fyrax-sdk.git
      ref: main
      path: sdks/flutter/fyra_core_sdk
  fyra_copilot_module:
    git:
      url: https://github.com/bimcc/fyrax-sdk.git
      ref: main
      path: sdks/flutter/fyra_copilot_module
```

> 亦可使用内网公开镜像 `https://git.bimcc.com/fyraopen/fyrax-sdk.git`，发版与 CI 建议锁定具体 Tag 或 Commit SHA。

## 最小使用示例

```dart
import 'package:flutter/material.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';

class MyBusinessPage extends StatefulWidget {
  const MyBusinessPage({super.key});

  @override
  State<MyBusinessPage> createState() => _MyBusinessPageState();
}

class _MyBusinessPageState extends State<MyBusinessPage> {
  late final CopilotController _copilot = CopilotController(
    harnessBaseUrl: 'https://fyra.bimcc.com:8451',
    preferCloudHarness: true,
    getAccessToken: () async => '<fyra-base-bearer-token>',
    contextProvider: () => const MobileScreenContext(
      activeTab: 'inspections',
      tenantId: 'tenant-demo',
      tenantName: '星云工程示范租户',
      workspaceId: 'ws-site-01',
      userDisplayName: '张工',
    ),
    actionExecutor: (MobileClientAction action) async {
      return ActionExecutionResult(
        actionId: action.actionId,
        ok: true,
        summary: '已执行业务动作: ${action.label}',
      );
    },
  );

  @override
  void dispose() {
    _copilot.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('业务首页')),
      body: const Center(child: Text('点击右下角 AI 按钮呼出 FyraHarness 副驾驶')),
      floatingActionButton: CopilotVoiceFab(
        controller: _copilot,
        onPressed: () => CopilotSheet.show(context, controller: _copilot),
      ),
    );
  }
}
```

完整架构与集成指南见 [`docs/product-architecture-and-integration-guide.md`](../../../docs/product-architecture-and-integration-guide.md)。

## 验证与单测

```bash
cd sdks/flutter/fyra_copilot_module
flutter pub get
flutter analyze
flutter test
```
