import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:meta/meta.dart';

import 'pkce.dart';

/// Category of an offline asset managed by [OfflineAssetVault].
enum OfflineAssetKind {
  gvaModel,
  arPack,
  document,
  other,
}

/// Immutable metadata record persisted inside `vault_manifest.json` for a
/// cached offline file or registered local directory.
@immutable
class OfflineAssetRecord {
  const OfflineAssetRecord({
    required this.assetId,
    required this.tenantId,
    required this.workspaceId,
    required this.name,
    required this.kind,
    required this.localPath,
    required this.sizeBytes,
    required this.sha256Hex,
    this.sourceEntryId,
    this.sourceRevision,
    required this.syncedAt,
  });

  factory OfflineAssetRecord.fromJson(Map<String, Object?> json) {
    return OfflineAssetRecord(
      assetId: _readString(json, const <String>['assetId', 'asset_id']),
      tenantId: _readString(json, const <String>['tenantId', 'tenant_id']),
      workspaceId: _readString(
        json,
        const <String>['workspaceId', 'workspace_id'],
      ),
      name: _readString(json, const <String>['name', 'fileName', 'file_name']),
      kind: _parseAssetKind(
        _readString(json, const <String>['kind'], fallback: 'other'),
      ),
      localPath: _readString(json, const <String>['localPath', 'local_path']),
      sizeBytes: _readInt(json, const <String>['sizeBytes', 'size_bytes']),
      sha256Hex: _readString(json, const <String>['sha256Hex', 'sha256_hex']),
      sourceEntryId: _readNullableString(
        json,
        const <String>['sourceEntryId', 'source_entry_id'],
      ),
      sourceRevision: _readNullableString(
        json,
        const <String>['sourceRevision', 'source_revision'],
      ),
      syncedAt: _readDateTime(
        json,
        const <String>['syncedAt', 'synced_at'],
        fallback: DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      ),
    );
  }

  final String assetId;
  final String tenantId;
  final String workspaceId;
  final String name;
  final OfflineAssetKind kind;
  final String localPath;
  final int sizeBytes;
  final String sha256Hex;
  final String? sourceEntryId;
  final String? sourceRevision;
  final DateTime syncedAt;

  OfflineAssetRecord copyWith({
    String? assetId,
    String? tenantId,
    String? workspaceId,
    String? name,
    OfflineAssetKind? kind,
    String? localPath,
    int? sizeBytes,
    String? sha256Hex,
    String? sourceEntryId,
    String? sourceRevision,
    DateTime? syncedAt,
    bool clearSourceEntryId = false,
    bool clearSourceRevision = false,
  }) {
    return OfflineAssetRecord(
      assetId: assetId ?? this.assetId,
      tenantId: tenantId ?? this.tenantId,
      workspaceId: workspaceId ?? this.workspaceId,
      name: name ?? this.name,
      kind: kind ?? this.kind,
      localPath: localPath ?? this.localPath,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      sha256Hex: sha256Hex ?? this.sha256Hex,
      sourceEntryId:
          clearSourceEntryId ? null : (sourceEntryId ?? this.sourceEntryId),
      sourceRevision:
          clearSourceRevision ? null : (sourceRevision ?? this.sourceRevision),
      syncedAt: syncedAt ?? this.syncedAt,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'assetId': assetId,
      'tenantId': tenantId,
      'workspaceId': workspaceId,
      'name': name,
      'kind': kind.name,
      'localPath': localPath,
      'sizeBytes': sizeBytes,
      'sha256Hex': sha256Hex,
      if (sourceEntryId != null) 'sourceEntryId': sourceEntryId,
      if (sourceRevision != null) 'sourceRevision': sourceRevision,
      'syncedAt': syncedAt.toUtc().toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is OfflineAssetRecord &&
            other.assetId == assetId &&
            other.tenantId == tenantId &&
            other.workspaceId == workspaceId &&
            other.name == name &&
            other.kind == kind &&
            other.localPath == localPath &&
            other.sizeBytes == sizeBytes &&
            other.sha256Hex == sha256Hex &&
            other.sourceEntryId == sourceEntryId &&
            other.sourceRevision == sourceRevision &&
            other.syncedAt.toUtc() == syncedAt.toUtc());
  }

  @override
  int get hashCode => Object.hash(
        assetId,
        tenantId,
        workspaceId,
        name,
        kind,
        localPath,
        sizeBytes,
        sha256Hex,
        sourceEntryId,
        sourceRevision,
        syncedAt.toUtc(),
      );

  @override
  String toString() =>
      'OfflineAssetRecord(assetId: $assetId, kind: ${kind.name}, '
      'sizeBytes: $sizeBytes, tenantId: $tenantId, workspaceId: $workspaceId)';
}

/// Workspace-isolated offline asset store with SHA-256 verification, atomic
/// `vault_manifest.json` persistence, and strict path-traversal / symlink
/// containment enforcement.
///
/// Storage layout:
/// `<rootDirPath>/<tenantId>/<workspaceId>/<assetId>/<fileName>`
class OfflineAssetVault {
  OfflineAssetVault({required String rootDirPath})
      : _rootDirPath = rootDirPath {
    if (rootDirPath.trim().isEmpty) {
      throw ArgumentError.value(
        rootDirPath,
        'rootDirPath',
        'must not be empty',
      );
    }
    if (rootDirPath.contains('\x00')) {
      throw ArgumentError.value(
        rootDirPath,
        'rootDirPath',
        'must not contain null bytes',
      );
    }
  }

  static const String _manifestFileName = 'vault_manifest.json';
  static final RegExp _sha256HexPattern = RegExp(r'^[0-9a-f]{64}$');

  final String _rootDirPath;
  final Map<String, OfflineAssetRecord> _records =
      <String, OfflineAssetRecord>{};

  String? _resolvedRootPath;
  bool _initialized = false;
  Future<void> _serialQueue = Future<void>.value();

  /// Configured root directory path of this vault.
  String get rootDirPath => _rootDirPath;

  /// Creates the vault root directory if needed, resolves its canonical path,
  /// and loads `vault_manifest.json`.
  Future<void> initialize() {
    return _synchronized<void>(_initializeUnlocked);
  }

  /// Lists indexed offline assets filtered by optional [tenantId],
  /// [workspaceId], and [kind], ordered newest-first by `syncedAt`.
  Future<List<OfflineAssetRecord>> listAssets({
    String? tenantId,
    String? workspaceId,
    OfflineAssetKind? kind,
  }) {
    return _synchronized<List<OfflineAssetRecord>>(() async {
      await _ensureInitializedUnlocked();
      final List<OfflineAssetRecord> matched = _records.values.where(
        (OfflineAssetRecord record) {
          if (tenantId != null && record.tenantId != tenantId) {
            return false;
          }
          if (workspaceId != null && record.workspaceId != workspaceId) {
            return false;
          }
          if (kind != null && record.kind != kind) {
            return false;
          }
          return true;
        },
      ).toList(growable: false);
      matched.sort(
        (OfflineAssetRecord a, OfflineAssetRecord b) =>
            b.syncedAt.toUtc().compareTo(a.syncedAt.toUtc()),
      );
      return List<OfflineAssetRecord>.unmodifiable(matched);
    });
  }

  /// Finds the most recently synced asset matching [entryId] and optional
  /// [tenantId] / [workspaceId] scope.
  Future<OfflineAssetRecord?> findBySourceEntry(
    String entryId, {
    String? tenantId,
    String? workspaceId,
  }) {
    return _synchronized<OfflineAssetRecord?>(() async {
      await _ensureInitializedUnlocked();
      OfflineAssetRecord? latest;
      for (final OfflineAssetRecord record in _records.values) {
        if (record.sourceEntryId != entryId) {
          continue;
        }
        if (tenantId != null && record.tenantId != tenantId) {
          continue;
        }
        if (workspaceId != null && record.workspaceId != workspaceId) {
          continue;
        }
        if (latest == null ||
            record.syncedAt.toUtc().isAfter(latest.syncedAt.toUtc())) {
          latest = record;
        }
      }
      return latest;
    });
  }

  /// Stores an in-memory byte payload into `<root>/<tenantId>/<workspaceId>/<assetId>/<fileName>`
  /// with SHA-256 verification and atomic manifest indexing.
  Future<OfflineAssetRecord> storeBytes({
    required String assetId,
    required String tenantId,
    required String workspaceId,
    required String fileName,
    required OfflineAssetKind kind,
    required List<int> bytes,
    String? expectedSha256Hex,
    String? sourceEntryId,
    String? sourceRevision,
  }) {
    return storeStream(
      assetId: assetId,
      tenantId: tenantId,
      workspaceId: workspaceId,
      fileName: fileName,
      kind: kind,
      byteStream: Stream<List<int>>.value(bytes),
      expectedSha256Hex: expectedSha256Hex,
      sourceEntryId: sourceEntryId,
      sourceRevision: sourceRevision,
    );
  }

  /// Streams bytes into `<root>/<tenantId>/<workspaceId>/<assetId>/<fileName>`,
  /// computing SHA-256 incrementally and reporting cumulative byte progress via
  /// [onProgress]. If [expectedSha256Hex] fails verification, the temporary
  /// file is deleted immediately and a [FormatException] is thrown.
  Future<OfflineAssetRecord> storeStream({
    required String assetId,
    required String tenantId,
    required String workspaceId,
    required String fileName,
    required OfflineAssetKind kind,
    required Stream<List<int>> byteStream,
    String? expectedSha256Hex,
    String? sourceEntryId,
    String? sourceRevision,
    void Function(int receivedBytes)? onProgress,
  }) {
    return _synchronized<OfflineAssetRecord>(() async {
      await _ensureInitializedUnlocked();
      final String safeTenant = _validateSafeSegment(tenantId, 'tenantId');
      final String safeWorkspace = _validateSafeSegment(
        workspaceId,
        'workspaceId',
      );
      final String safeAssetId = _validateSafeSegment(assetId, 'assetId');
      final String safeFileName = _validateSafeSegment(fileName, 'fileName');
      final String? normalizedExpected = _normalizeOptionalSha256(
        expectedSha256Hex,
      );

      final String canonicalRoot = _resolvedRootPath!;
      final Directory assetDir = await _prepareSafeAssetDirectory(
        canonicalRoot: canonicalRoot,
        tenantId: safeTenant,
        workspaceId: safeWorkspace,
        assetId: safeAssetId,
      );
      final String canonicalAssetDir = await assetDir.resolveSymbolicLinks();
      _assertStrictlyWithin(
        parentCanonical: canonicalRoot,
        childCanonical: canonicalAssetDir,
        label: 'asset directory',
      );

      final String targetPath = _joinPath(<String>[
        canonicalAssetDir,
        safeFileName,
      ]);
      final FileSystemEntityType existingType = FileSystemEntity.typeSync(
        targetPath,
        followLinks: false,
      );
      if (existingType == FileSystemEntityType.link) {
        throw FileSystemException(
          'Refusing to write through symbolic link inside vault',
          targetPath,
        );
      }
      if (existingType == FileSystemEntityType.directory) {
        throw FileSystemException(
          'Target asset file path is an existing directory',
          targetPath,
        );
      }

      final String nonce = PkceGenerator.randomUrlSafeToken(byteLength: 8);
      final File tempFile = File(
        _joinPath(<String>[canonicalAssetDir, '.tmp_$nonce.part']),
      );

      final _SingleValueSink<Digest> digestSink = _SingleValueSink<Digest>();
      final ByteConversionSink hashInput =
          sha256.startChunkedConversion(digestSink);
      final IOSink fileSink = tempFile.openWrite(mode: FileMode.writeOnly);

      bool hashClosed = false;
      bool fileSinkClosed = false;
      bool promoted = false;
      int receivedBytes = 0;

      try {
        await for (final List<int> chunk in byteStream) {
          if (chunk.isEmpty) {
            continue;
          }
          fileSink.add(chunk);
          hashInput.add(chunk);
          receivedBytes += chunk.length;
          onProgress?.call(receivedBytes);
        }
        hashInput.close();
        hashClosed = true;
        await fileSink.flush();
        await fileSink.close();
        fileSinkClosed = true;

        final Digest? digest = digestSink.value;
        if (digest == null) {
          throw const FormatException('Failed to compute SHA-256 digest.');
        }
        final String actualSha256Hex = digest.toString();

        if (normalizedExpected != null &&
            actualSha256Hex != normalizedExpected) {
          await _safeDeleteFile(tempFile);
          throw FormatException(
            'SHA-256 checksum mismatch for asset "$safeAssetId": '
            'expected $normalizedExpected, got $actualSha256Hex',
          );
        }

        final String canonicalTemp = await tempFile.resolveSymbolicLinks();
        _assertStrictlyWithin(
          parentCanonical: canonicalRoot,
          childCanonical: canonicalTemp,
          label: 'temporary asset file',
        );

        final File finalFile = await tempFile.rename(targetPath);
        promoted = true;

        final String canonicalFinal = await finalFile.resolveSymbolicLinks();
        _assertStrictlyWithin(
          parentCanonical: canonicalRoot,
          childCanonical: canonicalFinal,
          label: 'stored asset file',
        );

        final OfflineAssetRecord? previous = _records[safeAssetId];
        final OfflineAssetRecord record = OfflineAssetRecord(
          assetId: safeAssetId,
          tenantId: safeTenant,
          workspaceId: safeWorkspace,
          name: safeFileName,
          kind: kind,
          localPath: canonicalFinal,
          sizeBytes: receivedBytes,
          sha256Hex: actualSha256Hex,
          sourceEntryId: sourceEntryId,
          sourceRevision: sourceRevision,
          syncedAt: DateTime.now().toUtc(),
        );
        _records[safeAssetId] = record;
        await _persistManifestUnlocked();

        if (previous != null &&
            !_sameCanonicalPath(previous.localPath, canonicalFinal)) {
          await _deleteIfInsideVault(previous.localPath, canonicalRoot);
        }
        return record;
      } finally {
        if (!hashClosed) {
          hashInput.close();
        }
        if (!fileSinkClosed) {
          await fileSink.close();
        }
        if (!promoted) {
          await _safeDeleteFile(tempFile);
        }
      }
    });
  }

  /// Registers an existing local directory (such as an unpacked `ar-pack/1`
  /// bundle) into the vault manifest and computes a deterministic combined
  /// SHA-256 checksum across all contained files.
  ///
  /// Rejects invalid path segments, `..` traversal components in [dirPath],
  /// missing directories, and any symbolic links inside [dirPath].
  Future<OfflineAssetRecord> registerLocalDirectory({
    required String assetId,
    required String tenantId,
    required String workspaceId,
    required String name,
    required String dirPath,
    required OfflineAssetKind kind,
    String? sourceEntryId,
    String? sourceRevision,
  }) {
    return _synchronized<OfflineAssetRecord>(() async {
      await _ensureInitializedUnlocked();
      final String safeTenant = _validateSafeSegment(tenantId, 'tenantId');
      final String safeWorkspace = _validateSafeSegment(
        workspaceId,
        'workspaceId',
      );
      final String safeAssetId = _validateSafeSegment(assetId, 'assetId');
      final String safeName = _validateSafeSegment(name, 'name');
      _validateDirectoryPathInput(dirPath);

      final FileSystemEntityType dirType = FileSystemEntity.typeSync(
        dirPath,
        followLinks: false,
      );
      if (dirType == FileSystemEntityType.link) {
        throw FileSystemException(
          'Symbolic link directory is not permitted for registration',
          dirPath,
        );
      }
      if (dirType != FileSystemEntityType.directory) {
        throw FileSystemException(
          'Local asset directory does not exist',
          dirPath,
        );
      }

      final Directory directory = Directory(dirPath);
      final String canonicalDir = await directory.resolveSymbolicLinks();
      final _HashedStats stats = await _hashDirectory(
        Directory(canonicalDir),
        canonicalDir,
      );

      final OfflineAssetRecord record = OfflineAssetRecord(
        assetId: safeAssetId,
        tenantId: safeTenant,
        workspaceId: safeWorkspace,
        name: safeName,
        kind: kind,
        localPath: canonicalDir,
        sizeBytes: stats.sizeBytes,
        sha256Hex: stats.sha256Hex,
        sourceEntryId: sourceEntryId,
        sourceRevision: sourceRevision,
        syncedAt: DateTime.now().toUtc(),
      );
      _records[safeAssetId] = record;
      await _persistManifestUnlocked();
      return record;
    });
  }

  /// Recomputes the SHA-256 checksum and byte size of [assetId] on disk and
  /// returns `true` iff the on-disk asset exists, obeys symlink/path invariants,
  /// and matches the recorded checksum and byte size.
  Future<bool> verifyIntegrity(String assetId) {
    return _synchronized<bool>(() async {
      await _ensureInitializedUnlocked();
      final OfflineAssetRecord? record = _records[assetId];
      if (record == null) {
        return false;
      }

      final FileSystemEntityType type = FileSystemEntity.typeSync(
        record.localPath,
        followLinks: false,
      );
      if (type == FileSystemEntityType.notFound ||
          type == FileSystemEntityType.link) {
        return false;
      }

      try {
        if (type == FileSystemEntityType.file) {
          final File file = File(record.localPath);
          final String canonicalFile = await file.resolveSymbolicLinks();
          if (!_isStrictlyWithin(_resolvedRootPath!, canonicalFile)) {
            return false;
          }
          final _HashedStats stats = await _hashFile(file);
          return stats.sizeBytes == record.sizeBytes &&
              stats.sha256Hex == record.sha256Hex.toLowerCase();
        }
        if (type == FileSystemEntityType.directory) {
          final Directory dir = Directory(record.localPath);
          final String canonicalDir = await dir.resolveSymbolicLinks();
          final _HashedStats stats = await _hashDirectory(dir, canonicalDir);
          return stats.sizeBytes == record.sizeBytes &&
              stats.sha256Hex == record.sha256Hex.toLowerCase();
        }
        return false;
      } on FileSystemException {
        return false;
      } on FormatException {
        return false;
      }
    });
  }

  /// Removes [assetId] from the vault manifest and deletes its stored files
  /// if and only if they reside strictly inside [rootDirPath].
  Future<void> removeAsset(String assetId) {
    return _synchronized<void>(() async {
      await _ensureInitializedUnlocked();
      final OfflineAssetRecord? removed = _records.remove(assetId);
      if (removed == null) {
        return;
      }
      await _persistManifestUnlocked();
      await _deleteIfInsideVault(removed.localPath, _resolvedRootPath!);
    });
  }

  /// Returns the cumulative recorded byte footprint across all assets
  /// (optionally filtered to a single [tenantId]).
  Future<int> totalBytesUsed({String? tenantId}) {
    return _synchronized<int>(() async {
      await _ensureInitializedUnlocked();
      int total = 0;
      for (final OfflineAssetRecord record in _records.values) {
        if (tenantId != null && record.tenantId != tenantId) {
          continue;
        }
        total += record.sizeBytes;
      }
      return total;
    });
  }

  Future<void> _ensureInitializedUnlocked() async {
    if (!_initialized) {
      await _initializeUnlocked();
    }
  }

  Future<void> _initializeUnlocked() async {
    final Directory rootDir = Directory(_rootDirPath);
    if (!await rootDir.exists()) {
      await rootDir.create(recursive: true);
    }
    _resolvedRootPath = await rootDir.resolveSymbolicLinks();
    _records.clear();

    final File manifestFile = _manifestFile();
    if (await manifestFile.exists()) {
      try {
        final String raw = await manifestFile.readAsString(encoding: utf8);
        if (raw.trim().isNotEmpty) {
          final Object? decoded = jsonDecode(raw);
          if (decoded is Map<Object?, Object?>) {
            final Object? rawAssets = decoded['assets'];
            if (rawAssets is List<Object?>) {
              for (final Object? entry in rawAssets) {
                if (entry is Map<Object?, Object?>) {
                  final OfflineAssetRecord record = OfflineAssetRecord.fromJson(
                    _normalizeMap(entry),
                  );
                  if (record.assetId.isNotEmpty) {
                    _records[record.assetId] = record;
                  }
                }
              }
            }
          }
        }
      } on FormatException {
        _records.clear();
      }
    }
    _initialized = true;
  }

  Future<void> _persistManifestUnlocked() async {
    final String canonicalRoot = _resolvedRootPath!;
    final File manifest = _manifestFile();
    final String nonce = PkceGenerator.randomUrlSafeToken(byteLength: 8);
    final File tempFile = File(
      _joinPath(<String>[canonicalRoot, '.vault_manifest_$nonce.tmp']),
    );
    final Map<String, Object?> payload = <String, Object?>{
      'version': 1,
      'assets': _records.values
          .map<Map<String, Object?>>((OfflineAssetRecord r) => r.toJson())
          .toList(growable: false),
    };
    try {
      await tempFile.writeAsString(
        jsonEncode(payload),
        encoding: utf8,
        flush: true,
      );
      await tempFile.rename(manifest.path);
    } catch (_) {
      await _safeDeleteFile(tempFile);
      rethrow;
    }
  }

  File _manifestFile() {
    return File(_joinPath(<String>[_resolvedRootPath!, _manifestFileName]));
  }

  Future<Directory> _prepareSafeAssetDirectory({
    required String canonicalRoot,
    required String tenantId,
    required String workspaceId,
    required String assetId,
  }) async {
    String current = canonicalRoot;
    for (final String segment in <String>[tenantId, workspaceId, assetId]) {
      current = _joinPath(<String>[current, segment]);
      final FileSystemEntityType entityType = FileSystemEntity.typeSync(
        current,
        followLinks: false,
      );
      if (entityType == FileSystemEntityType.link) {
        throw FileSystemException(
          'Symbolic link detected inside vault path hierarchy',
          current,
        );
      }
      if (entityType == FileSystemEntityType.file) {
        throw FileSystemException(
          'Vault directory segment collides with an existing file',
          current,
        );
      }
      if (entityType == FileSystemEntityType.notFound) {
        await Directory(current).create();
      }
      final String canonicalSegment =
          await Directory(current).resolveSymbolicLinks();
      _assertStrictlyWithin(
        parentCanonical: canonicalRoot,
        childCanonical: canonicalSegment,
        label: 'vault subdirectory',
      );
    }
    return Directory(current);
  }

  Future<void> _deleteIfInsideVault(
    String targetPath,
    String canonicalRoot,
  ) async {
    final FileSystemEntityType entityType = FileSystemEntity.typeSync(
      targetPath,
      followLinks: false,
    );
    if (entityType == FileSystemEntityType.notFound ||
        entityType == FileSystemEntityType.link) {
      return;
    }
    try {
      final String canonicalTarget;
      if (entityType == FileSystemEntityType.directory) {
        canonicalTarget = await Directory(targetPath).resolveSymbolicLinks();
      } else {
        canonicalTarget = await File(targetPath).resolveSymbolicLinks();
      }
      if (!_isStrictlyWithin(canonicalRoot, canonicalTarget)) {
        return;
      }
      if (entityType == FileSystemEntityType.directory) {
        await Directory(canonicalTarget).delete(recursive: true);
      } else {
        final File targetFile = File(canonicalTarget);
        await targetFile.delete();
        final Directory parent = targetFile.parent;
        final String canonicalParent = await parent.resolveSymbolicLinks();
        if (_isStrictlyWithin(canonicalRoot, canonicalParent)) {
          final bool isEmpty = await parent.list(followLinks: false).isEmpty;
          if (isEmpty) {
            await parent.delete();
          }
        }
      }
    } on FileSystemException {
      // Best-effort cleanup if already deleted concurrently.
    }
  }

  Future<_HashedStats> _hashFile(File file) async {
    final _SingleValueSink<Digest> digestSink = _SingleValueSink<Digest>();
    final ByteConversionSink hashInput =
        sha256.startChunkedConversion(digestSink);
    int totalBytes = 0;
    try {
      await for (final List<int> chunk in file.openRead()) {
        if (chunk.isEmpty) {
          continue;
        }
        hashInput.add(chunk);
        totalBytes += chunk.length;
      }
    } finally {
      hashInput.close();
    }
    final Digest? digest = digestSink.value;
    if (digest == null) {
      throw const FormatException('Failed to compute SHA-256 digest.');
    }
    return _HashedStats(
      sizeBytes: totalBytes,
      sha256Hex: digest.toString(),
    );
  }

  Future<_HashedStats> _hashDirectory(
    Directory dir,
    String canonicalDir,
  ) async {
    final List<_RelativeFileEntry> entries = <_RelativeFileEntry>[];
    await for (final FileSystemEntity entity
        in dir.list(recursive: true, followLinks: false)) {
      if (entity is Link) {
        throw FileSystemException(
          'Symbolic links are not permitted inside offline asset directories',
          entity.path,
        );
      }
      if (entity is File) {
        final String canonicalFile = await entity.resolveSymbolicLinks();
        _assertStrictlyWithin(
          parentCanonical: canonicalDir,
          childCanonical: canonicalFile,
          label: 'directory asset file',
        );
        final String relativePath = _relativePosixPath(
          canonicalDir,
          canonicalFile,
        );
        entries.add(_RelativeFileEntry(relativePath: relativePath, file: entity));
      }
    }

    entries.sort(
      (_RelativeFileEntry a, _RelativeFileEntry b) =>
          a.relativePath.compareTo(b.relativePath),
    );

    final _SingleValueSink<Digest> outerSink = _SingleValueSink<Digest>();
    final ByteConversionSink outerHash =
        sha256.startChunkedConversion(outerSink);
    int totalBytes = 0;
    try {
      for (final _RelativeFileEntry entry in entries) {
        final _HashedStats fileStats = await _hashFile(entry.file);
        totalBytes += fileStats.sizeBytes;
        outerHash.add(
          utf8.encode('${entry.relativePath}\x00${fileStats.sha256Hex}\n'),
        );
      }
    } finally {
      outerHash.close();
    }
    final Digest? digest = outerSink.value;
    if (digest == null) {
      throw const FormatException('Failed to compute combined directory hash.');
    }
    return _HashedStats(
      sizeBytes: totalBytes,
      sha256Hex: digest.toString(),
    );
  }

  Future<void> _safeDeleteFile(File file) async {
    try {
      if (await file.exists()) {
        await file.delete();
      }
    } on FileSystemException {
      // Best-effort cleanup.
    }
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

  static String _validateSafeSegment(String value, String fieldName) {
    if (value.isEmpty) {
      throw ArgumentError.value(value, fieldName, 'must not be empty');
    }
    if (value.length > 200) {
      throw ArgumentError.value(
        value,
        fieldName,
        'exceeds maximum segment length of 200 characters',
      );
    }
    if (value == '.' ||
        value == '..' ||
        value.contains('..') ||
        value.contains('/') ||
        value.contains(r'\') ||
        value.contains(':')) {
      throw ArgumentError.value(
        value,
        fieldName,
        'contains forbidden path traversal or separator characters',
      );
    }
    if (value.startsWith(' ') ||
        value.endsWith(' ') ||
        value.endsWith('.')) {
      throw ArgumentError.value(
        value,
        fieldName,
        'must not begin/end with whitespace or end with a dot',
      );
    }
    for (int i = 0; i < value.length; i++) {
      final int unit = value.codeUnitAt(i);
      if (unit < 0x20 || unit == 0x7F) {
        throw ArgumentError.value(
          value,
          fieldName,
          'contains forbidden control or null characters',
        );
      }
    }
    return value;
  }

  static void _validateDirectoryPathInput(String dirPath) {
    if (dirPath.trim().isEmpty) {
      throw ArgumentError.value(dirPath, 'dirPath', 'must not be empty');
    }
    for (int i = 0; i < dirPath.length; i++) {
      final int unit = dirPath.codeUnitAt(i);
      if (unit < 0x20 || unit == 0x7F) {
        throw ArgumentError.value(
          dirPath,
          'dirPath',
          'contains forbidden control or null characters',
        );
      }
    }
    final List<String> parts = dirPath.split(RegExp(r'[/\\]'));
    if (parts.contains('..')) {
      throw ArgumentError.value(
        dirPath,
        'dirPath',
        'must not contain parent directory traversal segments (..)',
      );
    }
  }

  static String? _normalizeOptionalSha256(String? raw) {
    if (raw == null) {
      return null;
    }
    final String normalized = raw.trim().toLowerCase();
    if (normalized.isEmpty) {
      return null;
    }
    if (!_sha256HexPattern.hasMatch(normalized)) {
      throw ArgumentError.value(
        raw,
        'expectedSha256Hex',
        'must be a 64-character lowercase/uppercase hexadecimal SHA-256 string',
      );
    }
    return normalized;
  }

  static void _assertStrictlyWithin({
    required String parentCanonical,
    required String childCanonical,
    required String label,
  }) {
    if (!_isStrictlyWithin(parentCanonical, childCanonical)) {
      throw FileSystemException(
        'Security violation: $label escapes vault root directory',
        childCanonical,
      );
    }
  }

  static bool _isStrictlyWithin(String parentCanonical, String childCanonical) {
    final String normParent = _normalizeCanonicalForCompare(parentCanonical);
    final String normChild = _normalizeCanonicalForCompare(childCanonical);
    final String sep = Platform.isWindows ? r'\' : '/';
    if (normParent == sep) {
      return normChild.startsWith(sep) && normChild.length > 1;
    }
    final String prefix = normParent.endsWith(sep) ? normParent : '$normParent$sep';
    return normChild.startsWith(prefix) && normChild.length > prefix.length;
  }

  static bool _sameCanonicalPath(String a, String b) {
    return _normalizeCanonicalForCompare(a) == _normalizeCanonicalForCompare(b);
  }

  static String _normalizeCanonicalForCompare(String rawPath) {
    final String sep = Platform.isWindows ? r'\' : '/';
    String normalized = rawPath.replaceAll(Platform.isWindows ? '/' : r'\', sep);
    while (normalized.length > 1 && normalized.endsWith(sep)) {
      if (Platform.isWindows &&
          normalized.length == 3 &&
          normalized[1] == ':') {
        break;
      }
      normalized = normalized.substring(0, normalized.length - 1);
    }
    return Platform.isWindows ? normalized.toLowerCase() : normalized;
  }

  static String _relativePosixPath(String canonicalRoot, String canonicalFile) {
    final String sep = Platform.isWindows ? r'\' : '/';
    final String cleanRoot = canonicalRoot.endsWith(sep)
        ? canonicalRoot
        : '$canonicalRoot$sep';
    final String rel = canonicalFile.substring(cleanRoot.length);
    return rel.replaceAll(r'\', '/');
  }

  static String _joinPath(List<String> parts) {
    final String sep = Platform.pathSeparator;
    final StringBuffer buffer = StringBuffer();
    for (int i = 0; i < parts.length; i++) {
      String segment = parts[i];
      if (i > 0) {
        while (segment.startsWith('/') || segment.startsWith(r'\')) {
          segment = segment.substring(1);
        }
        if (buffer.isNotEmpty && !buffer.toString().endsWith(sep)) {
          buffer.write(sep);
        }
      }
      buffer.write(segment);
    }
    return buffer.toString();
  }
}

class _SingleValueSink<T> implements Sink<T> {
  T? value;

  @override
  void add(T data) {
    value = data;
  }

  @override
  void close() {}
}

class _HashedStats {
  const _HashedStats({
    required this.sizeBytes,
    required this.sha256Hex,
  });

  final int sizeBytes;
  final String sha256Hex;
}

class _RelativeFileEntry {
  const _RelativeFileEntry({
    required this.relativePath,
    required this.file,
  });

  final String relativePath;
  final File file;
}

OfflineAssetKind _parseAssetKind(String raw) {
  switch (raw.trim().toLowerCase()) {
    case 'gvamodel':
    case 'gva_model':
    case 'gva-model':
      return OfflineAssetKind.gvaModel;
    case 'arpack':
    case 'ar_pack':
    case 'ar-pack':
      return OfflineAssetKind.arPack;
    case 'document':
      return OfflineAssetKind.document;
    default:
      return OfflineAssetKind.other;
  }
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

int _readInt(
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
  }
  return fallback;
}
