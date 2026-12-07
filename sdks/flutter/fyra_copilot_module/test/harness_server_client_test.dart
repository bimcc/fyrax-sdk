import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:fyra_copilot_module/fyra_copilot_module.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('HarnessServerClient', () {
    const MobileScreenContext sampleContext = MobileScreenContext(
      activeTab: 'ar',
      tenantId: 'tenant_alpha',
      tenantName: '川藏隧道标段',
      workspaceId: 'ws_tunnel_01',
      userDisplayName: '张总工',
      arSessionActive: true,
      arVisualMode: 'standard',
      arOpacity: 0.85,
      arStationing: 'K12+340',
    );

    test('checkHealth verifies 200 ok payload and handles failures', () async {
      final MockClient okMock = MockClient((http.Request req) async {
        expect(req.method, 'GET');
        expect(req.url.path, harnessMobileHealthPath);
        expect(req.headers['Authorization'], 'Bearer tok_health');
        return http.Response(
          jsonEncode(<String, Object?>{'ok': true, 'remoteMux': harnessRemoteMuxPath}),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });
      final HarnessServerClient client = HarnessServerClient(httpClient: okMock);
      expect(
        await client.checkHealth(
          baseUrl: 'https://harness.fyra.example/',
          accessToken: 'tok_health',
        ),
        isTrue,
      );

      final MockClient downMock = MockClient(
        (_) async => http.Response('{"ok":false}', 200),
      );
      final HarnessServerClient downClient =
          HarnessServerClient(httpClient: downMock);
      expect(
        await downClient.checkHealth(baseUrl: 'https://harness.fyra.example'),
        isFalse,
      );
      expect(
        await downClient.checkHealth(baseUrl: 'not-a-url'),
        isFalse,
      );
    });

    test('streamTurn sends OBO headers and parses full SSE frame sequence', () async {
      final String ssePayload = <String>[
        ': heartbeat comment',
        'event: reasoning',
        'data: {"text":"OBO 校验通过，正在规划动作"}',
        '',
        'event: tool_step',
        'data: {"step":"解析 AR 控制意图"}',
        '',
        'event: client_action',
        'data: {"actionId":"act_1","type":"ar.setVisualMode","label":"切换 X-Ray","params":{"mode":"xray"},"requiresConfirmation":false}',
        '',
        'event: approval_required',
        'data: {"approvalId":"appr_99","actionId":"act_2","type":"chat.sendMessage","label":"派发整改单","confirmationSummary":"将向项目群发出整改通知","params":{"text":"整改单"},"requiresConfirmation":true}',
        '',
        'event: delta',
        'data: {"text":"已切至透视模式"}',
        '',
        'event: done',
        'data: {"spokenSummary":"已为您切到透视模式","sessionId":"sess_abc"}',
      ].join('\n');

      late http.BaseRequest capturedRequest;
      late String capturedBody;

      final MockClient sseMock = MockClient.streaming((
        http.BaseRequest req,
        http.ByteStream bodyStream,
      ) async {
        capturedRequest = req;
        capturedBody = await bodyStream.bytesToString();
        return http.StreamedResponse(
          Stream<List<int>>.fromIterable(<List<int>>[
            utf8.encode(ssePayload.substring(0, 80)),
            utf8.encode(ssePayload.substring(80)),
          ]),
          200,
          headers: <String, String>{
            'content-type': 'text/event-stream; charset=utf-8',
          },
        );
      });

      final HarnessServerClient client = HarnessServerClient(httpClient: sseMock);
      final List<HarnessSseEvent> events = await client
          .streamTurn(
            baseUrl: 'https://harness.fyra.example',
            accessToken: 'jwt_token_123',
            prompt: '切透视模式并派发整改单',
            role: CopilotPresetRole.quality,
            screenContext: sampleContext,
            sessionId: 'sess_prev',
          )
          .toList();

      expect(capturedRequest.method, 'POST');
      expect(capturedRequest.url.toString(), 'https://harness.fyra.example$harnessMobileTurnsPath');
      expect(capturedRequest.headers['Authorization'], 'Bearer jwt_token_123');
      expect(capturedRequest.headers['Accept'], 'text/event-stream');
      expect(capturedRequest.headers['X-Fyra-Tenant-Id'], 'tenant_alpha');
      expect(capturedRequest.headers['X-Fyra-Workspace-Id'], 'ws_tunnel_01');

      final Map<String, Object?> decodedBody =
          (jsonDecode(capturedBody) as Map<Object?, Object?>)
              .cast<String, Object?>();
      expect(decodedBody['presetId'], 'preset-engineering-quality');
      expect(decodedBody['assistantId'], 'asst_quality');
      expect(decodedBody['sessionId'], 'sess_prev');

      expect(
        events.map((HarnessSseEvent e) => e.type).toList(),
        <String>[
          'reasoning',
          'tool_step',
          'client_action',
          'approval_required',
          'delta',
          'done',
        ],
      );
      expect(events[2].data['type'], 'ar.setVisualMode');
      expect(events[3].data['approvalId'], 'appr_99');
      expect(events[5].data['sessionId'], 'sess_abc');
    });

    test('streamTurn supports plain JSON response and HTTP error responses', () async {
      final MockClient jsonMock = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'reasoning': 'JSON gateway reply',
            'toolSteps': <String>['step_a'],
            'actions': <Map<String, Object?>>[
              <String, Object?>{
                'actionId': 'act_torch',
                'type': 'ar.toggleTorch',
                'label': '打开手电筒',
                'params': <String, Object?>{'enabled': true},
                'requiresConfirmation': false,
              },
            ],
            'text': '已为您开灯',
            'spokenSummary': '已开灯',
            'sessionId': 'sess_json',
          }),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });

      final HarnessServerClient jsonClient =
          HarnessServerClient(httpClient: jsonMock);
      final List<HarnessSseEvent> jsonEvents = await jsonClient
          .streamTurn(
            baseUrl: 'https://harness.fyra.example',
            accessToken: 'tok',
            prompt: '开灯',
            role: CopilotPresetRole.chief,
            screenContext: sampleContext,
          )
          .toList();

      expect(
        jsonEvents.map((HarnessSseEvent e) => e.type).toList(),
        <String>['reasoning', 'tool_step', 'client_action', 'delta', 'done'],
      );

      final MockClient errMock = MockClient((_) async {
        return http.Response(
          jsonEncode(<String, Object?>{
            'code': 'unauthorized',
            'message': 'token expired',
          }),
          401,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });
      final HarnessServerClient errClient =
          HarnessServerClient(httpClient: errMock);
      final List<HarnessSseEvent> errEvents = await errClient
          .streamTurn(
            baseUrl: 'https://harness.fyra.example',
            accessToken: 'expired',
            prompt: 'hi',
            role: CopilotPresetRole.chief,
            screenContext: sampleContext,
          )
          .toList();
      expect(errEvents.single.type, 'error');
      expect(errEvents.single.data['statusCode'], 401);
      expect(errEvents.single.data['message'], 'token expired');
    });

    test('submitApproval posts allowed-once and rejected outcomes', () async {
      final List<Map<String, Object?>> sentBodies = <Map<String, Object?>>[];
      final List<String> sentPaths = <String>[];

      final MockClient approvalMock = MockClient((http.Request req) async {
        sentPaths.add(req.url.path);
        sentBodies.add(
          (jsonDecode(req.body) as Map<Object?, Object?>).cast<String, Object?>(),
        );
        return http.Response('{"recorded":true}', 200);
      });

      final HarnessServerClient client =
          HarnessServerClient(httpClient: approvalMock);
      final bool approvedOk = await client.submitApproval(
        baseUrl: 'https://harness.fyra.example',
        accessToken: 'tok_1',
        approvalId: 'appr_123',
        approved: true,
      );
      final bool rejectedOk = await client.submitApproval(
        baseUrl: 'https://harness.fyra.example',
        accessToken: 'tok_1',
        approvalId: 'appr_456',
        approved: false,
        reason: '暂不发送',
      );

      expect(approvedOk, isTrue);
      expect(rejectedOk, isTrue);
      expect(sentPaths, <String>[
        '$harnessMobileApprovalsPath/appr_123',
        '$harnessMobileApprovalsPath/appr_456',
      ]);
      expect(sentBodies[0]['outcome'], 'allowed-once');
      expect(sentBodies[1]['outcome'], 'rejected');
      expect(sentBodies[1]['reason'], '暂不发送');
    });
  });
}
