import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'models.dart';
import 'pkce.dart';

/// Persistence boundary for the active [FyraAuthSession].
///
/// Platform shells may back this interface with OS keystore / keychain storage,
/// an app-private file via [FileTokenStore], or [MemoryTokenStore] in tests.
abstract interface class SecureTokenStore {
  Future<FyraAuthSession?> readSession();

  Future<void> writeSession(FyraAuthSession session);

  Future<void> clearSession();
}

/// In-memory [SecureTokenStore] suitable for tests and ephemeral sessions.
class MemoryTokenStore implements SecureTokenStore {
  MemoryTokenStore([FyraAuthSession? initialSession])
      : _session = initialSession;

  FyraAuthSession? _session;

  @override
  Future<FyraAuthSession?> readSession() async => _session;

  @override
  Future<void> writeSession(FyraAuthSession session) async {
    _session = session;
  }

  @override
  Future<void> clearSession() async {
    _session = null;
  }
}

/// File-backed [SecureTokenStore] that persists [FyraAuthSession] JSON into an
/// app-private file using atomic write-to-temp + rename semantics so crashes
/// or power loss never leave half-written session data.
class FileTokenStore implements SecureTokenStore {
  FileTokenStore({required this.filePath}) {
    if (filePath.trim().isEmpty) {
      throw ArgumentError.value(filePath, 'filePath', 'must not be empty');
    }
    if (filePath.contains('\x00')) {
      throw ArgumentError.value(
        filePath,
        'filePath',
        'must not contain null bytes',
      );
    }
  }

  /// Path to the app-private JSON file storing the serialized session.
  final String filePath;

  Future<void> _serialQueue = Future<void>.value();

  @override
  Future<FyraAuthSession?> readSession() {
    return _synchronized<FyraAuthSession?>(() async {
      final File target = File(filePath);
      if (!await target.exists()) {
        return null;
      }
      try {
        final String raw = await target.readAsString(encoding: utf8);
        if (raw.trim().isEmpty) {
          return null;
        }
        final Object? decoded = jsonDecode(raw);
        if (decoded is! Map<Object?, Object?>) {
          return null;
        }
        final Map<String, Object?> jsonMap = <String, Object?>{};
        for (final MapEntry<Object?, Object?> entry in decoded.entries) {
          final Object? key = entry.key;
          if (key != null) {
            jsonMap[key.toString()] = entry.value;
          }
        }
        final FyraAuthSession session = FyraAuthSession.fromJson(jsonMap);
        if (session.accessToken.isEmpty) {
          return null;
        }
        return session;
      } on FormatException {
        return null;
      } on FileSystemException {
        return null;
      }
    });
  }

  @override
  Future<void> writeSession(FyraAuthSession session) {
    return _synchronized<void>(() async {
      final File target = File(filePath);
      final Directory parentDir = target.parent;
      if (!await parentDir.exists()) {
        await parentDir.create(recursive: true);
      }
      final String nonce = PkceGenerator.randomUrlSafeToken(byteLength: 8);
      final File tempFile = File('$filePath.$nonce.tmp');
      final String payload = jsonEncode(session.toJson());
      try {
        await tempFile.writeAsString(payload, encoding: utf8, flush: true);
        await tempFile.rename(target.path);
      } catch (_) {
        if (await tempFile.exists()) {
          try {
            await tempFile.delete();
          } on FileSystemException {
            // Best-effort cleanup of temp file on failure.
          }
        }
        rethrow;
      }
    });
  }

  @override
  Future<void> clearSession() {
    return _synchronized<void>(() async {
      final File target = File(filePath);
      if (await target.exists()) {
        await target.delete();
      }
    });
  }

  Future<T> _synchronized<T>(Future<T> Function() action) {
    final Completer<T> completer = Completer<T>();
    _serialQueue = _serialQueue.then<void>((_) async {
      try {
        final T result = await action();
        completer.complete(result);
      } catch (error, stackTrace) {
        completer.completeError(error, stackTrace);
      }
    });
    return completer.future;
  }
}
