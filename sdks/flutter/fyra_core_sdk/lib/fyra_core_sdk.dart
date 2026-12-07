/// Pure Dart L1 core SDK for FyraX-Mobile and external Flutter apps.
///
/// Exports RFC 7636 PKCE utilities, immutable FyraBase v2 domain models,
/// token storage primitives, the [FyraBaseClient] ([FyraxbaseClient]) HTTP
/// client, workspace-isolated [OfflineAssetVault], and cross-module mobile
/// bridge contracts.
library;

export 'src/auth_client.dart';
export 'src/mobile_bridge_contract.dart';
export 'src/models.dart';
export 'src/offline_vault.dart';
export 'src/pkce.dart';
export 'src/token_store.dart';
