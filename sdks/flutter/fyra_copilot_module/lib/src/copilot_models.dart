import 'package:flutter/foundation.dart';

/// Authentication mode used by a FyraHarness Server Mode deployment.
enum HarnessAuthMode {
  fyraxbase('fyraxbase'),
  trustedBff('trusted-bff'),
  oidc('oidc'),
  open('open');

  const HarnessAuthMode(this.wireValue);

  final String wireValue;

  static HarnessAuthMode fromWireValue(String? raw) {
    final String normalized = (raw ?? '').trim().toLowerCase();
    return switch (normalized) {
      'trusted-bff' || 'trusted_bff' || 'trustedbff' => HarnessAuthMode.trustedBff,
      'oidc' => HarnessAuthMode.oidc,
      'open' || 'none' => HarnessAuthMode.open,
      _ => HarnessAuthMode.fyraxbase,
    };
  }
}

/// Thrown when forbidden LLM provider API key headers or raw supplier secrets
/// are supplied through client auth headers.
@immutable
class HarnessSecurityException implements Exception {
  const HarnessSecurityException({
    required this.code,
    required this.message,
    this.headerName,
  });

  final String code;
  final String message;
  final String? headerName;

  @override
  String toString() => 'HarnessSecurityException($code): $message';
}

/// Validation verdict returned by [CopilotAttachment.validate].
@immutable
class CopilotAttachmentValidationResult {
  const CopilotAttachmentValidationResult.valid()
      : ok = true,
        reason = null;

  const CopilotAttachmentValidationResult.invalid(String this.reason)
      : ok = false;

  final bool ok;
  final String? reason;

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is CopilotAttachmentValidationResult &&
            other.ok == ok &&
            other.reason == reason);
  }

  @override
  int get hashCode => Object.hash(ok, reason);

  @override
  String toString() => ok
      ? 'CopilotAttachmentValidationResult(ok: true)'
      : 'CopilotAttachmentValidationResult(ok: false, reason: $reason)';
}

/// Multimodal field photo or engineering document attachment sent to
/// FyraHarness Server Mode (`POST /sessions/:id/chat` or `/api/v1/mobile/turns`).
@immutable
class CopilotAttachment {
  const CopilotAttachment({
    this.id,
    required this.name,
    required this.mimeType,
    required this.sizeBytes,
    this.dataUrl,
    this.textExcerpt,
  });

  factory CopilotAttachment.fromJson(Map<String, Object?> json) {
    final Object? rawSize = json['sizeBytes'] ?? json['size_bytes'];
    final int sizeBytes = rawSize is int
        ? rawSize
        : (rawSize is num ? rawSize.toInt() : 0);
    return CopilotAttachment(
      id: _readNullableString(json, const <String>['id']),
      name: _readString(json, const <String>['name', 'filename']),
      mimeType: _readString(json, const <String>['mimeType', 'mime_type']),
      sizeBytes: sizeBytes,
      dataUrl: _readNullableString(json, const <String>['dataUrl', 'data_url']),
      textExcerpt: _readNullableString(
        json,
        const <String>['textExcerpt', 'text_excerpt'],
      ),
    );
  }

  /// Maximum permitted attachment payload size (10 MiB).
  static const int maxAttachmentBytes = 10 * 1024 * 1024;

  /// Maximum permitted base64 data URL length (~10 MiB binary encoded in base64).
  static const int maxDataUrlLength = 14 * 1024 * 1024;

  /// Maximum safe filename length.
  static const int maxNameLength = 120;

  static const Set<String> allowedImageMimeTypes = <String>{
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
  };

  static const Set<String> allowedTextMimeTypes = <String>{
    'text/plain',
    'text/markdown',
    'text/csv',
    'text/tab-separated-values',
    'application/json',
    'application/csv',
    'application/yaml',
    'application/x-yaml',
    'application/xml',
    'application/sql',
    'application/x-sql',
  };

  static const Set<String> allowedDocumentMimeTypes = <String>{
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/rtf',
    'application/dxf',
    'image/vnd.dxf',
    'application/vnd.dwg',
    'image/vnd.dwg',
    'application/acad',
  };

  static const Set<String> blockedMimeTypes = <String>{
    'text/html',
    'text/javascript',
    'text/ecmascript',
    'text/vbscript',
    'application/javascript',
    'application/x-javascript',
    'application/x-msdownload',
    'application/x-sh',
    'application/x-executable',
    'image/svg+xml',
  };

  static const Set<String> blockedExtensions = <String>{
    '.exe',
    '.bat',
    '.ps1',
    '.sh',
    '.cmd',
    '.dll',
    '.msi',
    '.vbs',
    '.com',
    '.scr',
    '.pif',
    '.jar',
    '.js',
    '.mjs',
    '.html',
    '.htm',
    '.svg',
  };

  static final RegExp _imageDataUrlPattern = RegExp(
    r'^data:image/(?:png|jpeg|jpg|webp|gif|heic|heif);base64,[A-Za-z0-9+/=]+$',
  );
  static final RegExp _controlCharsPattern = RegExp(r'[\x00-\x1F\x7F]');
  static final RegExp _unsafeFilenameCharsPattern = RegExp(r'[<>:"/\\|?*\x00-\x1F\x7F]+');

  final String? id;
  final String name;
  final String mimeType;
  final int sizeBytes;
  final String? dataUrl;
  final String? textExcerpt;

  /// Canonical lowercase MIME type stripped of parameters (e.g. `; charset=utf-8`).
  String get normalizedMimeType {
    final String base = mimeType.split(';').first.trim().toLowerCase();
    return base == 'image/jpg' ? 'image/jpeg' : base;
  }

  bool get isImage => allowedImageMimeTypes.contains(normalizedMimeType);

  /// Wire attachment kind (`image`, `text`, or `file`).
  String get kind {
    final String mime = normalizedMimeType;
    if (allowedImageMimeTypes.contains(mime)) {
      return 'image';
    }
    if (allowedTextMimeTypes.contains(mime)) {
      return 'text';
    }
    return 'file';
  }

  /// Safe filename stripped of path separators, traversal sequences, and control chars.
  String get sanitizedName => sanitizeFilename(name);

  /// Whether this attachment passes all client-side safety checks.
  bool get isValid => validate().ok;

  /// Sanitizes an arbitrary filename into a safe single-segment basename.
  static String sanitizeFilename(String raw) {
    String cleaned = raw.replaceAll(_controlCharsPattern, '').trim();
    if (cleaned.isEmpty) {
      return 'attachment';
    }
    // Extract trailing segment if path separators are present.
    final List<String> segments = cleaned.split(RegExp(r'[/\\]+'));
    for (int i = segments.length - 1; i >= 0; i--) {
      final String seg = segments[i].trim();
      if (seg.isNotEmpty && seg != '.' && seg != '..') {
        cleaned = seg;
        break;
      }
    }
    cleaned = cleaned
        .replaceAll('..', '_')
        .replaceAll(_unsafeFilenameCharsPattern, '_')
        .replaceAll(RegExp(r'_+'), '_')
        .trim();
    while (cleaned.startsWith('.')) {
      cleaned = cleaned.substring(1).trim();
    }
    if (cleaned.isEmpty) {
      return 'attachment';
    }
    if (cleaned.length > maxNameLength) {
      final int dotIdx = cleaned.lastIndexOf('.');
      if (dotIdx > 0 && cleaned.length - dotIdx <= 12) {
        final String ext = cleaned.substring(dotIdx);
        final int stemBudget = maxNameLength - ext.length;
        cleaned = '${cleaned.substring(0, stemBudget)}$ext';
      } else {
        cleaned = cleaned.substring(0, maxNameLength);
      }
    }
    return cleaned;
  }

  /// Returns a copy of this attachment with its filename sanitized.
  CopilotAttachment sanitized() {
    return copyWith(name: sanitizeFilename(name));
  }

  /// Validates filename safety, MIME allowlist, 10 MiB size cap, and image `dataUrl`.
  CopilotAttachmentValidationResult validate() {
    final String trimmedName = name.trim();
    if (trimmedName.isEmpty || trimmedName.length > maxNameLength) {
      return const CopilotAttachmentValidationResult.invalid(
        'Attachment name must be 1..$maxNameLength characters.',
      );
    }
    if (_controlCharsPattern.hasMatch(trimmedName) ||
        trimmedName.contains('..') ||
        trimmedName.contains('/') ||
        trimmedName.contains(r'\')) {
      return const CopilotAttachmentValidationResult.invalid(
        'Attachment name contains unsafe path or control characters.',
      );
    }

    final String ext = _extractExtension(trimmedName);
    if (ext.isNotEmpty && blockedExtensions.contains(ext)) {
      return CopilotAttachmentValidationResult.invalid(
        'File extension "$ext" is blocked for security reasons.',
      );
    }

    final String mime = normalizedMimeType;
    if (mime.isEmpty) {
      return const CopilotAttachmentValidationResult.invalid(
        'Attachment MIME type is required.',
      );
    }
    if (blockedMimeTypes.contains(mime)) {
      return CopilotAttachmentValidationResult.invalid(
        'MIME type "$mime" is blocked for security reasons.',
      );
    }
    final bool allowed = allowedImageMimeTypes.contains(mime) ||
        allowedTextMimeTypes.contains(mime) ||
        allowedDocumentMimeTypes.contains(mime);
    if (!allowed) {
      return CopilotAttachmentValidationResult.invalid(
        'Unsupported MIME type "$mime".',
      );
    }

    if (sizeBytes < 0) {
      return const CopilotAttachmentValidationResult.invalid(
        'Attachment sizeBytes must be non-negative.',
      );
    }
    if (sizeBytes > maxAttachmentBytes) {
      return CopilotAttachmentValidationResult.invalid(
        'Attachment "$trimmedName" exceeds the 10 MiB size limit.',
      );
    }

    final String? rawDataUrl = dataUrl;
    if (rawDataUrl != null && rawDataUrl.isNotEmpty) {
      if (!allowedImageMimeTypes.contains(mime)) {
        return const CopilotAttachmentValidationResult.invalid(
          'dataUrl preview is only permitted for allowed image attachments.',
        );
      }
      if (rawDataUrl.length > maxDataUrlLength ||
          !_imageDataUrlPattern.hasMatch(rawDataUrl)) {
        return const CopilotAttachmentValidationResult.invalid(
          'Image dataUrl must be a valid base64 PNG/JPEG/WebP/GIF/HEIC within size limits.',
        );
      }
    }

    return const CopilotAttachmentValidationResult.valid();
  }

  /// Serializes into canonical FyraHarness `rafter.dsh.sse.v1` attachment JSON.
  Map<String, Object?> toJson() {
    return <String, Object?>{
      if (id != null && id!.trim().isNotEmpty) 'id': id!.trim(),
      'name': sanitizedName,
      'mime_type': normalizedMimeType,
      'size_bytes': sizeBytes,
      'kind': kind,
      if (dataUrl != null && dataUrl!.isNotEmpty) 'data_url': dataUrl,
      if (textExcerpt != null && textExcerpt!.isNotEmpty)
        'text_excerpt': textExcerpt,
    };
  }

  CopilotAttachment copyWith({
    String? id,
    String? name,
    String? mimeType,
    int? sizeBytes,
    String? dataUrl,
    String? textExcerpt,
  }) {
    return CopilotAttachment(
      id: id ?? this.id,
      name: name ?? this.name,
      mimeType: mimeType ?? this.mimeType,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      dataUrl: dataUrl ?? this.dataUrl,
      textExcerpt: textExcerpt ?? this.textExcerpt,
    );
  }

  static String _extractExtension(String filename) {
    final String lower = filename.trim().toLowerCase();
    final int dotIdx = lower.lastIndexOf('.');
    if (dotIdx <= 0 || dotIdx == lower.length - 1) {
      return '';
    }
    return lower.substring(dotIdx);
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is CopilotAttachment &&
            other.id == id &&
            other.name == name &&
            other.mimeType == mimeType &&
            other.sizeBytes == sizeBytes &&
            other.dataUrl == dataUrl &&
            other.textExcerpt == textExcerpt);
  }

  @override
  int get hashCode =>
      Object.hash(id, name, mimeType, sizeBytes, dataUrl, textExcerpt);

  @override
  String toString() =>
      'CopilotAttachment(name: $name, mimeType: $mimeType, sizeBytes: $sizeBytes)';
}

/// Persisted server-side session summary returned by `GET /sessions` and `PATCH /sessions/:id`.
@immutable
class HarnessSessionSummary {
  const HarnessSessionSummary({
    required this.sessionId,
    required this.title,
    this.preview = '',
    this.appId,
    this.updatedAt,
    this.turnCount = 0,
    this.archived = false,
    this.pinned = false,
  });

  factory HarnessSessionSummary.fromJson(Map<String, Object?> json) {
    final String sessionId = _readString(
      json,
      const <String>['session_id', 'sessionId', 'id'],
    );
    final String title = _readString(
      json,
      const <String>['title', 'name'],
      fallback: '新对话',
    );
    final String preview = _readString(
      json,
      const <String>['preview', 'last_message', 'lastMessage', 'summary'],
    );
    final Object? rawTurns = json['turn_count'] ??
        json['turnCount'] ??
        json['message_count'] ??
        json['messageCount'];
    final int turnCount = rawTurns is int
        ? rawTurns
        : (rawTurns is num ? rawTurns.toInt() : 0);

    return HarnessSessionSummary(
      sessionId: sessionId,
      title: title,
      preview: preview,
      appId: _readNullableString(json, const <String>['app_id', 'appId']),
      updatedAt: _readNullableString(
        json,
        const <String>['updated_at', 'updatedAt', 'created_at', 'createdAt'],
      ),
      turnCount: turnCount,
      archived: json['archived'] == true ||
          json['is_archived'] == true ||
          json['isArchived'] == true,
      pinned: json['pinned'] == true ||
          json['is_pinned'] == true ||
          json['isPinned'] == true,
    );
  }

  final String sessionId;
  final String title;
  final String preview;
  final String? appId;
  final String? updatedAt;
  final int turnCount;
  final bool archived;
  final bool pinned;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'session_id': sessionId,
      'title': title,
      'preview': preview,
      if (appId != null) 'app_id': appId,
      if (updatedAt != null) 'updated_at': updatedAt,
      'turn_count': turnCount,
      'archived': archived,
      'pinned': pinned,
    };
  }

  HarnessSessionSummary copyWith({
    String? sessionId,
    String? title,
    String? preview,
    String? appId,
    String? updatedAt,
    int? turnCount,
    bool? archived,
    bool? pinned,
  }) {
    return HarnessSessionSummary(
      sessionId: sessionId ?? this.sessionId,
      title: title ?? this.title,
      preview: preview ?? this.preview,
      appId: appId ?? this.appId,
      updatedAt: updatedAt ?? this.updatedAt,
      turnCount: turnCount ?? this.turnCount,
      archived: archived ?? this.archived,
      pinned: pinned ?? this.pinned,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is HarnessSessionSummary &&
            other.sessionId == sessionId &&
            other.title == title &&
            other.preview == preview &&
            other.appId == appId &&
            other.updatedAt == updatedAt &&
            other.turnCount == turnCount &&
            other.archived == archived &&
            other.pinned == pinned);
  }

  @override
  int get hashCode => Object.hash(
        sessionId,
        title,
        preview,
        appId,
        updatedAt,
        turnCount,
        archived,
        pinned,
      );

  @override
  String toString() =>
      'HarnessSessionSummary(sessionId: $sessionId, title: $title, archived: $archived, pinned: $pinned)';
}

/// Model option descriptor returned by `GET /models`.
@immutable
class HarnessModelOption {
  const HarnessModelOption({
    required this.id,
    required this.deploymentRef,
    required this.model,
    required this.provider,
    required this.label,
    this.isDefault = false,
  });

  factory HarnessModelOption.fromJson(
    Map<String, Object?> json, {
    bool defaultFlag = false,
    String fallbackProvider = 'harness',
  }) {
    final String model = _readString(
      json,
      const <String>['model', 'model_name', 'modelName', 'id'],
    );
    final String deploymentRef = _readString(
      json,
      const <String>[
        'deployment_ref',
        'deploymentRef',
        'deployment_key',
        'deploymentKey',
        'id',
        'model',
      ],
      fallback: model,
    );
    final String id = _readString(
      json,
      const <String>['id', 'deployment_ref', 'deploymentRef', 'model'],
      fallback: deploymentRef,
    );
    final String provider = _readString(
      json,
      const <String>[
        'provider',
        'provider_name',
        'providerName',
        'source',
        'owner_type',
      ],
      fallback: fallbackProvider,
    );
    final String label = _readString(
      json,
      const <String>[
        'label',
        'display_name',
        'displayName',
        'name',
        'title',
        'model',
        'id',
      ],
      fallback: model.isNotEmpty ? model : id,
    );
    final bool isDefault = defaultFlag ||
        json['is_default'] == true ||
        json['isDefault'] == true ||
        json['default'] == true ||
        json['active'] == true;

    return HarnessModelOption(
      id: id,
      deploymentRef: deploymentRef,
      model: model.isNotEmpty ? model : id,
      provider: provider,
      label: label,
      isDefault: isDefault,
    );
  }

  final String id;
  final String deploymentRef;
  final String model;
  final String provider;
  final String label;
  final bool isDefault;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'deployment_ref': deploymentRef,
      'model': model,
      'provider': provider,
      'label': label,
      'is_default': isDefault,
    };
  }

  HarnessModelOption copyWith({
    String? id,
    String? deploymentRef,
    String? model,
    String? provider,
    String? label,
    bool? isDefault,
  }) {
    return HarnessModelOption(
      id: id ?? this.id,
      deploymentRef: deploymentRef ?? this.deploymentRef,
      model: model ?? this.model,
      provider: provider ?? this.provider,
      label: label ?? this.label,
      isDefault: isDefault ?? this.isDefault,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is HarnessModelOption &&
            other.id == id &&
            other.deploymentRef == deploymentRef &&
            other.model == model &&
            other.provider == provider &&
            other.label == label &&
            other.isDefault == isDefault);
  }

  @override
  int get hashCode =>
      Object.hash(id, deploymentRef, model, provider, label, isDefault);

  @override
  String toString() =>
      'HarnessModelOption(id: $id, deploymentRef: $deploymentRef, model: $model, provider: $provider, isDefault: $isDefault)';
}

/// Five canonical engineering copilot presets hosted by FyraHarness Server Mode.
enum CopilotPresetRole {
  chief(
    presetId: 'preset-engineering-chief',
    assistantId: 'asst_chief',
    shortLabel: '总助理',
    displayName: '工程总助理',
  ),
  safety(
    presetId: 'preset-engineering-safety',
    assistantId: 'asst_safety',
    shortLabel: '安全',
    displayName: '安全合规助理',
  ),
  quality(
    presetId: 'preset-engineering-quality',
    assistantId: 'asst_quality',
    shortLabel: '质量',
    displayName: '质量核验助理',
  ),
  cost(
    presetId: 'preset-engineering-cost',
    assistantId: 'asst_cost',
    shortLabel: '造价',
    displayName: '造价合约助理',
  ),
  schedule(
    presetId: 'preset-engineering-schedule',
    assistantId: 'asst_schedule',
    shortLabel: '进度',
    displayName: '进度计划助理',
  );

  const CopilotPresetRole({
    required this.presetId,
    required this.assistantId,
    required this.shortLabel,
    required this.displayName,
  });

  final String presetId;
  final String assistantId;
  final String shortLabel;
  final String displayName;

  static CopilotPresetRole fromPresetId(String? raw) {
    final String normalized = (raw ?? '').trim().toLowerCase();
    for (final CopilotPresetRole role in CopilotPresetRole.values) {
      if (role.presetId == normalized ||
          role.assistantId == normalized ||
          role.name == normalized) {
        return role;
      }
    }
    return CopilotPresetRole.chief;
  }
}

/// Immutable snapshot of the active FyraX-Mobile screen and workspace context
/// sent with every copilot turn for context-aware reasoning and action routing.
@immutable
class MobileScreenContext {
  const MobileScreenContext({
    this.activeTab = 'workbench',
    this.tenantId = '',
    this.tenantName = '',
    this.workspaceId = '',
    this.userDisplayName = '',
    this.arSessionActive = false,
    this.arTaskTitle,
    this.arVisualMode = 'standard',
    this.arOpacity = 0.85,
    this.arTorchEnabled = false,
    this.arStationing,
    this.arDeviationCount = 0,
    this.fileBoxEntryCount = 0,
    this.cachedOfflineCount = 0,
    this.unreadChatCount = 0,
    this.unreadNotificationCount = 0,
    this.collectedInsightCount = 0,
  });

  final String activeTab;
  final String tenantId;
  final String tenantName;
  final String workspaceId;
  final String userDisplayName;
  final bool arSessionActive;
  final String? arTaskTitle;
  final String arVisualMode;
  final double arOpacity;
  final bool arTorchEnabled;
  final String? arStationing;
  final int arDeviationCount;
  final int fileBoxEntryCount;
  final int cachedOfflineCount;
  final int unreadChatCount;
  final int unreadNotificationCount;
  final int collectedInsightCount;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'activeTab': activeTab,
      'tenantId': tenantId,
      'tenantName': tenantName,
      'workspaceId': workspaceId,
      'userDisplayName': userDisplayName,
      'arSessionActive': arSessionActive,
      if (arTaskTitle != null) 'arTaskTitle': arTaskTitle,
      'arVisualMode': arVisualMode,
      'arOpacity': arOpacity,
      'arTorchEnabled': arTorchEnabled,
      if (arStationing != null) 'arStationing': arStationing,
      'arDeviationCount': arDeviationCount,
      'fileBoxEntryCount': fileBoxEntryCount,
      'cachedOfflineCount': cachedOfflineCount,
      'unreadChatCount': unreadChatCount,
      'unreadNotificationCount': unreadNotificationCount,
      'collectedInsightCount': collectedInsightCount,
    };
  }

  MobileScreenContext copyWith({
    String? activeTab,
    String? tenantId,
    String? tenantName,
    String? workspaceId,
    String? userDisplayName,
    bool? arSessionActive,
    String? arTaskTitle,
    String? arVisualMode,
    double? arOpacity,
    bool? arTorchEnabled,
    String? arStationing,
    int? arDeviationCount,
    int? fileBoxEntryCount,
    int? cachedOfflineCount,
    int? unreadChatCount,
    int? unreadNotificationCount,
    int? collectedInsightCount,
  }) {
    return MobileScreenContext(
      activeTab: activeTab ?? this.activeTab,
      tenantId: tenantId ?? this.tenantId,
      tenantName: tenantName ?? this.tenantName,
      workspaceId: workspaceId ?? this.workspaceId,
      userDisplayName: userDisplayName ?? this.userDisplayName,
      arSessionActive: arSessionActive ?? this.arSessionActive,
      arTaskTitle: arTaskTitle ?? this.arTaskTitle,
      arVisualMode: arVisualMode ?? this.arVisualMode,
      arOpacity: arOpacity ?? this.arOpacity,
      arTorchEnabled: arTorchEnabled ?? this.arTorchEnabled,
      arStationing: arStationing ?? this.arStationing,
      arDeviationCount: arDeviationCount ?? this.arDeviationCount,
      fileBoxEntryCount: fileBoxEntryCount ?? this.fileBoxEntryCount,
      cachedOfflineCount: cachedOfflineCount ?? this.cachedOfflineCount,
      unreadChatCount: unreadChatCount ?? this.unreadChatCount,
      unreadNotificationCount:
          unreadNotificationCount ?? this.unreadNotificationCount,
      collectedInsightCount:
          collectedInsightCount ?? this.collectedInsightCount,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is MobileScreenContext &&
            other.activeTab == activeTab &&
            other.tenantId == tenantId &&
            other.tenantName == tenantName &&
            other.workspaceId == workspaceId &&
            other.userDisplayName == userDisplayName &&
            other.arSessionActive == arSessionActive &&
            other.arTaskTitle == arTaskTitle &&
            other.arVisualMode == arVisualMode &&
            other.arOpacity == arOpacity &&
            other.arTorchEnabled == arTorchEnabled &&
            other.arStationing == arStationing &&
            other.arDeviationCount == arDeviationCount &&
            other.fileBoxEntryCount == fileBoxEntryCount &&
            other.cachedOfflineCount == cachedOfflineCount &&
            other.unreadChatCount == unreadChatCount &&
            other.unreadNotificationCount == unreadNotificationCount &&
            other.collectedInsightCount == collectedInsightCount);
  }

  @override
  int get hashCode => Object.hash(
        activeTab,
        tenantId,
        tenantName,
        workspaceId,
        userDisplayName,
        arSessionActive,
        arTaskTitle,
        arVisualMode,
        arOpacity,
        arTorchEnabled,
        arStationing,
        arDeviationCount,
        fileBoxEntryCount,
        cachedOfflineCount,
        unreadChatCount,
        unreadNotificationCount,
        collectedInsightCount,
      );
}

/// Executable mobile client command emitted by FyraHarness or [LocalIntentRouter].
@immutable
class MobileClientAction {
  const MobileClientAction({
    required this.actionId,
    required this.type,
    required this.label,
    this.params = const <String, Object?>{},
    this.requiresConfirmation = false,
    this.confirmationSummary,
    this.approvalId,
  });

  factory MobileClientAction.fromJson(
    Map<String, Object?> json, {
    bool defaultRequiresConfirmation = false,
  }) {
    final String type = _readString(json, const <String>['type', 'actionType']);
    final String actionId = _readString(
      json,
      const <String>['actionId', 'action_id', 'id'],
      fallback: 'act_${type.isEmpty ? 'unknown' : type}',
    );
    final String label = _readString(
      json,
      const <String>['label', 'title'],
      fallback: type,
    );
    final Object? rawReqConfirm =
        json['requiresConfirmation'] ?? json['requires_confirmation'];
    final bool requiresConfirmation = rawReqConfirm is bool
        ? rawReqConfirm
        : defaultRequiresConfirmation;

    return MobileClientAction(
      actionId: actionId,
      type: type,
      label: label,
      params: Map<String, Object?>.unmodifiable(
        _readMap(json, const <String>['params', 'arguments']),
      ),
      requiresConfirmation: requiresConfirmation,
      confirmationSummary: _readNullableString(
        json,
        const <String>['confirmationSummary', 'confirmation_summary', 'summary'],
      ),
      approvalId: _readNullableString(
        json,
        const <String>['approvalId', 'approval_id'],
      ),
    );
  }

  final String actionId;
  final String type;
  final String label;
  final Map<String, Object?> params;
  final bool requiresConfirmation;
  final String? confirmationSummary;
  final String? approvalId;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'actionId': actionId,
      'type': type,
      'label': label,
      'params': Map<String, Object?>.from(params),
      'requiresConfirmation': requiresConfirmation,
      if (confirmationSummary != null)
        'confirmationSummary': confirmationSummary,
      if (approvalId != null) 'approvalId': approvalId,
    };
  }

  MobileClientAction copyWith({
    String? actionId,
    String? type,
    String? label,
    Map<String, Object?>? params,
    bool? requiresConfirmation,
    String? confirmationSummary,
    String? approvalId,
  }) {
    return MobileClientAction(
      actionId: actionId ?? this.actionId,
      type: type ?? this.type,
      label: label ?? this.label,
      params: params ?? this.params,
      requiresConfirmation: requiresConfirmation ?? this.requiresConfirmation,
      confirmationSummary: confirmationSummary ?? this.confirmationSummary,
      approvalId: approvalId ?? this.approvalId,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is MobileClientAction &&
            other.actionId == actionId &&
            other.type == type &&
            other.label == label &&
            mapEquals(other.params, params) &&
            other.requiresConfirmation == requiresConfirmation &&
            other.confirmationSummary == confirmationSummary &&
            other.approvalId == approvalId);
  }

  @override
  int get hashCode => Object.hash(
        actionId,
        type,
        label,
        Object.hashAllUnordered(
          params.entries.map<Object?>(
            (MapEntry<String, Object?> e) => Object.hash(e.key, e.value),
          ),
        ),
        requiresConfirmation,
        confirmationSummary,
        approvalId,
      );
}

/// Outcome returned by the host app's action bus after executing a [MobileClientAction].
@immutable
class ActionExecutionResult {
  const ActionExecutionResult({
    required this.actionId,
    required this.ok,
    required this.summary,
    this.data = const <String, Object?>{},
  });

  final String actionId;
  final bool ok;
  final String summary;
  final Map<String, Object?> data;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'actionId': actionId,
      'ok': ok,
      'summary': summary,
      if (data.isNotEmpty) 'data': Map<String, Object?>.from(data),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is ActionExecutionResult &&
            other.actionId == actionId &&
            other.ok == ok &&
            other.summary == summary &&
            mapEquals(other.data, data));
  }

  @override
  int get hashCode => Object.hash(actionId, ok, summary, data.length);
}

/// Whether an assistant turn was planned by cloud FyraHarness Server Mode,
/// a direct OpenAI/DeepSeek-compatible LLM endpoint, or instantaneously routed
/// on-device.
enum CopilotExecutionSource {
  harnessServer,
  directLlm,
  localInstant,
}

/// Immutable message item rendered in the copilot conversation timeline.
@immutable
class CopilotTurnMessage {
  const CopilotTurnMessage({
    required this.id,
    required this.isUser,
    required this.text,
    this.spokenSummary,
    this.reasoning,
    this.toolSteps = const <String>[],
    this.actions = const <MobileClientAction>[],
    this.executionResults = const <ActionExecutionResult>[],
    this.pendingActions = const <MobileClientAction>[],
    this.attachments = const <CopilotAttachment>[],
    this.presetRole = CopilotPresetRole.chief,
    this.source = CopilotExecutionSource.localInstant,
    this.isStreaming = false,
    required this.timestamp,
  });

  final String id;
  final bool isUser;
  final String text;
  final String? spokenSummary;
  final String? reasoning;
  final List<String> toolSteps;
  final List<MobileClientAction> actions;
  final List<ActionExecutionResult> executionResults;
  final List<MobileClientAction> pendingActions;
  final List<CopilotAttachment> attachments;
  final CopilotPresetRole presetRole;
  final CopilotExecutionSource source;
  final bool isStreaming;
  final DateTime timestamp;

  CopilotTurnMessage copyWith({
    String? id,
    bool? isUser,
    String? text,
    String? spokenSummary,
    String? reasoning,
    List<String>? toolSteps,
    List<MobileClientAction>? actions,
    List<ActionExecutionResult>? executionResults,
    List<MobileClientAction>? pendingActions,
    List<CopilotAttachment>? attachments,
    CopilotPresetRole? presetRole,
    CopilotExecutionSource? source,
    bool? isStreaming,
    DateTime? timestamp,
  }) {
    return CopilotTurnMessage(
      id: id ?? this.id,
      isUser: isUser ?? this.isUser,
      text: text ?? this.text,
      spokenSummary: spokenSummary ?? this.spokenSummary,
      reasoning: reasoning ?? this.reasoning,
      toolSteps: toolSteps ?? this.toolSteps,
      actions: actions ?? this.actions,
      executionResults: executionResults ?? this.executionResults,
      pendingActions: pendingActions ?? this.pendingActions,
      attachments: attachments ?? this.attachments,
      presetRole: presetRole ?? this.presetRole,
      source: source ?? this.source,
      isStreaming: isStreaming ?? this.isStreaming,
      timestamp: timestamp ?? this.timestamp,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is CopilotTurnMessage &&
            other.id == id &&
            other.isUser == isUser &&
            other.text == text &&
            other.spokenSummary == spokenSummary &&
            other.reasoning == reasoning &&
            listEquals(other.toolSteps, toolSteps) &&
            listEquals(other.actions, actions) &&
            listEquals(other.executionResults, executionResults) &&
            listEquals(other.pendingActions, pendingActions) &&
            listEquals(other.attachments, attachments) &&
            other.presetRole == presetRole &&
            other.source == source &&
            other.isStreaming == isStreaming &&
            other.timestamp == timestamp);
  }

  @override
  int get hashCode => Object.hash(
        id,
        isUser,
        text,
        spokenSummary,
        reasoning,
        toolSteps.length,
        actions.length,
        executionResults.length,
        pendingActions.length,
        attachments.length,
        presetRole,
        source,
        isStreaming,
        timestamp,
      );
}

Map<String, Object?> _readMap(Map<String, Object?> json, List<String> keys) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is Map<Object?, Object?>) {
      final Map<String, Object?> out = <String, Object?>{};
      for (final MapEntry<Object?, Object?> entry in value.entries) {
        if (entry.key != null) {
          out[entry.key.toString()] = entry.value;
        }
      }
      return out;
    }
  }
  return const <String, Object?>{};
}

String _readString(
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

String? _readNullableString(Map<String, Object?> json, List<String> keys) {
  final String value = _readString(json, keys);
  return value.isEmpty ? null : value;
}
