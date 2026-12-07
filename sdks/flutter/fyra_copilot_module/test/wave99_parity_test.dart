import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('Wave 99 Mobile Copilot SDK Parity', () {
    test(
      'signTrustedBffHeaders matches FyraHarness / Go / TS golden HMAC-SHA256 vector byte-for-byte',
      () {
        final Map<String, String> headers = signTrustedBffHeaders(
          secret: 'demo-shared-secret-12345678',
          actor: 'alice.chen',
          tenant: 'acme-erp',
          method: 'POST',
          pathname: '/api/dsh/v1/sessions/s1/chat',
          timestamp: 1765111200,
        );
        expect(headers['X-Fyra-Actor'], equals('alice.chen'));
        expect(headers['X-Fyra-Tenant'], equals('acme-erp'));
        expect(headers['X-Fyra-Timestamp'], equals('1765111200'));
        expect(
          headers['X-Fyra-Signature'],
          equals(
            'sha256=bb7407760f8f319b6301e1f499019eb06af68defc1f0aefd1c5ea389a851b125',
          ),
        );
      },
    );

    test('blocks raw LLM provider API key headers and sk-* secrets', () async {
      final HarnessServerClient badKeyClient = HarnessServerClient(
        authMode: HarnessAuthMode.oidc,
        authHeaders: const <String, String>{'x-deepseek-api-key': 'sk-test-secret-12345678'},
        httpClient: MockClient((_) async => http.Response('{}', 200)),
      );
      final List<HarnessSseEvent> events = await badKeyClient
          .streamTurn(
            baseUrl: 'https://harness.example.com',
            accessToken: '',
            prompt: 'hello',
            role: CopilotPresetRole.chief,
            screenContext: const MobileScreenContext(),
          )
          .toList();
      expect(events, hasLength(1));
      expect(events.first.type, equals('error'));
      expect(events.first.data['code'], equals('forbidden_credential_header'));
    });

    test(
      'forwards workspace_context, scope_context, model, multimodal photo attachments & standalone headers',
      () async {
        Map<String, Object?>? capturedBody;
        Map<String, String>? capturedHeaders;

        final HarnessServerClient client = HarnessServerClient(
          authMode: HarnessAuthMode.trustedBff,
          getAuthHeaders: () async => signTrustedBffHeaders(
            secret: 'demo-shared-secret-12345678',
            actor: 'alice.chen',
            tenant: 'acme-erp',
            method: 'POST',
            pathname: '/api/v1/mobile/turns',
            timestamp: 1765111200,
          ),
          httpClient: MockClient((http.Request request) async {
            capturedHeaders = Map<String, String>.from(request.headers);
            capturedBody = jsonDecode(request.body) as Map<String, Object?>;
            return http.Response(
              jsonEncode(<String, Object?>{
                'reply': '已结合工单与现场照片完成分析。',
                'sessionId': 'sess-w99-1',
              }),
              200,
              headers: const <String, String>{
                'content-type': 'application/json; charset=utf-8',
              },
            );
          }),
        );

        const CopilotAttachment photo = CopilotAttachment(
          name: 'site-crack-01.png',
          mimeType: 'image/png',
          sizeBytes: 2048,
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        );

        final List<HarnessSseEvent> events = await client
            .streamTurn(
              baseUrl: 'https://harness.example.com',
              accessToken: '',
              prompt: '分析现场混凝土裂缝照片',
              role: CopilotPresetRole.quality,
              screenContext: const MobileScreenContext(tenantId: 'acme-erp'),
              workspaceContext: const <String, Object?>{
                'workspace_id': 'ws-mianyang',
                'workspace_name': '绵阳项目',
              },
              scopeContext: const <String, Object?>{
                'scope_kind': 'inspection',
                'scope_id': 'INSP-2026-88',
              },
              model: 'deepseek-reasoner',
              attachments: const <CopilotAttachment>[photo],
            )
            .toList();

        expect(capturedHeaders?['X-Fyra-Actor'], equals('alice.chen'));
        expect(capturedHeaders?['X-Fyra-Signature'], startsWith('sha256='));
        expect(capturedBody?['model'], equals('deepseek-reasoner'));
        expect(
          (capturedBody?['workspace_context'] as Map<Object?, Object?>?)?['workspace_id'],
          equals('ws-mianyang'),
        );
        expect(
          (capturedBody?['scope_context'] as Map<Object?, Object?>?)?['scope_id'],
          equals('INSP-2026-88'),
        );
        final List<Object?>? sentAtts =
            capturedBody?['attachments'] as List<Object?>?;
        expect(sentAtts, hasLength(1));
        expect(
          (sentAtts!.first as Map<Object?, Object?>)['name'],
          equals('site-crack-01.png'),
        );
        expect(events.any((HarnessSseEvent e) => e.type == 'done'), isTrue);
      },
    );

    test('supports server-side listSessions, archiveSession, deleteSession, and listModels', () async {
      final List<String> calls = <String>[];
      const Map<String, String> utf8Json = <String, String>{
        'content-type': 'application/json; charset=utf-8',
      };
      final HarnessServerClient client = HarnessServerClient(
        httpClient: MockClient((http.Request req) async {
          calls.add('${req.method} ${req.url.path}');
          if (req.method == 'GET' && req.url.path.endsWith('/sessions')) {
            return http.Response(
              jsonEncode(<String, Object?>{
                'sessions': <Map<String, Object?>>[
                  <String, Object?>{
                    'session_id': 'sess-a',
                    'title': '桥梁巡检会话',
                    'archived': false,
                    'pinned': true,
                    'turn_count': 3,
                  },
                ],
              }),
              200,
              headers: utf8Json,
            );
          }
          if (req.method == 'PATCH' && req.url.path.endsWith('/sessions/sess-a')) {
            return http.Response(
              jsonEncode(<String, Object?>{
                'session': <String, Object?>{
                  'session_id': 'sess-a',
                  'title': '桥梁巡检会话',
                  'archived': true,
                },
              }),
              200,
              headers: utf8Json,
            );
          }
          if (req.method == 'DELETE' && req.url.path.endsWith('/sessions/sess-a')) {
            return http.Response(
              jsonEncode(<String, Object?>{'deleted': true}),
              200,
              headers: utf8Json,
            );
          }
          if (req.method == 'GET' && req.url.path.endsWith('/models')) {
            return http.Response(
              jsonEncode(<String, Object?>{
                'models': <Map<String, Object?>>[
                  <String, Object?>{
                    'id': 'm1',
                    'model': 'deepseek-chat',
                    'provider': 'FyraBase',
                    'label': 'DeepSeek Chat',
                    'is_default': true,
                  },
                  <String, Object?>{
                    'id': 'm2',
                    'model': 'deepseek-reasoner',
                    'provider': 'FyraBase',
                    'label': 'DeepSeek Reasoner',
                    'is_default': false,
                  },
                ],
              }),
              200,
              headers: utf8Json,
            );
          }
          return http.Response('not found', 404);
        }),
      );

      final List<HarnessSessionSummary> sessions = await client.listSessions(
        baseUrl: 'https://fyra.bimcc.com:8451',
      );
      expect(sessions, hasLength(1));
      expect(sessions.first.pinned, isTrue);

      final HarnessSessionSummary? archived = await client.archiveSession(
        baseUrl: 'https://fyra.bimcc.com:8451',
        sessionId: 'sess-a',
        archived: true,
      );
      expect(archived?.archived, isTrue);

      final bool deleted = await client.deleteSession(
        baseUrl: 'https://fyra.bimcc.com:8451',
        sessionId: 'sess-a',
      );
      expect(deleted, isTrue);

      final List<HarnessModelOption> models = await client.listModels(
        baseUrl: 'https://fyra.bimcc.com:8451',
      );
      expect(models, hasLength(2));
      expect(models[1].model, equals('deepseek-reasoner'));
      expect(
        calls,
        containsAll(<String>[
          'GET /api/dsh/v1/sessions',
          'PATCH /api/dsh/v1/sessions/sess-a',
          'DELETE /api/dsh/v1/sessions/sess-a',
          'GET /api/dsh/v1/models',
        ]),
      );
    });

    testWidgets(
      'CopilotSheet asks Archive vs Permanent Delete before wiping a session',
      (WidgetTester tester) async {
        final CopilotController ctrl = CopilotController(
          contextProvider: () => const MobileScreenContext(),
          actionExecutor: (MobileClientAction a) async => ActionExecutionResult(
            actionId: a.actionId,
            ok: true,
            summary: 'ok',
          ),
          preferCloudHarness: false,
          initialSessionId: 'sess-mobile-1',
        );
        await ctrl.submitPrompt('你好');
        expect(ctrl.messages, isNotEmpty);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: CopilotSheet(controller: ctrl)),
          ),
        );
        await tester.pumpAndSettle();

        // Tapping delete button opens confirmation dialog and does NOT immediately wipe!
        await tester.tap(find.byKey(const Key('copilot_delete_session_btn')));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('copilot_session_delete_dialog')), findsOneWidget);
        expect(ctrl.messages, isNotEmpty);

        // Choosing Archive archives session cleanly
        await tester.tap(find.byKey(const Key('copilot_delete_archive_btn')));
        await tester.pumpAndSettle();
        expect(ctrl.archivedSessions, hasLength(1));
        expect(ctrl.messages, isEmpty);
        ctrl.dispose();
      },
    );
  });
}
