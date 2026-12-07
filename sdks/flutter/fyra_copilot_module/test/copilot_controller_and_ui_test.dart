import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _FakeVoiceAdapter implements CopilotVoiceAdapter {
  int startCount = 0;
  int stopCount = 0;
  int stopSpeakCount = 0;
  final List<String> spokenTexts = <String>[];

  @override
  Future<void> startListening() async {
    startCount += 1;
  }

  @override
  Future<void> stopListening() async {
    stopCount += 1;
  }

  @override
  Future<void> speak(String text) async {
    spokenTexts.add(text);
  }

  @override
  Future<void> stopSpeaking() async {
    stopSpeakCount += 1;
  }
}

void main() {
  group('CopilotController', () {
    test('executes cloud SSE actions, gates approval_required, speaks & syncs', () async {
      final List<MobileClientAction> executed = <MobileClientAction>[];
      final List<String> approvalOutcomes = <String>[];
      final List<(CopilotTurnMessage, CopilotTurnMessage)> syncedTurns =
          <(CopilotTurnMessage, CopilotTurnMessage)>[];
      final _FakeVoiceAdapter voice = _FakeVoiceAdapter();

      final MockClient mockHttp = MockClient.streaming((
        http.BaseRequest req,
        http.ByteStream bodyStream,
      ) async {
        final String body = await bodyStream.bytesToString();
        if (req.url.path.startsWith(harnessMobileApprovalsPath)) {
          final Map<String, Object?> decoded =
              (jsonDecode(body) as Map<Object?, Object?>).cast<String, Object?>();
          approvalOutcomes.add(decoded['outcome'].toString());
          return http.StreamedResponse(
            Stream<List<int>>.value(utf8.encode('{"recorded":true}')),
            200,
          );
        }

        final String sse = <String>[
          'event: reasoning',
          'data: {"text":"云端分析完成"}',
          '',
          'event: client_action',
          'data: {"actionId":"a1","type":"ar.setVisualMode","label":"切换 X-Ray","params":{"mode":"xray"},"requiresConfirmation":false}',
          '',
          'event: approval_required',
          'data: {"approvalId":"appr_42","actionId":"a2","type":"chat.sendMessage","label":"派发整改单","confirmationSummary":"发往质量群","params":{"text":"整改单"},"requiresConfirmation":true}',
          '',
          'event: delta',
          'data: {"text":"已切 X-Ray，整改单待确认。"}',
          '',
          'event: done',
          'data: {"spokenSummary":"已切透视，整改单等待确认","sessionId":"sess_cloud_1"}',
          '',
        ].join('\n');

        return http.StreamedResponse(
          Stream<List<int>>.value(utf8.encode(sse)),
          200,
          headers: <String, String>{'content-type': 'text/event-stream'},
        );
      });

      final CopilotController controller = CopilotController(
        contextProvider: () => const MobileScreenContext(arSessionActive: true),
        actionExecutor: (MobileClientAction action) async {
          executed.add(action);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: '已执行：${action.label}',
          );
        },
        harnessClient: HarnessServerClient(httpClient: mockHttp),
        voiceAdapter: voice,
        onSyncTurnToChat: (CopilotTurnMessage u, CopilotTurnMessage a) {
          syncedTurns.add((u, a));
        },
        harnessBaseUrl: 'https://harness.fyra.example',
        getAccessToken: () async => 'tok_abc',
      );
      addTearDown(controller.dispose);

      await controller.submitPrompt('切 X-Ray 并派发整改单');

      expect(controller.sessionId, 'sess_cloud_1');
      expect(executed.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.setVisualMode',
      ]);
      expect(controller.latestPendingApproval, isNotNull);
      expect(controller.latestPendingApproval!.action.actionId, 'a2');
      expect(voice.spokenTexts, contains('已切透视，整改单等待确认'));
      expect(syncedTurns.length, 1);
      expect(
        syncedTurns.single.$2.source,
        CopilotExecutionSource.harnessServer,
      );

      final String msgId = controller.latestPendingApproval!.messageId;
      await controller.approvePendingAction(msgId, 'a2');

      expect(approvalOutcomes, <String>['allowed-once']);
      expect(executed.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.setVisualMode',
        'chat.sendMessage',
      ]);
      expect(controller.latestPendingApproval, isNull);
    });

    test('automatically falls back to LocalIntentRouter when cloud server fails', () async {
      final List<MobileClientAction> executed = <MobileClientAction>[];
      final MockClient failingMock = MockClient((_) async {
        return http.Response('{"message":"upstream down"}', 503);
      });

      final CopilotController controller = CopilotController(
        contextProvider: () => const MobileScreenContext(arSessionActive: true),
        actionExecutor: (MobileClientAction action) async {
          executed.add(action);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
        harnessClient: HarnessServerClient(httpClient: failingMock),
        harnessBaseUrl: 'https://harness.fyra.example',
        getAccessToken: () async => 'tok_abc',
      );
      addTearDown(controller.dispose);

      await controller.submitPrompt('切透视模式，透明度 60%，把手电筒打开');

      expect(executed.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.setVisualMode',
        'ar.setOpacity',
        'ar.toggleTorch',
      ]);
      expect(
        controller.latestMessage!.source,
        CopilotExecutionSource.localInstant,
      );
    });

    test('bridges voice lifecycle and rejects pending actions without executing', () async {
      final List<MobileClientAction> executed = <MobileClientAction>[];
      final _FakeVoiceAdapter voice = _FakeVoiceAdapter();

      final CopilotController controller = CopilotController(
        contextProvider: () => const MobileScreenContext(),
        actionExecutor: (MobileClientAction action) async {
          executed.add(action);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
        voiceAdapter: voice,
      );
      addTearDown(controller.dispose);

      await controller.toggleVoiceListening();
      expect(controller.isListening, isTrue);
      expect(voice.startCount, 1);

      controller.onVoicePartial('派发整改单');
      controller.onVoiceSoundLevel(0.75);
      expect(controller.liveTranscript, '派发整改单');
      expect(controller.soundLevel, closeTo(0.75, 0.001));

      await controller.onVoiceFinal('派发整改单到质量群');
      expect(controller.isListening, isFalse);
      expect(executed, isEmpty);
      expect(controller.latestPendingApproval, isNotNull);

      final ({String messageId, MobileClientAction action}) pending =
          controller.latestPendingApproval!;
      await controller.rejectPendingAction(pending.messageId, pending.action.actionId);

      expect(executed, isEmpty);
      expect(controller.latestPendingApproval, isNull);
      expect(
        controller.latestMessage!.executionResults.single.ok,
        isFalse,
      );
    });
  });

  group('Copilot UI Widgets', () {
    testWidgets('CopilotVoiceFab and ArVoiceQuickBar trigger actions and approvals', (
      WidgetTester tester,
    ) async {
      final List<String> executedTypes = <String>[];
      bool fabTapped = false;

      final CopilotController controller = CopilotController(
        contextProvider: () => const MobileScreenContext(arSessionActive: true),
        actionExecutor: (MobileClientAction action) async {
          executedTypes.add(action.type);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
      );
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Stack(
              children: <Widget>[
                Align(
                  alignment: Alignment.bottomCenter,
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: ArVoiceQuickBar(controller: controller),
                  ),
                ),
              ],
            ),
            floatingActionButton: CopilotVoiceFab(
              controller: controller,
              onPressed: () => fabTapped = true,
            ),
          ),
        ),
      );

      expect(find.byKey(const Key('copilot_voice_fab')), findsOneWidget);
      expect(find.byKey(const Key('ar_voice_quick_bar')), findsOneWidget);

      await tester.tap(find.byKey(const Key('copilot_voice_fab')));
      expect(fabTapped, isTrue);

      await tester.tap(find.text('X-Ray'));
      await tester.pumpAndSettle();
      expect(executedTypes, contains('ar.setVisualMode'));

      await tester.tap(find.text('开灯'));
      await tester.pumpAndSettle();
      expect(executedTypes, contains('ar.toggleTorch'));

      await controller.submitPrompt('派发整改单至安全群');
      await tester.pumpAndSettle();
      expect(find.text('确认执行'), findsOneWidget);

      await tester.tap(find.text('确认执行'));
      await tester.pumpAndSettle();
      expect(executedTypes, contains('chat.sendMessage'));
      expect(find.text('确认执行'), findsNothing);
    });

    testWidgets('CopilotSheet switches roles, toggles TTS, and executes commands', (
      WidgetTester tester,
    ) async {
      final List<String> executedTypes = <String>[];
      final CopilotController controller = CopilotController(
        contextProvider: () => const MobileScreenContext(arSessionActive: true),
        actionExecutor: (MobileClientAction action) async {
          executedTypes.add(action.type);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
      );
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: CopilotSheet(controller: controller),
          ),
        ),
      );

      expect(find.byKey(const Key('copilot_sheet')), findsOneWidget);
      expect(find.text('总助理'), findsOneWidget);
      expect(find.text('安全'), findsOneWidget);
      expect(find.text('质量'), findsOneWidget);
      expect(find.text('纯 3D 模式'), findsOneWidget);
      expect(find.text('切透视+60%'), findsOneWidget);
      expect(find.text('总结今日事项'), findsOneWidget);
      expect(find.text('打开网盘'), findsOneWidget);
      expect(find.textContaining('按住或点击麦克风'), findsNothing);

      await tester.tap(find.text('质量'));
      await tester.pumpAndSettle();
      expect(controller.activeRole, CopilotPresetRole.quality);

      await tester.tap(find.byTooltip('关闭语音播报'));
      await tester.pumpAndSettle();
      expect(controller.ttsEnabled, isFalse);

      await tester.tap(find.text('纯 3D 模式'));
      await tester.pumpAndSettle();
      expect(executedTypes, contains('ar.setCameraPassthrough'));

      await tester.enterText(find.byType(TextField), '打开手电筒');
      await tester.tap(find.byTooltip('发送指令'));
      await tester.pumpAndSettle();

      expect(executedTypes, contains('ar.toggleTorch'));
      expect(find.byIcon(Icons.check_circle_rounded), findsWidgets);
    });
  });
}
