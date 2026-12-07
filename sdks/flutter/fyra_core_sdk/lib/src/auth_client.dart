import 'dart:convert';

import 'package:http/http.dart' as http;

import 'models.dart';
import 'pkce.dart';

/// Canonical ADR-009 / ADR-010 alias for [FyraxbaseClient].
typedef FyraBaseClient = FyraxbaseClient;

/// Pure Dart HTTP client for FyraBase v2 Core authentication, OIDC/PKCE,
/// tenant switching, portal external modules, notifications, embed tickets,
/// and device sessions.
class FyraxbaseClient {
  FyraxbaseClient({
    required this.config,
    http.Client? httpClient,
  })  : _httpClient = httpClient ?? http.Client(),
        _ownsHttpClient = httpClient == null;

  static const List<String> _preferredSessionCookieNames = <String>[
    'fyraxbase_tenant_token',
    'fyraxbase_platform_token',
    'fyraxbase_operator_token',
    'fyraxbase_application_provider_token',
    'fyraxbase_token',
    'fyravms_tenant_token',
    'fyravms_platform_token',
    'fyravms_operator_token',
    'fyravms_token',
  ];

  static final RegExp _setCookieSplitPattern = RegExp(
    r',(?=\s*[!#$%&*+\-.^_`|~0-9A-Za-z]+=)',
  );

  static final RegExp _sensitiveTextPattern = RegExp(
    r'(Bearer\s+[A-Za-z0-9\-._~+/]+=*)|((?:access_token|refresh_token|id_token|code_verifier|client_secret|password|ticket)\s*[:=]\s*[^\s,&;"]+)',
    caseSensitive: false,
  );

  final FyraServerConfig config;
  final http.Client _httpClient;
  final bool _ownsHttpClient;

  /// Builds the OIDC Authorization Code + PKCE S256 authorize URL targeting
  /// `GET /api/v1/oauth2/authorize`.
  Uri buildOidcAuthorizeUrl({
    required PkcePair pkce,
    required String state,
    String? nonce,
    String scope = 'openid profile email fyraxbase.tenant fyraxbase.roles',
  }) {
    final Map<String, String> query = <String, String>{
      'response_type': 'code',
      'client_id': config.clientId,
      'redirect_uri': config.redirectUri,
      'scope': scope,
      'state': state,
      'code_challenge': pkce.codeChallenge,
      'code_challenge_method': pkce.method,
      if (nonce != null && nonce.trim().isNotEmpty) 'nonce': nonce.trim(),
    };
    return _buildUri('/api/v1/oauth2/authorize', query);
  }

  /// Exchanges an OIDC authorization code + PKCE `code_verifier` via
  /// `POST /api/v1/oauth2/token` (`application/x-www-form-urlencoded`) and
  /// fetches user claims from `GET /api/v1/oauth2/userinfo`.
  Future<FyraAuthSession> exchangeOidcCode({
    required String code,
    required String codeVerifier,
    String? redirectUri,
  }) async {
    final Map<String, String> form = <String, String>{
      'grant_type': 'authorization_code',
      'client_id': config.clientId,
      'code': code,
      'code_verifier': codeVerifier,
      'redirect_uri': redirectUri ?? config.redirectUri,
    };
    final _HttpJsonResult tokenRes = await _sendForm(
      '/api/v1/oauth2/token',
      form,
    );
    final Map<String, Object?> data = _requireJsonObject(
      tokenRes.body,
      tokenRes.statusCode,
    );
    final String accessToken = _readString(
      data,
      const <String>['access_token', 'accessToken'],
    );
    if (accessToken.isEmpty) {
      throw FyraApiException(
        statusCode: tokenRes.statusCode,
        code: 'invalid_token_response',
        message: 'OIDC token endpoint did not return an access_token.',
      );
    }
    final String? refreshToken = _readNullableString(
      data,
      const <String>['refresh_token', 'refreshToken'],
    );
    final String? idToken = _readNullableString(
      data,
      const <String>['id_token', 'idToken'],
    );
    final int expiresIn = _readInt(
      data,
      const <String>['expires_in', 'expiresIn'],
      fallback: 3600,
    );
    final FyraUser user = await fetchOidcUserInfo(accessToken);
    return FyraAuthSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      idToken: idToken,
      tokenKind: 'oidc',
      expiresAt: DateTime.now().toUtc().add(Duration(seconds: expiresIn)),
      user: user,
    );
  }

  /// Refreshes an OIDC session using its `refresh_token` via
  /// `POST /api/v1/oauth2/token` (`grant_type=refresh_token`).
  Future<FyraAuthSession> refreshOidcSession({
    required FyraAuthSession current,
  }) async {
    final String? refreshToken = current.refreshToken;
    if (refreshToken == null || refreshToken.trim().isEmpty) {
      throw const FyraApiException(
        statusCode: 400,
        code: 'missing_refresh_token',
        message: 'Cannot refresh OIDC session without a refresh token.',
      );
    }
    final Map<String, String> form = <String, String>{
      'grant_type': 'refresh_token',
      'client_id': config.clientId,
      'refresh_token': refreshToken,
    };
    final _HttpJsonResult tokenRes = await _sendForm(
      '/api/v1/oauth2/token',
      form,
    );
    final Map<String, Object?> data = _requireJsonObject(
      tokenRes.body,
      tokenRes.statusCode,
    );
    final String accessToken = _readString(
      data,
      const <String>['access_token', 'accessToken'],
    );
    if (accessToken.isEmpty) {
      throw FyraApiException(
        statusCode: tokenRes.statusCode,
        code: 'invalid_token_response',
        message: 'OIDC refresh response did not contain an access_token.',
      );
    }
    final String? nextRefreshToken = _readNullableString(
      data,
      const <String>['refresh_token', 'refreshToken'],
    );
    final String? nextIdToken = _readNullableString(
      data,
      const <String>['id_token', 'idToken'],
    );
    final int expiresIn = _readInt(
      data,
      const <String>['expires_in', 'expiresIn'],
      fallback: 3600,
    );
    final Map<String, Object?>? userMap = _readMap(data, const <String>['user']);
    final FyraUser updatedUser =
        userMap != null ? FyraUser.fromJson(userMap) : current.user;

    return current.copyWith(
      accessToken: accessToken,
      refreshToken: nextRefreshToken ?? current.refreshToken,
      idToken: nextIdToken ?? current.idToken,
      tokenKind: 'oidc',
      expiresAt: DateTime.now().toUtc().add(Duration(seconds: expiresIn)),
      user: updatedUser,
    );
  }

  /// Fetches OIDC UserInfo claims from `GET /api/v1/oauth2/userinfo`.
  Future<FyraUser> fetchOidcUserInfo(String accessToken) async {
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/oauth2/userinfo',
      accessToken: accessToken,
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    return FyraUser.fromJson(data);
  }

  /// Exchanges a native desktop/mobile PKCE authorization code via
  /// `POST /api/v1/auth/desktop/token`.
  Future<FyraAuthSession> exchangeDevicePkceCode({
    required String code,
    required String codeVerifier,
    String? clientId,
    String? redirectUri,
  }) async {
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/auth/desktop/token',
      body: <String, Object?>{
        'clientId': clientId ?? config.clientId,
        'code': code,
        'codeVerifier': codeVerifier,
        'redirectUri': redirectUri ?? config.redirectUri,
      },
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    final String accessToken = _readString(
      data,
      const <String>['accessToken', 'access_token', 'token'],
    );
    if (accessToken.isEmpty) {
      throw FyraApiException(
        statusCode: res.statusCode,
        code: 'invalid_token_response',
        message: 'Desktop PKCE exchange did not return an accessToken.',
      );
    }
    final Map<String, Object?> sessionMap =
        _readMap(data, const <String>['session']) ?? const <String, Object?>{};
    final Map<String, Object?> userMap =
        _readMap(data, const <String>['user']) ?? sessionMap;

    final String? sessionId = _readNullableString(
      sessionMap,
      const <String>['sessionId', 'session_id', 'id'],
    );
    final DateTime expiresAt = _readDateTime(
      sessionMap,
      const <String>['expiresAt', 'expires_at'],
      fallback: _readDateTime(
        data,
        const <String>['expiresAt', 'expires_at'],
        fallback: DateTime.now().toUtc().add(const Duration(hours: 24)),
      ),
    );
    return FyraAuthSession(
      accessToken: accessToken,
      sessionId: sessionId,
      tokenKind: 'device_pkce',
      expiresAt: expiresAt,
      user: FyraUser.fromJson(userMap),
    );
  }

  /// Fetches the current authenticated principal from `GET /api/v1/auth/me`.
  Future<FyraUser> fetchMe(String accessToken) async {
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/auth/me',
      accessToken: accessToken,
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    final Map<String, Object?> userMap =
        _readMap(data, const <String>['user']) ?? data;
    return FyraUser.fromJson(userMap);
  }

  /// Requests an SMS login OTP via `POST /api/v1/auth/sms/send`.
  Future<void> sendSmsLoginCode(String phone) async {
    await _sendJson(
      'POST',
      '/api/v1/auth/sms/send',
      body: <String, Object?>{'phone': phone.trim()},
    );
  }

  /// Authenticates with username/email/phone + password via
  /// `POST /api/v1/auth/login`.
  ///
  /// Supports both JSON `accessToken`/`token` responses and cookie-only
  /// `Set-Cookie` FyraBase session responses (e.g. `fyraxbase_tenant_token`).
  Future<FyraAuthSession> loginWithPassword({
    required String identifier,
    required String password,
  }) async {
    final String trimmed = identifier.trim();
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/auth/login',
      body: <String, Object?>{
        'username': trimmed,
        'identifier': trimmed,
        'password': password,
      },
    );
    return _parseSessionLoginResponse(res);
  }

  /// Authenticates with mobile phone number + 6-digit OTP via
  /// `POST /api/v1/auth/sms/login`.
  Future<FyraAuthSession> loginWithSmsCode({
    required String phone,
    required String code,
  }) async {
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/auth/sms/login',
      body: <String, Object?>{
        'phone': phone.trim(),
        'code': code.trim(),
      },
    );
    return _parseSessionLoginResponse(res);
  }

  /// Lists home and cross-tenant guest memberships via `GET /api/v1/auth/tenants`.
  Future<TenantMembershipList> listTenants(String accessToken) async {
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/auth/tenants',
      accessToken: accessToken,
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    return TenantMembershipList.fromJson(data);
  }

  /// Atomically switches active tenant via `POST /api/v1/auth/switch-tenant`,
  /// adopting any rotated session token from JSON or `Set-Cookie`.
  Future<FyraAuthSession> switchTenant({
    required FyraAuthSession current,
    required String targetTenantId,
  }) async {
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/auth/switch-tenant',
      accessToken: current.accessToken,
      body: <String, Object?>{'tenantId': targetTenantId.trim()},
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    final String? jsonToken = _readNullableString(
      data,
      const <String>['accessToken', 'access_token', 'token'],
    );
    final _ExtractedCookie? cookie =
        _extractSessionCookie(res.headers['set-cookie']);
    final String nextAccessToken =
        jsonToken ?? cookie?.value ?? current.accessToken;

    final Map<String, Object?>? sessionMap =
        _readMap(data, const <String>['session']);
    final Map<String, Object?>? userMap =
        _readMap(data, const <String>['user']);
    final String activeTenantId = _readString(
      data,
      const <String>['activeTenantId', 'active_tenant_id'],
      fallback: targetTenantId.trim(),
    );

    final FyraUser nextUser = userMap != null
        ? FyraUser.fromJson(userMap)
        : current.user.copyWith(tenantId: activeTenantId);

    final DateTime nextExpiresAt = sessionMap != null
        ? _readDateTime(
            sessionMap,
            const <String>['expiresAt', 'expires_at'],
            fallback: current.expiresAt,
          )
        : _readDateTime(
            data,
            const <String>['expiresAt', 'expires_at'],
            fallback: current.expiresAt,
          );

    final bool tenantChanged = nextUser.tenantId != current.user.tenantId;
    return current.copyWith(
      accessToken: nextAccessToken,
      expiresAt: nextExpiresAt,
      user: nextUser,
      clearActiveWorkspaceId: tenantChanged,
    );
  }

  /// Lists RBAC-filtered external modules via `GET /api/v1/portal/external-modules`.
  ///
  /// Handles both nested `PortalExternalApp` items (containing a `modules` array,
  /// as returned by FyraBase v2 Core) and pre-flattened `PortalExternalModule` items.
  Future<List<PortalExternalModule>> listExternalModules(
    String accessToken,
  ) async {
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/portal/external-modules',
      accessToken: accessToken,
    );
    final List<Map<String, Object?>> rawItems = _extractObjectList(res.body);
    final List<PortalExternalModule> modules = <PortalExternalModule>[];
    for (final Map<String, Object?> item in rawItems) {
      final Object? nested = item['modules'];
      if (nested is List<Object?>) {
        final String clientId = _readString(
          item,
          const <String>['clientId', 'client_id'],
        );
        final String clientName = _readString(
          item,
          const <String>['name', 'clientName', 'client_name'],
        );
        final String appDescription = _readString(
          item,
          const <String>['description'],
        );
        final String? appKey = _readNullableString(
          item,
          const <String>['appKey', 'app_key'],
        );
        final String appLaunchUrl = _readString(
          item,
          const <String>['launchUrl', 'launch_url'],
        );
        final String appEmbedMode = _readString(
          item,
          const <String>['embedMode', 'embed_mode'],
          fallback: 'iframe',
        );
        final List<String> appAllowedOrigins = _readStringList(
          item,
          const <String>['allowedOrigins', 'allowed_origins'],
        );

        final List<Map<String, Object?>> childModules = <Map<String, Object?>>[];
        for (final Object? child in nested) {
          if (child is Map<Object?, Object?>) {
            childModules.add(_normalizeMap(child));
          }
        }

        if (childModules.isEmpty) {
          modules.add(
            PortalExternalModule(
              clientId: clientId,
              clientName: clientName,
              appKey: appKey,
              moduleKey: appKey ?? clientId,
              name: clientName,
              description: appDescription,
              path: '/',
              launchUrl: appLaunchUrl,
              embedMode: appEmbedMode,
              allowedOrigins: List<String>.unmodifiable(appAllowedOrigins),
            ),
          );
        } else {
          for (final Map<String, Object?> mod in childModules) {
            final String modPath = _readString(
              mod,
              const <String>['path'],
              fallback: '/',
            );
            final String explicitLaunchUrl = _readString(
              mod,
              const <String>['launchUrl', 'launch_url'],
            );
            final String resolvedLaunchUrl = explicitLaunchUrl.isNotEmpty
                ? explicitLaunchUrl
                : _resolveModuleLaunchUrl(appLaunchUrl, modPath);
            final List<String> modOrigins = _readStringList(
              mod,
              const <String>['allowedOrigins', 'allowed_origins'],
            );
            modules.add(
              PortalExternalModule(
                clientId: _readString(
                  mod,
                  const <String>['clientId', 'client_id'],
                  fallback: clientId,
                ),
                clientName: _readString(
                  mod,
                  const <String>['clientName', 'client_name'],
                  fallback: clientName,
                ),
                appKey: _readNullableString(
                      mod,
                      const <String>['appKey', 'app_key'],
                    ) ??
                    appKey,
                moduleKey: _readString(
                  mod,
                  const <String>['moduleKey', 'module_key'],
                  fallback: appKey ?? clientId,
                ),
                name: _readString(
                  mod,
                  const <String>['name', 'displayName', 'display_name'],
                  fallback: clientName,
                ),
                description: _readString(
                  mod,
                  const <String>['description'],
                  fallback: appDescription,
                ),
                path: modPath,
                launchUrl: resolvedLaunchUrl,
                icon: _readString(mod, const <String>['icon']),
                embedMode: _readString(
                  mod,
                  const <String>['embedMode', 'embed_mode'],
                  fallback: appEmbedMode,
                ),
                requiredPermission: _readNullableString(
                  mod,
                  const <String>['requiredPermission', 'required_permission'],
                ),
                sortOrder: _readInt(
                  mod,
                  const <String>['sortOrder', 'sort_order'],
                ),
                allowedOrigins: List<String>.unmodifiable(
                  modOrigins.isNotEmpty ? modOrigins : appAllowedOrigins,
                ),
              ),
            );
          }
        }
      } else {
        modules.add(PortalExternalModule.fromJson(item));
      }
    }
    return List<PortalExternalModule>.unmodifiable(modules);
  }

  /// Lists inbound portal notifications via `GET /api/v1/portal/notifications`.
  Future<PortalNotificationPage> listNotifications(
    String accessToken, {
    bool unreadOnly = false,
    int limit = 50,
  }) async {
    final Map<String, String> query = <String, String>{
      if (unreadOnly) 'unreadOnly': 'true',
      'limit': limit.toString(),
    };
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/portal/notifications',
      accessToken: accessToken,
      queryParameters: query,
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    return PortalNotificationPage.fromJson(data);
  }

  /// Marks a single notification as read via
  /// `POST /api/v1/portal/notifications/{id}/read`.
  Future<void> markNotificationRead(
    String accessToken,
    String notificationId,
  ) async {
    final String encodedId = Uri.encodeComponent(notificationId);
    await _sendJson(
      'POST',
      '/api/v1/portal/notifications/$encodedId/read',
      accessToken: accessToken,
    );
  }

  /// Marks all visible notifications as read via
  /// `POST /api/v1/portal/notifications/read-all` and returns the updated count.
  Future<int> markAllNotificationsRead(String accessToken) async {
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/portal/notifications/read-all',
      accessToken: accessToken,
    );
    final Object? rawBody = res.body;
    if (rawBody is Map<Object?, Object?>) {
      final Map<String, Object?> data = _normalizeMap(rawBody);
      return _readInt(
        data,
        const <String>['updated', 'updatedCount', 'updated_count', 'count'],
      );
    }
    return 0;
  }

  /// Issues a short-lived single-use SSO embed ticket via
  /// `POST /api/v1/oauth2/embed-tickets`.
  Future<EmbedTicketResponse> issueEmbedTicket({
    required String accessToken,
    required String clientId,
    String? workspaceId,
    String? moduleKey,
  }) async {
    final Map<String, Object?> payload = <String, Object?>{
      'clientId': clientId,
      if (workspaceId != null && workspaceId.trim().isNotEmpty)
        'workspaceId': workspaceId.trim(),
      if (moduleKey != null && moduleKey.trim().isNotEmpty)
        'moduleKey': moduleKey.trim(),
    };
    final _HttpJsonResult res = await _sendJson(
      'POST',
      '/api/v1/oauth2/embed-tickets',
      accessToken: accessToken,
      body: payload,
    );
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    return EmbedTicketResponse.fromJson(data);
  }

  /// Lists active revocable device PKCE sessions via
  /// `GET /api/v1/auth/desktop/sessions`.
  Future<List<DeviceSessionInfo>> listDeviceSessions(String accessToken) async {
    final _HttpJsonResult res = await _sendJson(
      'GET',
      '/api/v1/auth/desktop/sessions',
      accessToken: accessToken,
    );
    final List<Map<String, Object?>> rawItems = _extractObjectList(res.body);
    return List<DeviceSessionInfo>.unmodifiable(
      rawItems.map<DeviceSessionInfo>(DeviceSessionInfo.fromJson),
    );
  }

  /// Revokes a device PKCE session immediately via
  /// `POST /api/v1/auth/desktop/sessions/{sessionId}:revoke`.
  Future<void> revokeDeviceSession(
    String accessToken,
    String sessionId,
  ) async {
    final String encodedId = Uri.encodeComponent(sessionId);
    await _sendJson(
      'POST',
      '/api/v1/auth/desktop/sessions/$encodedId:revoke',
      accessToken: accessToken,
    );
  }

  /// Revokes an OIDC refresh/access token per RFC 7009 via
  /// `POST /api/v1/oauth2/revoke` (`application/x-www-form-urlencoded`).
  Future<void> revokeOidcToken(String token) async {
    await _sendForm(
      '/api/v1/oauth2/revoke',
      <String, String>{
        'client_id': config.clientId,
        'token': token,
      },
    );
  }

  /// Releases the underlying HTTP client if owned by this instance.
  void close() {
    if (_ownsHttpClient) {
      _httpClient.close();
    }
  }

  FyraAuthSession _parseSessionLoginResponse(_HttpJsonResult res) {
    final Map<String, Object?> data = _requireJsonObject(
      res.body,
      res.statusCode,
    );
    final String? jsonToken = _readNullableString(
      data,
      const <String>['accessToken', 'access_token', 'token'],
    );
    final _ExtractedCookie? cookie =
        _extractSessionCookie(res.headers['set-cookie']);

    final bool fromCookieOnly = jsonToken == null && cookie != null;
    final String accessToken = jsonToken ?? cookie?.value ?? '';
    if (accessToken.isEmpty) {
      throw FyraApiException(
        statusCode: res.statusCode,
        code: 'missing_session_token',
        message:
            'Login succeeded but neither an access token nor a session cookie was returned.',
      );
    }

    final Map<String, Object?>? sessionMap =
        _readMap(data, const <String>['session']);
    final Map<String, Object?> userMap = _readMap(data, const <String>['user']) ??
        _readMap(data, const <String>['actor']) ??
        const <String, Object?>{};

    final String? refreshToken = _readNullableString(
      data,
      const <String>['refreshToken', 'refresh_token'],
    );
    final String? idToken = _readNullableString(
      data,
      const <String>['idToken', 'id_token'],
    );
    final String? sessionId = (sessionMap != null
            ? _readNullableString(
                sessionMap,
                const <String>['sessionId', 'session_id', 'id'],
              )
            : null) ??
        _readNullableString(
          data,
          const <String>['sessionId', 'session_id'],
        ) ??
        (fromCookieOnly ? 'cookie:${cookie.name}' : null);

    final DateTime expiresAt = (sessionMap != null
            ? _readNullableDateTime(
                sessionMap,
                const <String>['expiresAt', 'expires_at'],
              )
            : null) ??
        _readNullableDateTime(
          data,
          const <String>['expiresAt', 'expires_at'],
        ) ??
        DateTime.now().toUtc().add(const Duration(hours: 12));

    final String? explicitKind = _readNullableString(
      data,
      const <String>['tokenKind', 'token_kind'],
    );
    final String tokenKind =
        explicitKind ?? (fromCookieOnly ? 'cookie_session' : 'oidc');

    return FyraAuthSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      idToken: idToken,
      sessionId: sessionId,
      tokenKind: tokenKind,
      expiresAt: expiresAt,
      user: FyraUser.fromJson(userMap),
    );
  }

  Uri _buildUri(String path, [Map<String, String>? queryParameters]) {
    final String trimmedBase = config.baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final String normalizedPath = path.startsWith('/') ? path : '/$path';
    final Uri parsed = Uri.parse('$trimmedBase$normalizedPath');
    if (queryParameters == null || queryParameters.isEmpty) {
      return parsed;
    }
    return parsed.replace(queryParameters: queryParameters);
  }

  Future<_HttpJsonResult> _sendJson(
    String method,
    String path, {
    String? accessToken,
    Map<String, String>? queryParameters,
    Map<String, Object?>? body,
  }) async {
    final Uri uri = _buildUri(path, queryParameters);
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
      if (accessToken != null && accessToken.trim().isNotEmpty)
        'Authorization': 'Bearer ${accessToken.trim()}',
      if (body != null) 'Content-Type': 'application/json',
    };
    final http.Request request = http.Request(method, uri);
    request.headers.addAll(headers);
    if (body != null) {
      request.body = jsonEncode(body);
    }
    return _executeRequest(request);
  }

  Future<_HttpJsonResult> _sendForm(
    String path,
    Map<String, String> fields,
  ) async {
    final Uri uri = _buildUri(path);
    final http.Request request = http.Request('POST', uri);
    request.headers.addAll(const <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    });
    request.body = _encodeFormBody(fields);
    return _executeRequest(request);
  }

  Future<_HttpJsonResult> _executeRequest(http.Request request) async {
    final http.Response response;
    try {
      final http.StreamedResponse streamed = await _httpClient.send(request);
      response = await http.Response.fromStream(streamed);
    } on http.ClientException catch (error) {
      throw FyraApiException(
        statusCode: 0,
        code: 'network_error',
        message: _sanitizeErrorMessage(error.message),
      );
    } catch (error) {
      throw FyraApiException(
        statusCode: 0,
        code: 'network_error',
        message: _sanitizeErrorMessage(error.toString()),
      );
    }

    final Object? decodedBody = _tryDecodeJson(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw _buildApiException(response.statusCode, decodedBody);
    }
    return _HttpJsonResult(
      statusCode: response.statusCode,
      headers: response.headers,
      body: decodedBody,
    );
  }

  FyraApiException _buildApiException(int statusCode, Object? decodedBody) {
    String code = 'http_$statusCode';
    String message = 'Request failed with HTTP $statusCode';

    if (decodedBody is Map<Object?, Object?>) {
      final Map<String, Object?> map = _normalizeMap(decodedBody);
      final Object? rawError = map['error'];
      if (rawError is Map<Object?, Object?>) {
        final Map<String, Object?> nested = _normalizeMap(rawError);
        final String nestedCode = _readString(nested, const <String>['code']);
        final String nestedMsg = _readString(
          nested,
          const <String>['message', 'description'],
        );
        if (nestedCode.isNotEmpty) {
          code = nestedCode;
        }
        if (nestedMsg.isNotEmpty) {
          message = nestedMsg;
        }
      } else {
        final String parsedCode = _readString(
          map,
          const <String>['code', 'error'],
        );
        final String parsedMsg = _readString(
          map,
          const <String>['message', 'error_description', 'errorDescription', 'detail'],
        );
        if (parsedCode.isNotEmpty) {
          code = parsedCode;
        }
        if (parsedMsg.isNotEmpty) {
          message = parsedMsg;
        } else if (parsedCode.isNotEmpty) {
          message = parsedCode;
        }
      }
    }

    return FyraApiException(
      statusCode: statusCode,
      code: _sanitizeErrorMessage(code),
      message: _sanitizeErrorMessage(message),
    );
  }

  static Object? _tryDecodeJson(String raw) {
    final String trimmed = raw.trim();
    if (trimmed.isEmpty) {
      return null;
    }
    try {
      return jsonDecode(trimmed);
    } on FormatException {
      return null;
    }
  }

  static Map<String, Object?> _requireJsonObject(Object? body, int statusCode) {
    if (body is Map<Object?, Object?>) {
      return _normalizeMap(body);
    }
    throw FyraApiException(
      statusCode: statusCode,
      code: 'invalid_response',
      message: 'Expected a JSON object response from server.',
    );
  }

  static List<Map<String, Object?>> _extractObjectList(Object? body) {
    final List<Object?> source;
    if (body is List<Object?>) {
      source = body;
    } else if (body is Map<Object?, Object?>) {
      final Map<String, Object?> map = _normalizeMap(body);
      final Object? items = map['items'] ?? map['sessions'] ?? map['modules'];
      source = items is List<Object?> ? items : const <Object?>[];
    } else {
      return const <Map<String, Object?>>[];
    }

    final List<Map<String, Object?>> out = <Map<String, Object?>>[];
    for (final Object? entry in source) {
      if (entry is Map<Object?, Object?>) {
        out.add(_normalizeMap(entry));
      }
    }
    return out;
  }

  static _ExtractedCookie? _extractSessionCookie(String? setCookieHeader) {
    if (setCookieHeader == null || setCookieHeader.trim().isEmpty) {
      return null;
    }
    final List<String> segments = setCookieHeader.split(_setCookieSplitPattern);
    final List<_ExtractedCookie> activeCookies = <_ExtractedCookie>[];

    for (final String segment in segments) {
      final List<String> parts = segment.split(';');
      if (parts.isEmpty) {
        continue;
      }
      final String nameValue = parts.first.trim();
      final int eqIdx = nameValue.indexOf('=');
      if (eqIdx <= 0) {
        continue;
      }
      final String name = nameValue.substring(0, eqIdx).trim();
      final String value = nameValue.substring(eqIdx + 1).trim();
      if (name.isEmpty || value.isEmpty) {
        continue;
      }
      bool expired = false;
      for (int i = 1; i < parts.length; i++) {
        final String attr = parts[i].trim();
        final int attrEq = attr.indexOf('=');
        if (attrEq <= 0) {
          continue;
        }
        final String attrName = attr.substring(0, attrEq).trim().toLowerCase();
        final String attrVal = attr.substring(attrEq + 1).trim();
        if (attrName == 'max-age') {
          final int? maxAge = int.tryParse(attrVal);
          if (maxAge != null && maxAge <= 0) {
            expired = true;
            break;
          }
        }
      }
      if (!expired) {
        activeCookies.add(_ExtractedCookie(name: name, value: value));
      }
    }

    for (final String preferred in _preferredSessionCookieNames) {
      for (final _ExtractedCookie cookie in activeCookies) {
        if (cookie.name == preferred) {
          return cookie;
        }
      }
    }
    return activeCookies.isNotEmpty ? activeCookies.first : null;
  }

  static String _resolveModuleLaunchUrl(String parentLaunchUrl, String path) {
    final String trimmedPath = path.trim();
    if (trimmedPath.startsWith('http://') || trimmedPath.startsWith('https://')) {
      return trimmedPath;
    }
    final String trimmedBase = parentLaunchUrl.trim();
    if (trimmedBase.isEmpty) {
      return trimmedPath;
    }
    if (trimmedPath.isEmpty || trimmedPath == '/') {
      return trimmedBase;
    }
    final Uri? parsedBase = Uri.tryParse(trimmedBase);
    if (parsedBase == null || !parsedBase.hasScheme) {
      final String cleanBase = trimmedBase.replaceAll(RegExp(r'/+$'), '');
      final String cleanPath =
          trimmedPath.startsWith('/') ? trimmedPath : '/$trimmedPath';
      return '$cleanBase$cleanPath';
    }
    return parsedBase.resolve(trimmedPath).toString();
  }

  static String _encodeFormBody(Map<String, String> fields) {
    return fields.entries
        .map<String>(
          (MapEntry<String, String> entry) =>
              '${Uri.encodeQueryComponent(entry.key)}=${Uri.encodeQueryComponent(entry.value)}',
        )
        .join('&');
  }

  static String _sanitizeErrorMessage(String raw) {
    return raw.replaceAll(_sensitiveTextPattern, '[REDACTED]');
  }

  static Map<String, Object?> _normalizeMap(Map<Object?, Object?> raw) {
    final Map<String, Object?> out = <String, Object?>{};
    for (final MapEntry<Object?, Object?> entry in raw.entries) {
      final Object? key = entry.key;
      if (key != null) {
        out[key.toString()] = entry.value;
      }
    }
    return out;
  }

  static Map<String, Object?>? _readMap(
    Map<String, Object?> json,
    List<String> keys,
  ) {
    for (final String key in keys) {
      final Object? value = json[key];
      if (value is Map<Object?, Object?>) {
        return _normalizeMap(value);
      }
    }
    return null;
  }

  static String _readString(
    Map<String, Object?> json,
    List<String> keys, {
    String fallback = '',
  }) {
    for (final String key in keys) {
      final Object? value = json[key];
      if (value is String) {
        final String trimmed = value.trim();
        if (trimmed.isNotEmpty) {
          return trimmed;
        }
      } else if (value is num || value is bool) {
        return value.toString();
      }
    }
    return fallback;
  }

  static String? _readNullableString(
    Map<String, Object?> json,
    List<String> keys,
  ) {
    final String value = _readString(json, keys);
    return value.isEmpty ? null : value;
  }

  static int _readInt(
    Map<String, Object?> json,
    List<String> keys, {
    int fallback = 0,
  }) {
    for (final String key in keys) {
      final Object? value = json[key];
      if (value is int) {
        return value;
      }
      if (value is num) {
        return value.toInt();
      }
      if (value is String) {
        final int? parsed = int.tryParse(value.trim());
        if (parsed != null) {
          return parsed;
        }
      }
    }
    return fallback;
  }

  static DateTime _readDateTime(
    Map<String, Object?> json,
    List<String> keys, {
    required DateTime fallback,
  }) {
    return _readNullableDateTime(json, keys) ?? fallback;
  }

  static DateTime? _readNullableDateTime(
    Map<String, Object?> json,
    List<String> keys,
  ) {
    for (final String key in keys) {
      final Object? value = json[key];
      if (value is DateTime) {
        return value.toUtc();
      }
      if (value is String) {
        final DateTime? parsed = DateTime.tryParse(value.trim());
        if (parsed != null) {
          return parsed.toUtc();
        }
      }
      if (value is num) {
        final int asInt = value.toInt();
        if (asInt.abs() > 100000000000) {
          return DateTime.fromMillisecondsSinceEpoch(asInt, isUtc: true);
        }
        return DateTime.fromMillisecondsSinceEpoch(asInt * 1000, isUtc: true);
      }
    }
    return null;
  }

  static List<String> _readStringList(
    Map<String, Object?> json,
    List<String> keys,
  ) {
    for (final String key in keys) {
      final Object? value = json[key];
      if (value is List<Object?>) {
        final List<String> out = <String>[];
        for (final Object? item in value) {
          if (item is String && item.trim().isNotEmpty) {
            out.add(item.trim());
          } else if (item != null && item is! String) {
            out.add(item.toString());
          }
        }
        return out;
      }
    }
    return const <String>[];
  }
}

class _HttpJsonResult {
  const _HttpJsonResult({
    required this.statusCode,
    required this.headers,
    required this.body,
  });

  final int statusCode;
  final Map<String, String> headers;
  final Object? body;
}

class _ExtractedCookie {
  const _ExtractedCookie({
    required this.name,
    required this.value,
  });

  final String name;
  final String value;
}
