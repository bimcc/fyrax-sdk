import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:fyra_core_sdk/fyra_core_sdk.dart';
import 'package:test/test.dart';

void main() {
  late Directory tempRoot;
  late Directory vaultDir;
  late OfflineAssetVault vault;

  setUp(() async {
    tempRoot = Directory.systemTemp.createTempSync('fyra_offline_vault_test_');
    vaultDir = Directory('${tempRoot.path}${Platform.pathSeparator}vault');
    vault = OfflineAssetVault(rootDirPath: vaultDir.path);
    await vault.initialize();
  });

  tearDown(() {
    if (tempRoot.existsSync()) {
      tempRoot.deleteSync(recursive: true);
    }
  });

  group('OfflineAssetVault storage & SHA-256 verification', () {
    test('storeBytes persists file, verifies SHA-256, and indexes metadata',
        () async {
      final List<int> payload = utf8.encode('Guava 3D model binary payload v1');
      final String expectedHash = sha256.convert(payload).toString();

      final OfflineAssetRecord record = await vault.storeBytes(
        assetId: 'asset-gva-01',
        tenantId: 'tenant-1',
        workspaceId: 'ws-field',
        fileName: 'pump_station.gva',
        kind: OfflineAssetKind.gvaModel,
        bytes: payload,
        expectedSha256Hex: expectedHash.toUpperCase(),
        sourceEntryId: 'entry-100',
        sourceRevision: 'rev-3',
      );

      expect(record.assetId, equals('asset-gva-01'));
      expect(record.tenantId, equals('tenant-1'));
      expect(record.workspaceId, equals('ws-field'));
      expect(record.name, equals('pump_station.gva'));
      expect(record.kind, equals(OfflineAssetKind.gvaModel));
      expect(record.sizeBytes, equals(payload.length));
      expect(record.sha256Hex, equals(expectedHash));
      expect(record.sourceEntryId, equals('entry-100'));
      expect(record.sourceRevision, equals('rev-3'));

      final File storedFile = File(record.localPath);
      expect(storedFile.existsSync(), isTrue);
      expect(storedFile.readAsBytesSync(), equals(payload));
      expect(await vault.verifyIntegrity('asset-gva-01'), isTrue);

      final OfflineAssetRecord? found = await vault.findBySourceEntry(
        'entry-100',
        tenantId: 'tenant-1',
        workspaceId: 'ws-field',
      );
      expect(found, equals(record));
    });

    test('storeStream streams chunks with progress callbacks', () async {
      final List<List<int>> chunks = <List<int>>[
        utf8.encode('chunk-1-'),
        <int>[],
        utf8.encode('chunk-2-payload-'),
        utf8.encode('chunk-3-end'),
      ];
      final List<int> combined = chunks.expand((List<int> c) => c).toList();
      final String expectedHash = sha256.convert(combined).toString();
      final List<int> progressUpdates = <int>[];

      final OfflineAssetRecord record = await vault.storeStream(
        assetId: 'asset-stream-01',
        tenantId: 'tenant-1',
        workspaceId: 'ws-docs',
        fileName: 'manual.pdf',
        kind: OfflineAssetKind.document,
        byteStream: Stream<List<int>>.fromIterable(chunks),
        expectedSha256Hex: expectedHash,
        onProgress: progressUpdates.add,
      );

      expect(progressUpdates, equals(<int>[8, 24, combined.length]));
      expect(record.sizeBytes, equals(combined.length));
      expect(record.sha256Hex, equals(expectedHash));
      expect(File(record.localPath).readAsBytesSync(), equals(combined));
      expect(await vault.verifyIntegrity('asset-stream-01'), isTrue);
    });

    test('rejects SHA-256 mismatch and leaves no dirty or temp files behind',
        () async {
      final List<int> payload = utf8.encode('corrupted-download-bytes');
      final String wrongHash = '0' * 64;

      await expectLater(
        () => vault.storeBytes(
          assetId: 'asset-bad-hash',
          tenantId: 'tenant-1',
          workspaceId: 'ws-1',
          fileName: 'corrupt.bin',
          kind: OfflineAssetKind.other,
          bytes: payload,
          expectedSha256Hex: wrongHash,
        ),
        throwsFormatException,
      );

      expect(await vault.listAssets(), isEmpty);
      expect(await vault.totalBytesUsed(), equals(0));

      final Directory assetDir = Directory(
        <String>[
          vaultDir.path,
          'tenant-1',
          'ws-1',
          'asset-bad-hash',
        ].join(Platform.pathSeparator),
      );
      if (assetDir.existsSync()) {
        expect(assetDir.listSync(recursive: true), isEmpty);
      }
    });

    test('storeStream cleans up temporary file when byte stream errors',
        () async {
      final StreamController<List<int>> controller =
          StreamController<List<int>>();

      final Future<OfflineAssetRecord> pending = vault.storeStream(
        assetId: 'asset-stream-err',
        tenantId: 'tenant-1',
        workspaceId: 'ws-1',
        fileName: 'interrupted.gva',
        kind: OfflineAssetKind.gvaModel,
        byteStream: controller.stream,
      );

      controller.add(utf8.encode('partial-chunk-before-drop'));
      controller.addError(const SocketException('connection reset'));
      await controller.close();

      await expectLater(pending, throwsA(isA<SocketException>()));
      expect(await vault.listAssets(), isEmpty);

      final Directory assetDir = Directory(
        <String>[
          vaultDir.path,
          'tenant-1',
          'ws-1',
          'asset-stream-err',
        ].join(Platform.pathSeparator),
      );
      if (assetDir.existsSync()) {
        expect(assetDir.listSync(recursive: true), isEmpty);
      }
    });

    test('rejects malformed expectedSha256Hex before writing', () async {
      await expectLater(
        () => vault.storeBytes(
          assetId: 'asset-invalid-hex',
          tenantId: 'tenant-1',
          workspaceId: 'ws-1',
          fileName: 'test.bin',
          kind: OfflineAssetKind.other,
          bytes: const <int>[1, 2, 3],
          expectedSha256Hex: 'not-a-valid-sha256',
        ),
        throwsArgumentError,
      );
      expect(await vault.listAssets(), isEmpty);
    });

    test('verifyIntegrity detects on-disk tampering and deletion', () async {
      final List<int> original = utf8.encode('immutable-model-content');
      final OfflineAssetRecord record = await vault.storeBytes(
        assetId: 'asset-tamper',
        tenantId: 'tenant-1',
        workspaceId: 'ws-1',
        fileName: 'valve.gva',
        kind: OfflineAssetKind.gvaModel,
        bytes: original,
      );

      expect(await vault.verifyIntegrity('asset-tamper'), isTrue);
      expect(await vault.verifyIntegrity('non-existent-id'), isFalse);

      // Tamper with a single byte (same byte length, different checksum)
      final File storedFile = File(record.localPath);
      final List<int> tampered = List<int>.from(original);
      tampered[0] = tampered[0] ^ 0x01;
      storedFile.writeAsBytesSync(tampered, flush: true);

      expect(await vault.verifyIntegrity('asset-tamper'), isFalse);

      // Delete the file completely
      storedFile.deleteSync();
      expect(await vault.verifyIntegrity('asset-tamper'), isFalse);
    });
  });

  group('OfflineAssetVault local directory registration (ar-pack/1)', () {
    test('registerLocalDirectory hashes ar-pack/1 bundle and detects tampering',
        () async {
      final Directory arPackDir = Directory(
        '${tempRoot.path}${Platform.pathSeparator}ar_pack_v1_bundle',
      )..createSync(recursive: true);

      final File manifestFile = File(
        '${arPackDir.path}${Platform.pathSeparator}ar-pack.json',
      )..writeAsStringSync(
          jsonEncode(<String, Object?>{
            'format': 'ar-pack/1',
            'scene': 'substation-bay-3',
          }),
        );
      final Directory meshesDir = Directory(
        '${arPackDir.path}${Platform.pathSeparator}meshes',
      )..createSync(recursive: true);
      final File meshFile = File(
        '${meshesDir.path}${Platform.pathSeparator}transformer.glb',
      )..writeAsBytesSync(List<int>.generate(256, (int i) => i % 256));

      final int expectedTotalSize =
          manifestFile.lengthSync() + meshFile.lengthSync();

      final OfflineAssetRecord record = await vault.registerLocalDirectory(
        assetId: 'ar-pack-substation-3',
        tenantId: 'tenant-1',
        workspaceId: 'ws-ar',
        name: 'substation-bay-3',
        dirPath: arPackDir.path,
        kind: OfflineAssetKind.arPack,
        sourceEntryId: 'entry-ar-3',
        sourceRevision: 'v1',
      );

      expect(record.kind, equals(OfflineAssetKind.arPack));
      expect(record.sizeBytes, equals(expectedTotalSize));
      expect(record.sha256Hex.length, equals(64));
      expect(await vault.verifyIntegrity('ar-pack-substation-3'), isTrue);

      // Persists across restart via vault_manifest.json
      final OfflineAssetVault restarted = OfflineAssetVault(
        rootDirPath: vaultDir.path,
      );
      await restarted.initialize();
      final List<OfflineAssetRecord> reloadedAr = await restarted.listAssets(
        kind: OfflineAssetKind.arPack,
      );
      expect(reloadedAr, equals(<OfflineAssetRecord>[record]));
      expect(await restarted.verifyIntegrity('ar-pack-substation-3'), isTrue);

      // Tampering with a nested file invalidates integrity
      meshFile.writeAsBytesSync(List<int>.filled(256, 0xAA), flush: true);
      expect(await restarted.verifyIntegrity('ar-pack-substation-3'), isFalse);

      // Removing a registered external directory removes manifest entry
      // without deleting the external directory itself
      await restarted.removeAsset('ar-pack-substation-3');
      expect(await restarted.listAssets(), isEmpty);
      expect(arPackDir.existsSync(), isTrue);
    });
  });

  group('OfflineAssetVault path traversal protection', () {
    test('strictly rejects traversal and path separator inputs', () async {
      const List<String> maliciousInputs = <String>[
        '../etc/passwd',
        'a/b',
        r'a\b',
        '..',
        '.',
        'foo..bar',
        r'..\windows\system32',
        'C:evil',
        'bad\x00name',
        'trailing.',
        ' leading',
      ];

      for (final String bad in maliciousInputs) {
        await expectLater(
          () => vault.storeBytes(
            assetId: bad,
            tenantId: 'tenant-1',
            workspaceId: 'ws-1',
            fileName: 'ok.bin',
            kind: OfflineAssetKind.other,
            bytes: const <int>[1, 2],
          ),
          throwsArgumentError,
          reason: 'assetId "$bad" must be rejected',
        );

        await expectLater(
          () => vault.storeBytes(
            assetId: 'asset-ok',
            tenantId: bad,
            workspaceId: 'ws-1',
            fileName: 'ok.bin',
            kind: OfflineAssetKind.other,
            bytes: const <int>[1, 2],
          ),
          throwsArgumentError,
          reason: 'tenantId "$bad" must be rejected',
        );

        await expectLater(
          () => vault.storeBytes(
            assetId: 'asset-ok',
            tenantId: 'tenant-1',
            workspaceId: bad,
            fileName: 'ok.bin',
            kind: OfflineAssetKind.other,
            bytes: const <int>[1, 2],
          ),
          throwsArgumentError,
          reason: 'workspaceId "$bad" must be rejected',
        );

        await expectLater(
          () => vault.storeBytes(
            assetId: 'asset-ok',
            tenantId: 'tenant-1',
            workspaceId: 'ws-1',
            fileName: bad,
            kind: OfflineAssetKind.other,
            bytes: const <int>[1, 2],
          ),
          throwsArgumentError,
          reason: 'fileName "$bad" must be rejected',
        );
      }

      await expectLater(
        () => vault.registerLocalDirectory(
          assetId: 'ar-escape',
          tenantId: 'tenant-1',
          workspaceId: 'ws-1',
          name: 'bundle',
          dirPath: '${tempRoot.path}${Platform.pathSeparator}..${Platform.pathSeparator}outside',
          kind: OfflineAssetKind.arPack,
        ),
        throwsArgumentError,
      );

      expect(await vault.listAssets(), isEmpty);
    });
  });

  group('OfflineAssetVault footprint, removal & manifest persistence', () {
    test('tracks totalBytesUsed, removes vault files, and persists across restart',
        () async {
      final OfflineAssetRecord r1 = await vault.storeBytes(
        assetId: 'a1',
        tenantId: 'tenant-a',
        workspaceId: 'ws-1',
        fileName: 'one.gva',
        kind: OfflineAssetKind.gvaModel,
        bytes: List<int>.filled(100, 1),
      );
      final OfflineAssetRecord r2 = await vault.storeBytes(
        assetId: 'a2',
        tenantId: 'tenant-b',
        workspaceId: 'ws-2',
        fileName: 'two.pdf',
        kind: OfflineAssetKind.document,
        bytes: List<int>.filled(250, 2),
      );

      expect(await vault.totalBytesUsed(), equals(350));
      expect(await vault.totalBytesUsed(tenantId: 'tenant-a'), equals(100));
      expect(await vault.totalBytesUsed(tenantId: 'tenant-b'), equals(250));

      final File manifestFile = File(
        '${vaultDir.path}${Platform.pathSeparator}vault_manifest.json',
      );
      expect(manifestFile.existsSync(), isTrue);

      // Restart with a fresh OfflineAssetVault instance reading vault_manifest.json
      final OfflineAssetVault restarted = OfflineAssetVault(
        rootDirPath: vaultDir.path,
      );
      await restarted.initialize();

      final List<OfflineAssetRecord> reloaded = await restarted.listAssets();
      expect(reloaded.length, equals(2));
      expect(
        reloaded.map((OfflineAssetRecord r) => r.assetId).toSet(),
        equals(<String>{'a1', 'a2'}),
      );
      expect(await restarted.totalBytesUsed(), equals(350));
      expect(await restarted.verifyIntegrity('a1'), isTrue);
      expect(await restarted.verifyIntegrity('a2'), isTrue);
      expect(
        await restarted.listAssets(
          tenantId: 'tenant-a',
          kind: OfflineAssetKind.gvaModel,
        ),
        equals(<OfflineAssetRecord>[r1]),
      );

      // Remove a1 and verify file deletion + manifest update across second restart
      await restarted.removeAsset('a1');
      expect(File(r1.localPath).existsSync(), isFalse);
      expect(File(r2.localPath).existsSync(), isTrue);
      expect(await restarted.totalBytesUsed(), equals(250));
      expect(await restarted.verifyIntegrity('a1'), isFalse);

      // Removing a missing asset is a safe no-op
      await restarted.removeAsset('does-not-exist');

      final OfflineAssetVault afterDelete = OfflineAssetVault(
        rootDirPath: vaultDir.path,
      );
      await afterDelete.initialize();
      final List<OfflineAssetRecord> remaining = await afterDelete.listAssets();
      expect(remaining, equals(<OfflineAssetRecord>[r2]));
      expect(await afterDelete.totalBytesUsed(), equals(250));
    });
  });
}
