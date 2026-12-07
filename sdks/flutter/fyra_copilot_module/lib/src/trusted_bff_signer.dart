import 'dart:convert';
import 'dart:typed_data';

import 'copilot_models.dart';

const Set<String> _forbiddenClientHeaderNames = <String>{
  'x-deepseek-api-key',
  'x-openai-api-key',
  'x-anthropic-api-key',
  'x-api-key',
  'api-key',
};

/// Builds the canonical signing string shared across Node, Go, and Dart
/// for FyraHarness Server Mode (`HARNESS_AUTH_MODE=trusted-bff`):
///
/// `${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}`
String buildTrustedBffCanonicalPayload({
  required String actor,
  String tenant = 'default',
  required String method,
  required String pathname,
  required int timestamp,
}) {
  final String safeActor = actor.trim();
  final String safeTenant = tenant.trim().isEmpty ? 'default' : tenant.trim();
  final String normalizedMethod = method.trim().toUpperCase();
  final String rawPath = pathname.trim().isEmpty ? '/' : pathname.trim();
  final String withoutQuery = rawPath.split('?').first;
  final String normalizedPath =
      withoutQuery.startsWith('/') ? withoutQuery : '/$withoutQuery';
  if (safeActor.isEmpty) {
    throw ArgumentError('actor must not be empty');
  }
  return '$timestamp.$safeTenant.$safeActor.$normalizedMethod.$normalizedPath';
}

/// Computes `HARNESS_AUTH_MODE=trusted-bff` HMAC-SHA256 headers using pure
/// Dart RFC 2104 / FIPS 180-4 (zero external cryptographic dependencies).
Map<String, String> signTrustedBffHeaders({
  required String secret,
  required String actor,
  String tenant = 'default',
  required String method,
  required String pathname,
  int? timestamp,
}) {
  if (secret.trim().isEmpty) {
    throw ArgumentError('secret must not be empty');
  }
  final int ts = timestamp ?? (DateTime.now().millisecondsSinceEpoch ~/ 1000);
  final String safeTenant = tenant.trim().isEmpty ? 'default' : tenant.trim();
  final String safeActor = actor.trim();
  final String canonical = buildTrustedBffCanonicalPayload(
    actor: safeActor,
    tenant: safeTenant,
    method: method,
    pathname: pathname,
    timestamp: ts,
  );
  final Uint8List digest = _hmacSha256(
    Uint8List.fromList(utf8.encode(secret)),
    Uint8List.fromList(utf8.encode(canonical)),
  );
  return <String, String>{
    'X-Fyra-Actor': safeActor,
    'X-Fyra-Tenant': safeTenant,
    'X-Fyra-Timestamp': ts.toString(),
    'X-Fyra-Signature': 'sha256=${_toHex(digest)}',
  };
}

/// Rejects raw LLM provider API key headers and `sk-*` bearer secrets on
/// client-originated requests to enforce the browser/mobile zero-secret rule.
void assertSafeClientAuthHeaders(Map<String, String> headers) {
  for (final MapEntry<String, String> entry in headers.entries) {
    final String lowerKey = entry.key.trim().toLowerCase();
    final String value = entry.value.trim();
    if (_forbiddenClientHeaderNames.contains(lowerKey)) {
      throw HarnessSecurityException(
        code: 'forbidden_credential_header',
        message: 'Client header "$lowerKey" is forbidden; keep LLM provider keys server-side.',
        headerName: lowerKey,
      );
    }
    if (RegExp(r'\bsk-[A-Za-z0-9_-]{12,}').hasMatch(value)) {
      throw HarnessSecurityException(
        code: 'forbidden_provider_secret',
        message: 'Raw provider API keys (sk-*) must never be sent from mobile/browser clients.',
        headerName: lowerKey,
      );
    }
  }
}

Uint8List _hmacSha256(Uint8List key, Uint8List message) {
  const int blockSize = 64;
  final Uint8List normalizedKey = key.length > blockSize ? _sha256(key) : key;
  final Uint8List keyBlock = Uint8List(blockSize);
  keyBlock.setRange(0, normalizedKey.length, normalizedKey);

  final Uint8List oKeyPad = Uint8List(blockSize + 32);
  final Uint8List iKeyPad = Uint8List(blockSize + message.length);
  for (int i = 0; i < blockSize; i++) {
    oKeyPad[i] = keyBlock[i] ^ 0x5c;
    iKeyPad[i] = keyBlock[i] ^ 0x36;
  }
  iKeyPad.setRange(blockSize, blockSize + message.length, message);
  final Uint8List innerHash = _sha256(iKeyPad);
  oKeyPad.setRange(blockSize, blockSize + 32, innerHash);
  return _sha256(oKeyPad);
}

const List<int> _sha256K = <int>[
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

Uint8List _sha256(Uint8List data) {
  final int bitLen = data.length * 8;
  final int paddedLen = ((data.length + 9 + 63) ~/ 64) * 64;
  final Uint8List padded = Uint8List(paddedLen);
  padded.setRange(0, data.length, data);
  padded[data.length] = 0x80;
  final ByteData bd = ByteData.sublistView(padded);
  bd.setUint32(paddedLen - 8, (bitLen ~/ 0x100000000) & 0xffffffff, Endian.big);
  bd.setUint32(paddedLen - 4, bitLen & 0xffffffff, Endian.big);

  int h0 = 0x6a09e667;
  int h1 = 0xbb67ae85;
  int h2 = 0x3c6ef372;
  int h3 = 0xa54ff53a;
  int h4 = 0x510e527f;
  int h5 = 0x9b05688c;
  int h6 = 0x1f83d9ab;
  int h7 = 0x5be0cd19;

  final Uint32List w = Uint32List(64);
  for (int offset = 0; offset < paddedLen; offset += 64) {
    for (int i = 0; i < 16; i++) {
      w[i] = bd.getUint32(offset + i * 4, Endian.big);
    }
    for (int i = 16; i < 64; i++) {
      final int s0 = _rotr32(w[i - 15], 7) ^ _rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      final int s1 = _rotr32(w[i - 2], 17) ^ _rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & 0xffffffff;
    }

    int a = h0;
    int b = h1;
    int c = h2;
    int d = h3;
    int e = h4;
    int f = h5;
    int g = h6;
    int h = h7;

    for (int i = 0; i < 64; i++) {
      final int s1 = _rotr32(e, 6) ^ _rotr32(e, 11) ^ _rotr32(e, 25);
      final int ch = (e & f) ^ ((~e & 0xffffffff) & g);
      final int temp1 = (h + s1 + ch + _sha256K[i] + w[i]) & 0xffffffff;
      final int s0 = _rotr32(a, 2) ^ _rotr32(a, 13) ^ _rotr32(a, 22);
      final int maj = (a & b) ^ (a & c) ^ (b & c);
      final int temp2 = (s0 + maj) & 0xffffffff;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) & 0xffffffff;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) & 0xffffffff;
    }

    h0 = (h0 + a) & 0xffffffff;
    h1 = (h1 + b) & 0xffffffff;
    h2 = (h2 + c) & 0xffffffff;
    h3 = (h3 + d) & 0xffffffff;
    h4 = (h4 + e) & 0xffffffff;
    h5 = (h5 + f) & 0xffffffff;
    h6 = (h6 + g) & 0xffffffff;
    h7 = (h7 + h) & 0xffffffff;
  }

  final Uint8List out = Uint8List(32);
  final ByteData outBd = ByteData.sublistView(out);
  outBd.setUint32(0, h0, Endian.big);
  outBd.setUint32(4, h1, Endian.big);
  outBd.setUint32(8, h2, Endian.big);
  outBd.setUint32(12, h3, Endian.big);
  outBd.setUint32(16, h4, Endian.big);
  outBd.setUint32(20, h5, Endian.big);
  outBd.setUint32(24, h6, Endian.big);
  outBd.setUint32(28, h7, Endian.big);
  return out;
}

int _rotr32(int value, int bits) {
  final int v = value & 0xffffffff;
  return ((v >>> bits) | ((v << (32 - bits)) & 0xffffffff)) & 0xffffffff;
}

String _toHex(Uint8List bytes) {
  final StringBuffer sb = StringBuffer();
  for (final int b in bytes) {
    sb.write(b.toRadixString(16).padLeft(2, '0'));
  }
  return sb.toString();
}
