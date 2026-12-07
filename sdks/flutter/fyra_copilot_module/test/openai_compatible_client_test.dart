import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const MobileScreenContext arContext = MobileScreenContext(
    activeTab: 'ar',
    tenantId: 'tenant_tunnel',
    tenantName: '川藏铁路隧道标段',
    workspaceId: 'ws_01',
    userDisplayName: '李总工',
    arSessionActive: true,
    arVisualMode: 'standard',
    arOpacity: 0.85,
    arStationing: 'K12+340',
  );

  const DirectLlmConfig validConfig = DirectLlmConfig(
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-live-super-secret-9876543210',
    model: 'deepseek-chat',
  );

  group('DirectLlmConfig', () {
    test('supports toJson, fromJson, copyWith, equality, and isConfigured', () {
      expect(validConfig.isConfigured, isTrue);
      expect(const DirectLlmConfig().isConfigured, isFalse);
      expect(
        const DirectLlmConfig(baseUrl: '   ', apiKey: 'sk-123').isConfigured,
        isFalse,
      );
      expect(
        const DirectLlmConfig(baseUrl: 'https://api.deepseek.com/v1', apiKey: '  ')
            .isConfigured,
        isFalse,
      );

      final Map<String, Object?> serialized = validConfig.toJson();
      final DirectLlmConfig roundTripped = DirectLlmConfig.fromJson(serialized);
      expect(roundTripped, validConfig);

      final DirectLlmConfig fallbackModel = DirectLlmConfig.fromJson(
        const <String, Object?>{
          'base_url': 'https://llm.corp.internal/v1',
          'api_key': 'sk-corp',
        },
      );
      expect(fallbackModel.model, 'deepseek-chat');
      expect(fallbackModel.isConfigured, isTrue);

      final DirectLlmConfig updated = validConfig.copyWith(model: 'gpt-4o-mini');
      expect(updated.model, 'gpt-4o-mini');
      expect(updated.apiKey, validConfig.apiKey);
    });

    test('strictly masks apiKey with *** in toString()', () {
      final String printed = validConfig.toString();
      expect(printed, contains('***'));
      expect(printed, isNot(contains('sk-live')));
      expect(printed, isNot(contains('super-secret')));
      expect(printed, isNot(contains('9876543210')));

      final String emptyPrinted = const DirectLlmConfig().toString();
      expect(emptyPrinted, isNot(contains('sk-')));
    });
  });

  group('OpenAiCompatibleClient', () {
    test('declares full 14-tool schema and parses Function Calling tool_calls', () async {
      late http.Request capturedReq;
      late Map<String, Object?> capturedBody;

      final MockClient mock = MockClient((http.Request req) async {
        capturedReq = req;
        capturedBody =
            (jsonDecode(req.body) as Map<Object?, Object?>).cast<String, Object?>();
        return http.Response(
          jsonEncode(<String, Object?>{
            'id': 'chatcmpl_01',
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'index': 0,
                'message': <String, Object?>{
                  'role': 'assistant',
                  'reasoning_content': '用户要求切换透视并关闭实景摄像头后居中模型。',
                  'content': '已为您切换为 X-Ray 透视、纯三维漫游并居中模型。',
                  'tool_calls': <Map<String, Object?>>[
                    <String, Object?>{
                      'id': 'call_1',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_set_visual_mode',
                        'arguments': jsonEncode(<String, Object?>{'mode': 'xray'}),
                      },
                    },
                    <String, Object?>{
                      'id': 'call_2',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_set_opacity',
                        'arguments': jsonEncode(<String, Object?>{'opacity': 60}),
                      },
                    },
                    <String, Object?>{
                      'id': 'call_3',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_set_camera_passthrough',
                        'arguments': jsonEncode(<String, Object?>{'enabled': false}),
                      },
                    },
                    <String, Object?>{
                      'id': 'call_4',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_fit_model',
                        'arguments': '{}',
                      },
                    },
                    <String, Object?>{
                      'id': 'call_5',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_nudge',
                        'arguments': jsonEncode(<String, Object?>{
                          'dxMm': -20,
                          'dyMm': 15,
                          'yawDeg': 5,
                        }),
                      },
                    },
                    <String, Object?>{
                      'id': 'call_6',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'system_toggle_theme',
                        'arguments': jsonEncode(<String, Object?>{'mode': 'dark'}),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        );
      });

      final OpenAiCompatibleClient client =
          OpenAiCompatibleClient(httpClient: mock);
      final DirectLlmTurnResult result = await client.executeMobileTurn(
        config: validConfig,
        prompt: '切透视，透明度60%，切纯三维并居中，向左2厘米，切深色模式',
        role: CopilotPresetRole.quality,
        screenContext: arContext,
        history: const <Map<String, Object?>>[
          <String, Object?>{'role': 'user', 'content': '上一条指令'},
          <String, Object?>{'role': 'assistant', 'content': '上一条回复'},
        ],
      );

      expect(capturedReq.method, 'POST');
      expect(
        capturedReq.url.toString(),
        'https://api.deepseek.com/v1/chat/completions',
      );
      expect(
        capturedReq.headers['Authorization'],
        'Bearer ${validConfig.apiKey}',
      );
      expect(capturedReq.headers['Content-Type'], contains('application/json'));
      expect(capturedBody['model'], 'deepseek-chat');

      final List<Object?> declaredTools = capturedBody['tools']! as List<Object?>;
      final Set<String> toolNames = declaredTools
          .map(
            (Object? t) =>
                ((t! as Map<Object?, Object?>)['function']! as Map<Object?, Object?>)['name']
                    .toString(),
          )
          .toSet();
      expect(
        toolNames,
        containsAll(<String>[
          'ar_set_visual_mode',
          'ar_set_opacity',
          'ar_toggle_torch',
          'ar_set_camera_passthrough',
          'ar_fit_model',
          'ar_nudge',
          'ar_record_deviation',
          'ar_open_model',
          'filebox_search',
          'chat_open_collection_hub',
          'chat_summarize_all_groups',
          'chat_send_message',
          'nav_open_subsystem',
          'system_toggle_theme',
        ]),
      );

      final List<Object?> sentMessages = capturedBody['messages']! as List<Object?>;
      expect(sentMessages.length, 4); // system + 2 history + user

      expect(result.replyText, '已为您切换为 X-Ray 透视、纯三维漫游并居中模型。');
      expect(result.reasoning, contains('关闭实景摄像头'));
      expect(result.toolSteps.length, 6);
      expect(result.actions.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.setVisualMode',
        'ar.setOpacity',
        'ar.setCameraPassthrough',
        'ar.fitModel',
        'ar.nudge',
        'system.toggleTheme',
      ]);
      expect(result.actions[0].params['mode'], 'xray');
      expect(result.actions[1].params['opacity'], closeTo(0.6, 0.001));
      expect(result.actions[2].params['enabled'], isFalse);
      expect(result.actions[4].params['dxMm'], closeTo(-20.0, 0.001));
      expect(result.actions[4].params['dxM'], closeTo(-0.02, 0.0001));
      expect(result.actions[4].params['dYawDeg'], closeTo(5.0, 0.001));
      expect(result.actions[5].params['mode'], 'dark');
      expect(result.actions[5].params['theme'], 'dark');
    });

    test('maps remaining mobile tool calls (torch, deviation, model, filebox, chat, nav)', () async {
      final MockClient mock = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'message': <String, Object?>{
                  'role': 'assistant',
                  'content': '已依次执行现场巡检工具链。',
                  'tool_calls': <Map<String, Object?>>[
                    <String, Object?>{
                      'id': 'c_torch',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_toggle_torch',
                        'arguments': '{"enabled": true}',
                      },
                    },
                    <String, Object?>{
                      'id': 'c_dev',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_record_deviation',
                        'arguments': jsonEncode(<String, Object?>{
                          'note': '拱顶超挖 35mm',
                          'deltaMm': 35,
                          'shareToChat': true,
                          'archiveToFileBox': true,
                        }),
                      },
                    },
                    <String, Object?>{
                      'id': 'c_model',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_open_model',
                        'arguments': '{"query": "机电管综"}',
                      },
                    },
                    <String, Object?>{
                      'id': 'c_fb',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'filebox_search',
                        'arguments': '{"query": "衬砌施工图"}',
                      },
                    },
                    <String, Object?>{
                      'id': 'c_hub',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'chat_open_collection_hub',
                        'arguments': '{}',
                      },
                    },
                    <String, Object?>{
                      'id': 'c_sum',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'chat_summarize_all_groups',
                        'arguments': '{"scope": "today"}',
                      },
                    },
                    <String, Object?>{
                      'id': 'c_nav',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'nav_open_subsystem',
                        'arguments': jsonEncode(<String, Object?>{
                          'query': '视频监控',
                          'subsystemId': 'ext:fyravms:wall',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        );
      });

      final OpenAiCompatibleClient client =
          OpenAiCompatibleClient(httpClient: mock);
      final DirectLlmTurnResult result = await client.executeMobileTurn(
        config: validConfig,
        prompt: '巡检全流程',
        role: CopilotPresetRole.safety,
        screenContext: arContext,
      );

      expect(result.actions.map((MobileClientAction a) => a.type).toList(), <String>[
        'ar.toggleTorch',
        'ar.recordDeviation',
        'ar.openModel',
        'filebox.search',
        'chat.openCollectionHub',
        'chat.summarizeAllGroups',
        'nav.openSubsystem',
      ]);
      expect(result.actions[0].params['enabled'], isTrue);
      expect(result.actions[1].params['severity'], 'critical');
      expect(result.actions[1].params['stationing'], 'K12+340');
      expect(result.actions[1].params['shareToChat'], isTrue);
      expect(result.actions[2].params['query'], '机电管综');
      expect(result.actions[3].params['query'], '衬砌施工图');
      expect(result.actions[5].params['role'], 'safety');
      expect(result.actions[6].params['subsystemId'], 'ext:fyravms:wall');
      expect(result.actions[6].params['query'], '视频监控');
    });

    test('enforces requiresConfirmation=true on chat_send_message even with null content', () async {
      final MockClient mock = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'message': <String, Object?>{
                  'role': 'assistant',
                  'content': null,
                  'tool_calls': <Map<String, Object?>>[
                    <String, Object?>{
                      'id': 'call_send_1',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'chat_send_message',
                        'arguments': jsonEncode(<String, Object?>{
                          'targetGroup': '质量整改群',
                          'text': 'K12+340 左拱腰超挖 25mm，请于今日 18:00 前复测整改。',
                          'kind': 'rectification_order',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });

      final OpenAiCompatibleClient client =
          OpenAiCompatibleClient(httpClient: mock);
      final DirectLlmTurnResult result = await client.executeMobileTurn(
        config: validConfig,
        prompt: '给质量整改群发整改单',
        role: CopilotPresetRole.quality,
        screenContext: arContext,
      );

      expect(result.actions.length, 1);
      final MobileClientAction action = result.actions.single;
      expect(action.type, 'chat.sendMessage');
      expect(action.requiresConfirmation, isTrue);
      expect(action.confirmationSummary, isNotNull);
      expect(action.confirmationSummary, contains('质量整改群'));
      expect(action.params['targetGroup'], '质量整改群');
      expect(result.replyText, contains('1 键确认'));
      expect(result.spokenSummary, isNotEmpty);
    });

    test('summarizeGroupConversation returns structured Markdown and degrades to null on error', () async {
      late Map<String, Object?> capturedBody;
      final MockClient okMock = MockClient((http.Request req) async {
        capturedBody =
            (jsonDecode(req.body) as Map<Object?, Object?>).cast<String, Object?>();
        return http.Response(
          jsonEncode(<String, Object?>{
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'message': <String, Object?>{
                  'role': 'assistant',
                  'content': '## 今日要点\n- K12+340 完成初支复测\n\n'
                      '## 待办清单\n- [ ] 王工 18:00 前提交整改复核单\n\n'
                      '## 风险提示\n- 左拱腰超挖 25mm\n\n'
                      '## 资料索引\n- `隧道衬砌V3.glb`',
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        );
      });

      final OpenAiCompatibleClient client =
          OpenAiCompatibleClient(httpClient: okMock);
      final String? markdown = await client.summarizeGroupConversation(
        config: validConfig,
        convName: '川藏标段质量协同群',
        prompt: '提炼今日施工进展、待办和风险',
        transcriptContext: '[09:10 王工] K12+340 左拱腰超挖 25mm，上传了隧道衬砌V3.glb',
      );

      expect(markdown, isNotNull);
      expect(markdown, contains('## 今日要点'));
      expect(markdown, contains('## 待办清单'));
      expect(markdown, contains('## 风险提示'));
      expect(markdown, contains('## 资料索引'));
      expect(capturedBody.containsKey('tools'), isFalse);

      final MockClient errMock = MockClient(
        (_) async => http.Response('{"error":{"message":"invalid_api_key"}}', 401),
      );
      final OpenAiCompatibleClient errClient =
          OpenAiCompatibleClient(httpClient: errMock);
      expect(
        await errClient.summarizeGroupConversation(
          config: validConfig,
          convName: '质量群',
          prompt: '总结',
          transcriptContext: 'hello',
        ),
        isNull,
      );
    });

    test('handles HTTP 401 cleanly with DirectLlmException without leaking API key', () async {
      final MockClient mock401 = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'error': <String, Object?>{
              'message': 'Incorrect API key provided.',
              'type': 'authentication_error',
              'code': 'invalid_api_key',
            },
          }),
          401,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });

      final OpenAiCompatibleClient client =
          OpenAiCompatibleClient(httpClient: mock401);

      await expectLater(
        () => client.executeMobileTurn(
          config: validConfig,
          prompt: '切透视模式',
          role: CopilotPresetRole.chief,
          screenContext: arContext,
        ),
        throwsA(
          isA<DirectLlmException>()
              .having((DirectLlmException e) => e.statusCode, 'statusCode', 401)
              .having((DirectLlmException e) => e.code, 'code', 'invalid_api_key')
              .having(
                (DirectLlmException e) => e.toString(),
                'toString',
                isNot(contains(validConfig.apiKey)),
              ),
        ),
      );
    });

    test('testConnection validates /models, rejects 401, and falls back on 404', () async {
      final MockClient okModels = MockClient((http.Request req) async {
        expect(req.method, 'GET');
        expect(req.url.toString(), 'https://api.deepseek.com/v1/models');
        return http.Response('{"data":[{"id":"deepseek-chat"}]}', 200);
      });
      expect(
        await OpenAiCompatibleClient(httpClient: okModels)
            .testConnection(validConfig),
        isTrue,
      );

      final MockClient unauthorized = MockClient(
        (_) async => http.Response('{"error":{"message":"unauthorized"}}', 401),
      );
      expect(
        await OpenAiCompatibleClient(httpClient: unauthorized)
            .testConnection(validConfig),
        isFalse,
      );

      int callCount = 0;
      final MockClient fallbackPing = MockClient((http.Request req) async {
        callCount += 1;
        if (req.method == 'GET' && req.url.path.endsWith('/models')) {
          return http.Response('Not Found', 404);
        }
        expect(req.method, 'POST');
        expect(req.url.path, endsWith('/chat/completions'));
        return http.Response('{"choices":[{"message":{"content":"ok"}}]}', 200);
      });
      expect(
        await OpenAiCompatibleClient(httpClient: fallbackPing)
            .testConnection(validConfig),
        isTrue,
      );
      expect(callCount, 2);

      expect(
        await OpenAiCompatibleClient(httpClient: okModels)
            .testConnection(const DirectLlmConfig()),
        isFalse,
      );
    });
  });

  group('CopilotController 3-tier execution & fallback chain', () {
    test('falls back Harness (503) -> Direct LLM (200) and gates chat.sendMessage', () async {
      final List<MobileClientAction> executed = <MobileClientAction>[];

      final MockClient failingHarness = MockClient(
        (_) async => http.Response('{"message":"harness unavailable"}', 503),
      );
      final MockClient okDirectLlm = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'message': <String, Object?>{
                  'role': 'assistant',
                  'content': '已切换纯三维模式，整改单等待您的 1 键确认。',
                  'tool_calls': <Map<String, Object?>>[
                    <String, Object?>{
                      'id': 'call_3d',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'ar_set_camera_passthrough',
                        'arguments': '{"enabled": false}',
                      },
                    },
                    <String, Object?>{
                      'id': 'call_msg',
                      'type': 'function',
                      'function': <String, Object?>{
                        'name': 'chat_send_message',
                        'arguments': jsonEncode(<String, Object?>{
                          'targetGroup': '质量群',
                          'text': '请复核 K12+340 偏差',
                          'kind': 'rectification_order',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        );
      });

      final CopilotController controller = CopilotController(
        contextProvider: () => arContext,
        actionExecutor: (MobileClientAction action) async {
          executed.add(action);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
        harnessClient: HarnessServerClient(httpClient: failingHarness),
        directLlmClient: OpenAiCompatibleClient(httpClient: okDirectLlm),
        harnessBaseUrl: 'https://harness.fyra.example',
        directLlmConfig: validConfig,
        getAccessToken: () async => 'tok_1',
      );
      addTearDown(controller.dispose);

      expect(controller.activeEngineBadgeLabel, 'FyraHarness 云端');

      await controller.submitPrompt('切换纯三维，并通知质量群复核 K12+340 偏差');

      expect(controller.latestMessage!.source, CopilotExecutionSource.directLlm);
      expect(
        executed.map((MobileClientAction a) => a.type).toList(),
        <String>['ar.setCameraPassthrough'],
      );
      expect(controller.latestPendingApproval, isNotNull);
      expect(
        controller.latestPendingApproval!.action.type,
        'chat.sendMessage',
      );
      expect(
        controller.latestPendingApproval!.action.requiresConfirmation,
        isTrue,
      );
    });

    test('falls back Harness (503) -> Direct LLM (401) -> LocalIntentRouter', () async {
      final List<MobileClientAction> executed = <MobileClientAction>[];

      final MockClient failingHarness = MockClient(
        (_) async => http.Response('{"message":"down"}', 503),
      );
      final MockClient failingDirectLlm = MockClient(
        (_) async => http.Response('{"error":{"message":"invalid key"}}', 401),
      );

      final CopilotController controller = CopilotController(
        contextProvider: () => arContext,
        actionExecutor: (MobileClientAction action) async {
          executed.add(action);
          return ActionExecutionResult(
            actionId: action.actionId,
            ok: true,
            summary: action.label,
          );
        },
        harnessClient: HarnessServerClient(httpClient: failingHarness),
        directLlmClient: OpenAiCompatibleClient(httpClient: failingDirectLlm),
        harnessBaseUrl: 'https://harness.fyra.example',
        directLlmConfig: validConfig,
      );
      addTearDown(controller.dispose);

      await controller.submitPrompt('切换纯三维，居中模型');

      expect(
        controller.latestMessage!.source,
        CopilotExecutionSource.localInstant,
      );
      expect(
        executed.map((MobileClientAction a) => a.type).toList(),
        <String>['ar.setCameraPassthrough', 'ar.fitModel'],
      );
      expect(executed[0].params['enabled'], isFalse);
    });

    test('uses Direct LLM directly when Harness is unconfigured and forwards turn history', () async {
      final List<List<Object?>> sentMessageBatches = <List<Object?>>[];
      final MockClient mockLlm = MockClient((http.Request req) async {
        final Map<String, Object?> body =
            (jsonDecode(req.body) as Map<Object?, Object?>).cast<String, Object?>();
        sentMessageBatches.add(body['messages']! as List<Object?>);
        return http.Response(
          jsonEncode(<String, Object?>{
            'choices': <Map<String, Object?>>[
              <String, Object?>{
                'message': <String, Object?>{
                  'role': 'assistant',
                  'content': '第 ${sentMessageBatches.length} 轮回复',
                },
              },
            ],
          }),
          200,
          headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
        );
      });

      final CopilotController controller = CopilotController(
        contextProvider: () => arContext,
        actionExecutor: (MobileClientAction action) async => ActionExecutionResult(
          actionId: action.actionId,
          ok: true,
          summary: action.label,
        ),
        directLlmClient: OpenAiCompatibleClient(httpClient: mockLlm),
      );
      addTearDown(controller.dispose);

      expect(controller.activeEngineBadgeLabel, '离线本地');
      controller.updateDirectLlmConfig(validConfig);
      expect(controller.activeEngineBadgeLabel, '实时 LLM');

      await controller.submitPrompt('第一轮问题');
      await controller.submitPrompt('第二轮追问');

      expect(controller.latestMessage!.source, CopilotExecutionSource.directLlm);
      expect(sentMessageBatches.length, 2);
      expect(sentMessageBatches[0].length, 2); // system + user
      expect(sentMessageBatches[1].length, 4); // system + prev user + prev asst + user
    });

    testWidgets('CopilotSheet honestly renders activeEngineBadgeLabel across all 3 tiers', (
      WidgetTester tester,
    ) async {
      final CopilotController controller = CopilotController(
        contextProvider: () => arContext,
        actionExecutor: (MobileClientAction action) async =>
            ActionExecutionResult(
          actionId: action.actionId,
          ok: true,
          summary: action.label,
        ),
      );
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: CopilotSheet(controller: controller)),
        ),
      );

      expect(controller.activeEngineBadgeLabel, '离线本地');
      expect(find.byKey(const Key('copilot_engine_badge')), findsOneWidget);
      expect(find.text('离线本地'), findsOneWidget);

      controller.updateDirectLlmConfig(validConfig);
      await tester.pumpAndSettle();
      expect(controller.activeEngineBadgeLabel, '实时 LLM');
      expect(find.text('实时 LLM'), findsOneWidget);

      controller.updateHarnessConfig(
        baseUrl: 'https://harness.fyra.example',
        preferCloud: true,
      );
      await tester.pumpAndSettle();
      expect(controller.activeEngineBadgeLabel, 'FyraHarness 云端');
      expect(find.text('FyraHarness 云端'), findsOneWidget);

      controller.updateHarnessConfig(preferCloud: false);
      await tester.pumpAndSettle();
      expect(controller.activeEngineBadgeLabel, '实时 LLM');
      expect(find.text('实时 LLM'), findsOneWidget);

      controller.updateDirectLlmConfig(null);
      await tester.pumpAndSettle();
      expect(controller.activeEngineBadgeLabel, '离线本地');
      expect(find.text('离线本地'), findsOneWidget);
    });
  });
}
