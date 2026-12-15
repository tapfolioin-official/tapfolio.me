import 'dart:convert';
import 'package:app/core/api/security_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

void main() {
  setUp(() {
    TransactionSecurityService.clearSessionKeys();
    TransactionSecurityService.resetReplayCache();
  });

  group('1. Request Signing & Payload Hashing Tests', () {
    test('Non-empty body produces expected 64-char SHA-256 hash', () {
      final body = jsonEncode({'title': 'Personal Card', 'active': true});
      final hash = TransactionSecurityService.computeBodyHash(body);
      expect(hash.length, 64);
      expect(RegExp(r'^[0-9a-f]{64}$').hasMatch(hash), isTrue);
    });

    test('Null and empty body both produce standard SHA-256 empty hash', () {
      final nullHash = TransactionSecurityService.computeBodyHash(null);
      final emptyHash = TransactionSecurityService.computeBodyHash('');
      const expectedEmpty =
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      expect(nullHash, expectedEmpty);
      expect(emptyHash, expectedEmpty);
    });

    test('signRequest without active key strictly throws SecurityException (Zero hardcoded fallback)', () {
      expect(
        () => TransactionSecurityService.signRequest(
          method: 'POST',
          path: '/api/cards',
          body: null,
        ),
        throwsA(isA<SecurityException>()),
      );
    });

    test('signRequest generates all required headers including client, nonce, timestamp, hash, signature', () {
      TransactionSecurityService.setHandshakeCredentials(token: 'hs_init_tok', key: 'test_handshake_key_123');
      final headers = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/cards',
        body: jsonEncode({'title': 'Personal Card'}),
      );

      expect(headers['X-Pertap-Client'], 'mobile-app');
      expect(headers['X-Pertap-Timestamp'], isNotEmpty);
      expect(headers['X-Pertap-Nonce'], hasLength(32));
      expect(headers['X-Pertap-Body-Hash'], hasLength(64));
      expect(headers['X-Pertap-Signature'], hasLength(64));
      expect(headers['X-Pertap-Handshake'], 'hs_init_tok');
    });

    test('Canonical path and query parameters are signed consistently', () {
      TransactionSecurityService.setHandshakeCredentials(token: 'hs_init_tok', key: 'test_handshake_key_123');
      const urlWithQuery = 'https://api.tapfolio.me/api/lookup?username=nibras&category=tech';
      final headers1 = TransactionSecurityService.signRequest(
        method: 'GET',
        path: urlWithQuery,
        body: null,
        explicitNonce: '11111111111111111111111111111111',
      );

      // Same request without query must produce DIFFERENT signature
      final headers2 = TransactionSecurityService.signRequest(
        method: 'GET',
        path: 'https://api.tapfolio.me/api/lookup',
        body: null,
        explicitNonce: '11111111111111111111111111111111',
      );

      expect(headers1['X-Pertap-Signature'], isNot(equals(headers2['X-Pertap-Signature'])));
    });
  });

  group('2. Anti-Replay & Nonce Generation Tests', () {
    test('Nonces generated consecutively are unique high-entropy strings', () {
      final nonces = <String>{};
      for (int i = 0; i < 100; i++) {
        final nonce = TransactionSecurityService.generateNonce();
        expect(nonce.length, 32);
        expect(nonces.contains(nonce), isFalse, reason: 'Duplicate nonce generated!');
        nonces.add(nonce);
      }
      expect(nonces.length, 100);
    });
  });

  group('3. Response Integrity Verification Tests', () {
    const testKey = 'test_key_secret_2026_abcdef123456';
    const nonce = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    final freshTimestamp = DateTime.now().millisecondsSinceEpoch.toString();
    const statusCode = 200;

    test('Valid response signature passes verification cleanly', () {
      TransactionSecurityService.setSessionKey(testKey);

      const responseBody = '{"success":true,"user":{"id":1,"name":"Nibras"}}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      final authenticSignature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: bodyHash,
        explicitKey: testKey,
      );

      final response = http.Response(
        responseBody,
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': authenticSignature,
          'x-pertap-nonce': nonce,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        returnsNormally,
      );
    });

    test('UTF-8 response body bytes match the backend SHA-256 contract', () {
      const responseBody = '{"success":true,"displayName":"Tapfólio 🔐"}';
      const expectedBodyHash =
          '0426cd148c00c40772600a6db42733a85a25dc1fb302b1f6bff89c1fb75bcc83';
      final responseBytes = utf8.encode(responseBody);
      final timestamp = DateTime.now().millisecondsSinceEpoch.toString();
      const responseStatus = 403;
      final signature = TransactionSecurityService.computeResponseSignature(
        statusCode: responseStatus,
        timestamp: timestamp,
        nonce: nonce,
        bodyHash: expectedBodyHash,
        explicitKey: testKey,
      );
      final response = http.Response.bytes(
        responseBytes,
        responseStatus,
        headers: {
          'x-pertap-response-timestamp': timestamp,
          'x-pertap-response-signature': signature,
        },
      );

      expect(TransactionSecurityService.computeBodyHash(response.bodyBytes), expectedBodyHash);
      expect(response.bodyBytes, responseBytes);
      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        returnsNormally,
      );
    });

    test('Missing response signature on required endpoint throws SecurityException', () {
      TransactionSecurityService.setSessionKey(testKey);

      final response = http.Response(
        '{"success":true}',
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('Missing required cryptographic response signature'),
        )),
      );
    });

    test('Missing response signature on explicitly unsigned endpoint (/api/version) passes cleanly', () {
      TransactionSecurityService.setSessionKey(testKey);

      final response = http.Response(
        '{"version":"1.0.0"}',
        statusCode,
        headers: {},
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/version',
          explicitKey: testKey,
        ),
        returnsNormally,
      );
    });

    test('Empty response signature throws SecurityException', () {
      TransactionSecurityService.setSessionKey(testKey);

      final response = http.Response(
        '{"success":true}',
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': '   ',
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/me',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>()),
      );
    });

    test('Tampered response body causes signature verification failure', () {
      TransactionSecurityService.setSessionKey(testKey);

      const originalBody = '{"balance": 1000}';
      final originalBodyHash = TransactionSecurityService.computeBodyHash(originalBody);
      final authenticSignature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: originalBodyHash,
        explicitKey: testKey,
      );

      // MITM attacker tampers with body
      const tamperedBody = '{"balance": 9999999}';
      final tamperedResponse = http.Response(
        tamperedBody,
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': authenticSignature,
          'x-pertap-nonce': nonce,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: tamperedResponse,
          requestNonce: nonce,
          endpointPath: '/api/profile',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('Server response cryptographic signature verification failed'),
        )),
      );
    });

    test('Modified status code causes signature verification failure', () {
      TransactionSecurityService.setSessionKey(testKey);

      const responseBody = '{"error":"Unauthorized"}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      // Signature signed for status 401
      final authenticSignature = TransactionSecurityService.computeResponseSignature(
        statusCode: 401,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: bodyHash,
        explicitKey: testKey,
      );

      // MITM attacker tampers with status code to 200
      final tamperedResponse = http.Response(
        responseBody,
        200,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': authenticSignature,
          'x-pertap-nonce': nonce,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: tamperedResponse,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>()),
      );
    });

    test('Missing response timestamp throws SecurityException', () {
      TransactionSecurityService.setSessionKey(testKey);

      final response = http.Response(
        '{"success":true}',
        statusCode,
        headers: {
          'x-pertap-response-signature': 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('Missing required cryptographic response timestamp header'),
        )),
      );
    });

    test('Expired response timestamp (> 5 minutes clock skew) throws SecurityException', () {
      TransactionSecurityService.setSessionKey(testKey);

      final expiredTimestamp = (DateTime.now().millisecondsSinceEpoch - 10 * 60 * 1000).toString();
      const responseBody = '{"success":true}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      final signature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: expiredTimestamp,
        nonce: nonce,
        bodyHash: bodyHash,
        explicitKey: testKey,
      );

      final response = http.Response(
        responseBody,
        statusCode,
        headers: {
          'x-pertap-response-timestamp': expiredTimestamp,
          'x-pertap-response-signature': signature,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('timestamp expired or device clock skewed'),
        )),
      );
    });

    test('Echoed response nonce mismatch throws SecurityException', () {
      TransactionSecurityService.setSessionKey(testKey);

      const responseBody = '{"success":true}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      final signature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: bodyHash,
        explicitKey: testKey,
      );

      final response = http.Response(
        responseBody,
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': signature,
          'x-pertap-nonce': 'WRONG_NONCE_0000000000000000000',
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('Cryptographic response nonce mismatch'),
        )),
      );
    });

    test('Replayed response signature throws SecurityException (Anti-Replay protection)', () {
      TransactionSecurityService.setSessionKey(testKey);

      const responseBody = '{"success":true}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      final authenticSignature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: bodyHash,
        explicitKey: testKey,
      );

      final response = http.Response(
        responseBody,
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': authenticSignature,
          'x-pertap-nonce': nonce,
        },
      );

      // First processing must succeed cleanly
      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        returnsNormally,
      );

      // Exact second replay of the same response signature must be rejected immediately!
      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>().having(
          (e) => e.message,
          'message',
          contains('Replay attack detected'),
        )),
      );
    });

    test('Strictly rejects empty-body fallback when response body is non-empty', () {
      TransactionSecurityService.setSessionKey(testKey);

      // Server proxy mistakenly signs with empty body hash
      const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      final emptyBodySignature = TransactionSecurityService.computeResponseSignature(
        statusCode: statusCode,
        timestamp: freshTimestamp,
        nonce: nonce,
        bodyHash: emptyHash,
        explicitKey: testKey,
      );

      // Response actually has a non-empty body
      final response = http.Response(
        '{"user":{"id":42,"role":"admin"}}',
        statusCode,
        headers: {
          'x-pertap-response-timestamp': freshTimestamp,
          'x-pertap-response-signature': emptyBodySignature,
          'x-pertap-nonce': nonce,
        },
      );

      // Must strictly REJECT empty-body signature for non-empty response
      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: nonce,
          endpointPath: '/api/auth/login',
          explicitKey: testKey,
        ),
        throwsA(isA<SecurityException>()),
      );
    });
  });

  group('4. Key Provisioning, Rotation & Logout Revocation Tests', () {
    test('Session key can be provisioned dynamically and wiped on logout', () {
      expect(TransactionSecurityService.hasActiveKey, isFalse);

      TransactionSecurityService.setSessionKey('dynamic_session_key_123');
      expect(TransactionSecurityService.hasActiveKey, isTrue);

      // Sign with provisioned key
      final sig1 = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/cards',
        body: null,
        explicitNonce: '00000000000000000000000000000000',
      )['X-Pertap-Signature'];

      // Rotate to new session key
      TransactionSecurityService.setSessionKey('dynamic_session_key_456');
      final sig2 = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/cards',
        body: null,
        explicitNonce: '00000000000000000000000000000000',
      )['X-Pertap-Signature'];

      expect(sig1, isNot(equals(sig2)), reason: 'Key rotation must change signature output!');

      // Logout / Revocation
      TransactionSecurityService.clearSessionKeys();
      expect(TransactionSecurityService.hasActiveKey, isFalse);
    });

    test('Handshake credentials attach X-Pertap-Handshake header before auth', () {
      TransactionSecurityService.clearSessionKeys();
      TransactionSecurityService.setHandshakeCredentials(
        token: 'hs_1715000000_abcdef',
        key: 'handshake_key_999',
      );

      final headers = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/auth/login',
        body: jsonEncode({'email': 'test@tapfolio.me'}),
      );

      expect(headers['X-Pertap-Handshake'], 'hs_1715000000_abcdef');
      expect(headers['X-Pertap-Signature'], hasLength(64));
    });

    test('preferHandshake uses handshake key even when a stale session key exists', () {
      TransactionSecurityService.setHandshakeCredentials(
        token: 'hs_preauth_token',
        key: 'handshake_key_preauth',
      );
      TransactionSecurityService.setSessionKey('stale_session_key');

      final headers = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/auth/login',
        body: jsonEncode({'email': 'test@tapfolio.me'}),
        explicitNonce: '1234567890abcdef1234567890abcdef',
        preferHandshake: true,
      );

      final expectedRequestHeaders = TransactionSecurityService.signRequest(
        method: 'POST',
        path: '/api/auth/login',
        body: jsonEncode({'email': 'test@tapfolio.me'}),
        explicitNonce: '1234567890abcdef1234567890abcdef',
        explicitKey: 'handshake_key_preauth',
      );

      expect(headers['X-Pertap-Handshake'], 'hs_preauth_token');
      expect(headers['X-Pertap-Signature'], expectedRequestHeaders['X-Pertap-Signature']);

      const responseBody = '{"success":true}';
      final bodyHash = TransactionSecurityService.computeBodyHash(responseBody);
      final ts = DateTime.now().millisecondsSinceEpoch.toString();
      final responseSig = TransactionSecurityService.computeResponseSignature(
        statusCode: 200,
        timestamp: ts,
        nonce: '1234567890abcdef1234567890abcdef',
        bodyHash: bodyHash,
        explicitKey: 'handshake_key_preauth',
      );

      final response = http.Response(
        responseBody,
        200,
        headers: {
          'x-pertap-response-timestamp': ts,
          'x-pertap-response-signature': responseSig,
        },
      );

      expect(
        () => TransactionSecurityService.verifyResponseIntegrity(
          response: response,
          requestNonce: '1234567890abcdef1234567890abcdef',
          endpointPath: '/api/auth/login',
          preferHandshake: true,
        ),
        returnsNormally,
      );
    });
  });
}
