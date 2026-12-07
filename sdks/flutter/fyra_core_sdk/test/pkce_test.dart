import 'package:fyra_core_sdk/fyra_core_sdk.dart';
import 'package:test/test.dart';

void main() {
  group('PkceGenerator', () {
    test('matches RFC 7636 Appendix B golden S256 vector', () {
      const String verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
      const String expectedChallenge =
          'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

      final String challenge = PkceGenerator.computeS256Challenge(verifier);

      expect(challenge, equals(expectedChallenge));
      expect(challenge.contains('='), isFalse);
      expect(challenge.length, equals(43));
    });

    test('computeS256Challenge rejects empty verifier', () {
      expect(
        () => PkceGenerator.computeS256Challenge(''),
        throwsArgumentError,
      );
    });

    test('generate produces valid unpadded RFC 7636 S256 pairs', () {
      final RegExp base64UrlNoPadPattern = RegExp(r'^[A-Za-z0-9\-_]+$');

      final PkcePair defaultPair = PkceGenerator.generate();
      expect(defaultPair.method, equals('S256'));
      expect(defaultPair.codeVerifier.contains('='), isFalse);
      expect(defaultPair.codeChallenge.contains('='), isFalse);
      // 32 random bytes -> 43 base64url chars (RFC 7636 §4.1 min = 43, max = 128)
      expect(defaultPair.codeVerifier.length, inInclusiveRange(43, 128));
      expect(defaultPair.codeVerifier.length, equals(43));
      expect(defaultPair.codeChallenge.length, equals(43));
      expect(
        base64UrlNoPadPattern.hasMatch(defaultPair.codeVerifier),
        isTrue,
      );
      expect(
        base64UrlNoPadPattern.hasMatch(defaultPair.codeChallenge),
        isTrue,
      );
      expect(
        PkceGenerator.computeS256Challenge(defaultPair.codeVerifier),
        equals(defaultPair.codeChallenge),
      );

      final PkcePair maxPair = PkceGenerator.generate(byteLength: 96);
      expect(maxPair.codeVerifier.contains('='), isFalse);
      expect(maxPair.codeVerifier.length, equals(128));
      expect(maxPair.codeChallenge.length, equals(43));
      expect(
        PkceGenerator.computeS256Challenge(maxPair.codeVerifier),
        equals(maxPair.codeChallenge),
      );
    });

    test('generate enforces RFC 7636 byteLength bounds [32, 96]', () {
      expect(() => PkceGenerator.generate(byteLength: 31), throwsRangeError);
      expect(() => PkceGenerator.generate(byteLength: 0), throwsRangeError);
      expect(() => PkceGenerator.generate(byteLength: 97), throwsRangeError);
    });

    test('generate produces unique verifiers and challenges across calls', () {
      const int sampleCount = 64;
      final Set<String> verifiers = <String>{};
      final Set<String> challenges = <String>{};

      for (int i = 0; i < sampleCount; i++) {
        final PkcePair pair = PkceGenerator.generate();
        expect(pair.codeVerifier.contains('='), isFalse);
        expect(pair.codeChallenge.contains('='), isFalse);
        expect(pair.codeVerifier.length, inInclusiveRange(43, 128));
        verifiers.add(pair.codeVerifier);
        challenges.add(pair.codeChallenge);
      }

      expect(verifiers.length, equals(sampleCount));
      expect(challenges.length, equals(sampleCount));
    });

    test('randomUrlSafeToken returns unpadded unique URL-safe tokens', () {
      final RegExp base64UrlNoPadPattern = RegExp(r'^[A-Za-z0-9\-_]+$');
      final Set<String> tokens = <String>{};

      for (int i = 0; i < 64; i++) {
        final String token = PkceGenerator.randomUrlSafeToken();
        expect(token.contains('='), isFalse);
        expect(token.length, equals(32)); // 24 bytes -> 32 base64url chars
        expect(base64UrlNoPadPattern.hasMatch(token), isTrue);
        tokens.add(token);
      }
      expect(tokens.length, equals(64));

      final String shortToken = PkceGenerator.randomUrlSafeToken(byteLength: 1);
      expect(shortToken.contains('='), isFalse);
      expect(shortToken.length, equals(2));

      expect(
        () => PkceGenerator.randomUrlSafeToken(byteLength: 0),
        throwsRangeError,
      );
      expect(
        () => PkceGenerator.randomUrlSafeToken(byteLength: -4),
        throwsRangeError,
      );
    });
  });

  group('PkcePair', () {
    test('supports value equality and does not expose codeVerifier in toString',
        () {
      const PkcePair a = PkcePair(
        codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      );
      const PkcePair b = PkcePair(
        codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      );
      const PkcePair c = PkcePair(
        codeVerifier: 'different_verifier_with_sufficient_length_123456',
        codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      );

      expect(a, equals(b));
      expect(a.hashCode, equals(b.hashCode));
      expect(a, isNot(equals(c)));
      expect(a.toString(), contains(a.codeChallenge));
      expect(a.toString(), isNot(contains(a.codeVerifier)));
    });
  });
}
