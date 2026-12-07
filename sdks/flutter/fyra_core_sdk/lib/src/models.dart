import 'package:meta/meta.dart';

/// Server endpoint configuration for FyraX-Mobile connecting to FyraBase v2,
/// FileBox, and FyraChat services.
@immutable
class FyraServerConfig {
  const FyraServerConfig({
    required this.baseUrl,
    this.clientId = 'fyrabox-mobile',
    this.redirectUri = 'fyrax://auth/callback',
    this.fileBoxApiBaseUrl = '',
    this.fileBoxOrigin = '',
    this.fyraChatBaseUrl = '',
    this.fyraChatWsUrl,
    this.harnessServerUrl = '',
  });

  factory FyraServerConfig.fromJson(Map<String, Object?> json) {
    return FyraServerConfig(
      baseUrl: _readString(json, const <String>['baseUrl', 'base_url']),
      clientId: _readString(
        json,
        const <String>['clientId', 'client_id'],
        fallback: 'fyrabox-mobile',
      ),
      redirectUri: _readString(
        json,
        const <String>['redirectUri', 'redirect_uri'],
        fallback: 'fyrax://auth/callback',
      ),
      fileBoxApiBaseUrl: _readString(
        json,
        const <String>[
          'fileBoxApiBaseUrl',
          'file_box_api_base_url',
          'fileboxApiBaseUrl',
          'filebox_api_base_url',
        ],
      ),
      fileBoxOrigin: _readString(
        json,
        const <String>[
          'fileBoxOrigin',
          'file_box_origin',
          'fileboxOrigin',
          'filebox_origin',
        ],
      ),
      fyraChatBaseUrl: _readString(
        json,
        const <String>[
          'fyraChatBaseUrl',
          'fyra_chat_base_url',
          'fyrachatBaseUrl',
          'fyrachat_base_url',
        ],
      ),
      fyraChatWsUrl: _readNullableString(
        json,
        const <String>[
          'fyraChatWsUrl',
          'fyra_chat_ws_url',
          'fyrachatWsUrl',
          'fyrachat_ws_url',
        ],
      ),
      harnessServerUrl: _readString(
        json,
        const <String>[
          'harnessServerUrl',
          'harness_server_url',
          'fyraHarnessUrl',
          'fyra_harness_url',
        ],
      ),
    );
  }

  final String baseUrl;
  final String clientId;
  final String redirectUri;
  final String fileBoxApiBaseUrl;
  final String fileBoxOrigin;
  final String fyraChatBaseUrl;
  final String? fyraChatWsUrl;
  final String harnessServerUrl;

  FyraServerConfig copyWith({
    String? baseUrl,
    String? clientId,
    String? redirectUri,
    String? fileBoxApiBaseUrl,
    String? fileBoxOrigin,
    String? fyraChatBaseUrl,
    String? fyraChatWsUrl,
    bool clearFyraChatWsUrl = false,
    String? harnessServerUrl,
  }) {
    return FyraServerConfig(
      baseUrl: baseUrl ?? this.baseUrl,
      clientId: clientId ?? this.clientId,
      redirectUri: redirectUri ?? this.redirectUri,
      fileBoxApiBaseUrl: fileBoxApiBaseUrl ?? this.fileBoxApiBaseUrl,
      fileBoxOrigin: fileBoxOrigin ?? this.fileBoxOrigin,
      fyraChatBaseUrl: fyraChatBaseUrl ?? this.fyraChatBaseUrl,
      fyraChatWsUrl:
          clearFyraChatWsUrl ? null : (fyraChatWsUrl ?? this.fyraChatWsUrl),
      harnessServerUrl: harnessServerUrl ?? this.harnessServerUrl,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'baseUrl': baseUrl,
      'clientId': clientId,
      'redirectUri': redirectUri,
      'fileBoxApiBaseUrl': fileBoxApiBaseUrl,
      'fileBoxOrigin': fileBoxOrigin,
      'fyraChatBaseUrl': fyraChatBaseUrl,
      if (fyraChatWsUrl != null) 'fyraChatWsUrl': fyraChatWsUrl,
      if (harnessServerUrl.isNotEmpty) 'harnessServerUrl': harnessServerUrl,
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is FyraServerConfig &&
            other.baseUrl == baseUrl &&
            other.clientId == clientId &&
            other.redirectUri == redirectUri &&
            other.fileBoxApiBaseUrl == fileBoxApiBaseUrl &&
            other.fileBoxOrigin == fileBoxOrigin &&
            other.fyraChatBaseUrl == fyraChatBaseUrl &&
            other.fyraChatWsUrl == fyraChatWsUrl &&
            other.harnessServerUrl == harnessServerUrl);
  }

  @override
  int get hashCode => Object.hash(
        baseUrl,
        clientId,
        redirectUri,
        fileBoxApiBaseUrl,
        fileBoxOrigin,
        fyraChatBaseUrl,
        fyraChatWsUrl,
        harnessServerUrl,
      );

  @override
  String toString() =>
      'FyraServerConfig(baseUrl: $baseUrl, clientId: $clientId)';
}

/// Authenticated FyraBase user identity and RBAC projection.
@immutable
class FyraUser {
  const FyraUser({
    required this.id,
    required this.username,
    required this.displayName,
    this.email,
    this.phone,
    this.avatarUrl,
    this.tenantId = '',
    this.tenantCode = '',
    this.scope = 'tenant',
    this.roles = const <String>[],
    this.permissions = const <String>[],
  });

  factory FyraUser.fromJson(Map<String, Object?> json) {
    final String id = _readString(
      json,
      const <String>['id', 'sub', 'userId', 'user_id', 'subjectId', 'subject_id'],
    );
    final String username = _readString(
      json,
      const <String>[
        'username',
        'preferred_username',
        'preferredUsername',
        'user_name',
        'userName',
      ],
    );
    final String rawDisplayName = _readString(
      json,
      const <String>['displayName', 'display_name', 'name', 'nickname'],
    );
    final String displayName =
        rawDisplayName.isNotEmpty ? rawDisplayName : username;

    final String rawScope = _readString(
      json,
      const <String>['scope', 'accountScope', 'account_scope'],
    );
    final String scope = _normalizeUserScope(rawScope);

    return FyraUser(
      id: id,
      username: username,
      displayName: displayName,
      email: _readNullableString(json, const <String>['email']),
      phone: _readNullableString(
        json,
        const <String>['phone', 'phone_number', 'phoneNumber'],
      ),
      avatarUrl: _readNullableString(
        json,
        const <String>['avatarUrl', 'avatar_url', 'picture'],
      ),
      tenantId: _readString(json, const <String>['tenantId', 'tenant_id']),
      tenantCode:
          _readString(json, const <String>['tenantCode', 'tenant_code']),
      scope: scope,
      roles: List<String>.unmodifiable(
        _readStringList(json, const <String>['roles']),
      ),
      permissions: List<String>.unmodifiable(
        _readStringList(json, const <String>['permissions']),
      ),
    );
  }

  final String id;
  final String username;
  final String displayName;
  final String? email;
  final String? phone;
  final String? avatarUrl;
  final String tenantId;
  final String tenantCode;
  final String scope;
  final List<String> roles;
  final List<String> permissions;

  FyraUser copyWith({
    String? id,
    String? username,
    String? displayName,
    String? email,
    String? phone,
    String? avatarUrl,
    String? tenantId,
    String? tenantCode,
    String? scope,
    List<String>? roles,
    List<String>? permissions,
    bool clearEmail = false,
    bool clearPhone = false,
    bool clearAvatarUrl = false,
  }) {
    return FyraUser(
      id: id ?? this.id,
      username: username ?? this.username,
      displayName: displayName ?? this.displayName,
      email: clearEmail ? null : (email ?? this.email),
      phone: clearPhone ? null : (phone ?? this.phone),
      avatarUrl: clearAvatarUrl ? null : (avatarUrl ?? this.avatarUrl),
      tenantId: tenantId ?? this.tenantId,
      tenantCode: tenantCode ?? this.tenantCode,
      scope: scope ?? this.scope,
      roles: roles != null ? List<String>.unmodifiable(roles) : this.roles,
      permissions: permissions != null
          ? List<String>.unmodifiable(permissions)
          : this.permissions,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'username': username,
      'displayName': displayName,
      if (email != null) 'email': email,
      if (phone != null) 'phone': phone,
      if (avatarUrl != null) 'avatarUrl': avatarUrl,
      'tenantId': tenantId,
      'tenantCode': tenantCode,
      'scope': scope,
      'roles': List<String>.from(roles),
      'permissions': List<String>.from(permissions),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is FyraUser &&
            other.id == id &&
            other.username == username &&
            other.displayName == displayName &&
            other.email == email &&
            other.phone == phone &&
            other.avatarUrl == avatarUrl &&
            other.tenantId == tenantId &&
            other.tenantCode == tenantCode &&
            other.scope == scope &&
            _listEquals(other.roles, roles) &&
            _listEquals(other.permissions, permissions));
  }

  @override
  int get hashCode => Object.hash(
        id,
        username,
        displayName,
        email,
        phone,
        avatarUrl,
        tenantId,
        tenantCode,
        scope,
        Object.hashAll(roles),
        Object.hashAll(permissions),
      );

  @override
  String toString() =>
      'FyraUser(id: $id, username: $username, tenantId: $tenantId, scope: $scope)';
}

/// Active authenticated session stored by FyraX-Mobile or an external consumer.
@immutable
class FyraAuthSession {
  const FyraAuthSession({
    required this.accessToken,
    this.refreshToken,
    this.idToken,
    this.sessionId,
    this.tokenKind = 'oidc',
    required this.expiresAt,
    required this.user,
    this.activeWorkspaceId,
  });

  factory FyraAuthSession.fromJson(Map<String, Object?> json) {
    final Map<String, Object?> userMap =
        _readMap(json, const <String>['user']) ?? const <String, Object?>{};
    return FyraAuthSession(
      accessToken: _readString(
        json,
        const <String>['accessToken', 'access_token', 'token'],
      ),
      refreshToken: _readNullableString(
        json,
        const <String>['refreshToken', 'refresh_token'],
      ),
      idToken: _readNullableString(json, const <String>['idToken', 'id_token']),
      sessionId: _readNullableString(
        json,
        const <String>['sessionId', 'session_id'],
      ),
      tokenKind: _readString(
        json,
        const <String>['tokenKind', 'token_kind'],
        fallback: 'oidc',
      ),
      expiresAt: _readDateTime(
        json,
        const <String>['expiresAt', 'expires_at'],
        fallback: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      ),
      user: FyraUser.fromJson(userMap),
      activeWorkspaceId: _readNullableString(
        json,
        const <String>['activeWorkspaceId', 'active_workspace_id'],
      ),
    );
  }

  final String accessToken;
  final String? refreshToken;
  final String? idToken;
  final String? sessionId;
  final String tokenKind;
  final DateTime expiresAt;
  final FyraUser user;
  final String? activeWorkspaceId;

  /// True when the current UTC instant has reached or passed [expiresAt].
  bool get isExpired => !expiresAt.toUtc().isAfter(DateTime.now().toUtc());

  FyraAuthSession copyWith({
    String? accessToken,
    String? refreshToken,
    String? idToken,
    String? sessionId,
    String? tokenKind,
    DateTime? expiresAt,
    FyraUser? user,
    String? activeWorkspaceId,
    bool clearRefreshToken = false,
    bool clearIdToken = false,
    bool clearSessionId = false,
    bool clearActiveWorkspaceId = false,
  }) {
    return FyraAuthSession(
      accessToken: accessToken ?? this.accessToken,
      refreshToken:
          clearRefreshToken ? null : (refreshToken ?? this.refreshToken),
      idToken: clearIdToken ? null : (idToken ?? this.idToken),
      sessionId: clearSessionId ? null : (sessionId ?? this.sessionId),
      tokenKind: tokenKind ?? this.tokenKind,
      expiresAt: expiresAt ?? this.expiresAt,
      user: user ?? this.user,
      activeWorkspaceId: clearActiveWorkspaceId
          ? null
          : (activeWorkspaceId ?? this.activeWorkspaceId),
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'accessToken': accessToken,
      if (refreshToken != null) 'refreshToken': refreshToken,
      if (idToken != null) 'idToken': idToken,
      if (sessionId != null) 'sessionId': sessionId,
      'tokenKind': tokenKind,
      'expiresAt': expiresAt.toUtc().toIso8601String(),
      'user': user.toJson(),
      if (activeWorkspaceId != null) 'activeWorkspaceId': activeWorkspaceId,
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is FyraAuthSession &&
            other.accessToken == accessToken &&
            other.refreshToken == refreshToken &&
            other.idToken == idToken &&
            other.sessionId == sessionId &&
            other.tokenKind == tokenKind &&
            other.expiresAt.toUtc() == expiresAt.toUtc() &&
            other.user == user &&
            other.activeWorkspaceId == activeWorkspaceId);
  }

  @override
  int get hashCode => Object.hash(
        accessToken,
        refreshToken,
        idToken,
        sessionId,
        tokenKind,
        expiresAt.toUtc(),
        user,
        activeWorkspaceId,
      );

  /// Intentionally redacts all bearer/refresh/id tokens.
  @override
  String toString() =>
      'FyraAuthSession(tokenKind: $tokenKind, user: ${user.username}, '
      'tenantId: ${user.tenantId}, expiresAt: ${expiresAt.toUtc().toIso8601String()})';
}

/// Home or cross-tenant guest membership returned by `/api/v1/auth/tenants`.
@immutable
class TenantMembership {
  const TenantMembership({
    required this.tenantId,
    required this.tenantCode,
    required this.tenantName,
    this.membershipType = 'home',
    this.roles = const <String>[],
  });

  factory TenantMembership.fromJson(Map<String, Object?> json) {
    final String tenantId = _readString(
      json,
      const <String>['tenantId', 'tenant_id', 'id'],
    );
    final String tenantCode = _readString(
      json,
      const <String>['tenantCode', 'tenant_code', 'code'],
    );
    final String rawName = _readString(
      json,
      const <String>['tenantName', 'tenant_name', 'name', 'displayName', 'display_name'],
    );
    return TenantMembership(
      tenantId: tenantId,
      tenantCode: tenantCode,
      tenantName: rawName.isNotEmpty ? rawName : tenantCode,
      membershipType: _readString(
        json,
        const <String>['membershipType', 'membership_type'],
        fallback: 'home',
      ),
      roles: List<String>.unmodifiable(
        _readStringList(json, const <String>['roles']),
      ),
    );
  }

  final String tenantId;
  final String tenantCode;
  final String tenantName;
  final String membershipType;
  final List<String> roles;

  TenantMembership copyWith({
    String? tenantId,
    String? tenantCode,
    String? tenantName,
    String? membershipType,
    List<String>? roles,
  }) {
    return TenantMembership(
      tenantId: tenantId ?? this.tenantId,
      tenantCode: tenantCode ?? this.tenantCode,
      tenantName: tenantName ?? this.tenantName,
      membershipType: membershipType ?? this.membershipType,
      roles: roles != null ? List<String>.unmodifiable(roles) : this.roles,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'tenantId': tenantId,
      'tenantCode': tenantCode,
      'tenantName': tenantName,
      'membershipType': membershipType,
      'roles': List<String>.from(roles),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is TenantMembership &&
            other.tenantId == tenantId &&
            other.tenantCode == tenantCode &&
            other.tenantName == tenantName &&
            other.membershipType == membershipType &&
            _listEquals(other.roles, roles));
  }

  @override
  int get hashCode => Object.hash(
        tenantId,
        tenantCode,
        tenantName,
        membershipType,
        Object.hashAll(roles),
      );

  @override
  String toString() =>
      'TenantMembership(tenantId: $tenantId, tenantCode: $tenantCode, type: $membershipType)';
}

/// Active tenant context and list of tenant memberships for the signed-in user.
@immutable
class TenantMembershipList {
  const TenantMembershipList({
    required this.activeTenantId,
    required this.homeTenantId,
    required this.items,
  });

  factory TenantMembershipList.fromJson(Map<String, Object?> json) {
    final List<Map<String, Object?>> rawItems = _readMapList(
      json,
      const <String>['items', 'tenants'],
    );
    return TenantMembershipList(
      activeTenantId: _readString(
        json,
        const <String>['activeTenantId', 'active_tenant_id'],
      ),
      homeTenantId: _readString(
        json,
        const <String>['homeTenantId', 'home_tenant_id'],
      ),
      items: List<TenantMembership>.unmodifiable(
        rawItems.map<TenantMembership>(TenantMembership.fromJson),
      ),
    );
  }

  final String activeTenantId;
  final String homeTenantId;
  final List<TenantMembership> items;

  TenantMembershipList copyWith({
    String? activeTenantId,
    String? homeTenantId,
    List<TenantMembership>? items,
  }) {
    return TenantMembershipList(
      activeTenantId: activeTenantId ?? this.activeTenantId,
      homeTenantId: homeTenantId ?? this.homeTenantId,
      items: items != null
          ? List<TenantMembership>.unmodifiable(items)
          : this.items,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'activeTenantId': activeTenantId,
      'homeTenantId': homeTenantId,
      'items': items
          .map<Map<String, Object?>>((TenantMembership m) => m.toJson())
          .toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is TenantMembershipList &&
            other.activeTenantId == activeTenantId &&
            other.homeTenantId == homeTenantId &&
            _listEquals(other.items, items));
  }

  @override
  int get hashCode =>
      Object.hash(activeTenantId, homeTenantId, Object.hashAll(items));

  @override
  String toString() =>
      'TenantMembershipList(activeTenantId: $activeTenantId, count: ${items.length})';
}

/// RBAC-filtered external app module rendered inside the FyraX portal shell.
@immutable
class PortalExternalModule {
  const PortalExternalModule({
    required this.clientId,
    required this.clientName,
    this.appKey,
    required this.moduleKey,
    required this.name,
    this.description = '',
    this.path = '/',
    required this.launchUrl,
    this.icon = '',
    this.embedMode = 'iframe',
    this.requiredPermission,
    this.sortOrder = 0,
    this.allowedOrigins = const <String>[],
  });

  factory PortalExternalModule.fromJson(Map<String, Object?> json) {
    final String clientId = _readString(
      json,
      const <String>['clientId', 'client_id'],
    );
    final String name = _readString(
      json,
      const <String>['name', 'displayName', 'display_name'],
    );
    final String rawClientName = _readString(
      json,
      const <String>['clientName', 'client_name'],
    );
    final String? appKey = _readNullableString(
      json,
      const <String>['appKey', 'app_key'],
    );
    final String rawModuleKey = _readString(
      json,
      const <String>['moduleKey', 'module_key'],
    );
    return PortalExternalModule(
      clientId: clientId,
      clientName: rawClientName.isNotEmpty ? rawClientName : name,
      appKey: appKey,
      moduleKey: rawModuleKey.isNotEmpty
          ? rawModuleKey
          : (appKey != null && appKey.isNotEmpty ? appKey : clientId),
      name: name.isNotEmpty ? name : rawClientName,
      description: _readString(json, const <String>['description']),
      path: _readString(json, const <String>['path'], fallback: '/'),
      launchUrl: _readString(
        json,
        const <String>['launchUrl', 'launch_url'],
      ),
      icon: _readString(json, const <String>['icon']),
      embedMode: _readString(
        json,
        const <String>['embedMode', 'embed_mode'],
        fallback: 'iframe',
      ),
      requiredPermission: _readNullableString(
        json,
        const <String>['requiredPermission', 'required_permission'],
      ),
      sortOrder: _readInt(
        json,
        const <String>['sortOrder', 'sort_order'],
      ),
      allowedOrigins: List<String>.unmodifiable(
        _readStringList(
          json,
          const <String>['allowedOrigins', 'allowed_origins'],
        ),
      ),
    );
  }

  final String clientId;
  final String clientName;
  final String? appKey;
  final String moduleKey;
  final String name;
  final String description;
  final String path;
  final String launchUrl;
  final String icon;
  final String embedMode;
  final String? requiredPermission;
  final int sortOrder;
  final List<String> allowedOrigins;

  PortalExternalModule copyWith({
    String? clientId,
    String? clientName,
    String? appKey,
    String? moduleKey,
    String? name,
    String? description,
    String? path,
    String? launchUrl,
    String? icon,
    String? embedMode,
    String? requiredPermission,
    int? sortOrder,
    List<String>? allowedOrigins,
    bool clearAppKey = false,
    bool clearRequiredPermission = false,
  }) {
    return PortalExternalModule(
      clientId: clientId ?? this.clientId,
      clientName: clientName ?? this.clientName,
      appKey: clearAppKey ? null : (appKey ?? this.appKey),
      moduleKey: moduleKey ?? this.moduleKey,
      name: name ?? this.name,
      description: description ?? this.description,
      path: path ?? this.path,
      launchUrl: launchUrl ?? this.launchUrl,
      icon: icon ?? this.icon,
      embedMode: embedMode ?? this.embedMode,
      requiredPermission: clearRequiredPermission
          ? null
          : (requiredPermission ?? this.requiredPermission),
      sortOrder: sortOrder ?? this.sortOrder,
      allowedOrigins: allowedOrigins != null
          ? List<String>.unmodifiable(allowedOrigins)
          : this.allowedOrigins,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'clientId': clientId,
      'clientName': clientName,
      if (appKey != null) 'appKey': appKey,
      'moduleKey': moduleKey,
      'name': name,
      'description': description,
      'path': path,
      'launchUrl': launchUrl,
      'icon': icon,
      'embedMode': embedMode,
      if (requiredPermission != null) 'requiredPermission': requiredPermission,
      'sortOrder': sortOrder,
      'allowedOrigins': List<String>.from(allowedOrigins),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is PortalExternalModule &&
            other.clientId == clientId &&
            other.clientName == clientName &&
            other.appKey == appKey &&
            other.moduleKey == moduleKey &&
            other.name == name &&
            other.description == description &&
            other.path == path &&
            other.launchUrl == launchUrl &&
            other.icon == icon &&
            other.embedMode == embedMode &&
            other.requiredPermission == requiredPermission &&
            other.sortOrder == sortOrder &&
            _listEquals(other.allowedOrigins, allowedOrigins));
  }

  @override
  int get hashCode => Object.hash(
        clientId,
        clientName,
        appKey,
        moduleKey,
        name,
        description,
        path,
        launchUrl,
        icon,
        embedMode,
        requiredPermission,
        sortOrder,
        Object.hashAll(allowedOrigins),
      );

  @override
  String toString() =>
      'PortalExternalModule(clientId: $clientId, moduleKey: $moduleKey, name: $name)';
}

/// Inbound portal notification pushed by FyraBase or integrated apps.
@immutable
class PortalNotification {
  const PortalNotification({
    required this.id,
    required this.title,
    this.summary = '',
    this.severity = 'info',
    this.category = 'general',
    this.actionUrl,
    this.moduleKey,
    this.clientId,
    this.read = false,
    required this.createdAt,
  });

  factory PortalNotification.fromJson(Map<String, Object?> json) {
    final bool readValue;
    if (json.containsKey('read')) {
      readValue = _readBool(json['read']);
    } else if (json.containsKey('unread')) {
      readValue = !_readBool(json['unread']);
    } else {
      readValue = _readNullableString(
            json,
            const <String>['readAt', 'read_at'],
          ) !=
          null;
    }

    final String rawSeverity = _readString(
      json,
      const <String>['severity', 'level'],
      fallback: 'info',
    ).toLowerCase();
    final String normalizedSeverity =
        rawSeverity == 'urgent' ? 'critical' : rawSeverity;

    return PortalNotification(
      id: _readString(json, const <String>['id', 'notificationId', 'notification_id']),
      title: _readString(json, const <String>['title']),
      summary: _readString(
        json,
        const <String>['summary', 'body', 'message', 'description'],
      ),
      severity: normalizedSeverity.isEmpty ? 'info' : normalizedSeverity,
      category: _readString(
        json,
        const <String>['category'],
        fallback: 'general',
      ),
      actionUrl: _readNullableString(
        json,
        const <String>['actionUrl', 'action_url'],
      ),
      moduleKey: _readNullableString(
        json,
        const <String>['moduleKey', 'module_key'],
      ),
      clientId: _readNullableString(
        json,
        const <String>['clientId', 'client_id'],
      ),
      read: readValue,
      createdAt: _readDateTime(
        json,
        const <String>['createdAt', 'created_at'],
        fallback: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      ),
    );
  }

  final String id;
  final String title;
  final String summary;
  final String severity;
  final String category;
  final String? actionUrl;
  final String? moduleKey;
  final String? clientId;
  final bool read;
  final DateTime createdAt;

  PortalNotification copyWith({
    bool? read,
    String? title,
    String? summary,
    String? severity,
    String? category,
    String? actionUrl,
    String? moduleKey,
    String? clientId,
    DateTime? createdAt,
  }) {
    return PortalNotification(
      id: id,
      title: title ?? this.title,
      summary: summary ?? this.summary,
      severity: severity ?? this.severity,
      category: category ?? this.category,
      actionUrl: actionUrl ?? this.actionUrl,
      moduleKey: moduleKey ?? this.moduleKey,
      clientId: clientId ?? this.clientId,
      read: read ?? this.read,
      createdAt: createdAt ?? this.createdAt,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'title': title,
      'summary': summary,
      'severity': severity,
      'category': category,
      if (actionUrl != null) 'actionUrl': actionUrl,
      if (moduleKey != null) 'moduleKey': moduleKey,
      if (clientId != null) 'clientId': clientId,
      'read': read,
      'createdAt': createdAt.toUtc().toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is PortalNotification &&
            other.id == id &&
            other.title == title &&
            other.summary == summary &&
            other.severity == severity &&
            other.category == category &&
            other.actionUrl == actionUrl &&
            other.moduleKey == moduleKey &&
            other.clientId == clientId &&
            other.read == read &&
            other.createdAt.toUtc() == createdAt.toUtc());
  }

  @override
  int get hashCode => Object.hash(
        id,
        title,
        summary,
        severity,
        category,
        actionUrl,
        moduleKey,
        clientId,
        read,
        createdAt.toUtc(),
      );

  @override
  String toString() =>
      'PortalNotification(id: $id, severity: $severity, read: $read)';
}

/// Paginated portal notification response with unread counter.
@immutable
class PortalNotificationPage {
  const PortalNotificationPage({
    required this.items,
    required this.unreadCount,
  });

  factory PortalNotificationPage.fromJson(Map<String, Object?> json) {
    final List<PortalNotification> items = List<PortalNotification>.unmodifiable(
      _readMapList(json, const <String>['items', 'notifications'])
          .map<PortalNotification>(PortalNotification.fromJson),
    );
    final int? explicitUnread = _readNullableInt(
      json,
      const <String>['unreadCount', 'unread_count'],
    );
    final int unreadCount = explicitUnread ??
        items.where((PortalNotification item) => !item.read).length;
    return PortalNotificationPage(
      items: items,
      unreadCount: unreadCount,
    );
  }

  final List<PortalNotification> items;
  final int unreadCount;

  PortalNotificationPage copyWith({
    List<PortalNotification>? items,
    int? unreadCount,
  }) {
    return PortalNotificationPage(
      items: items != null
          ? List<PortalNotification>.unmodifiable(items)
          : this.items,
      unreadCount: unreadCount ?? this.unreadCount,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'items': items
          .map<Map<String, Object?>>((PortalNotification item) => item.toJson())
          .toList(growable: false),
      'unreadCount': unreadCount,
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is PortalNotificationPage &&
            other.unreadCount == unreadCount &&
            _listEquals(other.items, items));
  }

  @override
  int get hashCode => Object.hash(unreadCount, Object.hashAll(items));

  @override
  String toString() =>
      'PortalNotificationPage(count: ${items.length}, unreadCount: $unreadCount)';
}

/// One-shot short-lived SSO embed ticket issued by `/api/v1/oauth2/embed-tickets`.
@immutable
class EmbedTicketResponse {
  const EmbedTicketResponse({
    required this.ticket,
    required this.clientId,
    this.moduleKey,
    required this.launchUrl,
    this.allowedOrigins = const <String>[],
    required this.expiresAt,
  });

  factory EmbedTicketResponse.fromJson(Map<String, Object?> json) {
    final int expiresInSeconds = _readInt(
      json,
      const <String>['expiresIn', 'expires_in'],
      fallback: 30,
    );
    final DateTime fallbackExpiresAt =
        DateTime.now().toUtc().add(Duration(seconds: expiresInSeconds));
    return EmbedTicketResponse(
      ticket: _readString(json, const <String>['ticket']),
      clientId: _readString(json, const <String>['clientId', 'client_id']),
      moduleKey: _readNullableString(
        json,
        const <String>['moduleKey', 'module_key'],
      ),
      launchUrl: _readString(json, const <String>['launchUrl', 'launch_url']),
      allowedOrigins: List<String>.unmodifiable(
        _readStringList(
          json,
          const <String>['allowedOrigins', 'allowed_origins'],
        ),
      ),
      expiresAt: _readDateTime(
        json,
        const <String>['expiresAt', 'expires_at'],
        fallback: fallbackExpiresAt,
      ),
    );
  }

  final String ticket;
  final String clientId;
  final String? moduleKey;
  final String launchUrl;
  final List<String> allowedOrigins;
  final DateTime expiresAt;

  EmbedTicketResponse copyWith({
    String? ticket,
    String? clientId,
    String? moduleKey,
    String? launchUrl,
    List<String>? allowedOrigins,
    DateTime? expiresAt,
    bool clearModuleKey = false,
  }) {
    return EmbedTicketResponse(
      ticket: ticket ?? this.ticket,
      clientId: clientId ?? this.clientId,
      moduleKey: clearModuleKey ? null : (moduleKey ?? this.moduleKey),
      launchUrl: launchUrl ?? this.launchUrl,
      allowedOrigins: allowedOrigins != null
          ? List<String>.unmodifiable(allowedOrigins)
          : this.allowedOrigins,
      expiresAt: expiresAt ?? this.expiresAt,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'ticket': ticket,
      'clientId': clientId,
      if (moduleKey != null) 'moduleKey': moduleKey,
      'launchUrl': launchUrl,
      'allowedOrigins': List<String>.from(allowedOrigins),
      'expiresAt': expiresAt.toUtc().toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is EmbedTicketResponse &&
            other.ticket == ticket &&
            other.clientId == clientId &&
            other.moduleKey == moduleKey &&
            other.launchUrl == launchUrl &&
            _listEquals(other.allowedOrigins, allowedOrigins) &&
            other.expiresAt.toUtc() == expiresAt.toUtc());
  }

  @override
  int get hashCode => Object.hash(
        ticket,
        clientId,
        moduleKey,
        launchUrl,
        Object.hashAll(allowedOrigins),
        expiresAt.toUtc(),
      );

  /// Intentionally redacts the one-shot [ticket] secret.
  @override
  String toString() =>
      'EmbedTicketResponse(clientId: $clientId, moduleKey: $moduleKey, '
      'expiresAt: ${expiresAt.toUtc().toIso8601String()})';
}

/// Active native desktop/mobile PKCE device session entry.
@immutable
class DeviceSessionInfo {
  const DeviceSessionInfo({
    required this.sessionId,
    required this.clientId,
    required this.deviceName,
    required this.createdAt,
    required this.expiresAt,
  });

  factory DeviceSessionInfo.fromJson(Map<String, Object?> json) {
    return DeviceSessionInfo(
      sessionId: _readString(
        json,
        const <String>['sessionId', 'session_id', 'id'],
      ),
      clientId: _readString(json, const <String>['clientId', 'client_id']),
      deviceName: _readString(
        json,
        const <String>['deviceName', 'device_name', 'name'],
      ),
      createdAt: _readDateTime(
        json,
        const <String>['createdAt', 'created_at'],
        fallback: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      ),
      expiresAt: _readDateTime(
        json,
        const <String>['expiresAt', 'expires_at'],
        fallback: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      ),
    );
  }

  final String sessionId;
  final String clientId;
  final String deviceName;
  final DateTime createdAt;
  final DateTime expiresAt;

  DeviceSessionInfo copyWith({
    String? sessionId,
    String? clientId,
    String? deviceName,
    DateTime? createdAt,
    DateTime? expiresAt,
  }) {
    return DeviceSessionInfo(
      sessionId: sessionId ?? this.sessionId,
      clientId: clientId ?? this.clientId,
      deviceName: deviceName ?? this.deviceName,
      createdAt: createdAt ?? this.createdAt,
      expiresAt: expiresAt ?? this.expiresAt,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'sessionId': sessionId,
      'clientId': clientId,
      'deviceName': deviceName,
      'createdAt': createdAt.toUtc().toIso8601String(),
      'expiresAt': expiresAt.toUtc().toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is DeviceSessionInfo &&
            other.sessionId == sessionId &&
            other.clientId == clientId &&
            other.deviceName == deviceName &&
            other.createdAt.toUtc() == createdAt.toUtc() &&
            other.expiresAt.toUtc() == expiresAt.toUtc());
  }

  @override
  int get hashCode => Object.hash(
        sessionId,
        clientId,
        deviceName,
        createdAt.toUtc(),
        expiresAt.toUtc(),
      );

  @override
  String toString() =>
      'DeviceSessionInfo(sessionId: $sessionId, clientId: $clientId, deviceName: $deviceName)';
}

/// Structured HTTP/protocol error returned by [FyraBaseClient].
@immutable
class FyraApiException implements Exception {
  const FyraApiException({
    required this.statusCode,
    required this.code,
    required this.message,
  });

  final int statusCode;
  final String code;
  final String message;

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is FyraApiException &&
            other.statusCode == statusCode &&
            other.code == code &&
            other.message == message);
  }

  @override
  int get hashCode => Object.hash(statusCode, code, message);

  @override
  String toString() => 'FyraApiException($statusCode, $code): $message';
}

String _normalizeUserScope(String rawScope) {
  final String trimmed = rawScope.trim().toLowerCase();
  if (trimmed == 'platform' ||
      trimmed == 'tenant' ||
      trimmed == 'operator' ||
      trimmed == 'application_provider') {
    return trimmed;
  }
  return 'tenant';
}

String _readString(
  Map<String, Object?> json,
  List<String> keys, {
  String fallback = '',
}) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value == null) {
      continue;
    }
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

String? _readNullableString(Map<String, Object?> json, List<String> keys) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value == null) {
      continue;
    }
    if (value is String) {
      final String trimmed = value.trim();
      if (trimmed.isNotEmpty) {
        return trimmed;
      }
    } else if (value is num) {
      return value.toString();
    }
  }
  return null;
}

int _readInt(
  Map<String, Object?> json,
  List<String> keys, {
  int fallback = 0,
}) {
  return _readNullableInt(json, keys) ?? fallback;
}

int? _readNullableInt(Map<String, Object?> json, List<String> keys) {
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
  return null;
}

bool _readBool(Object? value, {bool fallback = false}) {
  if (value is bool) {
    return value;
  }
  if (value is num) {
    return value != 0;
  }
  if (value is String) {
    final String lower = value.trim().toLowerCase();
    if (lower == 'true' || lower == '1') {
      return true;
    }
    if (lower == 'false' || lower == '0') {
      return false;
    }
  }
  return fallback;
}

DateTime _readDateTime(
  Map<String, Object?> json,
  List<String> keys, {
  required DateTime fallback,
}) {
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
    if (value is int) {
      // Heuristic: values above 1e11 are epoch milliseconds; smaller are seconds.
      if (value.abs() > 100000000000) {
        return DateTime.fromMillisecondsSinceEpoch(value, isUtc: true);
      }
      return DateTime.fromMillisecondsSinceEpoch(value * 1000, isUtc: true);
    }
    if (value is num) {
      final int asInt = value.toInt();
      if (asInt.abs() > 100000000000) {
        return DateTime.fromMillisecondsSinceEpoch(asInt, isUtc: true);
      }
      return DateTime.fromMillisecondsSinceEpoch(asInt * 1000, isUtc: true);
    }
  }
  return fallback;
}

List<String> _readStringList(Map<String, Object?> json, List<String> keys) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is List<Object?>) {
      final List<String> out = <String>[];
      for (final Object? item in value) {
        if (item is String) {
          final String trimmed = item.trim();
          if (trimmed.isNotEmpty) {
            out.add(trimmed);
          }
        } else if (item != null) {
          out.add(item.toString());
        }
      }
      return out;
    }
  }
  return const <String>[];
}

Map<String, Object?>? _readMap(Map<String, Object?> json, List<String> keys) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is Map<Object?, Object?>) {
      return _normalizeMap(value);
    }
  }
  return null;
}

List<Map<String, Object?>> _readMapList(
  Map<String, Object?> json,
  List<String> keys,
) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is List<Object?>) {
      final List<Map<String, Object?>> out = <Map<String, Object?>>[];
      for (final Object? item in value) {
        if (item is Map<Object?, Object?>) {
          out.add(_normalizeMap(item));
        }
      }
      return out;
    }
  }
  return const <Map<String, Object?>>[];
}

Map<String, Object?> _normalizeMap(Map<Object?, Object?> raw) {
  final Map<String, Object?> normalized = <String, Object?>{};
  for (final MapEntry<Object?, Object?> entry in raw.entries) {
    final Object? key = entry.key;
    if (key != null) {
      normalized[key.toString()] = entry.value;
    }
  }
  return normalized;
}

bool _listEquals<T>(List<T> a, List<T> b) {
  if (identical(a, b)) {
    return true;
  }
  if (a.length != b.length) {
    return false;
  }
  for (int i = 0; i < a.length; i++) {
    if (a[i] != b[i]) {
      return false;
    }
  }
  return true;
}
