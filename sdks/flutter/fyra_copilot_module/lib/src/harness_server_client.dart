import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'copilot_models.dart';
import 'trusted_bff_signer.dart';

/// Canonical FyraHarness Server Mode multiplexed remote endpoint path.
const String harnessRemoteMuxPath = '/api/remote.mux';

/// Mobile health probe endpoint on FyraHarness Server Mode.
const String harnessMobileHealthPath = '/api/v1/mobile/health';

/// Mobile streaming turn SSE endpoint on FyraHarness Server Mode.
const String harnessMobileTurnsPath = '/api/v1/mobile/turns';

/// Mobile human-in-the-loop approval submission endpoint prefix.
const String harnessMobileApprovalsPath = '/api/v1/mobile/approvals';

/// Single parsed SSE or JSON fallback frame emitted by [HarnessServerClient].
@immutable
class HarnessSseEvent {
  const HarnessSseEvent({
    required this.type,
    required this.data,
  });

  final String type;
  final Map<String, Object?> data;

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is HarnessSseEvent &&
            other.type == type &&
            mapEquals(other.data, data));
  }

  @override
  int get hashCode => Object.hash(type, data.length);

  @override
  String toString() => 'HarnessSseEvent(type: $type, data: $data)';
}

/// HTTP + SSE client talking to FyraHarness Server Mode endpoints
/// (both FyraBase suite mode and standalone non-FyraBase `trusted-bff` / `oidc` mode).
class HarnessServerClient {
  HarnessServerClient({
    http.Client? httpClient,
    Duration requestTimeout = const Duration(seconds: 25),
    HarnessAuthMode authMode = HarnessAuthMode.fyraxbase,
    Map<String, String>? authHeaders,
    Future<Map<String, String>> Function()? getAuthHeaders,
  })  : _httpClient = httpClient ?? http.Client(),
        _ownsClient = httpClient == null,
        _requestTimeout = requestTimeout,
        _authMode = authMode,
        _authHeaders = authHeaders == null
            ? const <String, String>{}
            : Map<String, String>.unmodifiable(authHeaders),
        _getAuthHeaders = getAuthHeaders;

  final http.Client _httpClient;
  final bool _ownsClient;
  final Duration _requestTimeout;
  final HarnessAuthMode _authMode;
  final Map<String, String> _authHeaders;
  final Future<Map<String, String>> Function()? _getAuthHeaders;

  HarnessAuthMode get authMode => _authMode;

  Future<Map<String, String>> _resolveAuthHeaders(String? accessToken) async {
    final Map<String, String> resolved = <String, String>{
      ..._authHeaders,
    };
    if (_getAuthHeaders != null) {
      final Map<String, String> dynamicHeaders = await _getAuthHeaders();
      resolved.addAll(dynamicHeaders);
    }
    if (accessToken != null &&
        accessToken.trim().isNotEmpty &&
        !resolved.keys.any((String k) => k.toLowerCase() == 'authorization')) {
      resolved['Authorization'] = 'Bearer ${accessToken.trim()}';
    }
    assertSafeClientAuthHeaders(resolved);
    return resolved;
  }

  static Uri? _buildDshUri(String baseUrl, String suffixPath) {
    final String trimmed = baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (trimmed.isEmpty) {
      return null;
    }
    final String normalizedSuffix =
        suffixPath.startsWith('/') ? suffixPath : '/$suffixPath';
    final String full = trimmed.endsWith('/api/dsh/v1')
        ? '$trimmed$normalizedSuffix'
        : '$trimmed/api/dsh/v1$normalizedSuffix';
    final Uri? parsed = Uri.tryParse(full);
    if (parsed == null ||
        !parsed.hasScheme ||
        (parsed.scheme != 'http' && parsed.scheme != 'https') ||
        parsed.host.isEmpty) {
      return null;
    }
    return parsed;
  }

  /// Probes `GET <baseUrl>/api/v1/mobile/health` and returns `true` when reachable.
  Future<bool> checkHealth({
    required String baseUrl,
    String? accessToken,
  }) async {
    final Uri? uri = _buildUri(baseUrl, harnessMobileHealthPath);
    if (uri == null) {
      return false;
    }
    try {
      final Map<String, String> headers = <String, String>{
        'Accept': 'application/json',
        if (accessToken != null && accessToken.trim().isNotEmpty)
          'Authorization': 'Bearer ${accessToken.trim()}',
      };
      final http.Response response = await _httpClient
          .get(uri, headers: headers)
          .timeout(_requestTimeout);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return false;
      }
      if (response.body.trim().isEmpty) {
        return true;
      }
      final Object? decoded = jsonDecode(response.body);
      if (decoded is Map<Object?, Object?> && decoded.containsKey('ok')) {
        return decoded['ok'] == true;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Streams a mobile copilot turn from `POST <baseUrl>/api/v1/mobile/turns`.
  ///
  /// Strictly decodes SSE `event:` / `data:` frames while transparently
  /// supporting plain JSON responses for non-streaming gateways.
  Stream<HarnessSseEvent> streamTurn({
    required String baseUrl,
    required String accessToken,
    required String prompt,
    required CopilotPresetRole role,
    required MobileScreenContext screenContext,
    String? sessionId,
    Map<String, Object?>? workspaceContext,
    Map<String, Object?>? scopeContext,
    String? model,
    String? deploymentRef,
    List<CopilotAttachment>? attachments,
  }) async* {
    final Uri? uri = _buildUri(baseUrl, harnessMobileTurnsPath);
    if (uri == null) {
      yield const HarnessSseEvent(
        type: 'error',
        data: <String, Object?>{
          'code': 'invalid_base_url',
          'message': 'Invalid FyraHarness server URL.',
        },
      );
      return;
    }

    final Map<String, String> authHeaders;
    try {
      authHeaders = await _resolveAuthHeaders(accessToken);
    } on HarnessSecurityException catch (error) {
      yield HarnessSseEvent(
        type: 'error',
        data: <String, Object?>{
          'code': error.code,
          'message': error.message,
        },
      );
      return;
    }

    final List<Map<String, Object?>> serializedAttachments =
        <Map<String, Object?>>[];
    if (attachments != null && attachments.isNotEmpty) {
      for (final CopilotAttachment item in attachments) {
        final CopilotAttachmentValidationResult verdict = item.validate();
        if (!verdict.ok) {
          yield HarnessSseEvent(
            type: 'error',
            data: <String, Object?>{
              'code': 'invalid_attachment',
              'message': verdict.reason ?? 'Invalid attachment.',
            },
          );
          return;
        }
        serializedAttachments.add(item.toJson());
      }
    }

    final http.Request request = http.Request('POST', uri);
    request.headers['Accept'] = 'text/event-stream';
    request.headers['Content-Type'] = 'application/json; charset=utf-8';
    request.headers.addAll(authHeaders);
    if (screenContext.tenantId.trim().isNotEmpty) {
      request.headers['X-Fyra-Tenant-Id'] = screenContext.tenantId.trim();
    }
    if (screenContext.workspaceId.trim().isNotEmpty) {
      request.headers['X-Fyra-Workspace-Id'] = screenContext.workspaceId.trim();
    }

    request.body = jsonEncode(<String, Object?>{
      'prompt': prompt,
      'presetId': role.presetId,
      'assistantId': role.assistantId,
      if (sessionId != null && sessionId.trim().isNotEmpty)
        'sessionId': sessionId.trim(),
      'screenContext': screenContext.toJson(),
      if (workspaceContext != null && workspaceContext.isNotEmpty)
        'workspace_context': workspaceContext,
      if (scopeContext != null && scopeContext.isNotEmpty)
        'scope_context': scopeContext,
      if (model != null && model.trim().isNotEmpty) 'model': model.trim(),
      if (deploymentRef != null && deploymentRef.trim().isNotEmpty)
        'deployment_ref': deploymentRef.trim(),
      if (serializedAttachments.isNotEmpty)
        'attachments': serializedAttachments,
    });

    final http.StreamedResponse response;
    try {
      response = await _httpClient.send(request).timeout(_requestTimeout);
    } catch (error) {
      yield HarnessSseEvent(
        type: 'error',
        data: <String, Object?>{
          'code': 'transport_error',
          'message': error.toString(),
        },
      );
      return;
    }

    final String contentType =
        (response.headers['content-type'] ?? '').toLowerCase();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final String bodyText = await response.stream.bytesToString();
      yield HarnessSseEvent(
        type: 'error',
        data: _buildHttpErrorData(response.statusCode, bodyText),
      );
      return;
    }

    if (contentType.contains('application/json') &&
        !contentType.contains('text/event-stream')) {
      final String bodyText = await response.stream.bytesToString();
      yield* _eventsFromJsonBody(bodyText);
      return;
    }

    String? currentEvent;
    final List<String> dataLines = <String>[];

    final Stream<String> lines =
        response.stream.transform(utf8.decoder).transform(const LineSplitter());

    await for (final String rawLine in lines) {
      if (rawLine.isEmpty) {
        final HarnessSseEvent? event =
            _flushSseFrame(currentEvent, dataLines);
        currentEvent = null;
        dataLines.clear();
        if (event != null) {
          yield event;
        }
        continue;
      }
      if (rawLine.startsWith(':')) {
        continue;
      }
      final int colonIndex = rawLine.indexOf(':');
      final String field;
      final String value;
      if (colonIndex == -1) {
        field = rawLine;
        value = '';
      } else {
        field = rawLine.substring(0, colonIndex);
        final String afterColon = rawLine.substring(colonIndex + 1);
        value = afterColon.startsWith(' ')
            ? afterColon.substring(1)
            : afterColon;
      }

      if (field == 'event') {
        currentEvent = value.trim();
      } else if (field == 'data') {
        dataLines.add(value);
      }
    }

    final HarnessSseEvent? trailing = _flushSseFrame(currentEvent, dataLines);
    if (trailing != null) {
      yield trailing;
    }
  }

  /// Submits a human-in-the-loop approval decision to
  /// `POST <baseUrl>/api/v1/mobile/approvals/<approvalId>`.
  Future<bool> submitApproval({
    required String baseUrl,
    required String accessToken,
    required String approvalId,
    required bool approved,
    String? reason,
  }) async {
    final String trimmedId = approvalId.trim();
    if (trimmedId.isEmpty) {
      return false;
    }
    final Uri? uri = _buildUri(
      baseUrl,
      '$harnessMobileApprovalsPath/${Uri.encodeComponent(trimmedId)}',
    );
    if (uri == null) {
      return false;
    }

    try {
      final Map<String, String> headers = <String, String>{
        'Content-Type': 'application/json; charset=utf-8',
        'Accept': 'application/json',
        if (accessToken.trim().isNotEmpty)
          'Authorization': 'Bearer ${accessToken.trim()}',
      };
      final Map<String, Object?> payload = <String, Object?>{
        'outcome': approved ? 'allowed-once' : 'rejected',
        if (reason != null && reason.trim().isNotEmpty)
          'reason': reason.trim(),
      };
      final http.Response response = await _httpClient
          .post(uri, headers: headers, body: jsonEncode(payload))
          .timeout(_requestTimeout);
      return response.statusCode >= 200 && response.statusCode < 300;
    } catch (_) {
      return false;
    }
  }

  /// Lists server-persisted sessions from `GET <dshBase>/sessions`.
  Future<List<HarnessSessionSummary>> listSessions({
    required String baseUrl,
    String accessToken = '',
    bool includeArchived = true,
    int limit = 50,
  }) async {
    final Uri? base = _buildDshUri(baseUrl, '/sessions');
    if (base == null) {
      return const <HarnessSessionSummary>[];
    }
    final Uri uri = base.replace(
      queryParameters: <String, String>{
        'limit': limit.toString(),
        'include_archived': includeArchived ? 'true' : 'false',
      },
    );
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
      ...await _resolveAuthHeaders(accessToken),
    };
    final http.Response response =
        await _httpClient.get(uri, headers: headers).timeout(_requestTimeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return const <HarnessSessionSummary>[];
    }
    final Object? decoded = jsonDecode(response.body);
    final List<Object?> rawItems = decoded is Map<Object?, Object?>
        ? ((decoded['sessions'] ?? decoded['items']) as List<Object?>? ??
            const <Object?>[])
        : (decoded is List<Object?> ? decoded : const <Object?>[]);
    return rawItems
        .whereType<Map<Object?, Object?>>()
        .map((Map<Object?, Object?> m) =>
            HarnessSessionSummary.fromJson(_normalizeMap(m)))
        .where((HarnessSessionSummary s) => s.sessionId.isNotEmpty)
        .toList(growable: false);
  }

  /// Archives, restores, or pins a session via `PATCH <dshBase>/sessions/:id`.
  Future<HarnessSessionSummary?> archiveSession({
    required String baseUrl,
    String accessToken = '',
    required String sessionId,
    required bool archived,
    bool? pinned,
    String? title,
  }) async {
    final String id = sessionId.trim();
    if (id.isEmpty) {
      return null;
    }
    final Uri? uri = _buildDshUri(
      baseUrl,
      '/sessions/${Uri.encodeComponent(id)}',
    );
    if (uri == null) {
      return null;
    }
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json; charset=utf-8',
      ...await _resolveAuthHeaders(accessToken),
    };
    final Map<String, Object?> payload = <String, Object?>{
      'archived': archived,
      if (pinned != null) 'pinned': pinned,
      if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
    };
    final http.Response response = await _httpClient
        .patch(uri, headers: headers, body: jsonEncode(payload))
        .timeout(_requestTimeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return null;
    }
    final Object? decoded = jsonDecode(response.body);
    if (decoded is Map<Object?, Object?>) {
      final Map<String, Object?> root = _normalizeMap(decoded);
      final Object? nested = root['session'];
      if (nested is Map<Object?, Object?>) {
        return HarnessSessionSummary.fromJson(_normalizeMap(nested));
      }
      return HarnessSessionSummary.fromJson(root);
    }
    return null;
  }

  /// Permanently deletes a session via `DELETE <dshBase>/sessions/:id`.
  Future<bool> deleteSession({
    required String baseUrl,
    String accessToken = '',
    required String sessionId,
  }) async {
    final String id = sessionId.trim();
    if (id.isEmpty) {
      return false;
    }
    final Uri? uri = _buildDshUri(
      baseUrl,
      '/sessions/${Uri.encodeComponent(id)}',
    );
    if (uri == null) {
      return false;
    }
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
      ...await _resolveAuthHeaders(accessToken),
    };
    final http.Response response = await _httpClient
        .delete(uri, headers: headers)
        .timeout(_requestTimeout);
    return response.statusCode >= 200 && response.statusCode < 300;
  }

  /// Fetches available AI models from `GET <dshBase>/models`.
  Future<List<HarnessModelOption>> listModels({
    required String baseUrl,
    String accessToken = '',
  }) async {
    final Uri? uri = _buildDshUri(baseUrl, '/models');
    if (uri == null) {
      return const <HarnessModelOption>[];
    }
    final Map<String, String> headers = <String, String>{
      'Accept': 'application/json',
      ...await _resolveAuthHeaders(accessToken),
    };
    final http.Response response =
        await _httpClient.get(uri, headers: headers).timeout(_requestTimeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return const <HarnessModelOption>[];
    }
    final Object? decoded = jsonDecode(response.body);
    final List<Object?> rawItems = decoded is Map<Object?, Object?>
        ? ((decoded['models'] ?? decoded['items'] ?? decoded['data'])
                as List<Object?>? ??
            const <Object?>[])
        : (decoded is List<Object?> ? decoded : const <Object?>[]);
    return rawItems
        .whereType<Map<Object?, Object?>>()
        .map((Map<Object?, Object?> m) =>
            HarnessModelOption.fromJson(_normalizeMap(m)))
        .where((HarnessModelOption m) => m.model.isNotEmpty || m.id.isNotEmpty)
        .toList(growable: false);
  }

  /// Releases the underlying HTTP client if owned by this instance.
  void close() {
    if (_ownsClient) {
      _httpClient.close();
    }
  }

  static Uri? _buildUri(String baseUrl, String path) {
    final String trimmed = baseUrl.trim();
    if (trimmed.isEmpty) {
      return null;
    }
    final String normalizedBase = trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
    final Uri? parsed = Uri.tryParse('$normalizedBase$path');
    if (parsed == null ||
        !parsed.hasScheme ||
        (parsed.scheme != 'http' && parsed.scheme != 'https') ||
        parsed.host.isEmpty) {
      return null;
    }
    return parsed;
  }

  static HarnessSseEvent? _flushSseFrame(
    String? eventName,
    List<String> dataLines,
  ) {
    if (dataLines.isEmpty && (eventName == null || eventName.isEmpty)) {
      return null;
    }
    final String rawPayload = dataLines.join('\n').trim();
    if (rawPayload == '[DONE]') {
      return const HarnessSseEvent(
        type: 'done',
        data: <String, Object?>{},
      );
    }

    Map<String, Object?> payloadMap = const <String, Object?>{};
    if (rawPayload.isNotEmpty) {
      try {
        final Object? decoded = jsonDecode(rawPayload);
        if (decoded is Map<Object?, Object?>) {
          payloadMap = _normalizeMap(decoded);
        } else {
          payloadMap = <String, Object?>{'text': decoded?.toString() ?? ''};
        }
      } catch (_) {
        payloadMap = <String, Object?>{'text': rawPayload};
      }
    }

    final String resolvedType = (eventName != null && eventName.isNotEmpty)
        ? eventName
        : _extractFallbackType(payloadMap);
    return HarnessSseEvent(
      type: resolvedType,
      data: Map<String, Object?>.unmodifiable(payloadMap),
    );
  }

  static Stream<HarnessSseEvent> _eventsFromJsonBody(String bodyText) async* {
    final String trimmed = bodyText.trim();
    if (trimmed.isEmpty) {
      yield const HarnessSseEvent(type: 'done', data: <String, Object?>{});
      return;
    }
    final Object? decoded;
    try {
      decoded = jsonDecode(trimmed);
    } catch (error) {
      yield HarnessSseEvent(
        type: 'error',
        data: <String, Object?>{
          'code': 'invalid_json',
          'message': error.toString(),
        },
      );
      return;
    }

    if (decoded is! Map<Object?, Object?>) {
      yield HarnessSseEvent(
        type: 'delta',
        data: <String, Object?>{'text': trimmed},
      );
      yield const HarnessSseEvent(type: 'done', data: <String, Object?>{});
      return;
    }

    final Map<String, Object?> root = _normalizeMap(decoded);
    if (root['error'] != null) {
      final Object? err = root['error'];
      yield HarnessSseEvent(
        type: 'error',
        data: err is Map<Object?, Object?>
            ? _normalizeMap(err)
            : <String, Object?>{'message': err.toString()},
      );
      return;
    }

    final Object? reasoning = root['reasoning'];
    if (reasoning is String && reasoning.trim().isNotEmpty) {
      yield HarnessSseEvent(
        type: 'reasoning',
        data: <String, Object?>{'text': reasoning.trim()},
      );
    }

    final Object? rawSteps = root['toolSteps'] ?? root['tool_steps'];
    if (rawSteps is List<Object?>) {
      for (final Object? item in rawSteps) {
        if (item is String && item.trim().isNotEmpty) {
          yield HarnessSseEvent(
            type: 'tool_step',
            data: <String, Object?>{'step': item.trim()},
          );
        }
      }
    }

    final Object? rawActions =
        root['actions'] ?? root['clientActions'] ?? root['client_actions'];
    if (rawActions is List<Object?>) {
      for (final Object? item in rawActions) {
        if (item is Map<Object?, Object?>) {
          final Map<String, Object?> actionMap = _normalizeMap(item);
          final bool needsConfirm = actionMap['requiresConfirmation'] == true ||
              actionMap['requires_confirmation'] == true;
          yield HarnessSseEvent(
            type: needsConfirm ? 'approval_required' : 'client_action',
            data: actionMap,
          );
        }
      }
    }

    final Object? rawApprovals =
        root['approvals'] ?? root['pendingActions'] ?? root['pending_actions'];
    if (rawApprovals is List<Object?>) {
      for (final Object? item in rawApprovals) {
        if (item is Map<Object?, Object?>) {
          yield HarnessSseEvent(
            type: 'approval_required',
            data: _normalizeMap(item),
          );
        }
      }
    }

    final Object? reply =
        root['text'] ?? root['replyText'] ?? root['reply'] ?? root['message'];
    if (reply is String && reply.isNotEmpty) {
      yield HarnessSseEvent(
        type: 'delta',
        data: <String, Object?>{'text': reply},
      );
    }

    yield HarnessSseEvent(
      type: 'done',
      data: <String, Object?>{
        if (root['spokenSummary'] != null)
          'spokenSummary': root['spokenSummary'],
        if (root['spoken_summary'] != null)
          'spokenSummary': root['spoken_summary'],
        if (root['sessionId'] != null) 'sessionId': root['sessionId'],
        if (root['session_id'] != null) 'sessionId': root['session_id'],
        if (root['presetId'] != null) 'presetId': root['presetId'],
      },
    );
  }

  static Map<String, Object?> _buildHttpErrorData(
    int statusCode,
    String bodyText,
  ) {
    String message = 'FyraHarness server returned HTTP $statusCode.';
    String code = 'http_$statusCode';
    if (bodyText.trim().isNotEmpty) {
      try {
        final Object? decoded = jsonDecode(bodyText);
        if (decoded is Map<Object?, Object?>) {
          final Map<String, Object?> map = _normalizeMap(decoded);
          final Object? msg = map['message'] ?? map['error_description'];
          final Object? errCode = map['code'] ?? map['error'];
          if (msg is String && msg.trim().isNotEmpty) {
            message = msg.trim();
          }
          if (errCode is String && errCode.trim().isNotEmpty) {
            code = errCode.trim();
          }
        }
      } catch (_) {
        // Keep default status code message.
      }
    }
    return <String, Object?>{
      'statusCode': statusCode,
      'code': code,
      'message': message,
    };
  }

  static String _extractFallbackType(Map<String, Object?> data) {
    final Object? raw = data['type'] ?? data['event'];
    if (raw is String && raw.trim().isNotEmpty) {
      return raw.trim();
    }
    return 'delta';
  }

  static Map<String, Object?> _normalizeMap(Map<Object?, Object?> raw) {
    final Map<String, Object?> out = <String, Object?>{};
    for (final MapEntry<Object?, Object?> entry in raw.entries) {
      if (entry.key != null) {
        out[entry.key.toString()] = entry.value;
      }
    }
    return out;
  }
}
