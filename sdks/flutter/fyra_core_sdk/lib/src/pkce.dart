import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:meta/meta.dart';

/// Immutable RFC 7636 PKCE pair carrying a cryptographically random
/// [codeVerifier] and its derived S256 [codeChallenge].
@immutable
class PkcePair {
  const PkcePair({
    required this.codeVerifier,
    required this.codeChallenge,
    this.method = 'S256',
  });

  /// High-entropy RFC 7636 `code_verifier` (base64url without padding).
  final String codeVerifier;

  /// Base64url-encoded SHA-256 digest of [codeVerifier] without padding.
  final String codeChallenge;

  /// PKCE challenge transformation method (`'S256'`).
  final String method;

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is PkcePair &&
            other.codeVerifier == codeVerifier &&
            other.codeChallenge == codeChallenge &&
            other.method == method);
  }

  @override
  int get hashCode => Object.hash(codeVerifier, codeChallenge, method);

  @override
  String toString() => 'PkcePair(method: $method, codeChallenge: $codeChallenge)';
}

/// Cryptographically secure RFC 7636 S256 PKCE and OAuth2 token generator.
abstract final class PkceGenerator {
  static final Random _secureRandom = Random.secure();

  /// Generates a new [PkcePair] using `S256` and `Random.secure()`.
  ///
  /// Per RFC 7636 §4.1, [byteLength] must be between `32` (43 base64url chars)
  /// and `96` (128 base64url chars) inclusive.
  static PkcePair generate({int byteLength = 32}) {
    if (byteLength < 32 || byteLength > 96) {
      throw RangeError.range(byteLength, 32, 96, 'byteLength');
    }
    final String verifier = _base64UrlNoPadding(_randomBytes(byteLength));
    final String challenge = computeS256Challenge(verifier);
    return PkcePair(
      codeVerifier: verifier,
      codeChallenge: challenge,
    );
  }

  /// Computes `BASE64URL-ENCODE(SHA256(ASCII(verifier)))` without `=` padding
  /// per RFC 7636 §4.2.
  static String computeS256Challenge(String verifier) {
    if (verifier.isEmpty) {
      throw ArgumentError.value(verifier, 'verifier', 'must not be empty');
    }
    final Digest digest = sha256.convert(utf8.encode(verifier));
    return _base64UrlNoPadding(digest.bytes);
  }

  /// Generates a URL-safe random token (base64url without padding) suitable
  /// for OAuth2 `state` and OIDC `nonce` parameters.
  static String randomUrlSafeToken({int byteLength = 24}) {
    if (byteLength < 1) {
      throw RangeError.value(
        byteLength,
        'byteLength',
        'must be at least 1 byte',
      );
    }
    return _base64UrlNoPadding(_randomBytes(byteLength));
  }

  static Uint8List _randomBytes(int length) {
    final Uint8List bytes = Uint8List(length);
    for (int i = 0; i < length; i++) {
      bytes[i] = _secureRandom.nextInt(256);
    }
    return bytes;
  }

  static String _base64UrlNoPadding(List<int> bytes) {
    return base64UrlEncode(bytes).replaceAll('=', '');
  }
}
