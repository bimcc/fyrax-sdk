import 'package:fyra_core_sdk/fyra_core_sdk.dart';
import 'package:test/test.dart';

void main() {
  group('OriginTrustPolicy', () {
    const List<String> allowlist = <String>[
      'https://files.fyra.example.com',
      'https://chat.fyra.example.com:443',
      'http://localhost:5173',
      'http://127.0.0.1:80',
      'http://[::1]:8080',
    ];

    test('allows exact allowlisted origins with canonical normalization', () {
      expect(
        OriginTrustPolicy.isAllowedOrigin(
          'https://files.fyra.example.com',
          allowlist,
        ),
        isTrue,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin(
          'HTTPS://FILES.FYRA.EXAMPLE.COM:443/',
          allowlist,
        ),
        isTrue,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin(
          'https://chat.fyra.example.com',
          allowlist,
        ),
        isTrue,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin('http://localhost:5173', allowlist),
        isTrue,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin('http://127.0.0.1', allowlist),
        isTrue,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin('http://[::1]:8080', allowlist),
        isTrue,
      );
    });

    test('rejects *, null, javascript:, non-HTTP(S), and unlisted origins', () {
      const List<String> dangerousAndUnlisted = <String>[
        '*',
        'https://*.fyra.example.com',
        'null',
        'NULL',
        '',
        '   ',
        'javascript:alert(1)',
        'JAVASCRIPT:alert(1)',
        'file:///etc/passwd',
        'data:text/html,<script>alert(1)</script>',
        'ftp://files.fyra.example.com',
        'https://user:pass@files.fyra.example.com',
        'https://files.fyra.example.com/drive',
        'https://files.fyra.example.com?foo=bar',
        'https://files.fyra.example.com#hash',
        'http://files.fyra.example.com',
        'https://files.fyra.example.com:8443',
        'https://evil.example.com',
        'https://files.fyra.example.com.evil.com',
      ];

      for (final String candidate in dangerousAndUnlisted) {
        expect(
          OriginTrustPolicy.isAllowedOrigin(candidate, allowlist),
          isFalse,
          reason: 'Origin "$candidate" must be rejected',
        );
      }

      // Even if a misconfigured allowlist contains wildcards or null, deny them
      const List<String> unsafeAllowlist = <String>[
        '*',
        'null',
        'javascript:alert(1)',
      ];
      expect(
        OriginTrustPolicy.isAllowedOrigin(
          'https://files.fyra.example.com',
          unsafeAllowlist,
        ),
        isFalse,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin('*', unsafeAllowlist),
        isFalse,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin('null', unsafeAllowlist),
        isFalse,
      );
      expect(
        OriginTrustPolicy.isAllowedOrigin(
          'javascript:alert(1)',
          unsafeAllowlist,
        ),
        isFalse,
      );
    });

    test('normalizeOrigin strips default ports and rejects invalid schemes',
        () {
      expect(
        OriginTrustPolicy.normalizeOrigin('HTTPS://App.Fyra.IO:443/'),
        equals('https://app.fyra.io'),
      );
      expect(
        OriginTrustPolicy.normalizeOrigin('http://Example.Com:80'),
        equals('http://example.com'),
      );
      expect(
        OriginTrustPolicy.normalizeOrigin('https://app.fyra.io:8443'),
        equals('https://app.fyra.io:8443'),
      );
      expect(OriginTrustPolicy.normalizeOrigin('*'), isNull);
      expect(OriginTrustPolicy.normalizeOrigin('null'), isNull);
      expect(OriginTrustPolicy.normalizeOrigin('javascript:alert(1)'), isNull);
    });
  });

  group('MobileBridgeRequest & MobileBridgeResponse', () {
    test('MobileBridgeRequest round-trips JSON and validates required fields',
        () {
      const MobileBridgeRequest request = MobileBridgeRequest(
        requestId: 'req-001',
        method: 'vault.openAsset',
        params: <String, Object?>{
          'assetId': 'ar-pack-1',
          'offlineOnly': true,
        },
      );

      expect(request.protocol, equals(fyraMobileBridgeProtocol));
      expect(fyraMfeProtocol, equals('fyra.mfe.v1'));

      final Map<String, Object?> json = request.toJson();
      expect(json['protocol'], equals('fyra.mobile.v1'));
      expect(json['requestId'], equals('req-001'));
      expect(json['method'], equals('vault.openAsset'));
      expect(
        json['params'],
        equals(<String, Object?>{
          'assetId': 'ar-pack-1',
          'offlineOnly': true,
        }),
      );

      final MobileBridgeRequest restored = MobileBridgeRequest.fromJson(json);
      expect(restored, equals(request));
      expect(restored.hashCode, equals(request.hashCode));

      final MobileBridgeRequest snakeCase = MobileBridgeRequest.fromJson(
        <String, Object?>{
          'request_id': 'req-002',
          'method': 'chat.shareCard',
        },
      );
      expect(snakeCase.requestId, equals('req-002'));
      expect(snakeCase.params, isEmpty);

      expect(
        () => MobileBridgeRequest.fromJson(
          const <String, Object?>{'method': 'ping'},
        ),
        throwsFormatException,
      );
      expect(
        () => MobileBridgeRequest.fromJson(
          const <String, Object?>{'requestId': 'req-missing-method'},
        ),
        throwsFormatException,
      );
    });

    test('MobileBridgeResponse serializes success and failure envelopes', () {
      final MobileBridgeResponse okRes = MobileBridgeResponse.success(
        'req-10',
        <String, Object?>{'status': 'ready'},
      );
      final Map<String, Object?> okJson = okRes.toJson();
      expect(
        okJson,
        equals(<String, Object?>{
          'protocol': 'fyra.mobile.v1',
          'requestId': 'req-10',
          'ok': true,
          'data': <String, Object?>{'status': 'ready'},
        }),
      );
      expect(okJson.containsKey('errorCode'), isFalse);
      expect(okJson.containsKey('errorMessage'), isFalse);

      final MobileBridgeResponse restoredOk =
          MobileBridgeResponse.fromJson(okJson);
      expect(restoredOk.requestId, equals('req-10'));
      expect(restoredOk.ok, isTrue);
      expect(restoredOk.data, equals(<String, Object?>{'status': 'ready'}));

      final MobileBridgeResponse errRes = MobileBridgeResponse.failure(
        'req-11',
        'origin_denied',
        'Caller origin is not in allowlist.',
      );
      final Map<String, Object?> errJson = errRes.toJson();
      expect(
        errJson,
        equals(<String, Object?>{
          'protocol': 'fyra.mobile.v1',
          'requestId': 'req-11',
          'ok': false,
          'errorCode': 'origin_denied',
          'errorMessage': 'Caller origin is not in allowlist.',
        }),
      );
      expect(errJson.containsKey('data'), isFalse);

      final MobileBridgeResponse restoredErr = MobileBridgeResponse.fromJson(
        <String, Object?>{
          'protocol': 'fyra.mobile.v1',
          'request_id': 'req-11',
          'ok': false,
          'error_code': 'origin_denied',
          'error_message': 'Caller origin is not in allowlist.',
        },
      );
      expect(restoredErr, equals(errRes));
      expect(restoredErr.hashCode, equals(errRes.hashCode));
    });
  });

  group('CrossModuleShareCard', () {
    test('toChatMessagePayload formats FileBox share card for FyraChat', () {
      const CrossModuleShareCard card = CrossModuleShareCard(
        schema: fileBoxShareCardSchema,
        cardId: 'card-fb-01',
        kind: 'filebox_share',
        title: 'Substation Blueprint Rev.4',
        subtitle: 'Shared from Field Workspace',
        bodyMarkdown: 'Updated **CAD** drawing for Bay 3.',
        tone: 'info',
        fields: <Map<String, String>>[
          <String, String>{'label': 'File', 'value': 'bay3.gva'},
          <String, String>{'label': 'Size', 'value': '12.4 MB'},
        ],
        actions: <Map<String, String>>[
          <String, String>{
            'id': 'open_filebox',
            'label': 'Open in FileBox',
            'url': 'fyrabox://filebox/entry/e-1',
          },
        ],
        meta: <String, Object?>{
          'entryId': 'e-1',
          'workspaceId': 'ws-bay3',
        },
      );

      final Map<String, Object?> payload = card.toChatMessagePayload();
      expect(payload['msg_type'], equals('interactive_card'));

      final Map<String, Object?> content =
          payload['content']! as Map<String, Object?>;
      expect(content['schema'], equals('fyra.filebox.card.v1'));
      expect(content['card_id'], equals('card-fb-01'));
      expect(content['kind'], equals('filebox_share'));
      expect(content['title'], equals('Substation Blueprint Rev.4'));
      expect(content['subtitle'], equals('Shared from Field Workspace'));
      expect(
        content['body_markdown'],
        equals('Updated **CAD** drawing for Bay 3.'),
      );
      expect(content['tone'], equals('info'));
      expect(content['status'], equals('pending'));
      expect(content['source_app'], equals('fyra-filebox'));
      expect(content['fields'], equals(card.fields));
      expect(content['actions'], equals(card.actions));
      expect(content['meta'], equals(card.meta));

      // Round-trip both chat payload (nested `content`) and flat `toJson()`
      final CrossModuleShareCard fromChat =
          CrossModuleShareCard.fromJson(payload);
      final CrossModuleShareCard fromFlat =
          CrossModuleShareCard.fromJson(card.toJson());
      expect(fromChat, equals(card));
      expect(fromFlat, equals(card));
    });

    test('toChatMessagePayload sets source_app for guava_ar_deviation and omits for custom kind',
        () {
      const CrossModuleShareCard arCard = CrossModuleShareCard(
        schema: guavaArDeviationCardSchema,
        cardId: 'card-ar-09',
        kind: 'guava_ar_deviation',
        title: 'Pipe Flange Deviation +4.2mm',
        tone: 'warning',
      );

      final Map<String, Object?> arPayload = arCard.toChatMessagePayload();
      final Map<String, Object?> arContent =
          arPayload['content']! as Map<String, Object?>;
      expect(arContent['schema'], equals('fyra.ar.deviation.v1'));
      expect(arContent['source_app'], equals('guava-ar'));
      expect(arContent['status'], equals('pending'));

      const CrossModuleShareCard customCard = CrossModuleShareCard(
        schema: 'fyra.custom.v1',
        cardId: 'card-custom-1',
        kind: 'custom_notice',
        title: 'Notice',
      );
      final Map<String, Object?> customContent =
          customCard.toChatMessagePayload()['content']! as Map<String, Object?>;
      expect(customContent.containsKey('source_app'), isFalse);
    });
  });
}
