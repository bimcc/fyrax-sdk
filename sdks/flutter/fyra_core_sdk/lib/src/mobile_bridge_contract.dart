import 'package:meta/meta.dart';

/// Canonical FyraX / FyraXCode iframe SSO handshake protocol identifier.
const String fyraMfeProtocol = 'fyra.mfe.v1';

/// Canonical FyraX-Mobile WebView <-> native shell RPC bridge protocol.
const String fyraMobileBridgeProtocol = 'fyra.mobile.v1';

/// Canonical cross-module FileBox share card schema for FyraChat.
const String fileBoxShareCardSchema = 'fyra.filebox.card.v1';

/// Canonical cross-module Guava AR deviation card schema for FyraChat.
const String guavaArDeviationCardSchema = 'fyra.ar.deviation.v1';

/// Request envelope sent across the `fyra.mobile.v1` native WebView bridge.
@immutable
class MobileBridgeRequest {
  const MobileBridgeRequest({
    this.protocol = fyraMobileBridgeProtocol,
    required this.requestId,
    required this.method,
    this.params = const <String, Object?>{},
  });

  factory MobileBridgeRequest.fromJson(Map<String, Object?> json) {
    final String protocol = _readString(
      json,
      const <String>['protocol'],
      fallback: fyraMobileBridgeProtocol,
    );
    final String requestId = _readString(
      json,
      const <String>['requestId', 'request_id'],
    );
    final String method = _readString(json, const <String>['method']);
    if (requestId.isEmpty) {
      throw const FormatException(
        'MobileBridgeRequest requires a non-empty requestId.',
      );
    }
    if (method.isEmpty) {
      throw const FormatException(
        'MobileBridgeRequest requires a non-empty method.',
      );
    }
    final Map<String, Object?> params = _readMap(
      json,
      const <String>['params'],
    );
    return MobileBridgeRequest(
      protocol: protocol,
      requestId: requestId,
      method: method,
      params: Map<String, Object?>.unmodifiable(params),
    );
  }

  final String protocol;
  final String requestId;
  final String method;
  final Map<String, Object?> params;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'protocol': protocol,
      'requestId': requestId,
      'method': method,
      'params': Map<String, Object?>.from(params),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is MobileBridgeRequest &&
            other.protocol == protocol &&
            other.requestId == requestId &&
            other.method == method &&
            _mapEquals(other.params, params));
  }

  @override
  int get hashCode => Object.hash(
        protocol,
        requestId,
        method,
        Object.hashAllUnordered(
          params.entries.map<Object?>(
            (MapEntry<String, Object?> e) => Object.hash(e.key, e.value),
          ),
        ),
      );

  @override
  String toString() =>
      'MobileBridgeRequest(protocol: $protocol, requestId: $requestId, method: $method)';
}

/// Response envelope returned across the `fyra.mobile.v1` native WebView bridge.
@immutable
class MobileBridgeResponse {
  const MobileBridgeResponse({
    this.protocol = fyraMobileBridgeProtocol,
    required this.requestId,
    required this.ok,
    this.data,
    this.errorCode,
    this.errorMessage,
  });

  factory MobileBridgeResponse.success(String requestId, Object? data) {
    return MobileBridgeResponse(
      requestId: requestId,
      ok: true,
      data: data,
    );
  }

  factory MobileBridgeResponse.failure(
    String requestId,
    String code,
    String message,
  ) {
    return MobileBridgeResponse(
      requestId: requestId,
      ok: false,
      errorCode: code,
      errorMessage: message,
    );
  }

  factory MobileBridgeResponse.fromJson(Map<String, Object?> json) {
    final String protocol = _readString(
      json,
      const <String>['protocol'],
      fallback: fyraMobileBridgeProtocol,
    );
    final String requestId = _readString(
      json,
      const <String>['requestId', 'request_id'],
    );
    final Object? rawOk = json['ok'];
    final bool ok = rawOk is bool && rawOk;
    return MobileBridgeResponse(
      protocol: protocol,
      requestId: requestId,
      ok: ok,
      data: json['data'],
      errorCode: _readNullableString(
        json,
        const <String>['errorCode', 'error_code'],
      ),
      errorMessage: _readNullableString(
        json,
        const <String>['errorMessage', 'error_message'],
      ),
    );
  }

  final String protocol;
  final String requestId;
  final bool ok;
  final Object? data;
  final String? errorCode;
  final String? errorMessage;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'protocol': protocol,
      'requestId': requestId,
      'ok': ok,
      if (data != null) 'data': data,
      if (errorCode != null) 'errorCode': errorCode,
      if (errorMessage != null) 'errorMessage': errorMessage,
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is MobileBridgeResponse &&
            other.protocol == protocol &&
            other.requestId == requestId &&
            other.ok == ok &&
            other.data == data &&
            other.errorCode == errorCode &&
            other.errorMessage == errorMessage);
  }

  @override
  int get hashCode =>
      Object.hash(protocol, requestId, ok, data, errorCode, errorMessage);

  @override
  String toString() =>
      'MobileBridgeResponse(requestId: $requestId, ok: $ok, errorCode: $errorCode)';
}

/// Strict origin allowlist validator for `fyra.mfe.v1` and `fyra.mobile.v1`
/// WebView/iframe postMessage bridges.
///
/// Explicitly forbids wildcards (`*`), opaque `'null'` origins, `javascript:`,
/// `file:`, `data:`, embedded userinfo credentials, and non-HTTP(S) schemes.
abstract final class OriginTrustPolicy {
  /// Returns `true` iff [origin] is a valid canonical `http` or `https` origin
  /// matching an exact valid entry in [allowlist].
  static bool isAllowedOrigin(String origin, List<String> allowlist) {
    final String? normalizedCandidate = normalizeOrigin(origin);
    if (normalizedCandidate == null) {
      return false;
    }
    for (final String entry in allowlist) {
      final String? normalizedAllowed = normalizeOrigin(entry);
      if (normalizedAllowed != null &&
          normalizedAllowed == normalizedCandidate) {
        return true;
      }
    }
    return false;
  }

  /// Normalizes a strict `http`/`https` origin to `<scheme>://<host>[:<port>]`
  /// (omitting default ports 80/443), or returns `null` if invalid/forbidden.
  static String? normalizeOrigin(String raw) {
    final String trimmed = raw.trim();
    if (trimmed.isEmpty ||
        trimmed == '*' ||
        trimmed.toLowerCase() == 'null' ||
        trimmed.contains('*') ||
        trimmed.contains(RegExp(r'\s'))) {
      return null;
    }
    final Uri? uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme || !uri.hasAuthority) {
      return null;
    }
    final String scheme = uri.scheme.toLowerCase();
    if (scheme != 'https' && scheme != 'http') {
      return null;
    }
    if (uri.userInfo.isNotEmpty || uri.host.isEmpty) {
      return null;
    }
    if (uri.hasQuery ||
        uri.hasFragment ||
        (uri.path.isNotEmpty && uri.path != '/')) {
      return null;
    }
    final String host = uri.host.toLowerCase();
    final bool isDefaultPort = !uri.hasPort ||
        (scheme == 'https' && uri.port == 443) ||
        (scheme == 'http' && uri.port == 80);
    final String formattedHost =
        host.contains(':') && !host.startsWith('[') ? '[$host]' : host;
    return isDefaultPort
        ? '$scheme://$formattedHost'
        : '$scheme://$formattedHost:${uri.port}';
  }
}

/// Lightweight canonical cross-module card payload passed between FyraFileBox,
/// Guava AR, and FyraChat inside the universal FyraX-Mobile shell.
@immutable
class CrossModuleShareCard {
  const CrossModuleShareCard({
    required this.schema,
    required this.cardId,
    required this.kind,
    required this.title,
    this.subtitle = '',
    this.bodyMarkdown = '',
    this.tone = 'info',
    this.fields = const <Map<String, String>>[],
    this.actions = const <Map<String, String>>[],
    this.meta = const <String, Object?>{},
  });

  factory CrossModuleShareCard.fromJson(Map<String, Object?> json) {
    final Object? nestedContent = json['content'];
    final Map<String, Object?> source =
        nestedContent is Map<Object?, Object?>
            ? _normalizeMap(nestedContent)
            : json;
    return CrossModuleShareCard(
      schema: _readString(source, const <String>['schema']),
      cardId: _readString(source, const <String>['cardId', 'card_id']),
      kind: _readString(source, const <String>['kind']),
      title: _readString(source, const <String>['title']),
      subtitle: _readString(source, const <String>['subtitle']),
      bodyMarkdown: _readString(
        source,
        const <String>['bodyMarkdown', 'body_markdown'],
      ),
      tone: _readString(source, const <String>['tone'], fallback: 'info'),
      fields: List<Map<String, String>>.unmodifiable(
        _readStringMapList(source, const <String>['fields']),
      ),
      actions: List<Map<String, String>>.unmodifiable(
        _readStringMapList(source, const <String>['actions']),
      ),
      meta: Map<String, Object?>.unmodifiable(
        _readMap(source, const <String>['meta']),
      ),
    );
  }

  final String schema;
  final String cardId;
  final String kind;
  final String title;
  final String subtitle;
  final String bodyMarkdown;
  final String tone;
  final List<Map<String, String>> fields;
  final List<Map<String, String>> actions;
  final Map<String, Object?> meta;

  /// Produces a canonical `interactive_card` message payload ready to send
  /// directly into FyraChat.
  Map<String, Object?> toChatMessagePayload() {
    final String? sourceApp = kind == 'filebox_share'
        ? 'fyra-filebox'
        : (kind == 'guava_ar_deviation' ? 'guava-ar' : null);
    return <String, Object?>{
      'msg_type': 'interactive_card',
      'content': <String, Object?>{
        'schema': schema,
        'card_id': cardId,
        'kind': kind,
        'title': title,
        'subtitle': subtitle,
        'body_markdown': bodyMarkdown,
        'tone': tone,
        'status': 'pending',
        if (sourceApp != null) 'source_app': sourceApp,
        'fields': fields
            .map<Map<String, String>>(
              (Map<String, String> item) => Map<String, String>.from(item),
            )
            .toList(growable: false),
        'actions': actions
            .map<Map<String, String>>(
              (Map<String, String> item) => Map<String, String>.from(item),
            )
            .toList(growable: false),
        'meta': Map<String, Object?>.from(meta),
      },
    };
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'schema': schema,
      'cardId': cardId,
      'kind': kind,
      'title': title,
      'subtitle': subtitle,
      'bodyMarkdown': bodyMarkdown,
      'tone': tone,
      'fields': fields
          .map<Map<String, String>>(
            (Map<String, String> item) => Map<String, String>.from(item),
          )
          .toList(growable: false),
      'actions': actions
          .map<Map<String, String>>(
            (Map<String, String> item) => Map<String, String>.from(item),
          )
          .toList(growable: false),
      'meta': Map<String, Object?>.from(meta),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is CrossModuleShareCard &&
            other.schema == schema &&
            other.cardId == cardId &&
            other.kind == kind &&
            other.title == title &&
            other.subtitle == subtitle &&
            other.bodyMarkdown == bodyMarkdown &&
            other.tone == tone &&
            _stringMapListEquals(other.fields, fields) &&
            _stringMapListEquals(other.actions, actions) &&
            _mapEquals(other.meta, meta));
  }

  @override
  int get hashCode => Object.hash(
        schema,
        cardId,
        kind,
        title,
        subtitle,
        bodyMarkdown,
        tone,
        fields.length,
        actions.length,
        meta.length,
      );

  @override
  String toString() =>
      'CrossModuleShareCard(schema: $schema, cardId: $cardId, kind: $kind, title: $title)';
}

Map<String, Object?> _normalizeMap(Map<Object?, Object?> raw) {
  final Map<String, Object?> out = <String, Object?>{};
  for (final MapEntry<Object?, Object?> entry in raw.entries) {
    final Object? key = entry.key;
    if (key != null) {
      out[key.toString()] = entry.value;
    }
  }
  return out;
}

Map<String, Object?> _readMap(Map<String, Object?> json, List<String> keys) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is Map<Object?, Object?>) {
      return _normalizeMap(value);
    }
  }
  return const <String, Object?>{};
}

List<Map<String, String>> _readStringMapList(
  Map<String, Object?> json,
  List<String> keys,
) {
  for (final String key in keys) {
    final Object? value = json[key];
    if (value is List<Object?>) {
      final List<Map<String, String>> out = <Map<String, String>>[];
      for (final Object? entry in value) {
        if (entry is Map<Object?, Object?>) {
          final Map<String, String> item = <String, String>{};
          for (final MapEntry<Object?, Object?> pair in entry.entries) {
            final Object? k = pair.key;
            final Object? v = pair.value;
            if (k != null && v != null) {
              item[k.toString()] = v.toString();
            }
          }
          out.add(Map<String, String>.unmodifiable(item));
        }
      }
      return out;
    }
  }
  return const <Map<String, String>>[];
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

bool _mapEquals(Map<String, Object?> a, Map<String, Object?> b) {
  if (identical(a, b)) {
    return true;
  }
  if (a.length != b.length) {
    return false;
  }
  for (final MapEntry<String, Object?> entry in a.entries) {
    if (!b.containsKey(entry.key) || b[entry.key] != entry.value) {
      return false;
    }
  }
  return true;
}

bool _stringMapListEquals(
  List<Map<String, String>> a,
  List<Map<String, String>> b,
) {
  if (identical(a, b)) {
    return true;
  }
  if (a.length != b.length) {
    return false;
  }
  for (int i = 0; i < a.length; i++) {
    final Map<String, String> ma = a[i];
    final Map<String, String> mb = b[i];
    if (ma.length != mb.length) {
      return false;
    }
    for (final MapEntry<String, String> entry in ma.entries) {
      if (mb[entry.key] != entry.value) {
        return false;
      }
    }
  }
  return true;
}
