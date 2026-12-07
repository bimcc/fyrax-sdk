import 'dart:convert';

import 'package:fyra_core_sdk/fyra_core_sdk.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:test/test.dart';

void main() {
  const FyraServerConfig defaultConfig = FyraServerConfig(
    baseUrl: 'https://auth.fyra.example.com/',
    clientId: 'fyrabox-mobile',
    redirectUri: 'fyrabox://auth/callback',
  );

  FyraAuthSession makeSession({
    String accessToken = 'atk_initial_secret',
    String? refreshToken = 'rtk_initial_secret',
    String? idToken = 'idk_initial_secret',
    String tenantId = 'tenant-alpha',
    String? activeWorkspaceId = 'ws-101',
  }) {
    return FyraAuthSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      idToken: idToken,
      sessionId: 'sess-001',
      tokenKind: 'oidc',
      expiresAt: DateTime.utc(2030, 1, 1),
      user: FyraUser(
        id: 'u-001',
        username: 'alice',
        displayName: 'Alice Lin',
        email: 'alice@fyra.example.com',
        tenantId: tenantId,
        tenantCode: 'alpha',
        scope: 'tenant',
        roles: const <String>['member'],
        permissions: const <String>['portal:read'],
      ),
      activeWorkspaceId: activeWorkspaceId,
    );
  }

  group('FyraxbaseClient OIDC & Auth flows', () {
    test('buildOidcAuthorizeUrl constructs canonical PKCE S256 URL', () {
      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: MockClient(
          (_) async => http.Response('{}', 200),
        ),
      );
      const PkcePair pkce = PkcePair(
        codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      );

      final Uri url = client.buildOidcAuthorizeUrl(
        pkce: pkce,
        state: 'state-xyz',
        nonce: '  nonce-123  ',
      );

      expect(url.scheme, equals('https'));
      expect(url.host, equals('auth.fyra.example.com'));
      expect(url.path, equals('/api/v1/oauth2/authorize'));
      expect(
        url.queryParameters,
        equals(<String, String>{
          'response_type': 'code',
          'client_id': 'fyrabox-mobile',
          'redirect_uri': 'fyrabox://auth/callback',
          'scope': 'openid profile email fyraxbase.tenant fyraxbase.roles',
          'state': 'state-xyz',
          'code_challenge': pkce.codeChallenge,
          'code_challenge_method': 'S256',
          'nonce': 'nonce-123',
        }),
      );

      final Uri withoutNonce = client.buildOidcAuthorizeUrl(
        pkce: pkce,
        state: 'state-only',
        nonce: '   ',
        scope: 'openid profile',
      );
      expect(withoutNonce.queryParameters.containsKey('nonce'), isFalse);
      expect(withoutNonce.queryParameters['scope'], equals('openid profile'));
    });

    test('exchangeOidcCode posts form token request and fetches userinfo',
        () async {
      final List<http.Request> captured = <http.Request>[];
      final MockClient mock = MockClient((http.Request req) async {
        captured.add(req);
        if (req.url.path == '/api/v1/oauth2/token') {
          expect(req.method, equals('POST'));
          expect(
            req.headers['content-type'],
            startsWith('application/x-www-form-urlencoded'),
          );
          final Map<String, String> form = Uri.splitQueryString(req.body);
          expect(form['grant_type'], equals('authorization_code'));
          expect(form['client_id'], equals('fyrabox-mobile'));
          expect(form['code'], equals('auth-code-42'));
          expect(form['code_verifier'], equals('verifier-42'));
          expect(form['redirect_uri'], equals('fyrabox://custom/cb'));
          return http.Response(
            jsonEncode(<String, Object?>{
              'access_token': 'oidc_access_123',
              'refresh_token': 'oidc_refresh_456',
              'id_token': 'oidc_id_789',
              'expires_in': 7200,
            }),
            200,
          );
        }
        if (req.url.path == '/api/v1/oauth2/userinfo') {
          expect(req.method, equals('GET'));
          expect(req.headers['authorization'], equals('Bearer oidc_access_123'));
          return http.Response(
            jsonEncode(<String, Object?>{
              'sub': 'user-42',
              'preferred_username': 'bob',
              'name': 'Bob Zhang',
              'email': 'bob@fyra.example.com',
              'tenant_id': 't-001',
              'tenant_code': 'fyra',
              'scope': 'tenant',
              'roles': <String>['admin'],
              'permissions': <String>['*'],
            }),
            200,
          );
        }
        return http.Response('not found', 404);
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final FyraAuthSession session = await client.exchangeOidcCode(
        code: 'auth-code-42',
        codeVerifier: 'verifier-42',
        redirectUri: 'fyrabox://custom/cb',
      );

      expect(captured.length, equals(2));
      expect(session.accessToken, equals('oidc_access_123'));
      expect(session.refreshToken, equals('oidc_refresh_456'));
      expect(session.idToken, equals('oidc_id_789'));
      expect(session.tokenKind, equals('oidc'));
      expect(session.isExpired, isFalse);
      expect(session.user.id, equals('user-42'));
      expect(session.user.username, equals('bob'));
      expect(session.user.displayName, equals('Bob Zhang'));
      expect(session.user.tenantId, equals('t-001'));
      expect(session.user.roles, equals(<String>['admin']));
    });

    test('refreshOidcSession rotates tokens and guards missing refresh token',
        () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/oauth2/token'));
        final Map<String, String> form = Uri.splitQueryString(req.body);
        expect(form['grant_type'], equals('refresh_token'));
        expect(form['client_id'], equals('fyrabox-mobile'));
        expect(form['refresh_token'], equals('rtk_initial_secret'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'access_token': 'atk_rotated_999',
            'refresh_token': 'rtk_rotated_999',
            'expires_in': 1800,
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );
      final FyraAuthSession current = makeSession();

      final FyraAuthSession refreshed = await client.refreshOidcSession(
        current: current,
      );

      expect(refreshed.accessToken, equals('atk_rotated_999'));
      expect(refreshed.refreshToken, equals('rtk_rotated_999'));
      expect(refreshed.idToken, equals(current.idToken));
      expect(refreshed.user, equals(current.user));
      expect(refreshed.tokenKind, equals('oidc'));

      final FyraAuthSession withoutRefresh = current.copyWith(
        clearRefreshToken: true,
      );
      await expectLater(
        () => client.refreshOidcSession(current: withoutRefresh),
        throwsA(
          isA<FyraApiException>()
              .having((FyraApiException e) => e.statusCode, 'statusCode', 400)
              .having(
                (FyraApiException e) => e.code,
                'code',
                'missing_refresh_token',
              ),
        ),
      );
    });

    test('exchangeDevicePkceCode exchanges native PKCE code for device session',
        () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/auth/desktop/token'));
        final Map<String, Object?> body =
            jsonDecode(req.body) as Map<String, Object?>;
        expect(body['clientId'], equals('fyrabox-mobile-ios'));
        expect(body['code'], equals('dev-code-77'));
        expect(body['codeVerifier'], equals('dev-verifier-77'));
        expect(body['redirectUri'], equals('fyrabox://auth/callback'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'accessToken': 'dev_atk_77',
            'session': <String, Object?>{
              'sessionId': 'dev-sess-77',
              'expiresAt': '2030-05-01T12:00:00Z',
            },
            'user': <String, Object?>{
              'id': 'u-77',
              'username': 'charlie',
              'displayName': 'Charlie Wu',
              'tenantId': 't-77',
              'scope': 'operator',
            },
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final FyraAuthSession session = await client.exchangeDevicePkceCode(
        code: 'dev-code-77',
        codeVerifier: 'dev-verifier-77',
        clientId: 'fyrabox-mobile-ios',
      );

      expect(session.accessToken, equals('dev_atk_77'));
      expect(session.sessionId, equals('dev-sess-77'));
      expect(session.tokenKind, equals('device_pkce'));
      expect(session.expiresAt, equals(DateTime.utc(2030, 5, 1, 12)));
      expect(session.user.id, equals('u-77'));
      expect(session.user.scope, equals('operator'));
    });

    test('fetchMe retrieves authenticated user with Bearer token', () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('GET'));
        expect(req.url.path, equals('/api/v1/auth/me'));
        expect(req.headers['authorization'], equals('Bearer me-token-1'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'user': <String, Object?>{
              'id': 'u-me',
              'username': 'diana',
              'displayName': 'Diana Chen',
              'phone': '+8613800138000',
              'tenantId': 't-me',
              'tenantCode': 'me-corp',
              'scope': 'platform',
              'roles': <String>['platform_admin'],
              'permissions': <String>['tenants:manage'],
            },
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final FyraUser user = await client.fetchMe('me-token-1');
      expect(user.id, equals('u-me'));
      expect(user.username, equals('diana'));
      expect(user.displayName, equals('Diana Chen'));
      expect(user.phone, equals('+8613800138000'));
      expect(user.scope, equals('platform'));
      expect(user.permissions, equals(<String>['tenants:manage']));
    });

    test('sendSmsLoginCode posts trimmed phone number', () async {
      Map<String, Object?>? sentBody;
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/auth/sms/send'));
        sentBody = jsonDecode(req.body) as Map<String, Object?>;
        return http.Response(jsonEncode(<String, Object?>{'ok': true}), 200);
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      await client.sendSmsLoginCode('  +8613800138000  ');
      expect(sentBody, equals(<String, Object?>{'phone': '+8613800138000'}));
    });

    test('loginWithPassword supports JSON token and Set-Cookie session modes',
        () async {
      int callCount = 0;
      final MockClient mock = MockClient((http.Request req) async {
        callCount++;
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/auth/login'));
        final Map<String, Object?> body =
            jsonDecode(req.body) as Map<String, Object?>;
        expect(body['username'], equals('alice@fyra.example.com'));
        expect(body['identifier'], equals('alice@fyra.example.com'));
        expect(body['password'], equals('s3cr3t-pass'));

        if (callCount == 1) {
          return http.Response(
            jsonEncode(<String, Object?>{
              'accessToken': 'pwd_atk_1',
              'refreshToken': 'pwd_rtk_1',
              'expiresAt': '2030-06-01T00:00:00Z',
              'user': <String, Object?>{
                'id': 'u-1',
                'username': 'alice',
                'displayName': 'Alice',
                'tenantId': 't-1',
              },
            }),
            200,
          );
        }

        return http.Response(
          jsonEncode(<String, Object?>{
            'user': <String, Object?>{
              'id': 'u-2',
              'username': 'alice-cookie',
              'displayName': 'Alice Cookie',
              'tenantId': 't-2',
            },
          }),
          200,
          headers: <String, String>{
            'set-cookie':
                'fyraxbase_platform_token=expired; Max-Age=0; Path=/, '
                'fyraxbase_tenant_token=cookie_jwt_abc; HttpOnly; Path=/',
          },
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final FyraAuthSession jsonSession = await client.loginWithPassword(
        identifier: '  alice@fyra.example.com  ',
        password: 's3cr3t-pass',
      );
      expect(jsonSession.accessToken, equals('pwd_atk_1'));
      expect(jsonSession.refreshToken, equals('pwd_rtk_1'));
      expect(jsonSession.tokenKind, equals('oidc'));
      expect(jsonSession.user.id, equals('u-1'));

      final FyraAuthSession cookieSession = await client.loginWithPassword(
        identifier: 'alice@fyra.example.com',
        password: 's3cr3t-pass',
      );
      expect(cookieSession.accessToken, equals('cookie_jwt_abc'));
      expect(cookieSession.tokenKind, equals('cookie_session'));
      expect(cookieSession.sessionId, equals('cookie:fyraxbase_tenant_token'));
      expect(cookieSession.user.id, equals('u-2'));
    });

    test('loginWithSmsCode posts trimmed phone and OTP code', () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/auth/sms/login'));
        final Map<String, Object?> body =
            jsonDecode(req.body) as Map<String, Object?>;
        expect(body['phone'], equals('13800138000'));
        expect(body['code'], equals('123456'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'accessToken': 'sms_atk_123',
            'session': <String, Object?>{
              'id': 'sms-sess-1',
              'expiresAt': '2030-07-01T00:00:00Z',
            },
            'user': <String, Object?>{
              'id': 'u-sms',
              'username': 'mobile_user',
              'displayName': 'Mobile User',
              'tenantId': 't-sms',
            },
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final FyraAuthSession session = await client.loginWithSmsCode(
        phone: ' 13800138000 ',
        code: ' 123456 ',
      );
      expect(session.accessToken, equals('sms_atk_123'));
      expect(session.sessionId, equals('sms-sess-1'));
      expect(session.user.id, equals('u-sms'));
    });
  });

  group('FyraxbaseClient tenants, portal, embed tickets & device sessions', () {
    test('listTenants returns home and guest memberships', () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('GET'));
        expect(req.url.path, equals('/api/v1/auth/tenants'));
        expect(req.headers['authorization'], equals('Bearer t-token'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'activeTenantId': 't-home',
            'homeTenantId': 't-home',
            'items': <Map<String, Object?>>[
              <String, Object?>{
                'tenantId': 't-home',
                'tenantCode': 'home-org',
                'tenantName': 'Home Org',
                'membershipType': 'home',
                'roles': <String>['owner'],
              },
              <String, Object?>{
                'tenant_id': 't-guest',
                'tenant_code': 'guest-org',
                'tenant_name': 'Guest Org',
                'membership_type': 'guest',
                'roles': <String>['viewer'],
              },
            ],
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final TenantMembershipList list = await client.listTenants('t-token');
      expect(list.activeTenantId, equals('t-home'));
      expect(list.homeTenantId, equals('t-home'));
      expect(list.items.length, equals(2));
      expect(list.items[0].tenantCode, equals('home-org'));
      expect(list.items[1].tenantId, equals('t-guest'));
      expect(list.items[1].membershipType, equals('guest'));
    });

    test('switchTenant adopts rotated token and clears activeWorkspaceId',
        () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/auth/switch-tenant'));
        expect(req.headers['authorization'], equals('Bearer atk_initial_secret'));
        final Map<String, Object?> body =
            jsonDecode(req.body) as Map<String, Object?>;
        expect(body['tenantId'], equals('tenant-beta'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'activeTenantId': 'tenant-beta',
            'user': <String, Object?>{
              'id': 'u-001',
              'username': 'alice',
              'displayName': 'Alice Lin',
              'tenantId': 'tenant-beta',
              'tenantCode': 'beta',
              'roles': <String>['guest_editor'],
            },
          }),
          200,
          headers: <String, String>{
            'set-cookie': 'fyraxbase_tenant_token=rotated_beta_token; Path=/',
          },
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );
      final FyraAuthSession current = makeSession(
        tenantId: 'tenant-alpha',
        activeWorkspaceId: 'ws-alpha-1',
      );

      final FyraAuthSession switched = await client.switchTenant(
        current: current,
        targetTenantId: '  tenant-beta  ',
      );

      expect(switched.accessToken, equals('rotated_beta_token'));
      expect(switched.user.tenantId, equals('tenant-beta'));
      expect(switched.user.tenantCode, equals('beta'));
      expect(switched.activeWorkspaceId, isNull);
    });

    test('listExternalModules flattens nested apps and keeps flat modules',
        () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('GET'));
        expect(req.url.path, equals('/api/v1/portal/external-modules'));
        expect(req.headers['authorization'], equals('Bearer mod-token'));
        return http.Response(
          jsonEncode(<String, Object?>{
            'items': <Map<String, Object?>>[
              <String, Object?>{
                'clientId': 'fyra-filebox',
                'name': 'FileBox',
                'appKey': 'filebox',
                'launchUrl': 'https://files.fyra.example.com/app',
                'embedMode': 'iframe',
                'allowedOrigins': <String>['https://files.fyra.example.com'],
                'modules': <Map<String, Object?>>[
                  <String, Object?>{
                    'moduleKey': 'filebox.drive',
                    'name': 'Cloud Drive',
                    'path': '/drive',
                    'sortOrder': 10,
                  },
                  <String, Object?>{
                    'moduleKey': 'filebox.vault',
                    'name': 'Offline Vault',
                    'launchUrl': 'https://files.fyra.example.com/vault',
                    'sortOrder': 20,
                  },
                ],
              },
              <String, Object?>{
                'clientId': 'fyra-chat',
                'clientName': 'FyraChat',
                'moduleKey': 'fyrachat.inbox',
                'name': 'Chat Inbox',
                'launchUrl': 'https://chat.fyra.example.com/',
                'allowedOrigins': <String>['https://chat.fyra.example.com'],
              },
            ],
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final List<PortalExternalModule> modules =
          await client.listExternalModules('mod-token');

      expect(modules.length, equals(3));
      expect(modules[0].clientId, equals('fyra-filebox'));
      expect(modules[0].moduleKey, equals('filebox.drive'));
      expect(modules[0].launchUrl, equals('https://files.fyra.example.com/drive'));
      expect(
        modules[0].allowedOrigins,
        equals(<String>['https://files.fyra.example.com']),
      );
      expect(modules[1].moduleKey, equals('filebox.vault'));
      expect(modules[1].launchUrl, equals('https://files.fyra.example.com/vault'));
      expect(modules[2].clientId, equals('fyra-chat'));
      expect(modules[2].moduleKey, equals('fyrachat.inbox'));
    });

    test('listNotifications, markNotificationRead, and markAllNotificationsRead',
        () async {
      final List<http.Request> requests = <http.Request>[];
      final MockClient mock = MockClient((http.Request req) async {
        requests.add(req);
        if (req.method == 'GET' && req.url.path == '/api/v1/portal/notifications') {
          expect(req.url.queryParameters['unreadOnly'], equals('true'));
          expect(req.url.queryParameters['limit'], equals('20'));
          expect(req.headers['authorization'], equals('Bearer notif-token'));
          return http.Response(
            jsonEncode(<String, Object?>{
              'unreadCount': 1,
              'items': <Map<String, Object?>>[
                <String, Object?>{
                  'id': 'n/100',
                  'title': 'AR Deviation Alert',
                  'summary': 'Valve alignment off by 4mm',
                  'severity': 'urgent',
                  'category': 'inspection',
                  'read': false,
                  'createdAt': '2026-12-01T10:00:00Z',
                },
                <String, Object?>{
                  'id': 'n-101',
                  'title': 'File Shared',
                  'body': 'Blueprint v3 uploaded',
                  'readAt': '2026-12-01T11:00:00Z',
                  'created_at': '2026-12-01T09:00:00Z',
                },
              ],
            }),
            200,
          );
        }
        if (req.method == 'POST' &&
            req.url.path == '/api/v1/portal/notifications/n%2F100/read') {
          return http.Response('', 204);
        }
        if (req.method == 'POST' &&
            req.url.path == '/api/v1/portal/notifications/read-all') {
          return http.Response(
            jsonEncode(<String, Object?>{'updatedCount': 3}),
            200,
          );
        }
        return http.Response('unexpected', 404);
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final PortalNotificationPage page = await client.listNotifications(
        'notif-token',
        unreadOnly: true,
        limit: 20,
      );
      expect(page.unreadCount, equals(1));
      expect(page.items.length, equals(2));
      expect(page.items[0].severity, equals('critical'));
      expect(page.items[0].read, isFalse);
      expect(page.items[1].read, isTrue);
      expect(page.items[1].summary, equals('Blueprint v3 uploaded'));

      await client.markNotificationRead('notif-token', 'n/100');
      final int updated = await client.markAllNotificationsRead('notif-token');
      expect(updated, equals(3));
      expect(requests.length, equals(3));
    });

    test('issueEmbedTicket returns short-lived ticket and redacts toString',
        () async {
      final MockClient mock = MockClient((http.Request req) async {
        expect(req.method, equals('POST'));
        expect(req.url.path, equals('/api/v1/oauth2/embed-tickets'));
        expect(req.headers['authorization'], equals('Bearer embed-atk'));
        final Map<String, Object?> body =
            jsonDecode(req.body) as Map<String, Object?>;
        expect(
          body,
          equals(<String, Object?>{
            'clientId': 'fyra-filebox',
            'workspaceId': 'ws-9',
            'moduleKey': 'filebox.drive',
          }),
        );
        return http.Response(
          jsonEncode(<String, Object?>{
            'ticket': 'one_shot_secret_ticket_xyz',
            'clientId': 'fyra-filebox',
            'moduleKey': 'filebox.drive',
            'launchUrl': 'https://files.fyra.example.com/drive',
            'allowedOrigins': <String>['https://files.fyra.example.com'],
            'expiresAt': '2030-01-01T00:00:30Z',
          }),
          200,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final EmbedTicketResponse ticket = await client.issueEmbedTicket(
        accessToken: 'embed-atk',
        clientId: 'fyra-filebox',
        workspaceId: ' ws-9 ',
        moduleKey: ' filebox.drive ',
      );

      expect(ticket.ticket, equals('one_shot_secret_ticket_xyz'));
      expect(ticket.clientId, equals('fyra-filebox'));
      expect(ticket.moduleKey, equals('filebox.drive'));
      expect(
        ticket.allowedOrigins,
        equals(<String>['https://files.fyra.example.com']),
      );
      expect(
        ticket.toString(),
        isNot(contains('one_shot_secret_ticket_xyz')),
      );
    });

    test('listDeviceSessions, revokeDeviceSession, and revokeOidcToken',
        () async {
      final List<http.Request> requests = <http.Request>[];
      final MockClient mock = MockClient((http.Request req) async {
        requests.add(req);
        if (req.method == 'GET' &&
            req.url.path == '/api/v1/auth/desktop/sessions') {
          expect(req.headers['authorization'], equals('Bearer dev-atk'));
          return http.Response(
            jsonEncode(<String, Object?>{
              'sessions': <Map<String, Object?>>[
                <String, Object?>{
                  'sessionId': 'sess/alpha',
                  'clientId': 'fyrabox-mobile',
                  'deviceName': 'Pixel 9 Pro',
                  'createdAt': '2026-11-01T08:00:00Z',
                  'expiresAt': '2026-12-01T08:00:00Z',
                },
              ],
            }),
            200,
          );
        }
        if (req.method == 'POST' &&
            req.url.path == '/api/v1/auth/desktop/sessions/sess%2Falpha:revoke') {
          expect(req.headers['authorization'], equals('Bearer dev-atk'));
          return http.Response('', 204);
        }
        if (req.method == 'POST' && req.url.path == '/api/v1/oauth2/revoke') {
          expect(
            req.headers['content-type'],
            startsWith('application/x-www-form-urlencoded'),
          );
          final Map<String, String> form = Uri.splitQueryString(req.body);
          expect(form['client_id'], equals('fyrabox-mobile'));
          expect(form['token'], equals('refresh_tok_to_revoke'));
          return http.Response('', 200);
        }
        return http.Response('unexpected', 404);
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      final List<DeviceSessionInfo> sessions =
          await client.listDeviceSessions('dev-atk');
      expect(sessions.length, equals(1));
      expect(sessions.first.sessionId, equals('sess/alpha'));
      expect(sessions.first.deviceName, equals('Pixel 9 Pro'));
      expect(sessions.first.createdAt, equals(DateTime.utc(2026, 11, 1, 8)));

      await client.revokeDeviceSession('dev-atk', 'sess/alpha');
      await client.revokeOidcToken('refresh_tok_to_revoke');
      expect(requests.length, equals(3));
    });
  });

  group('FyraxbaseClient error handling and token redaction', () {
    test('parses nested and OAuth2 non-2xx errors without leaking secrets',
        () async {
      const String secretBearer = 'eyJhbGciOiJSUzI1NiJ9.SUPER_SECRET_JWT.SIG';
      const String secretRefresh = 'rtk_ultra_sensitive_999';
      const String secretTicket = 'tkt_secret_777';

      int scenario = 0;
      final MockClient mock = MockClient((http.Request req) async {
        scenario++;
        if (scenario == 1) {
          return http.Response(
            jsonEncode(<String, Object?>{
              'error': <String, Object?>{
                'code': 'token_expired',
                'message':
                    'Rejected Bearer $secretBearer for access_token=$secretRefresh and ticket:$secretTicket',
              },
            }),
            401,
          );
        }
        if (scenario == 2) {
          return http.Response(
            jsonEncode(<String, Object?>{
              'error': 'invalid_grant',
              'error_description':
                  'Invalid code_verifier=secret_verifier_value for refresh_token=$secretRefresh',
            }),
            400,
          );
        }
        return http.Response('<html>Bad Gateway</html>', 502);
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      try {
        await client.fetchMe(secretBearer);
        fail('Expected FyraApiException for 401');
      } on FyraApiException catch (error) {
        expect(error.statusCode, equals(401));
        expect(error.code, equals('token_expired'));
        expect(error.message, contains('[REDACTED]'));
        expect(error.message, isNot(contains(secretBearer)));
        expect(error.message, isNot(contains(secretRefresh)));
        expect(error.message, isNot(contains(secretTicket)));
        expect(error.toString(), isNot(contains(secretBearer)));
      }

      try {
        await client.exchangeOidcCode(
          code: 'bad-code',
          codeVerifier: 'secret_verifier_value',
        );
        fail('Expected FyraApiException for 400');
      } on FyraApiException catch (error) {
        expect(error.statusCode, equals(400));
        expect(error.code, equals('invalid_grant'));
        expect(error.message, contains('[REDACTED]'));
        expect(error.message, isNot(contains('secret_verifier_value')));
        expect(error.message, isNot(contains(secretRefresh)));
      }

      try {
        await client.listTenants(secretBearer);
        fail('Expected FyraApiException for 502');
      } on FyraApiException catch (error) {
        expect(error.statusCode, equals(502));
        expect(error.code, equals('http_502'));
        expect(error.message, isNot(contains(secretBearer)));
      }
    });

    test('wraps transport errors into FyraApiException and redacts tokens',
        () async {
      const String secretToken = 'super_secret_bearer_token_abc';
      final MockClient mock = MockClient((http.Request req) async {
        throw http.ClientException(
          'Socket closed while sending Bearer $secretToken',
          req.url,
        );
      });

      final FyraxbaseClient client = FyraxbaseClient(
        config: defaultConfig,
        httpClient: mock,
      );

      await expectLater(
        () => client.fetchMe(secretToken),
        throwsA(
          isA<FyraApiException>()
              .having((FyraApiException e) => e.statusCode, 'statusCode', 0)
              .having((FyraApiException e) => e.code, 'code', 'network_error')
              .having(
                (FyraApiException e) => e.message,
                'message',
                allOf(
                  contains('[REDACTED]'),
                  isNot(contains(secretToken)),
                ),
              ),
        ),
      );

      final FyraAuthSession session = makeSession(
        accessToken: 'atk_never_print',
        refreshToken: 'rtk_never_print',
        idToken: 'idk_never_print',
      );
      final String sessionStr = session.toString();
      expect(sessionStr, isNot(contains('atk_never_print')));
      expect(sessionStr, isNot(contains('rtk_never_print')));
      expect(sessionStr, isNot(contains('idk_never_print')));
    });
  });
}
